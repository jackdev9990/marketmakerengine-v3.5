/* Raw Bybit test (ESM): subscribe publicTrade.<syms> on inverse, count deliveries per topic for 30s. */
const syms = process.argv.slice(2);
const { WebSocket } = await import('ws');
const ws = new WebSocket('wss://stream.bybit.com/v5/public/inverse');
const counts = {};
const first = {};
ws.on('open', () => ws.send(JSON.stringify({ op: 'subscribe', args: syms.map((s) => `publicTrade.${s}`) })));
ws.on('message', (m) => {
  const d = JSON.parse(m);
  if (d.topic?.startsWith('publicTrade.')) {
    counts[d.topic] = (counts[d.topic] || 0) + d.data.length;
    if (!first[d.topic]) first[d.topic] = d.data[0];
  } else if (d.op) console.log('reply:', JSON.stringify(d).slice(0, 160));
});
setTimeout(() => {
  console.log('counts:', counts);
  for (const k of Object.keys(first)) console.log(k, 'sample:', JSON.stringify(first[k]));
  process.exit(0);
}, 30000);
