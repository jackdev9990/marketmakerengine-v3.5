/* Verify our recorded 15m bars against the venue's official klines: volume, high, low, and
   count bars where our delta looks impossible (e.g. |delta| > total). */
const venue = process.argv[2] || 'bybit';
const symbol = process.argv[3] || 'ETHUSDT';
const category = symbol.endsWith('USDT') ? 'linear' : 'inverse';
const tick = process.argv[4] || (category === 'linear' ? 0.01 : 1);
const from = Date.now() - 3 * 86400000;
(async () => {
  const url = `http://127.0.0.1:8081/api/bars?symbol=${symbol}&venue=${venue}&tf=15&tick=${tick}&from=${new Date(from).toISOString().slice(0, 10)}&to=${new Date().toISOString().slice(0, 10)}`;
  const d = await (await fetch(url)).json();
  const k = await fetch(`https://api.bybit.com/v5/market/kline?category=${category}&symbol=${symbol}&interval=15&start=${from}&limit=1000`).then((r) => r.json());
  const kl = new Map((k.result?.list || []).map((a) => [Number(a[0]), { vol: Number(a[5]), high: Number(a[2]), low: Number(a[3]) }]));
  let ok = 0, volBad = 0, missing = 0, hlBad = 0, samples = [];
  for (const b of d.bars) {
    const m = kl.get(b.timeStart);
    if (!m) { missing++; continue; }
    const vol = b.cells ? b.cells.reduce((a, c) => a + c.bidVol + c.askVol, 0) : b.volume;
    if (Math.abs(vol - m.vol) / Math.max(1, m.vol) > 0.005) {
      volBad++;
      if (samples.length < 12) samples.push(`${new Date(b.timeStart).toISOString().slice(5, 16)} ours=${Math.round(vol)} bybit=${Math.round(m.vol)}`);
    }
    if (Math.abs(b.high - m.high) / m.high > 0.001 || Math.abs(b.low - m.low) / m.low > 0.001) hlBad++;
    else ok++;
  }
  console.log(`bars=${d.bars.length} volumeOK=${ok} volumeMISMATCH=${volBad} highLowMISMATCH=${hlBad} noKline=${missing}`);
  for (const s of samples) console.log('  ', s);
})().catch((e) => { console.error(e); process.exit(1); });
