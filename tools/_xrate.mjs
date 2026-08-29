/* Scratch: what request rate does X's public embed endpoint actually tolerate?
 *
 *   node tools/_xrate.mjs [minutesBetween] [rounds]
 *
 * The earlier measurement was taken from an address that had just been punished for asking for
 * twenty-four handles at once, which says what the endpoint does to a burst and nothing about what
 * it tolerates from a polite poller. This asks once every N minutes, rotating the four accounts,
 * and prints the success rate - which is the number the poller's cadence should be set from.
 */
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const HANDLES = ['FirstSquawk', 'unusual_whales', 'Kalshi', 'KobeissiLetter'];
const GAP = Number(process.argv[2] ?? 3) * 60_000;
const ROUNDS = Number(process.argv[3] ?? 10);

let ok = 0;
let refused = 0;
for (let i = 0; i < ROUNDS; i++) {
  const h = HANDLES[i % HANDLES.length];
  const t0 = Date.now();
  let status = 0;
  let posts = 0;
  let newest = '';
  try {
    const r = await fetch(`https://syndication.twitter.com/srv/timeline-profile/screen-name/${h}`, {
      headers: { 'user-agent': UA },
      signal: AbortSignal.timeout(20_000),
    });
    status = r.status;
    const body = await r.text();
    const m = body.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (m) {
      const d = JSON.parse(m[1]);
      const tw = (d?.props?.pageProps?.timeline?.entries ?? []).map((e) => e?.content?.tweet).filter(Boolean);
      posts = tw.length;
      const ts = tw.map((t) => Date.parse(t.created_at)).filter(Number.isFinite);
      if (ts.length) newest = `${((Date.now() - Math.max(...ts)) / 3600000).toFixed(1)}h old`;
    }
  } catch (e) {
    status = -1;
    newest = String(e.message ?? e);
  }
  if (status === 200 && posts) ok++; else refused++;
  console.log(`${new Date().toISOString().slice(11, 19)}  ${h.padEnd(15)} ${String(status).padStart(4)}  posts=${String(posts).padStart(3)}  ${newest}`);
  if (i < ROUNDS - 1) await new Promise((r) => setTimeout(r, Math.max(0, GAP - (Date.now() - t0))));
}
console.log(`\nsustained ${ok}/${ok + refused} at one request every ${GAP / 60000} min`);
