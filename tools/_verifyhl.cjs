/* Verify Hyperliquid tape + OI: journal volume vs HL's own 1h candles (last completed hour),
   and our recorded OI points vs HL's live metaAndAssetCtxs openInterest. */
const HOUR = 3_600_000;
const hourStart = Math.floor(Date.now() / HOUR) * HOUR - HOUR; // last completed hour
const coins = process.argv.slice(2);
const post = (body) => fetch('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
const read = (p) => { try { return require('node:fs').readFileSync(p, 'utf8').trim().split('\n').map((l) => JSON.parse(l)); } catch { return []; } };
const readLines = (p) => { try { return require('node:fs').readFileSync(p, 'utf8').trim().split('\n'); } catch { return []; } };
(async () => {
for (const coin of coins) {
  const dir = coin.replaceAll(':', '~'); // fsSymbol's on-disk spelling of HIP-3 namespaces
  // journal volume for the hour
  const day = new Date(hourStart).toISOString().slice(0, 10);
  const raw = readLines(`/opt/liquiditycharts/data/journal/hyperliquid/${dir}/${day}.csv`);
  const trades = raw.map((line) => line.split(',')).filter((f) => f.length >= 4)
    .map((f) => ({ ts: Number(f[0]), qty: Number(f[2]) }))
    .filter((t) => Number.isFinite(t.ts) && t.ts >= hourStart && t.ts < hourStart + HOUR);
  const ours = trades.reduce((a, t) => a + t.qty, 0);
  if (coin === 'xyz:TSLA') {
    const fs = require('node:fs');
    console.log('dir exists:', fs.existsSync(`/opt/liquiditycharts/data/journal/hyperliquid/${dir}`));
    console.log('listing:', fs.existsSync(`/opt/liquiditycharts/data/journal/hyperliquid/${dir}`) ? fs.readdirSync(`/opt/liquiditycharts/data/journal/hyperliquid/${dir}`).join(' ') : '-');
  }
  // venue 1h candle volume
  const candles = await post({ type: 'candleSnapshot', req: { coin, interval: '1h', startTime: hourStart, endTime: hourStart + HOUR } });
  const venueVol = candles?.[0] ? Number(candles[0].v) : NaN;
  // recorded OI vs live ctx (HIP-3 dexes need the `dex` param; core universe is the default)
  const today = new Date().toISOString().slice(0, 10);
  const oi = read(`/opt/liquiditycharts/data/oi/hyperliquid/linear/${coin}/${today}.ndjson`);
  const oursOi = oi.length ? oi[oi.length - 1].openInterest : null;
  const dex = coin.includes(':') ? coin.split(':')[0] : '';
  const ctx = await post(dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' });
  const base = coin.includes(':') ? coin.split(':')[1] : coin;
  const idx = (ctx[0]?.universe ?? []).findIndex((u) => u.name === coin);
  const liveOi = idx >= 0 ? Number(ctx[1][idx]?.openInterest) : NaN;
  const volOk = Math.abs(ours - venueVol) / Math.max(1, venueVol) < 0.01;
  console.log(`${coin}: hourVol ours=${ours.toFixed(1)} venue=${venueVol} ${volOk ? 'MATCH' : 'MISMATCH'} | OI recorded=${oursOi ?? 'none'} live=${liveOi} ${oursOi != null && Math.abs(oursOi - liveOi) / Math.max(1e-9, liveOi) < 0.02 ? 'MATCH' : 'check'}`);
}
})().catch((e) => { console.error(e); process.exit(1); });
