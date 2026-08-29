/* Find the bar in the screenshots: a cell whose ask is ~155-170k with a ~975/51 neighbour. */
const HOST = process.argv[2] ?? 'https://liquiditycharts.xyz';
const near = (a, b, tol) => Math.abs(a - b) <= tol;
for (const tick of [1, 5, 10, 50, 100]) {
  for (const d of ['2026-08-23', '2026-08-22', '2026-08-21']) {
    const u = `${HOST}/api/bars?symbol=BTCUSD&venue=bybit&tf=15&tick=${tick}&from=${d}&to=${d}`;
    let r;
    try { r = await (await fetch(u)).json(); } catch { continue; }
    for (const b of r.bars ?? []) {
      const cs = b.cells ?? [];
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (!near(c.askVol, 162000, 14000)) continue;
        const ctx = cs.slice(Math.max(0, i - 3), i + 4)
          .map((x) => `${Math.round(x.bidVol)}|${Math.round(x.askVol)}`).join('  ');
        console.log(`tick=${tick} ${d} ${new Date(b.timeStart).toISOString().slice(11, 16)} @${c.price}  ${ctx}`);
      }
    }
  }
}
