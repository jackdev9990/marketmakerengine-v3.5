/* The prediction-market source's own gate.
 *
 *   npx tsx tools/verify-odds.mjs             (npm run verify:odds, and part of npm run check)
 *   npx tsx tools/verify-odds.mjs --live      probes every watched series against the exchange
 *
 * This source shipped and then filed NOTHING for days, while reporting itself healthy on every
 * poll - ok, no error, zero rows. Nobody could tell from the outside whether the exchange was
 * calm or the code was broken, and it was the code. Two separate causes, and this gate exists
 * because neither of them raised anything:
 *
 * 1. THE SLICE. Kalshi lists 13,000 series and 6,000 open events, and its events endpoint ignores
 *    every filter it is offered - category, close date, ordering - so one unordered page of 200
 *    returns the dormant long tail. Of 253 candidates that passed every editorial rule that day,
 *    the best-traded was twenty-six contracts of "US real GDP growth in 2036". No threshold can
 *    rescue a slice like that. The fix is to address the exchange by series name, which DOES
 *    filter, and the list of names is now a curated thing that can rot: `--live` is what catches
 *    a series Kalshi has retired, because that failure is silent too.
 *
 * 2. THE UNIT. Volume comes back as a contract COUNT, and a contract is worth what it last traded
 *    at. The highest counts on the exchange were 2028 nominee markets quoted at a tenth of a cent
 *    - half a million contracts of "Andrew Yang" is about two thousand dollars of conviction.
 *    Gating on the count promotes penny markets over the Fed.
 *
 * The behavioural half below drives the editorial rule directly. Every case in it is something
 * that was actually wrong in a version that ran: a ladder of fifty oil strikes filling the feed
 * with five ways of saying oil fell, rows silently marked as seen at a price nobody was told, and
 * a sentence quoting the venue's daily change instead of the move that published it.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const live = process.argv.includes('--live');
const fail = [];
const bad = (msg) => fail.push(msg);

/* The module reads and writes its baseline relative to the working directory, so the gate moves
   house before importing it. Without this, running the gate would rewrite the baseline of whatever
   install it was run from and silence real markets on the next poll. */
process.chdir(mkdtempSync(join(tmpdir(), 'odds-gate-')));
const { KALSHI_SERIES, toItems, oddsTitle } = await import('../src/news/odds.ts');

/* --------------------------------------------------------------- 1. the watch list's shape */
if (!Array.isArray(KALSHI_SERIES) || KALSHI_SERIES.length < 8) {
  bad(`KALSHI_SERIES has ${KALSHI_SERIES?.length ?? 0} entries - a list this short is a truncation, not a curation`);
}
const seen = new Set();
for (const t of KALSHI_SERIES) {
  if (typeof t !== 'string' || !/^[A-Z0-9]{3,32}$/.test(t)) bad(`series ticker is not a ticker: ${JSON.stringify(t)}`);
  if (seen.has(t)) bad(`series listed twice: ${t} - it would be fetched twice every poll`);
  seen.add(t);
}

/* --------------------------------------------------------------- 2. the editorial rule
 * A ladder: one question, five strikes, all of them moved hard. A reader wants to be told once. */
const ladder = (n, prob, prev) => ({
  key: `k:wti${n}`, group: 'WTI-AUG25', question: `Oil above $${80 + n}`,
  prob, dayPrev: prev, url: 'https://kalshi.com/markets/KXWTI', volume: 5_000,
});
const oil = [ladder(1, 0.27, 0.59), ladder(2, 0.20, 0.50), ladder(3, 0.38, 0.66), ladder(4, 0.09, 0.36)];
const rows = toItems(oil);
if (rows.length !== 1) bad(`a ladder of ${oil.length} strikes on one question filed ${rows.length} rows - a reader is told once`);

/* And the rest of that ladder must be SILENCED, not merely skipped: left unrecorded, each leg
   publishes the same story on the next poll and one move is spread across half an hour. */
const again = toItems(oil);
if (again.length !== 0) bad(`the same unchanged ladder filed ${again.length} more rows on the next poll`);

/* --------------------------------------------------------------- 3. the cap does not swallow
 * More distinct questions move than a single poll may publish. The overflow has to survive to the
 * next poll rather than being marked as seen at a price nobody was ever shown. */
const many = Array.from({ length: 9 }, (_, i) => ({
  key: `k:q${i}`, group: `Q${i}`, question: `Question ${i}`,
  prob: 0.5, dayPrev: 0.5 - (0.05 + i * 0.01), url: 'u', volume: 5_000,
}));
const first = toItems(many);
if (first.length < 1) bad('nine moving questions filed nothing');
/* The biggest mover leads: question 8 travelled 13 points, question 0 travelled 5. */
if (first[0] && !first[0].title.startsWith('Question 8')) {
  bad(`the cap kept "${first[0].title}" first - the biggest mover should lead`);
}
/* Poll until it goes quiet. Every one of the nine has to arrive eventually - the cap delays, it
   does not discard - and the run has to actually END, or rows are being republished forever. */
const drained = new Set(first.map((r) => r.title));
let polls = 1;
for (; polls < 12; polls++) {
  const more = toItems(many);
  if (!more.length) break;
  if (more.length > 3) bad(`a poll filed ${more.length} rows with the cap at three`);
  for (const r of more) {
    if (drained.has(r.title)) bad(`"${r.title}" was published twice`);
    drained.add(r.title);
  }
}
if (drained.size !== many.length) {
  bad(`${many.length} moving questions produced ${drained.size} rows across ${polls} polls - the cap is swallowing them`);
}
if (polls >= 12) bad('the odds source never went quiet - it is republishing unchanged markets');

/* --------------------------------------------------------------- 4. the sentence is the reason
 * A row published because it moved against what this feed last SAID must quote that move, not the
 * venue's daily change. "up 1 point" out of a rule that only fires at four is how this read before. */
const drift = [{ key: 'k:d', group: 'D', question: 'Drifter', prob: 0.50, dayPrev: 0.50, url: 'u', volume: 5_000 }];
toItems(drift);                                    // first sight: records 50%, says nothing
drift[0].prob = 0.62;                              // twelve points against what we said
drift[0].dayPrev = 0.61;                           // but one point against the venue's own open
const said = toItems(drift);
if (said.length !== 1) bad('a market that moved twelve points against our own baseline filed nothing');
else if (!/up 12 points/.test(said[0].title)) bad(`the sentence quoted the wrong change: "${said[0].title}"`);

/* --------------------------------------------------------------- 5. an introduction has no move
 * A big market this install has never mentioned is worth one sentence at whatever price it sits
 * at - and that sentence must not invent a change it did not make. */
/* `introVol` is the bar its venue introduces at, and the fetcher stamps it on every candidate it
   builds - the two exchanges do not agree on what a big market is. These fixtures carry Kalshi's. */
const INTRO_BAR = 1_000;
const fresh = [{ key: 'k:i', group: 'I', question: 'Will the Clarity Act become law', prob: 0.67, dayPrev: null, url: 'u', volume: 9_000, introVol: INTRO_BAR }];
const intro = toItems(fresh);
if (intro.length !== 1) bad('a well-traded market was never introduced');
else if (/point/.test(intro[0].title)) bad(`an introduction claimed a move: "${intro[0].title}"`);
/* A market too small to matter is not introduced at all. */
const dust = [{ key: 'k:s', group: 'S', question: 'Something nobody trades', prob: 0.5, dayPrev: null, url: 'u', volume: 12, introVol: INTRO_BAR }];
if (toItems(dust).length !== 0) bad('a market with twelve dollars in it was introduced');

/* --------------------------------------------------------------- 6. the sentence itself */
if (oddsTitle('Q', 0.7, 0.6) !== 'Q: 70%, up 10 points') bad(`oddsTitle: ${oddsTitle('Q', 0.7, 0.6)}`);
if (oddsTitle('Q', 0.7, null) !== 'Q: 70%') bad(`oddsTitle with no baseline: ${oddsTitle('Q', 0.7, null)}`);
if (oddsTitle('Q', 0.69, 0.7) !== 'Q: 69%, down 1 point') bad(`oddsTitle singular: ${oddsTitle('Q', 0.69, 0.7)}`);

/* --------------------------------------------------------------- 7. --live: does the list still resolve?
 * A curated list of tickers decays without saying so. This is the only check that notices. */
if (live) {
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  let totalUsd = 0;
  for (const t of KALSHI_SERIES) {
    let note = '';
    try {
      const r = await fetch(
        `https://api.elections.kalshi.com/trade-api/v2/events?series_ticker=${encodeURIComponent(t)}&status=open&with_nested_markets=true&limit=20`,
        { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(20_000) },
      );
      if (!r.ok) { bad(`${t}: HTTP ${r.status}`); continue; }
      const events = (await r.json()).events ?? [];
      if (!events.length) { bad(`${t}: no open events - retired, or renamed`); continue; }
      let usd = 0;
      for (const e of events) for (const m of e.markets ?? []) usd += num(m.volume_24h_fp) * num(m.last_price_dollars);
      totalUsd += usd;
      /* Not a failure. A series can have a quiet day, and a quiet exchange is information. It is
         a series that is quiet for WEEKS that has stopped earning its request. */
      note = usd < 100 ? '   (quiet - check it is still the right market)' : '';
      console.log(`   ${t.padEnd(18)} ${String(events.length).padStart(2)} events  $${Math.round(usd).toLocaleString('en-US').padStart(9)}${note}`);
    } catch (e) {
      bad(`${t}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  console.log(`   ${''.padEnd(18)} total 24h dollars traded: $${Math.round(totalUsd).toLocaleString('en-US')}`);
}

if (fail.length) {
  console.error(`verify:odds FAILED (${fail.length})`);
  for (const f of fail) console.error(`   - ${f}`);
  process.exit(1);
}
console.log(`verify:odds ok - ${KALSHI_SERIES.length} series watched, editorial rule holds${live ? ', every series resolves' : ''}`);
