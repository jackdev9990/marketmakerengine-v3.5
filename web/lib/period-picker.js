/* The Select Period window, laid out as the reference lays it out.
 *
 * Three list columns - Look Back, Type, Period - and an options panel to their right. Look Back
 * decides how far the request reaches; Type decides what closes a bar; Period is that type's
 * threshold and re-labels itself, because "15 m" and "40 ticks of range" are different kinds of
 * answer. Every row carries a leading check mark, the chosen one lit, so the current state reads
 * at a glance without a filled bar.
 *
 * The Type column lists every type the reference lists, in its order, and every one of them now
 * closes a bar. Three groups: the UNIT rows (Milliseconds through Month) are views over the same
 * timeframe setting, which is why picking one switches the Period column rather than the chart;
 * the sub-minute units and any row height finer than the stored grid are folded from the raw-trade
 * journal, so they reach as far back as the recording rather than as far back as the archive; the
 * rest are non-time types built by merging base bars, each carrying a note that says exactly what
 * closes it and what the merge costs in precision.
 *
 * The options panel is everything that changes how bars are BUILT rather than which bars are asked
 * for - session, time zone, the trade filters, tick override, synthetic volume, the build-time
 * switches. They live here because every one of them invalidates the loaded window, which is why
 * the commit is one button that says Apply & Reload and says it plainly. Several are disabled for
 * the same reason as the types: they are aggregation-time decisions against an already-aggregated
 * grid, and honouring them means a backfill.
 *
 * Custom rungs: "+ Add..." in Look Back and Period takes a number and keeps it, in localStorage,
 * under the unit it was added to; the bin beside Add removes the selected custom rung again.
 */

import { openWindow, closeWindow } from './window.js';
import { TIMEFRAMES, SESSIONS } from './settings.js';
import { lucide } from './icons.js';
import { makePick } from './menu.js';

const WIN_ID = 'period';
const CUSTOM_KEY = 'orderflow.period.custom.v1';

/* ---------------------------------------------------------------- look back */

/* The reference's rungs, verbatim and in ITS order (830 days sits between 365 days and 2 years
   on its screen, out of numeric order, and matching the screen wins). Auto is ours: zero sizes
   the window from the timeframe, it is the default, and a default with no visible row would make
   the column read as "nothing chosen". */
const LOOKBACK = [
  ['Auto', 0],
  ['1 day', 1], ['7 days', 7], ['10 days', 10], ['14 days', 14], ['21 day', 21], ['31 day', 31],
  ['61 day', 61], ['91 day', 91], ['100 days', 100], ['120 days', 120], ['182 days', 182],
  ['275 days', 275], ['300 days', 300], ['365 days', 365], ['830 days', 830],
  ['2 years', 730], ['3 years', 1095], ['4 years', 1460], ['5 years', 1825],
];

/* --------------------------------------------------------------------- types */

/* Every row of the reference's Type column, in its order. `unit` rows are views over Time bars;
   `bar` rows are the non-time types the builder implements; `off` rows say why they are not. */
const TYPES = [
  { id: 'Milliseconds', unit: 'ms', periods: [100, 250, 500],
    note: 'Folded from the raw-trade journal, which stamps every print to the millisecond. Reaches back as far as the recording, not the archive.' },
  { id: 'Seconds', unit: 's', periods: [1, 5, 15, 30],
    note: 'Folded from the raw-trade journal, so seconds reach only as far back as the recording - the archive grids start at 1m.' },
  { id: 'Minutes', unit: 'm', periods: [1, 2, 3, 5, 7, 10, 15, 30, 45, 60, 90] },
  { id: 'Hours', unit: 'h', periods: [1, 2, 3, 4, 6, 8, 12] },
  { id: 'Session', unit: 'sess', periods: [1],
    note: 'One bar per trading session, cut on the session boundary set in Data - not on UTC midnight.' },
  { id: 'Day', unit: 'd', periods: [1] },
  { id: 'Week', unit: 'w', periods: [1] },
  { id: 'Month', unit: 'M', periods: [1],
    note: 'Calendar months, cut on the first of the month - not 30-day buckets, which drift.' },
  { id: 'Point & Figure', bar: 'PF', presets: [10, 20, 50, 100, 200],
    note: 'One bar per column: price adds boxes of the threshold and the column ends when it gives back three of them. Time is ignored - only committed movement is drawn.' },
  { id: 'Trend-Reverse', bar: 'TrendReverse', presets: [10, 20, 50, 100, 200],
    note: 'A bar runs while price makes progress and closes the moment it gives back the threshold from the best level it reached.' },
  { id: 'Renko', bar: 'Renko', presets: [10, 20, 50, 100, 200], note: 'Close on a fixed price brick; time and volume are ignored entirely.' },
  { id: 'Delta', bar: 'Delta', presets: [5e5, 1e6, 2.5e6, 5e6, 10e6], note: 'Close when signed volume reaches the threshold in either direction.' },
  { id: 'Tick Imbalance', bar: 'TickImbalance', presets: [100, 250, 500, 1000, 2500],
    note: 'Closes when buy prints outnumber sell prints, or the reverse, by the threshold. The count is split by the side split of the volume - an estimate, not a per-print tally.' },
  { id: 'Shannon Entropy', bar: 'Entropy', presets: [4, 6, 8, 12, 16],
    note: 'Closes on accumulated bits of information in the up/down path. A trending market prints long bars, a chopping one prints short bars.' },
  { id: 'Volume', bar: 'Volume', presets: [1e6, 5e6, 10e6, 25e6, 50e6, 100e6], note: 'Close when traded volume reaches the threshold. Every bar carries the same weight.' },
  { id: 'Range', bar: 'Range', presets: [10, 14, 20, 28, 34, 40, 50, 60, 100], note: 'Close when price moves the threshold in ticks from the open.' },
  { id: 'RangeY', bar: 'RangeY', presets: [10, 14, 20, 28, 34, 40, 50, 60, 100],
    note: 'Range measured on the candle body, so a spike that comes straight back does not end the bar. Wicks are ignored.' },
  { id: 'Ticks', bar: 'Tick', presets: [200, 500, 1000, 2500, 5000, 10000], note: 'Close after the threshold number of trades, regardless of their size.' },
];

const MINUTES = { ms: 1 / 60_000, s: 1 / 60, m: 1, h: 60, d: 1440, w: 10080, M: 43_200, sess: 1440 };

/* Which type row owns a given timeframe label: 250ms -> Milliseconds, 5s -> Seconds, 15m ->
   Minutes, 1M -> Month, 1sess -> Session. Multi-letter units come FIRST in the alternation, or
   "250ms" would match the single-letter "m" and read as 250 minutes. */
function unitOfTimeframe(label) {
  const m = /^(\d+)(ms|sess|[smhdwM])$/.exec(label || '');
  return m ? m[2] : 'm';
}
const tfLabel = (n, unit) => `${n}${unit}`;
const tfExists = (label) => TIMEFRAMES.some((t) => t.label === label);

/* --------------------------------------------------------- custom rungs */

function loadCustom() {
  try {
    const v = JSON.parse(localStorage.getItem(CUSTOM_KEY) || 'null');
    if (v && typeof v === 'object') return { lookback: [], period: {}, ...v };
  } catch { /* fall through */ }
  return { lookback: [], period: {} };
}
function saveCustom(c) {
  try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(c)); } catch { /* session only */ }
}

/* -------------------------------------------------------------- the options */

/* The options panel, row by row as the reference orders it. Each names the settings field(s) it
   edits; the window reads the FIELD, so a disabled field carries its own reason. */
const OPTIONS = [
  { kind: 'select', label: 'Session:', path: 'data.session', edit: 'data', stack: true },
  { kind: 'select', label: 'Chart Timezone:', path: 'data.chartTimezone', sync: true, stack: true },
  { kind: 'gap' },
  { kind: 'check+num', path: 'data.filterSmallTrades', label: 'Filter trades <=', num: 'data.excludeSmallerOrEqual' },
  { kind: 'check+num', path: 'data.filterLargeTrades', label: 'Filter trades >=', num: 'data.excludeLargerOrEqual' },
  { kind: 'check+select', path: 'data.overrideTickSize', label: 'Override Tick Size', num: 'data.exchangeTick' },
  { kind: 'check+select', path: 'data.syntheticVolume', label: 'Synthetic Volume', select: 'data.syntheticMode' },
  { kind: 'check', path: 'data.excludeOiFromSynthetic', label: 'Exclude OI from Synthetic calculation' },
  { kind: 'gap' },
  { kind: 'check', path: 'data.reconstructMarketOrders', label: 'Reconstruct trades into market orders' },
  { kind: 'check', path: 'data.timeCandleOpensWithPrevClose', label: 'Time Candles Opens with previous Close' },
  { kind: 'check', path: 'data.enableGainClusters', label: 'Enable % Gain Clusters' },
  { kind: 'check', path: 'data.enableOiData', label: 'Enable OI Data' },
];

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const short = (n) => {
  if (n >= 1e6) return (n / 1e6).toFixed(n % 1e6 ? 1 : 0) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(0) + 'k';
  return String(n);
};
const fmtNum = (n) => Number(n).toLocaleString('en-US');

/** A list row with the reference's leading check mark. */
function item(label, on, onPick, off) {
  const b = el('button', 'pp-item' + (on ? ' on' : '') + (off ? ' off' : ''));
  b.type = 'button';
  const ppTick = el('span', 'pp-tick');
  if (on) ppTick.appendChild(lucide('check', 11));
  b.append(ppTick, el('span', 'pp-label', label));
  if (off) {
    b.title = off;
    b.disabled = true;
  } else {
    b.addEventListener('click', onPick);
  }
  return b;
}

/* "+ Add..." - a row that turns into a number field on click and commits on Enter. */
function addRow(placeholder, onAdd) {
  const wrap = el('div', 'pp-add');
  const btn = el('button', 'pp-addbtn');
  btn.type = 'button';
  btn.append(lucide('plus', 12), el('span', null, 'Add...'));
  const inp = el('input', 'pp-custom');
  inp.type = 'number';
  inp.min = '0';
  inp.step = 'any';
  inp.placeholder = placeholder;
  inp.hidden = true;
  btn.addEventListener('click', () => {
    btn.hidden = true;
    inp.hidden = false;
    inp.focus();
  });
  const commit = () => {
    const v = Number(inp.value);
    if (Number.isFinite(v) && v > 0) onAdd(v);
    else { inp.hidden = true; btn.hidden = false; inp.value = ''; }
  };
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); commit(); }
    else if (e.key === 'Escape') { e.stopPropagation(); inp.value = ''; inp.hidden = true; btn.hidden = false; }
  });
  inp.addEventListener('blur', () => { if (!inp.hidden) commit(); });
  wrap.append(btn, inp);
  return wrap;
}

function column(title, build) {
  const col = el('div', 'pp-col');
  col.appendChild(el('div', 'pp-head', title));
  const list = el('div', 'pp-list');
  build(list);
  col.appendChild(list);
  return col;
}

/* A select with the reference's chevron, over the field's own options. `set` is the WINDOW'S
   setter - the one that arms Apply & Reload - not the raw api: these helpers are module-level,
   and calling a closure variable they do not have was a ReferenceError on every dropdown in the
   options panel. The no-undef tripwire is what caught it. */
function selectFor(f, path, set, cls) {
  const wrap = el('span', 'pp-selwrap' + (cls ? ' ' + cls : ''));
  const pick = makePick(f.options, f.value, (v) => set(path, v));
  pick.disabled = !!f.disabled;
  wrap.appendChild(pick);
  return wrap;
}

/* A number field with the reference's spinner, clamped to the field's range. */
function numberFor(f, path, set, thousands) {
  const wrap = el('span', 'pp-numwrap');
  const inp = el('input', 'pp-onum');
  inp.type = 'text';
  inp.inputMode = 'decimal';
  inp.value = thousands ? fmtNum(f.value) : String(f.value);
  inp.disabled = !!f.disabled;
  const commit = (raw) => {
    let v = Number(String(raw).replace(/,/g, ''));
    if (!Number.isFinite(v)) { inp.value = thousands ? fmtNum(f.value) : String(f.value); return; }
    if (f.min != null) v = Math.max(f.min, v);
    if (f.max != null) v = Math.min(f.max, v);
    inp.value = thousands ? fmtNum(v) : String(v);
    set(path, v);
  };
  inp.addEventListener('change', () => commit(inp.value));
  const spin = el('span', 'pp-spin');
  const up = el('button', 'pp-spinbtn');
  up.appendChild(lucide('chevronUp', 10));
  const dn = el('button', 'pp-spinbtn');
  dn.appendChild(lucide('chevronDown', 10));
  up.type = dn.type = 'button';
  up.disabled = dn.disabled = !!f.disabled;
  const step = f.step || 1;
  up.addEventListener('click', () => commit(Number(String(inp.value).replace(/,/g, '')) + step));
  dn.addEventListener('click', () => commit(Number(String(inp.value).replace(/,/g, '')) - step));
  spin.append(up, dn);
  wrap.append(inp, spin);
  return wrap;
}

/**
 * @param {object} api { get, set, getField, apply, goToDate, symbol, openSettings? }
 */
export function openPeriodPicker(api) {
  const custom = loadCustom();
  /* Apply & Reload is inert until something changed, as the reference greys it. Any write through
     this window - a row, a checkbox, a custom rung - arms it; it stays armed across repaints. */
  let dirty = false;
  const set = (path, value) => {
    dirty = true;
    api.set(path, value);
  };
  /* The Type column's highlighted row. For time bars it is the unit of the current timeframe;
     clicking another unit only changes what the Period column offers until a period is picked. */
  let viewType = null;

  const paint = () => {
    const barType = api.get('chart.barType');
    const tf = api.get('chart.timeframe');
    const activeType = barType === 'Time'
      ? TYPES.find((t) => t.unit === unitOfTimeframe(tf))
      : TYPES.find((t) => t.bar === barType);
    const shown = viewType || activeType || TYPES[2];

    const root = el('div', 'pp-root');
    const cols = el('div', 'pp-cols');

    /* --- look back --- */
    const back = api.get('data.lookBackDays') || 0;
    cols.appendChild(column('Look Back', (list) => {
      const rows = [...LOOKBACK];
      for (const d of custom.lookback) {
        if (rows.some((r) => r[1] === d)) continue;
        let i = rows.findIndex((r) => r[1] > d);
        if (i < 0) i = rows.length;
        rows.splice(i, 0, [`${d} days`, d]);
      }
      for (const [label, days] of rows) {
        list.appendChild(item(label, days === back, () => {
          set('data.lookBackDays', days);
          paint();
        }));
      }
      const foot = el('div', 'pp-addrow');
      foot.appendChild(addRow('days', (v) => {
        const d = Math.round(v);
        if (!custom.lookback.includes(d) && !LOOKBACK.some((r) => r[1] === d)) custom.lookback.push(d);
        saveCustom(custom);
        set('data.lookBackDays', d);
        paint();
      }));
      /* The bin removes the SELECTED custom rung. A built-in rung is not removable, and the bin
         says so by being inert. */
      const bin = el('button', 'pp-bin');
      bin.type = 'button';
      bin.title = 'Remove the selected custom look-back';
      bin.appendChild(lucide('trash', 12));
      const removable = custom.lookback.includes(back);
      bin.disabled = !removable;
      bin.addEventListener('click', () => {
        custom.lookback = custom.lookback.filter((d) => d !== back);
        saveCustom(custom);
        set('data.lookBackDays', 0);
        paint();
      });
      foot.appendChild(bin);
      list.appendChild(foot);
    }));

    /* --- type --- */
    cols.appendChild(column('Type', (list) => {
      for (const t of TYPES) {
        list.appendChild(item(t.id, t === shown, () => {
          if (t.unit) {
            viewType = t;
            /* Switching unit: if the current timeframe is not in this unit, land on its first
               rung so the chart and the check marks agree. */
            if (unitOfTimeframe(api.get('chart.timeframe')) !== t.unit || barType !== 'Time') {
              const first = tfLabel(t.periods[0], t.unit);
              if (tfExists(first)) {
                set('chart.barType', 'Time');
                set('chart.timeframe', first);
              }
            }
          } else {
            viewType = null;
            set('chart.barType', t.bar);
            if (!api.get('chart.barParam')) set('chart.barParam', t.presets[0]);
          }
          paint();
        }, t.off));
      }
    }));

    /* --- period --- */
    cols.appendChild(column('Period', (list) => {
      if (shown.unit) {
        const unit = shown.unit;
        const cur = barType === 'Time' ? tf : null;
        const mine = (custom.period[unit] || []);
        const rows = [...new Set([...shown.periods, ...mine])].sort((a, b) => a - b);
        for (const n of rows) {
          const label = tfLabel(n, unit);
          list.appendChild(item(`${n} ${unit}`, label === cur, () => {
            set('chart.barType', 'Time');
            set('chart.timeframe', label);
            viewType = null;
            paint();
          }, tfExists(label) ? '' : 'This rung is not in the timeframe table yet.'));
        }
        if (unit === 'm' || unit === 'h') {
          const foot = el('div', 'pp-addrow');
          foot.appendChild(addRow(unit === 'm' ? 'minutes' : 'hours', (v) => {
            const n = Math.round(v);
            const label = tfLabel(n, unit);
            if (!tfExists(label)) {
              /* The timeframe table is the contract the chart rolls up by; a rung that is not
                 in it cannot be requested. Add it there and it appears here. */
              TIMEFRAMES.push({ label, minutes: n * MINUTES[unit] });
              const f = api.getField('chart.timeframe');
              if (f && !f.options.includes(label)) f.options.push(label);
            }
            if (!mine.includes(n)) custom.period[unit] = [...mine, n];
            saveCustom(custom);
            set('chart.barType', 'Time');
            set('chart.timeframe', label);
            viewType = null;
            paint();
          }));
          /* The bin removes the SELECTED custom rung, exactly as it does in Look Back. Without it
             a mistyped 250m was on the list forever. Falls back to the nearest built-in rung so
             the chart never points at a period that no longer exists. */
          const bin = el('button', 'pp-bin');
          bin.type = 'button';
          bin.title = 'Remove the selected custom period';
          bin.appendChild(lucide('trash', 12));
          const curN = cur && unitOfTimeframe(cur) === unit ? Number(/^(\d+)/.exec(cur)?.[1]) : null;
          const removable = curN != null && mine.includes(curN);
          bin.disabled = !removable;
          bin.addEventListener('click', () => {
            custom.period[unit] = mine.filter((n) => n !== curN);
            saveCustom(custom);
            set('chart.timeframe', unit === 'm' ? '15m' : '1h');
            paint();
          });
          foot.appendChild(bin);
          list.appendChild(foot);
        }
        return;
      }
      const current = api.get('chart.barParam') || 0;
      const mine = custom.period[shown.bar] || [];
      const rows = [...new Set([...shown.presets, ...mine])].sort((a, b) => a - b);
      for (const v of rows) {
        list.appendChild(item(short(v), v === current, () => {
          set('chart.barParam', v);
          paint();
        }));
      }
      const foot = el('div', 'pp-addrow');
      foot.appendChild(addRow('threshold', (v) => {
        if (!mine.includes(v)) custom.period[shown.bar] = [...mine, v];
        saveCustom(custom);
        set('chart.barParam', v);
        paint();
      }));
      const bin = el('button', 'pp-bin');
      bin.type = 'button';
      bin.title = 'Remove the selected custom threshold';
      bin.appendChild(lucide('trash', 12));
      const removable = mine.includes(current);
      bin.disabled = !removable;
      bin.addEventListener('click', () => {
        custom.period[shown.bar] = mine.filter((n) => n !== current);
        saveCustom(custom);
        set('chart.barParam', shown.presets[0]);
        paint();
      });
      foot.appendChild(bin);
      list.appendChild(foot);
    }));

    /* --- the options panel --- */
    const opts = el('div', 'pp-opts');
    for (const o of OPTIONS) {
      if (o.kind === 'gap') { opts.appendChild(el('div', 'pp-ogap')); continue; }
      const f = api.getField(o.path);

      if (o.kind === 'select') {
        const row = el('div', 'pp-ostack');
        row.appendChild(el('div', 'pp-olabel', o.label));
        const line = el('div', 'pp-oline');
        if (f) {
          line.appendChild(selectFor(f, o.path, set, 'wide'));
          if (f.help) line.title = f.help;
        }
        if (o.edit) {
          const b = el('button', 'pp-ibtn');
          b.type = 'button';
          b.title = 'Session Manager';
          b.appendChild(lucide('pencil', 12));
          b.addEventListener('click', () => { if (api.openSettings) api.openSettings(o.edit); });
          line.appendChild(b);
        }
        if (o.sync) {
          const b = el('button', 'pp-ibtn');
          b.type = 'button';
          b.title = 'Use this device\'s time zone';
          b.appendChild(lucide('sync', 12));
          b.addEventListener('click', () => {
            const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
            if (f && f.options.includes(z)) { set(o.path, z); paint(); }
          });
          line.appendChild(b);
        }
        row.appendChild(line);
        opts.appendChild(row);
        continue;
      }

      /* A checkbox row, optionally with a number or a select on its right. A field the tree does
         not have (two of the reference's rows) is shown disabled and says so. */
      const row = el('label', 'pp-orow');
      const cb = el('input');
      cb.type = 'checkbox';
      const missing = !f;
      const off = missing || !!f.disabled;
      cb.checked = !!(f && f.value);
      cb.disabled = off;
      if (off) {
        row.classList.add('off');
        row.title = missing ? 'Not available in this build.'
          : typeof f.disabled === 'string' ? f.disabled : 'Not available';
      } else if (f.help) row.title = f.help;
      if (!off) cb.addEventListener('change', () => set(o.path, cb.checked));
      row.append(cb, el('span', 'pp-otext', o.label));

      if (o.kind === 'check+num') {
        const nf = api.getField(o.num);
        if (nf) row.appendChild(numberFor(nf, o.num, set, true));
      } else if (o.kind === 'check+select') {
        if (o.select) {
          const sf = api.getField(o.select);
          if (sf) row.appendChild(selectFor(sf, o.select, set));
        } else if (o.num) {
          /* The reference offers a power-of-ten override; here the override IS the instrument's
             tick, so the number field stands where the reference's dropdown stands. */
          const nf = api.getField(o.num);
          if (nf) row.appendChild(numberFor(nf, o.num, set, false));
        }
      }
      opts.appendChild(row);
    }

    /* The instrument's own numbers, stated, bottom right as the reference states them. */
    opts.appendChild(el('div', 'pp-instr',
      `${api.symbol()} Tick: ${api.get('data.exchangeTick')}, Contract: ${Number(api.get('data.contractSize')).toFixed(1)}`));

    const body = el('div', 'pp-body');
    body.append(cols, opts);
    root.appendChild(body);

    const foot = el('div', 'pp-foot');
    const goto = el('button', 'pp-btn');
    goto.type = 'button';
    goto.append(lucide('calendar', 13), el('span', null, 'Go To Date'));
    goto.addEventListener('click', () => {
      closeWindow(WIN_ID);
      api.goToDate();
    });
    const apply = el('button', 'pp-btn pp-apply');
    apply.type = 'button';
    apply.textContent = 'Apply & Reload';
    /* Inert until something changed, as the reference greys it: an Apply that reloads the chart
       to the same state is a button that punishes curiosity. */
    apply.disabled = !dirty;
    apply.addEventListener('click', () => {
      closeWindow(WIN_ID);
      api.apply();
    });
    foot.append(goto, el('span', 'pp-spacer'), apply);

    openWindow({ id: WIN_ID, title: 'Select Period', body: root, foot, w: 736, h: 640 });
  };

  paint();
}

export { LOOKBACK, SESSIONS };
