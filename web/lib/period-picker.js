/* The period picker: bar TYPE and PERIOD in one window, as the reference lays it out.
 *
 * A timeframe list answers half the question. The other half is what a bar even is - time, range,
 * volume, tick, delta, renko - and burying that in the settings tree meant the non-time types were
 * effectively invisible. Here they are two columns of one decision: pick a type, then pick its
 * period; the period column re-labels itself because "15m" and "$50 of range" are different kinds
 * of answer.
 */

import { openWindow, closeWindow } from './window.js';
import { TIMEFRAMES } from './settings.js';

const WIN_ID = 'period';

const TYPES = ['Time', 'Range', 'Volume', 'Tick', 'Delta', 'Renko'];

/* Preset thresholds per non-time type. 0 is "auto", which asks the server to size from the data -
 * the right default on an instrument you have not tuned by hand. */
const PRESETS = {
  Range: [0, 10, 20, 50, 100, 200],
  Volume: [0, 1e6, 5e6, 10e6, 25e6, 50e6],
  Tick: [0, 200, 500, 1000, 2500, 5000],
  Delta: [0, 5e5, 1e6, 2.5e6, 5e6],
  Renko: [0, 10, 20, 50, 100],
};

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const short = (n) => {
  if (n === 0) return 'Auto';
  if (n >= 1e6) return (n / 1e6).toFixed(n % 1e6 ? 1 : 0) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(0) + 'k';
  return String(n);
};

/**
 * @param {object} api { get, set, apply } - reads and writes chart.barType / barParam / timeframe
 */
export function openPeriodPicker(api) {
  const paint = () => {
    const type = api.get('chart.barType');
    const root = el('div', 'pp-root');

    /* --- type column --- */
    const colType = el('div', 'pp-col');
    colType.appendChild(el('div', 'pp-head', 'TYPE'));
    for (const t of TYPES) {
      const b = el('button', 'pp-item' + (t === type ? ' on' : ''), t);
      b.addEventListener('click', () => {
        api.set('chart.barType', t);
        paint(); // the period column re-labels itself for the new type
      });
      colType.appendChild(b);
    }

    /* --- period column --- */
    const colPeriod = el('div', 'pp-col');
    if (type === 'Time') {
      colPeriod.appendChild(el('div', 'pp-head', 'PERIOD'));
      const current = api.get('chart.timeframe');
      for (const t of TIMEFRAMES) {
        const b = el('button', 'pp-item' + (t.label === current ? ' on' : ''), t.label);
        b.addEventListener('click', () => {
          api.set('chart.timeframe', t.label);
          closeWindow(WIN_ID);
          api.apply();
        });
        colPeriod.appendChild(b);
      }
    } else {
      colPeriod.appendChild(el('div', 'pp-head', 'THRESHOLD'));
      const current = api.get('chart.barParam') || 0;
      for (const v of PRESETS[type] || [0]) {
        const b = el('button', 'pp-item' + (v === current ? ' on' : ''), short(v));
        b.addEventListener('click', () => {
          api.set('chart.barParam', v);
          closeWindow(WIN_ID);
          api.apply();
        });
        colPeriod.appendChild(b);
      }
      // a typed threshold, for the values the presets do not cover
      const custom = el('input', 'search pp-custom');
      custom.type = 'number';
      custom.placeholder = 'custom…';
      custom.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const v = Number(custom.value);
        if (Number.isFinite(v) && v >= 0) {
          api.set('chart.barParam', v);
          closeWindow(WIN_ID);
          api.apply();
        }
      });
      colPeriod.appendChild(custom);
      colPeriod.appendChild(el('div', 'pp-note',
        'Non-time bars merge 1m data, so each bar is AT LEAST the threshold. '
        + 'Auto sizes it from the loaded data.'));
    }

    const split = el('div', 'pp-split');
    split.append(colType, colPeriod);
    root.appendChild(split);

    openWindow({ id: WIN_ID, title: 'Period', body: root, w: 360, h: 380 });
  };

  paint();
}
