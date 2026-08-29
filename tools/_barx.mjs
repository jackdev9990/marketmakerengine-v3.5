/* Everything three sources say about ONE minute, side by side.
 *
 *   LCPORT=8085 node tools/_barx.mjs 2026-08-24 15:53 10
 *
 * The day file and _latest.exo OVERLAP - the day file lags a few hours and the latest file
 * carries the newest minutes - so they are read separately and never summed. Summing them double
 * counts every print in the overlap, which is its own way of inventing a delta.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readExoDay } from './exo-read.mjs';

const DAY = process.argv[2] ?? '2026-08-24';
const HHMM = process.argv[3] ?? '15:53';
const TICK = Number(process.argv[4] ?? 10);
const SYMBOL = process.env.SYMBOL || 'BTCUSD';
const VENUE = process.env.OURVEN || 'bybit';
const PORT = process.env.LCPORT || 8080;
const T0 = Date.parse(`${DAY}T${HHMM}:00Z`);
const T1 = T0 + 60_000;

const ladder = (prints) => {
  const m = new Map();
  for (const t of prints) {
    const lvl = Math.floor(t.price / TICK) * TICK;
    const c = m.get(lvl) ?? { bidVol: 0, askVol: 0, n: 0 };
    if (t.side === 'sell') c.bidVol += t.size; else c.askVol += t.size;
    c.n++;
    m.set(lvl, c);
  }
  return m;
};
const show = (name, m) => {
  const rows = [...m.entries()].sort((a, b) => b[0] - a[0]);
  let bid = 0; let ask = 0; let best = null;
  for (const [lvl, c] of rows) {
    bid += c.bidVol; ask += c.askVol;
    const v = c.bidVol + c.askVol;
    if (!best || v > best.v) best = { lvl, v, d: c.askVol - c.bidVol };
  }
  console.log(`\n${name}  levels ${rows.length}  vol ${Math.round(bid + ask)}  delta ${Math.round(ask - bid)}`
    + (best ? `  POC @${best.lvl} vol ${Math.round(best.v)} delta ${best.d > 0 ? '+' : ''}${Math.round(best.d)}` : ''));
  for (const [lvl, c] of rows.slice(0, 12)) {
    console.log(`   @${lvl}  bid ${String(Math.round(c.bidVol)).padStart(9)}  ask ${String(Math.round(c.askVol)).padStart(9)}`
      + `  delta ${String(Math.round(c.askVol - c.bidVol)).padStart(9)}  prints ${c.n}`);
  }
};

/* 1 + 2. Exocharts' own tape, the two files kept apart */
for (const f of [DAY.replace(/-/g, '') + '.exo', '_latest.exo']) {
  const p = join('C:/Exocharts/dao/raw', 'bybit', SYMBOL, f);
  if (!existsSync(p)) { console.log(`\n${f}: absent`); continue; }
  const all = readExoDay(p).trades;
  const win = all.filter((t) => t.ts >= T0 && t.ts < T1);
  const liq = win.filter((t) => t.liq);
  show(`exo ${f}`, ladder(win));
  console.log(`   (${win.length} prints in the minute, ${liq.length} flagged liquidation`
    + `, file covers ${new Date(all[0].ts).toISOString().slice(11, 16)}Z - ${new Date(all[all.length - 1].ts).toISOString().slice(11, 16)}Z)`);
  if (liq.length) show(`exo ${f} EX-LIQUIDATIONS`, ladder(win.filter((t) => !t.liq)));
}

/* 3. our raw journal - the tape as it arrived here */
{
  const p = join('data', 'journal', VENUE, SYMBOL, `${DAY}.csv`);
  if (!existsSync(p)) console.log(`\njournal: absent`);
  else {
    const prints = [];
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      if (!line || line[0] === 't') continue;
      const f = line.split(',');
      const ts = Number(f[0]);
      if (!(ts >= T0 && ts < T1)) continue;
      prints.push({ ts, side: f[1], size: Number(f[2]), price: Number(f[3]) });
    }
    show('our journal', ladder(prints));
    console.log(`   (${prints.length} prints in the minute)`);
  }
}

/* 4. what the server hands the chart */
{
  const q = new URLSearchParams({ symbol: SYMBOL, venue: VENUE, tick: String(TICK), tf: '1', from: DAY, to: DAY });
  const r = await fetch(`http://127.0.0.1:${PORT}/api/bars?${q}`);
  const bars = (await r.json()).bars ?? [];
  const b = bars.find((x) => x.timeStart === T0);
  if (!b) console.log('\nserved: no such bar');
  else {
    const m = new Map();
    for (const c of b.cells) m.set(c.price, { bidVol: c.bidVol, askVol: c.askVol, n: c.trades });
    show('served to the chart', m);
    console.log(`   (bar vol ${Math.round(b.volume)} delta ${Math.round(b.delta)} trades ${b.trades} poc ${b.poc} src ${b.src ?? 'archive'})`);
  }
}
