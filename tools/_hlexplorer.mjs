/* Does Hyperliquid publish a GLOBAL transaction stream? If it does, large USDC sends - which is
   what the reference channel calls a Large Deposit - are one subscription rather than three
   thousand polls. */
const URL = process.argv[2] || 'wss://rpc.hyperliquid.xyz/ws';
const SUB = process.argv[3] || 'explorerTxs';
const { WebSocket } = await import('ws').catch(() => ({ WebSocket: globalThis.WebSocket }));
const ws = new WebSocket(URL);
let n = 0;
const kinds = new Map();
const big = [];
ws.onopen = () => {
  console.log('open', URL);
  ws.send(JSON.stringify({ method: 'subscribe', subscription: { type: SUB } }));
};
ws.onerror = (e) => console.log('error', e.message || e.type);
ws.onclose = (e) => console.log('close', e.code, e.reason?.toString?.() || '');
ws.onmessage = (m) => {
  let j;
  try { j = JSON.parse(m.data); } catch { return; }
  if (j.channel === 'error' || j.channel === 'subscriptionResponse') {
    console.log(j.channel, JSON.stringify(j.data).slice(0, 220));
    return;
  }
  const txs = j?.data?.txs || (Array.isArray(j?.data) ? j.data : []);
  for (const t of txs) {
    n++;
    const kind = t?.action?.type || 'unknown';
    kinds.set(kind, (kinds.get(kind) || 0) + 1);
    if (/send|transfer|deposit|withdraw/i.test(kind)) {
      const amt = Number(t.action.amount ?? t.action.usdc ?? 0);
      if (amt >= 100_000) big.push({ kind, amt, user: t.user, to: t.action.destination, hash: t.hash });
    }
  }
};
setTimeout(() => {
  console.log(`\n${n} txs seen`);
  console.log('kinds:', JSON.stringify(Object.fromEntries([...kinds].sort((a, b) => b[1] - a[1]).slice(0, 14))));
  console.log('large transfers:', big.length);
  for (const b of big.slice(0, 8)) console.log(' ', b.kind, '$' + b.amt.toLocaleString('en-US'), b.user, '->', b.to);
  process.exit(0);
}, Number(process.argv[4] || 25000));
