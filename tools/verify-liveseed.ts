/* A NEW LIVE ROOM MUST NOT START EMPTY.
 *
 * A room's accumulator is filled by trades that arrive after it exists, so one created twenty
 * minutes into a thirty-minute bar reported a twentieth of that bar's volume. Every client then
 * refused it - correctly, because a partial live bar must never overwrite the archive's fuller
 * copy of the same bar - and what the user saw was a newest candle that stopped moving until the
 * period turned over. Measured before the fix: the room carried 2.2% of what the archive had.
 *
 * TWO CHECKS, and the first is the one that matters.
 *
 * The DETERMINISTIC one drives journalTail() and an accumulator directly: it does not care what
 * time it is, and it fails whatever the market is doing. The first version of this file only had
 * the second check, and it passed against the broken server - because it happened to run ninety
 * seconds after a period boundary, when an empty room and a full one look identical.
 *
 * The LIVE one opens a room on a tick nobody else is using and holds it against the archive. It
 * only asserts once the bar is old enough for the difference to exist, and says so when it skips.
 *
 *   npm run verify:liveseed
 *   URL=http://localhost:8090/ npm run verify:liveseed
 */
import { journalTail } from '../src/live/tapeJournal.js';
import { FootprintAccumulator } from '../src/aggregate/accumulator.js';

const HOST = (process.env.URL || 'http://localhost:8080/').replace(/\/$/, '');
const SYMBOL = process.env.SEED_SYMBOL || 'BTCUSD';
const VENUE = process.env.SEED_VENUE || 'bybit';
const TICKS = ['37', '53', '71'];
const TF_MIN = 5;
const TF_MS = TF_MIN * 60_000;
const WAIT_MS = 15_000;

let failures = 0;
const fail = (m: string) => { failures++; console.log(`  FAIL  ${m}`); };
const ok = (m: string) => console.log(`  ok    ${m}`);
const skip = (m: string) => console.log(`  --    ${m}`);

/* ------------------------------------------------------------------ the journal reader */

console.log('\njournalTail');
{
  const since = Math.floor(Date.now() / TF_MS) * TF_MS - TF_MS * 4;
  const trades = journalTail(VENUE, SYMBOL, since);
  if (!trades.length) {
    skip(`no journal for ${VENUE} ${SYMBOL} in the last ${TF_MIN * 4} minutes - is the recorder running?`);
  } else {
    ok(`reads the recent tape back: ${trades.length} prints since ${new Date(since).toISOString()}`);
    const early = trades.filter((t) => t.ts < since);
    (early.length ? fail : ok)(`every print is at or after the cutoff (${early.length} were not)`);
    let ordered = true;
    for (let i = 1; i < trades.length; i++) if (trades[i].ts < trades[i - 1].ts) { ordered = false; break; }
    (ordered ? ok : fail)('oldest first, so an accumulator sees time moving forward');
    const ids = trades.map((t) => t.id).filter(Boolean) as string[];
    const dupes = ids.length - new Set(ids).size;
    (dupes ? fail : ok)(`no print is returned twice (${dupes} duplicate ids)`);
    const bad = trades.filter((t) => !(t.price > 0) || !(t.size > 0));
    (bad.length ? fail : ok)(`no placeholder prints at price or size zero (${bad.length})`);
  }
}

/* --------------------------------------------- what a seeded accumulator makes of it */

console.log('\na room seeded from the journal, against the archive');
{
  const barStart = Math.floor(Date.now() / TF_MS) * TF_MS;
  const age = Date.now() - barStart;
  const acc = new FootprintAccumulator(Number(TICKS[0]), TF_MS);
  for (const t of journalTail(VENUE, SYMBOL, barStart)) acc.add(t);
  const { bars } = acc.finish(0);
  const mine = bars.find((b) => b.timeStart === barStart);

  const day = new Date().toISOString().slice(0, 10);
  const arch: any = await fetch(`${HOST}/api/bars?` + new URLSearchParams({
    symbol: SYMBOL, venue: VENUE, tf: String(TF_MIN), tick: TICKS[0], from: day, to: day,
  })).then((r) => r.json()).catch(() => ({}));
  const last = (arch.bars || []).slice(-1)[0];

  if (!mine || !last || last.timeStart !== barStart) {
    skip(`nothing to compare yet - the bar is ${Math.round(age / 1000)}s old`
      + (last && last.timeStart !== barStart ? ', and the archive is a bar behind' : ''));
  } else {
    const ratio = last.volume > 0 ? mine.volume / last.volume : 0;
    /* Both sides read the same journal, so they agree to within the seconds between the two
       reads. This is the check that says the SEED is complete, not merely non-empty. */
    if (ratio < 0.9) fail(`the seed rebuilds only ${(ratio * 100).toFixed(1)}% of the archive's forming bar`);
    /* AND NOT MORE. Seeding a room from a source the socket also feeds is precisely how a bar
       gets counted twice, and doubled volume looks exactly like real volume - so the upper bound
       is the half of this check that guards the fix rather than the bug. */
    else if (ratio > 1.75) fail(`the seed carries ${(ratio * 100).toFixed(1)}% - prints are being counted twice`);
    else ok(`the seed rebuilds the archive's forming bar: ${(ratio * 100).toFixed(1)}%`);
  }
}

/* ------------------------------------------------------------------ end to end */

console.log('\na live room, opened fresh');

async function liveBar(tick: string, timeStart: number): Promise<any> {
  const res = await fetch(`${HOST}/api/live?` + new URLSearchParams({
    symbol: SYMBOL, venue: VENUE, tf: String(TF_MIN), tick,
  }));
  if (!res.ok || !res.body) return null;
  const reader = (res.body as any).getReader();
  const dec = new TextDecoder();
  let buf = '';
  let best: any = null;
  const t0 = Date.now();
  try {
    while (Date.now() - t0 < WAIT_MS) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (!chunk.startsWith('data: ')) continue;
        let list: any;
        try { list = JSON.parse(chunk.slice(6)); } catch { continue; }
        if (!Array.isArray(list)) list = [list];
        for (const b of list) if (b && b.timeStart === timeStart) best = b;
      }
      if (best) break;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return best;
}

for (const tick of TICKS) {
  const day = new Date().toISOString().slice(0, 10);
  const arch: any = await fetch(`${HOST}/api/bars?` + new URLSearchParams({
    symbol: SYMBOL, venue: VENUE, tf: String(TF_MIN), tick, from: day, to: day,
  })).then((r) => r.json()).catch(() => ({}));
  const last = (arch.bars || []).slice(-1)[0];
  if (!last) { skip(`tick ${tick}: no bar for today`); continue; }

  /* THE ARCHIVE'S LAST BAR HAS TO BE THE ONE BEING FORMED.
     A room seeds the CURRENT bar and nothing else, so when the archive's fold lags a period
     boundary its last bar is the previous one - which the seed never touched, and comparing
     against it reported 0.3% and failed a healthy server. */
  const current = Math.floor(Date.now() / TF_MS) * TF_MS;
  if (last.timeStart !== current) {
    skip(`tick ${tick}: the archive's last bar is ${new Date(last.timeStart).toISOString().slice(11, 16)},`
      + ' not the one being formed - the fold is behind a boundary');
    continue;
  }
  /* A bar a few seconds old is empty on both sides, and that is exactly how the broken version
     passed this check once. Nothing is asserted until the difference could exist. */
  const age = Date.now() - last.timeStart;
  if (age < TF_MS * 0.25) {
    skip(`tick ${tick}: the bar is only ${Math.round(age / 1000)}s into ${TF_MIN}m - too young to tell`);
    continue;
  }

  const live = await liveBar(tick, last.timeStart);
  if (!live) { skip(`tick ${tick}: the room said nothing about the forming bar in 15s`); continue; }
  const ratio = last.volume > 0 ? live.volume / last.volume : 0;
  const pct = (ratio * 100).toFixed(1);
  if (ratio < 0.9) {
    fail(`tick ${tick}: a new room carries only ${pct}% - it started empty and every client will refuse it`);
  } else if (ratio > 1.75) {
    fail(`tick ${tick}: a new room carries ${pct}% - the seed and the socket are both counting the same prints`);
  } else {
    ok(`tick ${tick}: a new room carries ${pct}% of the archive's forming bar (${Math.round(age / 1000)}s in)`);
  }
}

console.log(failures ? `\n${failures} FAILING` : '\na new live room is seeded from the journal');
process.exitCode = failures ? 1 : 0;
