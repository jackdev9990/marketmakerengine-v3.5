/* Learn the exact shape of every value-moving action on Hyperliquid's global tx stream. */
import { appendFileSync } from 'node:fs';
const OUT = process.argv[2] || '_sends.ndjson';
const MS = Number(process.argv[3] || 180000);
const MOVES = /send|transfer|deposit|withdraw|stake|delegate|classTransfer|twap|vaultTransfer/i;
const ws = new WebSocket('wss://rpc.hyperliquid.xyz/ws');
const kinds = new Map();
let n = 0;
let moves = 0;
ws.onopen = () => ws.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'explorerTxs' } }));
ws.onmessage = (m) => {
  let j;
  try { j = JSON.parse(m.data); } catch { return; }
  const txs = Array.isArray(j) ? j : (j.data?.txs || []);
  for (const t of txs) {
    n++;
    const k = t?.action?.type || '?';
    kinds.set(k, (kinds.get(k) || 0) + 1);
    if (!MOVES.test(k)) continue;
    moves++;
    appendFileSync(OUT, JSON.stringify(t) + '\n');
  }
};
setTimeout(() => {
  console.log(`${n} txs, ${moves} value moves in ${MS / 1000}s`);
  console.log('kinds:', JSON.stringify(Object.fromEntries([...kinds].sort((a, b) => b[1] - a[1]))));
  process.exit(0);
}, MS);
