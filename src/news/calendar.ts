/* THE ECONOMIC CALENDAR AS A WIRE.
 *
 * The owner asked for "econ data" by name, and the honest form of it is the schedule: what prints,
 * when, and what the street expects. This reads ForexFactory's own weekly JSON (nfs.faireconomy.media,
 * no key, no quota, verified live 2026-09-23: 80 events, impact and forecast on each) and speaks when
 * a high-impact number is coming or just out. It never invents the RESULT: the feed carries no actual
 * field (measured: 39 released events, zero actuals), so the release row says "out now" with the
 * consensus, and the wires print the number seconds later anyway.
 *
 * Two rows per event, at most, and each said once:
 *
 *   preview   inside the last 45 minutes before the print, so a reader can position;
 *   release   at the event minute itself.
 *
 * Filtered to the currencies this desk trades (USD EUR GBP JPY CNY AUD CAD CHF) and to High impact -
 * a medium-impact speech is texture, and texture is what the owner called noise.
 *
 * SAID ONCE, ACROSS RESTARTS: the keys are persisted beside the odds lane's (data/news/cal-said.json).
 * Without the file, every restart would re-announce the week. And a release row is only emitted inside
 * a ninety-minute freshness window, so a boot on Thursday does not replay Tuesday's CPI as though it
 * were live - the same catch-up rule the squawk lane keeps.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { RawItem } from './parse.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const FEED = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
const HOME = 'https://www.forexfactory.com/calendar';

const COUNTRIES = new Set(['USD', 'EUR', 'GBP', 'JPY', 'CNY', 'AUD', 'CAD', 'CHF']);
const PRE_WINDOW_MS = 45 * 60_000;
const PRE_MIN_LEFT_MS = 2 * 60_000;
const RELEASE_FRESH_MS = 90 * 60_000;

interface FfEvent {
  title?: string;
  country?: string;
  date?: string;
  impact?: string;
  forecast?: string;
  previous?: string;
}

const SAID_FILE = join('data', 'news', 'cal-said.json');
const said = new Map<string, number>(loadSaid());

function loadSaid(): [string, number][] {
  try {
    const j = JSON.parse(readFileSync(SAID_FILE, 'utf8')) as Record<string, number>;
    return Object.entries(j);
  } catch {
    return [];
  }
}

function saveSaid(): void {
  if (!existsSync(dirname(SAID_FILE))) mkdirSync(dirname(SAID_FILE), { recursive: true });
  writeFileSync(SAID_FILE, `${JSON.stringify(Object.fromEntries(said))}\n`);
}

/** An empty cell is not a zero and not a number - it is "the calendar carries nothing here". */
const cell = (v: string | undefined): string => (v && v.trim() ? v.trim() : '');

export async function fetchEconCalendar(): Promise<RawItem[]> {
  const res = await fetch(FEED, {
    headers: { 'user-agent': UA, accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const list = await res.json() as FfEvent[];
  if (!Array.isArray(list) || !list.length) throw new Error('no calendar events');

  const now = Date.now();
  const out: RawItem[] = [];
  const fresh: [string, number][] = [];

  for (const e of list) {
    if (!e.title || !e.date || e.impact !== 'High') continue;
    const cc = e.country ?? '';
    if (!COUNTRIES.has(cc)) continue;
    const when = Date.parse(e.date);
    if (!Number.isFinite(when)) continue;

    const key = (phase: string) => `cal:${cc}:${e.title}:${e.date}:${phase}`;
    const cons = cell(e.forecast);
    const prior = cell(e.previous);
    const exp = `${cons ? ` - consensus ${cons}` : ''}${prior ? `, prior ${prior}` : ''}`;
    /* The clock the calendar itself speaks in: the feed's dates carry the US/Eastern offset. An
       ABSOLUTE time, not "in N minutes" - a poll every few minutes cannot keep a relative count
       honest, but a printed hour never goes stale. */
    const et = new Date(when).toLocaleTimeString('en-US', {
      hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/New_York',
    });

    /* The preview: inside the window, not already said, and still ahead of the print. */
    if (when - now <= PRE_WINDOW_MS && when - now >= PRE_MIN_LEFT_MS && !said.has(key('pre'))) {
      out.push({
        guid: key('pre'),
        ts: now,
        title: `${cc} ${e.title} at ${et} ET${exp}`,
        url: HOME,
      });
      fresh.push([key('pre'), now]);
    }

    /* The release: at the print minute, fresh only, so a restart never replays the week. */
    if (when < now && now - when <= RELEASE_FRESH_MS && !said.has(key('rel'))) {
      out.push({
        guid: key('rel'),
        ts: when,
        title: `${cc} ${e.title} out now${cons ? ` - forecast ${cons}` : ''}${prior ? `, prior ${prior}` : ''}`,
        url: HOME,
      });
      fresh.push([key('rel'), now]);
    }
  }

  /* Decide first, record last - the odds.ts lesson, learned twice there. */
  for (const [k, t] of fresh) said.set(k, t);
  if (fresh.length) saveSaid();
  return out;
}

/** For the gate: how many calendar rows this build has already said. */
export const calendarTracked = (): number => said.size;
