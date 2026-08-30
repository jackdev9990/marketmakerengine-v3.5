/* Compare our stored bar-grid tick per symbol against the venue's real minimum price tick. */
const WANTED = process.argv.slice(2); // symbols to filter, or none for all
(async () => {
  const out = new Map();
  const grab = (cat, url) => fetch(url).then((r) => r.json()).then((j) => {
    for (const l of j.result.list || []) {
      const t = Number(l.priceFilter?.tickSize ?? l.priceScale);
      if (Number.isFinite(t)) out.set(`${cat}:${l.symbol}`, { venue: t, status: l.status });
    }
  });
  await grab('bybit-linear', 'https://api.bybit.com/v5/market/instruments-info?category=linear&limit=1000');
  await grab('bybit-inverse', 'https://api.bybit.com/v5/market/instruments-info?category=inverse&limit=1000');
  await grab('binance-um', 'https://fapi.binance.com/fapi/v1/exchangeInfo');
  for (const [k, v] of out) {
    if (WANTED.length && !WANTED.some((w) => k.endsWith(':' + w))) continue;
    console.log(k, 'venueTick=' + v.venueTick, v.status ?? '');
  }
})().catch((e) => { console.error(e); process.exit(1); });
