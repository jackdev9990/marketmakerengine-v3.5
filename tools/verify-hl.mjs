/* verify:hl - how much of Hyperliquid's per-IP weight budget this MACHINE leaves for a browser.
 *
 * The venue meters /info by weight per IP address: 1200 a minute, shared by everything on the
 * address - this server, any other dev server somebody left up, Exocharts, and the owner sitting
 * at app.hyperliquid.xyz trying to place an order. When the machine spends it all, the exchange's
 * own site rate-limits in every browser, on every IP, while the same wallet works on a phone.
 * That is not a ban and it is not a network fault: it is this machine eating its own budget.
 *
 * So this asks the venue rather than asking ourselves. It spends weight-2 calls until one is
 * refused, and what it managed to spend IS the free headroom. A pass means a browser on this
 * machine has room to trade.
 *
 *   node tools/verify-hl.mjs            # measure, and read the server's own ledger if it is up
 *   FLOOR=400 node tools/verify-hl.mjs  # require more headroom than the default
 */
const VENUE = 1200;
const FLOOR = Number(process.env.FLOOR ?? 500);
const PORT = Number(process.env.PORT ?? 8080);

const post = async (body) => {
  const res = await fetch('https://api.hyperliquid.xyz/info', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  await res.body?.cancel().catch(() => {});
  return res.status;
};

let free = 0;
let refused = false;
for (let i = 0; i < 400; i++) {
  const status = await post({ type: 'allMids' });     // weight 2, the cheapest question there is
  if (status === 429) { refused = true; break; }
  if (status !== 200) {
    console.log(`  venue answered ${status} - cannot measure`);
    process.exit(1);
  }
  free += 2;
}

/* The server's own ledger, when one is listening. It is the other half of the picture: the venue
   says what is left, this says how much of the spend is ours and where it went. */
let ledger = null;
try {
  const res = await fetch(`http://127.0.0.1:${PORT}/api/hl/budget`, { signal: AbortSignal.timeout(2000) });
  if (res.ok) ledger = await res.json();
} catch { /* no server here, and the venue's answer stands on its own */ }

console.log('');
console.log(`  Hyperliquid per-IP budget: ${VENUE} weight/min`);
console.log(`  free for a browser right now: ${free}${refused ? '' : '+'} (floor ${FLOOR})`);
if (ledger) {
  console.log(`  this server's ceiling: ${ledger.ceiling}/min, spent last minute: ${ledger.spentLastMin}`);
  const top = Object.entries(ledger.byType ?? {}).slice(0, 5).map(([k, v]) => `${k} ${v}`).join(', ');
  if (top) console.log(`  where ours went: ${top}`);
  if (ledger.turnedAway) console.log(`  background calls turned away: ${ledger.turnedAway}`);
} else {
  console.log(`  (no server on :${PORT} - measured the machine only)`);
}

if (free < FLOOR) {
  console.log('');
  console.log(`  FAIL: only ${free} weight/min left for a browser on this machine.`);
  console.log('  Something here is eating the address\'s budget. Count what is running:');
  console.log('    powershell -c "Get-CimInstance Win32_Process -Filter \\"Name=\'node.exe\'\\" | select ProcessId,CommandLine"');
  console.log('  A leftover dev server is the usual answer; LIQMAP=on in a dev shell is the other.');
  console.log('');
  process.exit(1);
}
console.log('');
console.log('  PASS: a browser on this machine can still talk to Hyperliquid.');
console.log('');
