/* The screenshots share a distinctive run: 975|51, then 2.8k|0, then 500|0. Find it. */
const HOST = 'https://liquiditycharts.xyz';
const near = (a, b) => Math.abs(a - b) <= Math.max(2, b * 0.02);
const DATES = ['2026-08-23', '2026-08-22', '2026-08-21', '2026-08-20'];
const TICKS = [1, 2, 5, 10, 25, 50, 100];
for (const tick of TICKS) {
  for (const d of DATES) {
    let r;
    try {
      r = await (await fetch(`${HOST}/api/bars?symbol=BTCUSD&venue=bybit&tf=15&tick=${tick}&from=${d}&to=${d}`)).json();
    } catch { continue; }
    for (const b of r.bars ?? []) {
      const cs = [...(b.cells ?? [])].sort((a, c) => c.price - a.price); // high -> low, as drawn
      for (let i = 0; i < cs.length - 2; i++) {
        if (!near(cs[i].bidVol, 975) || !near(cs[i].askVol, 51)) continue;
        const win = cs.slice(Math.max(0, i - 5), i + 3)
          .map((x) => `${Math.round(x.bidVol)}|${Math.round(x.askVol)}`).join('  ');
        console.log(`tick=${tick} ${d} ${new Date(b.timeStart).toISOString().slice(11, 16)}  ${win}`);
      }
    }
  }
}
console.log('scan done');
