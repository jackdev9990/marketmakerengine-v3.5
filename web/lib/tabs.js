/* Chart tabs.
 *
 * Each tab carries its own symbol, venue, timeframe, tick and date - the same things an Exocharts
 * tab carries - while chart styling stays global. That matches how the tabs are actually used:
 * the same instrument at several timeframes, plus the same timeframe across several venues.
 *
 * Persisted, so the workspace survives a reload.
 */

import { lucide } from './icons.js';

const KEY = 'orderflow.tabs.v2';

export function loadTabs(fallback) {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && Array.isArray(raw.tabs) && raw.tabs.length) {
      return { tabs: raw.tabs, active: Math.min(raw.active ?? 0, raw.tabs.length - 1) };
    }
  } catch {
    /* fall through to a fresh workspace */
  }
  return { tabs: [fallback], active: 0 };
}

export function saveTabs(state) {
  localStorage.setItem(KEY, JSON.stringify({ tabs: state.tabs, active: state.active }));
}

export function tabLabel(t) {
  const venue = t.venue === 'bybit' ? 'Bybit' : t.venue.replace('binance-', 'Binance ').replace('spot', 'Spot');
  return t.name || `${t.timeframe} ${t.symbol} ${venue}`;
}

/**
 * Render the tab strip.
 * @param {HTMLElement} el
 * @param {{tabs:Array,active:number}} state
 * @param {{onSelect:Function,onClose:Function,onAdd:Function,onRename:Function}} handlers
 */
export function renderTabs(el, state, handlers) {
  el.innerHTML = '';
  state.tabs.forEach((t, i) => {
    const b = document.createElement('button');
    b.className = 'tab' + (i === state.active ? ' on' : '');
    /* The ACTIVE tab may be running a non-time bar type, which the stored record cannot express -
       tabs persist a timeframe only. The caller passes the truthful phrase for the running view
       and the strip prefers it, so the tab stops saying "15m" while Range bars are on screen. */
    const period = (i === state.active && handlers.activePeriod) ? handlers.activePeriod() : t.timeframe;
    b.title = `${t.symbol} · ${t.venue} · ${period} · tick ${t.tick}`;
    b.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (handlers.onMenu) handlers.onMenu(i, ev);
    });

    /* The PERIOD leads, in its own chip, the way the reference terminal leads its tab with one.
       It is the thing that differs between two tabs on the same instrument, which is the common
       case - and reading "15m" out of the middle of "15m BTCUSD Bybit" takes a beat that a chip
       does not. A renamed tab keeps its own name and drops the chip: someone who typed a name
       meant that name to be the whole label. */
    if (!t.name) {
      const tf = document.createElement('span');
      tf.className = 'tab-tf';
      tf.textContent = period;
      b.appendChild(tf);
    }

    const label = document.createElement('span');
    label.className = 'tab-label';
    label.textContent = t.name || tabLabel({ ...t, timeframe: period }).replace(period + ' ', '');
    b.appendChild(label);

    if (state.tabs.length > 1) {
      const x = document.createElement('span');
      x.className = 'tab-x';
      x.appendChild(lucide('x', 11));
      x.title = 'Close tab';
      x.addEventListener('click', (e) => {
        e.stopPropagation();
        handlers.onClose(i);
      });
      b.appendChild(x);
    }

    /* A tab can be picked up and carried OUT - into the shell's grid, where dropping it on a
       pane edge makes a new panel. Native drag, because it is the only pointer gesture that
       crosses an iframe boundary; the shell drops the frames' pointer-events while one is up. */
    if (handlers.onDragOut) {
      b.draggable = true;
      b.addEventListener('dragstart', (e) => handlers.onDragOut(i, e));
      b.addEventListener('dragend', () => handlers.onDragEnd && handlers.onDragEnd(i));
    }

    b.addEventListener('click', () => handlers.onSelect(i));
    b.addEventListener('dblclick', (e) => {
      e.preventDefault();
      const next = prompt('Tab name', tabLabel(t));
      if (next != null) handlers.onRename(i, next.trim());
    });
    el.appendChild(b);
  });

  const add = document.createElement('button');
  add.className = 'tab tab-add';
  add.textContent = '+';
  add.title = 'New tab (duplicates the current one)';
  add.addEventListener('click', handlers.onAdd);
  el.appendChild(add);
}
