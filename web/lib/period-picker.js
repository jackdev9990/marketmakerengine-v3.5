/* The period window: how much history, what a bar IS, and how big.
 *
 * Three columns, because that is three separate questions and answering them in one place is what
 * makes the non-time bar types discoverable at all. Look Back decides how far the request reaches;
 * Type decides what closes a bar - time, a price range, a volume, a tick count, a delta; Period is
 * that type's threshold, and it re-labels itself because "15m" and "40 ticks of range" are
 * different kinds of answer.
 *
 * The right-hand panel is everything that changes how bars are BUILT rather than which bars are
 * asked for: the session boundary, the tick override, synthetic volume, the trade filters. They
 * live here rather than in the settings tree because every one of them invalidates the loaded
 * window - which is why the commit is one button that says Apply and Reload, and says it plainly.
 *
 * Several of those switches are shown disabled with the reason on hover. They are aggregation-time
 * decisions and the stored grid is already aggregated, so honouring them means re-running a
 * backfill. Shown rather than omitted: the reference has them, and a missing row reads as a
 * missing feature rather than a known boundary.
 */

import { openWindow, closeWindow } from './window.js';
import { TIMEFRAMES, SESSIONS } from './settings.js';

const WIN_ID = 'period';

/* Look Back is a real request parameter: it decides how many days of archive the load asks for.
 * Auto sizes it from the timeframe so a bar count lands in the useful range, which is the right
 * default; the explicit rungs are for when you know you want a quarter of history and do not want
 * to discover the window one scroll at a time. */
const LOOKBACK = [
  ['Auto', 0], ['1 day', 1], ['7 days', 7], ['10 days', 10], ['14 days', 14], ['21 days', 21],
  ['31 days', 31], ['61 days', 61], ['91 days', 91], ['120 days', 120], ['182 days', 182],
  ['275 days', 275], ['365 days', 365], ['2 years', 730], ['3 years', 1095], ['5 years', 1825],
];

/* Every type the bar builder can close a bar on, each with the sentence that says what closes it.
 * The note matters more than the name: "Delta" and "Tick Imbalance" are indistinguishable from
 * their labels, and one is a running signed total while the other is a ratio. */
const TYPES = [
  { id: 'Time', note: 'Close on the clock. The period is a duration.' },
  { id: 'Range', note: 'Close when price moves X ticks from the open. Catches directional moves.' },
  { id: 'Volume', note: 'Close when traded volume reaches X. Every bar carries the same weight.' },
  { id: 'Tick', note: 'Close after X trades, regardless of their size.' },
  { id: 'Delta', note: 'Close when signed volume reaches X in either direction.' },
  { id: 'Renko', note: 'Close on a fixed price brick; time and volume are ignored entirely.' },
];

/* Preset thresholds per non-time type. 0 is "auto", which asks the server to size from the data -
 * the right default on an instrument you have not tuned by hand. */
const PRESETS = {
  Range: [0, 10, 14, 20, 28, 34, 40, 50, 60, 100],
  Volume: [0, 1e6, 5e6, 10e6, 25e6, 50e6, 100e6],
  Tick: [0, 200, 500, 1000, 2500, 5000, 10000],
  Delta: [0, 5e5, 1e6, 2.5e6, 5e6, 10e6],
  Renko: [0, 10, 20, 50, 100, 200],
};

/* The build-time switches, in the reference's order. Each names a settings path; the window reads
 * the field itself, so a disabled field carries its own reason and cannot fall out of step. */
const OPTIONS = [
  { path: 'data.session', label: 'Session' },
  { path: 'data.chartTimezone', label: 'Chart timezone' },
  { sep: true },
  { path: 'data.filterSmallTrades' },
  { path: 'data.excludeSmallerOrEqual' },
  { path: 'data.filterLargeTrades' },
  { path: 'data.excludeLargerOrEqual' },
  { sep: true },
  { path: 'data.overrideTickSize' },
  { path: 'data.exchangeTick' },
  { path: 'data.contractSize' },
  { sep: true },
  { path: 'data.syntheticVolume' },
  { path: 'data.syntheticMode' },
  { path: 'data.reconstructMarketOrders' },
  { path: 'data.timeCandleOpensWithPrevClose' },
  { path: 'data.enableOiData' },
  { path: 'data.live' },
];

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

/** A list row with the reference's leading check mark, so the current choice is scannable. */
function item(label, on, onPick) {
  const b = el('button', 'pp-item' + (on ? ' on' : ''));
  b.append(el('span', 'pp-tick', on ? '✓' : ''), el('span', 'pp-label', label));
  b.addEventListener('click', onPick);
  return b;
}

function column(title, build) {
  const col = el('div', 'pp-col');
  col.appendChild(el('div', 'pp-head', title));
  const list = el('div', 'pp-list');
  build(list);
  col.appendChild(list);
  return col;
}

/**
 * @param {object} api { get, set, getField, apply, goToDate }
 */
export function openPeriodPicker(api) {
  const paint = () => {
    const type = api.get('chart.barType');
    const root = el('div', 'pp-root');
    const cols = el('div', 'pp-cols');

    /* --- look back --- */
    const back = api.get('data.lookBackDays') || 0;
    cols.appendChild(column('Look Back', (list) => {
      for (const [label, days] of LOOKBACK) {
        list.appendChild(item(label, days === back, () => {
          api.set('data.lookBackDays', days);
          paint();
        }));
      }
    }));

    /* --- type --- */
    const colType = column('Type', (list) => {
      for (const t of TYPES) {
        list.appendChild(item(t.id, t.id === type, () => {
          api.set('chart.barType', t.id);
          paint();   // the period column re-labels itself for the new type
        }));
      }
    });
    /* The note sits under the type list, describing the SELECTED type, exactly where the reference
       puts it. A list of thirteen bar types with no explanation is a list of thirteen guesses. */
    const note = TYPES.find((t) => t.id === type);
    colType.appendChild(el('div', 'pp-note', note ? note.note : ''));
    cols.appendChild(colType);

    /* --- period --- */
    cols.appendChild(column('Period', (list) => {
      if (type === 'Time') {
        const current = api.get('chart.timeframe');
        for (const t of TIMEFRAMES) {
          list.appendChild(item(t.label, t.label === current, () => {
            api.set('chart.timeframe', t.label);
            paint();
          }));
        }
        return;
      }
      const current = api.get('chart.barParam') || 0;
      for (const v of PRESETS[type] || [0]) {
        list.appendChild(item(`${type} ${short(v)}`, v === current, () => {
          api.set('chart.barParam', v);
          paint();
        }));
      }
      // a typed threshold, for the values the presets do not cover
      const add = el('div', 'pp-add');
      const custom = el('input', 'pp-custom');
      custom.type = 'number';
      custom.min = '0';
      custom.placeholder = 'Add...';
      custom.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const v = Number(custom.value);
        if (Number.isFinite(v) && v >= 0) {
          api.set('chart.barParam', v);
          paint();
        }
      });
      add.appendChild(custom);
      list.appendChild(add);
    }));

    /* --- the build-time switches --- */
    const opts = el('div', 'pp-opts');
    for (const o of OPTIONS) {
      if (o.sep) { opts.appendChild(el('div', 'pp-osep')); continue; }
      const f = api.getField(o.path);
      if (!f) continue;
      const row = el('label', 'pp-orow' + (f.disabled ? ' off' : ''));
      if (f.disabled) row.title = typeof f.disabled === 'string' ? f.disabled : 'Not available';
      else if (f.help) row.title = f.help;

      if (f.kind === 'bool') {
        const cb = el('input');
        cb.type = 'checkbox';
        cb.checked = !!f.value;
        cb.disabled = !!f.disabled;
        cb.addEventListener('change', () => api.set(o.path, cb.checked));
        row.append(cb, el('span', 'pp-otext', o.label || f.label));
      } else if (f.kind === 'pick') {
        row.appendChild(el('span', 'pp-otext', o.label || f.label));
        const sel = el('select', 'pp-osel');
        for (const opt of f.options) {
          const n = el('option', null, opt);
          n.value = opt;
          sel.appendChild(n);
        }
        sel.value = f.value;
        sel.disabled = !!f.disabled;
        sel.addEventListener('change', () => api.set(o.path, sel.value));
        row.appendChild(sel);
      } else {
        row.appendChild(el('span', 'pp-otext', o.label || f.label));
        const inp = el('input', 'pp-onum');
        inp.type = 'number';
        if (f.min != null) inp.min = String(f.min);
        if (f.max != null) inp.max = String(f.max);
        if (f.step != null) inp.step = String(f.step);
        inp.value = String(f.value);
        inp.disabled = !!f.disabled;
        inp.addEventListener('change', () => {
          /* Clamped to the field's own range, exactly as the settings dialog clamps it. The same
             setting reached from two windows must not accept two different sets of values - the
             ranges in the settings tree are a contract, and a second editor that ignores them
             makes them decorative. */
          let v = Number(inp.value);
          if (!Number.isFinite(v)) { inp.value = String(f.value); return; }
          if (f.min != null) v = Math.max(f.min, v);
          if (f.max != null) v = Math.min(f.max, v);
          inp.value = String(v);
          api.set(o.path, v);
        });
        row.appendChild(inp);
      }
      opts.appendChild(row);
    }

    /* The instrument's own numbers, stated. Every threshold above is expressed in these units, and
       "Range 40" means nothing until you know a tick is 0.1. */
    opts.appendChild(el('div', 'pp-instr',
      `${api.symbol()} tick: ${api.get('data.exchangeTick')}, contract: ${api.get('data.contractSize')}`));

    const body = el('div', 'pp-body');
    body.append(cols, opts);
    root.appendChild(body);

    const foot = el('div', 'pp-foot');
    const goto = el('button', 'pp-btn', 'Go to date');
    goto.addEventListener('click', () => {
      closeWindow(WIN_ID);
      api.goToDate();
    });
    /* One commit, named for what it does. Every choice in this window invalidates the loaded
       window, so applying them one at a time would mean a reload per click. */
    const apply = el('button', 'pp-btn pp-apply', 'Apply and reload');
    apply.addEventListener('click', () => {
      closeWindow(WIN_ID);
      api.apply();
    });
    foot.append(goto, el('span', 'pp-spacer'), apply);

    openWindow({ id: WIN_ID, title: 'Period', body: root, foot, w: 720, h: 520 });
  };

  paint();
}

export { LOOKBACK, SESSIONS };
