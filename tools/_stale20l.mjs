/* 20l fix 4: the live-outage pill has nothing to say to a chart that is not live on purpose.
 * During a replay (or any past-date view) the live streams keep flowing - and their freshness
 * is judged against a chart the streams cannot feed, so the pill showed "Reconnecting..."
 * forever. Suppress it there; the transport and the header already name the mode. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const P = dir + '../web/app.js';
let t = readFileSync(P, 'utf8').replace(/\r\n/g, '\n');
const A = `  const stale = staleFeeds();
  if (!stale.length) {`;
const n = t.split(A).length - 1;
if (n !== 1) throw new Error(`anchor x${n}`);
t = t.replace(A, `  const stale = staleFeeds();
  /* 20l: replay and past dates are not live by choice. The streams keep running for the moment
     the chart returns to now, and their freshness ladder would sit on "Reconnecting..." the
     whole run - a warning about a mode that cannot be live. The transport names the mode; the
     pill stands down with it. */
  if (Replay.isOn() || S.date !== todayUtc()) {
    S.staleAt = 0;
    if (S.staleTimer) { clearTimeout(S.staleTimer); S.staleTimer = 0; }
  } else if (!stale.length) {`);

writeFileSync(P, t);
console.log('stale-pill guard applied');
