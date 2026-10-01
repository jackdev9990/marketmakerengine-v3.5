/* what the DOM's two modes are made of, on the pair the chart runs (BTCUSD bybit inverse) */
const BASE = process.env.BASE ?? 'https://liquiditycharts.xyz';
const grab = async (url) => {
  const res = await fetch(url, { headers: { accept: 'text/event-stream' } });
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let best = null;
  const stop = Date.now() + 5000;
  while (Date.now() < stop) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    for (;;) {
      const i = buf.indexOf('data: ');
      if (i < 0) break;
      const j = buf.indexOf('\n', i);
      if (j < 0) { buf = buf.slice(i); break; }
      try {
        const f = JSON.parse(buf.slice(i + 6, j));
        if (!best || (f.hi ?? 0) > (best.hi ?? 0)) best = f;
      } catch { /* partial */ }
      buf = buf.slice(j);
    }
  }
  await reader.cancel();
  return best;
};

const single = await grab(BASE + '/api/dom?symbol=BTCUSD&venue=bybit');
console.log('THIS BOOK  (symbol=BTCUSD venue=bybit):');
console.log('  best ask', single.a?.[0]?.[0], '| reach up to', single.hi, '| asks', single.a?.length);

const comb = await grab(BASE + '/api/dom?venue=combined&coin=BTC');
console.log('ALL BOOKS  (venue=combined coin=BTC):');
console.log('  venues in the sum:', JSON.stringify(comb.venues), '| step', comb.step);
console.log('  per-venue coverage:', JSON.stringify(comb.cover));
console.log('  best ask', comb.a?.[0]?.[0], '| reach up to', comb.hi);
const over80 = (comb.a ?? []).filter((a) => a[0] >= 80000);
console.log('  resting asks >= 80,000:', over80.map((a) => a[0] + ' x ' + Math.round(a[1] * 10) / 10).join(', '));
