/* Dump one bar's cells at several ticks, so a screenshot can be matched against real data. */
const HOST = 'https://liquiditycharts.xyz';
const DATE = '2026-08-23';
const WANT = 1787489100000; // 2026-08-23 12:45 UTC
for (const tick of [1, 2, 5, 10]) {
  const r = await (await fetch(`${HOST}/api/bars?symbol=BTCUSD&venue=bybit&tf=15&tick=${tick}&from=${DATE}&to=${DATE}`)).json();
  const b = (r.bars ?? []).find((x) => x.timeStart === WANT);
  if (!b) { console.log(`tick=${tick}: bar not found`); continue; }
  const cs = [...b.cells].sort((a, c) => c.price - a.price)
    .filter((c) => c.price <= 77215 && c.price >= 77185);
  console.log(`--- tick ${tick}  (${b.cells.length} cells total) ---`);
  for (const c of cs) console.log(`  ${c.price}  ${Math.round(c.bidVol)} | ${Math.round(c.askVol)}`);
}
