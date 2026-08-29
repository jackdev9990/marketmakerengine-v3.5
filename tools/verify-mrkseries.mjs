/* The marker series is cached for the day. Prove the ONE case that re-asks - a period being
 * withheld for want of tape - refreshes without ever blanking what is on screen. */
import { markerSeries, clearMarkerSeries } from '../web/lib/marker-source.js';
let fetches = 0;
globalThis.fetch = async () => {
  fetches++;
  return { json: async () => ({ bars: [{ timeStart: 1, timeEnd: 2, cells: [], high: 1, low: 1 }], tick: 1 }) };
};
const spec = { venue: 'bybit', symbol: 'BTCUSD', tick: 1, date: Date.parse('2026-08-24T00:00:00Z') };
const fam = { kind: 'day', days: 10, tickKey: 'daily' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
clearMarkerSeries();

let bad = 0;
const check = (ok, what, detail) => { if (!ok) bad++; console.log(`${ok ? '  ok  ' : ' FAIL '}${what}${detail ? `  ${detail}` : ''}`); };

check(markerSeries(spec, fam, () => {}) === null, 'the first ask has nothing to show yet');
await wait(40);
check((markerSeries(spec, fam, () => {}) || []).length === 1, 'the answer lands and is served', `fetches ${fetches}`);
check(fetches === 1, 'asking again without an age does NOT go to the network', `fetches ${fetches}`);
await wait(60);
const served = markerSeries(spec, fam, () => {}, 50);
check((served || []).length === 1, 'a stale ask keeps serving the old answer', `${(served || []).length} bar(s)`);
check(fetches === 2, 'and asks again once', `fetches ${fetches}`);
markerSeries(spec, fam, () => {}, 50);
check(fetches === 2, 'a second stale ask while that is in flight does not pile up', `fetches ${fetches}`);
await wait(40);
check(fetches === 2, 'and settles', `fetches ${fetches}`);
console.log(bad ? `\n${bad} failing` : '\nthe series refreshes without ever blanking');
process.exitCode = bad ? 1 : 0;
