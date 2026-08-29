/* Do the WebSocket and the REST seed identify the same trade the same way?
 * The journal dedupes on that id; if the two transports disagree, every seed re-writes tape the
 * socket already recorded and the day's volume grows by a seed block per reconnect. */
const SYMBOL = 'BTCUSD';
const wsIds = new Map();   // id -> line
let sample = null;

const ws = new WebSocket('wss://stream.bybit.com/v5/public/inverse');
ws.addEventListener('open', () => ws.send(JSON.stringify({ op: 'subscribe', args: [`publicTrade.${SYMBOL}`] })));
ws.addEventListener('message', (ev) => {
  let m; try { m = JSON.parse(String(ev.data)); } catch { return; }
  if (!m.topic?.startsWith('publicTrade.') || !Array.isArray(m.data)) return;
  for (const d of m.data) {
    if (!sample) { sample = d; console.log('WS sample keys:', Object.keys(d).join(',')); console.log('WS sample:', JSON.stringify(d)); }
    const id = typeof d.i === 'string' ? d.i : undefined;
    wsIds.set(id ?? `NOID:${d.T}:${d.v}:${d.p}`, `${d.T},${d.S},${d.v},${d.p}`);
  }
});

await new Promise((r) => setTimeout(r, 25_000));
try { ws.close(); } catch { /* done */ }

const res = await fetch(`https://api.bybit.com/v5/market/recent-trade?category=inverse&symbol=${SYMBOL}&limit=1000`);
const body = await res.json();
const list = body?.result?.list ?? [];
console.log('REST sample keys:', Object.keys(list[0] ?? {}).join(','));
console.log('REST sample:', JSON.stringify(list[0] ?? {}));

let both = 0, restOnly = 0, idMatch = 0, lineMatchNoId = 0;
for (const d of list) {
  const id = d.execId ?? d.i;
  const line = `${d.time ?? d.T},${d.side ?? d.S},${d.size ?? d.v},${d.price ?? d.p}`;
  if (id && wsIds.has(id)) { idMatch++; both++; continue; }
  // same print, different identity: this is the duplicate the dedupe cannot see
  const hit = [...wsIds.values()].includes(line);
  if (hit) { lineMatchNoId++; both++; } else restOnly++;
}
console.log(`\nWS collected ${wsIds.size} prints in 25s`);
console.log(`REST returned ${list.length}`);
console.log(`  matched BY ID            ${idMatch}`);
console.log(`  same print, id NOT found ${lineMatchNoId}   <-- each of these is journalled twice`);
console.log(`  REST-only (older)        ${restOnly}`);
