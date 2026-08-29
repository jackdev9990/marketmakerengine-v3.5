/* What does recomputing the marker levels actually cost per family? */
import { periodLevels } from '../web/lib/levels.js';

const BASE = process.env.URL || 'http://localhost:8080';
const get = async (q) => (await fetch(`${BASE}/api/bars?${new URLSearchParams(q)}`)).json();

const today = '2026-08-24';
const from = (days) => new Date(Date.parse(`${today}T00:00:00Z`) - days * 86400000).toISOString().slice(0, 10);

const sets = [
  ['day   (10d @ tick 1)', { symbol: 'BTCUSD', venue: 'bybit', tf: '1440', tick: '1', from: from(10), to: today }, 'day'],
  ['week  (21d @ tick 5)', { symbol: 'BTCUSD', venue: 'bybit', tf: '1440', tick: '5', from: from(21), to: today }, 'week'],
  ['month (60d @ tick 10)', { symbol: 'BTCUSD', venue: 'bybit', tf: '1440', tick: '10', from: from(60), to: today }, 'month'],
];

for (const [label, q, kind] of sets) {
  const r = await get(q);
  const bars = r.bars || [];
  const cells = bars.reduce((a, b) => a + (b.cells ? b.cells.length : 0), 0);
  const opts = { valueAreaPct: 0.68, tickSize: Number(q.tick), kinds: [kind], now: Date.now() };
  periodLevels(bars, opts);                       // warm
  const t0 = performance.now();
  const N = 20;
  for (let i = 0; i < N; i++) periodLevels(bars, opts);
  const ms = (performance.now() - t0) / N;
  console.log(`${label.padEnd(22)} bars ${String(bars.length).padStart(3)}  cells ${String(cells).padStart(7)}  ${ms.toFixed(2)} ms/recompute`);
}
