/* Chart tabs.
 *
 * Each tab carries its own symbol, venue, timeframe, tick and date - the same things an Exocharts
 * tab carries - while chart styling stays global. That matches how the tabs are actually used:
 * the same instrument at several timeframes, plus the same timeframe across several venues.
 *
 * Persisted, so the workspace survives a reload.
 */

import { lucide } from './icons.js';
import { pulse } from './haptics.js';

const KEY = 'orderflow.tabs.v2';
/* Every PANEL owns its tabs. The first panel keeps the legacy key, so nothing anyone had is
   lost; any other panel has its own - which is what stops a split from waking up wearing a
   copy of the whole strip ("four close icons at the top"). */
const keyFor = (panel) => (!panel || panel === 'p1' ? KEY : `${KEY}.${panel}`);

export function loadTabs(fallback, panel) {
  try {
    const raw = JSON.parse(localStorage.getItem(keyFor(panel)) || 'null');
    if (raw && Array.isArray(raw.tabs) && raw.tabs.length) {
      return { tabs: raw.tabs, active: Math.min(raw.active ?? 0, raw.tabs.length - 1) };
    }
  } catch {
    /* fall through to a fresh workspace */
  }
  return { tabs: [fallback], active: 0 };
}

export function saveTabs(state, panel) {
  localStorage.setItem(keyFor(panel), JSON.stringify({ tabs: state.tabs, active: state.active }));
}

/* A VENUE HAS A NAME, and the id is not it.
 *
 * This was a chain of string replacements that knew about Bybit and about Binance, so every venue
 * added since wore its own slug in the tab strip: `hyperliquid` beside `Bybit`, `coinbase` beside
 * `Binance USDT-M`. It reads as a placeholder somebody forgot to finish, which on a tab strip -
 * the most-looked-at strip of text in the application - is the whole impression.
 *
 * The names are the ones the instrument picker uses, so a venue is called the same thing where it
 * is chosen and where it is shown. An id with no entry falls back to itself rather than to a
 * guess: a slug is a worse label than a name and a better one than the wrong name. */
const VENUE_LABEL = {
  bybit: 'Bybit',
  'bybit-spot': 'Bybit Spot',
  'binance-um': 'Binance USDT-M',
  'binance-cm': 'Binance COIN-M',
  'binance-spot': 'Binance Spot',
  coinbase: 'Coinbase',
  hyperliquid: 'Hyperliquid',
};

export const venueLabel = (id) => VENUE_LABEL[id] || id || '';

export function tabLabel(t) {
  return t.name || `${t.timeframe} ${t.symbol} ${venueLabel(t.venue)}`;
}

/**
 * Render the tab strip.
 * @param {HTMLElement} el
 * @param {{tabs:Array,active:number}} state
 * @param {{onSelect:Function,onClose:Function,onAdd:Function,onRename:Function}} handlers
 */
/* The last render's context, so the context menu can start a rename on any tab. */
let last = null;

/**
 * Rename IN PLACE: the label swaps for an input inside the tab itself - the browser's own
 * tab-rename grammar - instead of an operating-system prompt floating over the app. Enter
 * commits, Escape cancels, clicking elsewhere commits what was typed.
 */
export function startRename(i) {
  if (!last) return;
  const tab = last.el.querySelectorAll('.tab:not(.tab-add)')[i];
  const t = last.state.tabs[i];
  if (!tab || !t) return;
  const label = tab.querySelector('.tab-label');
  if (!label) return;
  const input = document.createElement('input');
  input.className = 'tab-edit';
  input.value = t.name || tabLabel(t);
  label.replaceWith(input);
  let done = false;
  const commit = (keep) => {
    if (done) return;
    done = true;
    const v = keep ? input.value.trim() : null;
    if (v != null) last.handlers.onRename(i, v);
    else last.handlers.onRename(i, t.name || '');
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') commit(true);
    else if (e.key === 'Escape') commit(false);
  });
  input.addEventListener('blur', () => commit(true));
  input.addEventListener('click', (e) => e.stopPropagation());
  setTimeout(() => { input.focus(); input.select(); }, 0);
}

export function renderTabs(el, state, handlers) {
  last = { el, state, handlers };
  el.innerHTML = '';
  state.tabs.forEach((t, i) => {
    const b = document.createElement('button');
    b.className = 'tab' + (i === state.active ? ' on' : '');
    /* The ACTIVE tab may be running a non-time bar type, which the stored record cannot express -
       tabs persist a timeframe only. The caller passes the truthful phrase for the running view
       and the strip prefers it, so the tab stops saying "15m" while Range bars are on screen. */
    const period = (i === state.active && handlers.activePeriod) ? handlers.activePeriod() : t.timeframe;
    /* A fresh tab has no instrument yet, and a tooltip reading "undefined · undefined · 15m" is
       worse than no tooltip: it is the tab telling you it is broken when it is simply empty. It
       says what it IS until it is something. */
    b.title = t.symbol && t.venue
      ? `${t.symbol} · ${t.venue} · ${period} · tick ${t.tick}`
      : 'Empty tab - pick a chart or a view';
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

    /* The x shows on a lone tab too - closing it hands the tab back to the view-choice page. */
    const x = document.createElement('span');
    x.className = 'tab-x';
    x.appendChild(lucide('x', 11));
    x.title = 'Close tab';
    x.addEventListener('pointerdown', () => pulse());
    x.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onClose(i);
    });
    b.appendChild(x);

    /* A tab can be picked up and carried OUT - into the shell's grid, where dropping it on a
       pane edge makes a new panel. Native drag, because it is the only pointer gesture that
       crosses an iframe boundary; the shell drops the frames' pointer-events while one is up. */
    if (handlers.onDragOut) {
      b.draggable = true;
      b.addEventListener('dragstart', (e) => handlers.onDragOut(i, e));
      /* The EVENT goes through, not just the index. dragend is where the browser reports whether
         the drop was accepted and as what - dataTransfer.dropEffect - and that is the only
         reliable signal the source has that its tab moved house. */
      b.addEventListener('dragend', (e) => handlers.onDragEnd && handlers.onDragEnd(i, e));
    }

    b.addEventListener('click', () => handlers.onSelect(i));
    b.addEventListener('dblclick', (e) => {
      e.preventDefault();
      startRename(i);
    });
    el.appendChild(b);
  });

  const add = document.createElement('button');
  add.className = 'tab tab-add';
  /* A DRAWN glyph, not the plus character. A typed "+" takes the tab strip's own font and sits at
     that font's optical weight and baseline, so beside the close cross - which is a designed icon
     - the pair never quite matched. This is the set's own square-plus at the same stroke contract
     as everything else in the chrome. */
  /* The BARE plus (21z.33, owner: the boxed square-plus "reads as ai") at the close cross's
     optical size - what the reference's own strip carries. */
  add.appendChild(lucide('plus', 13));
  add.setAttribute('aria-label', 'New tab');
  add.title = 'New tab (duplicates the current one)';
  add.addEventListener('click', handlers.onAdd);
  el.appendChild(add);
}
