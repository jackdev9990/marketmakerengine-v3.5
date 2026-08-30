/* Sample the forming 15m bar for a symbol twice, ~75s apart, and compare our accumulated volume
   growth against the venue's live kline growth for the same window. */
const venue = process.argv[2] || 'bybit';
const symbol = process.argv[3] || 'ETHUSD';
const category = symbol.endsWith('USDT') ? 'linear' : 'inverse';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const snap = async () => {
    const from = new Date().toISOString().slice(0, 10);
    const url = `http://127.0.0.1:8081/api/bars?symbol=${symbol}&venue=${venue}&tf=15&tick=1&from=${from}&to=${from}`;
    const d = await (await fetch(url)).json();
    const last = d.bars[d.bars.length - 1];
    const ours = last.cells ? last.cells.reduce((a, c) => a + c.bidVol + c.askVol, 0) : last.volume;
    const k = await fetch(`https://api.bybit.com/v5/market/kline?category=${category}&symbol=${symbol}&interval=15&limit=1`).then((r) => r.json());
    const row = k.result.list[0];
    return { t: Date.now(), ours, venue: Number(row[5]), start: Number(row[0]) };
  };
  const a = await snap();
  await sleep(75000);
  const b = await snap();
  const dOurs = b.ours - a.ours;
  const dVenue = b.venue - a.venue;
  console.log(`bar start ${new Date(b.start).toISOString()} sample window 75s:`);
  console.log(`ours grew ${dOurs.toFixed(0)}  venue grew ${dVenue.toFixed(0)}  coverage=${(dOurs / Math.max(1, dVenue) * 100).toFixed(1)}%`);
})().catch((e) => { console.error(e); process.exit(1); });
