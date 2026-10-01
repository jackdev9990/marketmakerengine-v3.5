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

/* 21z.39 DESKTOP DRAG REORDER. A tab picked up by a native drag is carried by
 * OBJECT (indexes shift under a live reorder; the object does not), and the
 * strip answers WHILE the drag is up: the shell forwards the pointer over the
 * own-strip band, the order splices live, and FLIP pays for the splice so the
 * tabs part and glide instead of snapping - the effect every tab strip the
 * owner has used has, which this one answered only on release until now. */
let carryRef = null;          /* the tab object under the ghost, or null */
const flipDX = new WeakMap(); /* button -> translateX applied; what makes
                                 getBoundingClientRect readable as a STATIC
                                 position mid-animation */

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
       says what it IS until it is something. THE DECISION TAB READS AS EMPTY even when a stale
       record carries an instrument: stateToTab used to stamp the last chart onto it while the
       chooser was up (his report - a brand-new tab whose hover said BTCUSD). fresh with no view
       is the test; a view tab (the book) carries its instrument by design and reads normally. */
    b.title = t.fresh && !t.view
      ? 'Empty tab - pick a chart or a view'
      : t.symbol && t.venue
        ? `${t.symbol} · ${t.venue} · ${period} · tick ${t.tick}`
        : 'Empty tab - pick a chart or a view';
    b.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (handlers.onMenu) handlers.onMenu(i, ev);
    });

    /* ONE LABEL, ONE COLOUR (21z.42, owner: iOS-clean - "as little elements as possible"). The
       period used to lead in its own dim chip beside the name's ink, so an unnamed tab was two
       elements in two colours and a renamed tab was a third thing again, with a hover to match.
       Now every tab is one plain span: an unnamed tab reads "15m BTCUSD Bybit", a renamed tab
       reads exactly the name and nothing else, and the only other thing on the tab is the close
       cross on hover. Same ink, same hover, same grab target at every tab. */
    const label = document.createElement('span');
    label.className = 'tab-label';
    label.textContent = t.name || tabLabel({ ...t, timeframe: period });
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
    if (t === carryRef) b.classList.add('carry');
    if (handlers.onDragOut) {
      b.draggable = true;
      b.addEventListener('dragstart', (e) => {
        carryRef = t;
        b.classList.add('carry');
        handlers.onDragOut(i, e);
      });
      /* dragend fires on the node that STARTED the drag - which a live reorder has long since
         replaced. The closure is what survives, and it cleans the CURRENT strip through `last`. */
      b.addEventListener('dragend', (e) => {
        const strip = last && last.el;
        if (strip) {
          strip.classList.remove('reord');
          for (const b2 of strip.querySelectorAll('.tab')) {
            b2.classList.remove('carry');
            b2.style.transform = '';
            flipDX.delete(b2);
          }
        }
        carryRef = null;
        handlers.onDragEnd && handlers.onDragEnd(i, e);
      });
      /* The EVENT goes through, not just the index. dragend is where the browser reports whether
         the drop was accepted and as what - dataTransfer.dropEffect - and that is the only
         reliable signal the source has that its tab moved house. */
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
  /* The + has opened the blank decision tab - a decision not yet made - since the reference flow
     landed; "duplicates the current one" was the behaviour before that and reads wrong now. */
  add.title = 'New tab';
  add.addEventListener('click', handlers.onAdd);
  el.appendChild(add);
}

/* ---------------------------------------------------- 21z.39 live drag reorder */

/** A tab button's STATIC left: on-screen left minus whatever drag transform is
 *  on it right now, so a flip measured mid-glide measures the layout, not the
 *  animation. This is the whole reason the geometry cannot be fooled by the
 *  effect it is feeding. */
const staticLeft = (b) => b.getBoundingClientRect().left - (flipDX.get(b) || 0);

/** The strip slot an x (frame viewport coordinates) points at: the first tab
 *  whose centre is past it, or one past the last when x is beyond them all.
 *  -1 when there is no strip to measure. */
export function stripSlotAt(x) {
  if (!last || !last.el) return -1;
  const btns = [...last.el.querySelectorAll('.tab:not(.tab-add)')];
  let slot = btns.length;
  for (let b = 0; b < btns.length; b++) {
    const r = btns[b].getBoundingClientRect();
    if (x < staticLeft(btns[b]) + r.width / 2) { slot = b; break; }
  }
  return slot;
}

/** FLIP. Record where the tabs stand, let `from -> to` splice through the
 *  strip's own onReorder (which repaints synchronously), then pay for the jump:
 *  every tab that moved is transformed back to where it WAS and released, so
 *  the strip's transition carries it home instead of the splice teleporting it. */
export function flipReorder(from, to) {
  if (!last || !last.el || !last.handlers) return;
  if (typeof last.handlers.onReorder !== 'function') return;
  if (from === to || from < 0 || to < 0) return;
  const strip = last.el;
  const btnsBefore = [...strip.querySelectorAll('.tab:not(.tab-add)')];
  const before = new Map();
  last.state.tabs.forEach((t, i) => { if (btnsBefore[i]) before.set(t, staticLeft(btnsBefore[i])); });
  last.handlers.onReorder(from, to);
  const btns = [...strip.querySelectorAll('.tab:not(.tab-add)')];
  let owed = false;
  btns.forEach((b, i) => {
    const old = before.get(last.state.tabs[i]);
    if (old == null) return;
    const dx = Math.round(old - b.getBoundingClientRect().left);
    if (!dx) return;
    owed = true;
    b.style.transform = `translateX(${dx}px)`;
    flipDX.set(b, dx);
  });
  if (!owed) return;
  strip.classList.add('reord');  /* arms the transform transition */
  void strip.offsetHeight;       /* commit the start positions before releasing them */
  /* TWO frames, not one: the buttons were just rebuilt by the repaint, and a
     transform released in the very next frame has no committed "before" style to
     transition from - Chromium snaps it. One frame to let the translated state
     become real, one to let go of it. */
  requestAnimationFrame(() => requestAnimationFrame(() => {
    for (const b of btns) {
      if (!flipDX.has(b)) continue;
      b.style.transform = '';
      flipDX.delete(b);
    }
  }));
}

/** The carried tab takes the slot the pointer is over - live, mid-drag. `slot`
 *  counts the strip AS DRAWN, carried tab included. The no-ops are slot-shaped:
 *  the pointer over the carried tab's own first half, or over the first half of
 *  the tab after it - both splice back to the order already showing. Anything
 *  past that is a real move and converts to a remove-then-insert index.
 *  Returns whether a carry was in flight - a false lets the caller fall back to
 *  the payload index, for a drop message that outran its own dragend. */
export function carryTo(slot) {
  if (!carryRef || !last || !last.state) return false;
  const from = last.state.tabs.indexOf(carryRef);
  if (from < 0 || slot < 0) return true;   /* carrying; nowhere sensible to put it */
  if (slot === from || slot === from + 1) return true;
  flipReorder(from, slot > from ? slot - 1 : slot);
  return true;
}
