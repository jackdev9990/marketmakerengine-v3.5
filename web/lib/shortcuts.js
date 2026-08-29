/* The keymap, and the reference card that documents it - from ONE table.
 *
 * These are two things that must never drift apart, so they are not two things. Every row below
 * both binds the key and prints on the card; a row with no `run` renders greyed as "not bound
 * yet" rather than quietly claiming to work. A reference card that lists a shortcut which does
 * nothing is worse than no card, because it costs someone a real attempt to use it.
 *
 * The bindings follow the reference tool's keymap, which is the whole point: someone who has
 * spent years pressing V for "lock to last candle" should not have to learn that it now means
 * something else here.
 */

/** @typedef {{keys: string[], label: string, run?: (api: object) => void, alt?: string[]}} Binding */

import { openWindow, closeWindow } from './window.js';
import { PHONE } from './device.js';

export const GROUPS = [
  {
    title: 'Chart',
    items: [
      { keys: ['S'], label: 'Open Settings', run: (a) => a.openSettings('chart') },
      { keys: ['P'], label: 'Open Templates', run: (a) => a.action('templates') },
      { keys: ['Enter'], label: 'Select symbol', run: (a) => a.action('symbol') },
      { keys: ['*'], label: 'Select Period', run: (a) => a.action('period') },
      { keys: ['+'], label: 'Tick multiplier +', run: (a) => a.action('tickUp') },
      { keys: ['-'], label: 'Tick multiplier -', run: (a) => a.action('tickDown') },
      { keys: ['['], label: 'Top options previous combo', run: (a) => a.action('prevCluster') },
      { keys: [']'], label: 'Top options next combo', run: (a) => a.action('nextCluster') },
      { keys: ['End'], label: 'Reset Chart', run: (a) => a.action('resetScale') },
      { keys: ['Space'], label: 'Replay: play / pause', run: (a) => a.action('replayPlay') },
      { keys: ['Ctrl', 'F'], label: 'Maximize / Restore window', run: (a) => a.action('fullscreen') },
    ],
  },
  {
    title: 'Navigation',
    items: [
      { keys: ['←'], label: 'Move chart left', run: (a) => a.action('panLeft') },
      { keys: ['→'], label: 'Move chart right', run: (a) => a.action('panRight') },
      { keys: ['↑'], label: 'Move chart up', run: (a) => a.action('panUp') },
      { keys: ['↓'], label: 'Move chart down', run: (a) => a.action('panDown') },
      { keys: ['PgUp'], label: 'Zoom-in chart', run: (a) => a.action('zoomIn') },
      { keys: ['PgDn'], label: 'Zoom-out chart', run: (a) => a.action('zoomOut') },
      { keys: ['Home'], label: 'Lock price scale', run: (a) => a.action('lockPrice') },
      { keys: ['V'], label: 'Lock to last candle', run: (a) => a.action('lockLast') },
      { keys: ['C'], label: 'Toggle mouse-wheel function', run: (a) => a.toggle('grid.zoomToCursor') },
    ],
  },
  {
    title: 'Drawing',
    items: [
      { keys: ['Ctrl', 'Z'], label: 'Undo', run: (a) => a.tools('undo') },
      { keys: ['Ctrl', 'Shift', 'Z'], alt: ['Ctrl', 'Y'], label: 'Redo', run: (a) => a.tools('redo') },
      { keys: ['Ctrl', 'C'], label: 'Copy drawing tool', run: (a) => a.tools('copy') },
      { keys: ['Ctrl', 'V'], label: 'Paste drawing tool', run: (a) => a.tools('paste') },
      { keys: ['Del'], label: 'Delete drawing tool', run: (a) => a.tools('delete') },
      { keys: ['Esc'], label: 'Cancel / deselect', run: (a) => a.tools('cancel') },
    ],
  },
  {
    title: 'Tools',
    items: [
      { keys: ['L'], label: 'Line tool', run: (a) => a.tool('line') },
      { keys: ['Alt', 'T'], label: 'Line tool (alternate)', run: (a) => a.tool('line') },
      { keys: ['H'], label: 'Horizontal Ray', run: (a) => a.tool('hray') },
      { keys: ['Alt', 'H'], label: 'Draw Horizontal Line', run: (a) => a.tool('hline') },
      { keys: ['F'], label: 'Fibonacci tool', run: (a) => a.tool('fib') },
      { keys: ['Alt', 'F'], label: 'Fibonacci (alternate)', run: (a) => a.tool('fib') },
      { keys: ['R'], label: 'Rectangle tool', run: (a) => a.tool('rect') },
      { keys: ['A'], label: 'Arrow', run: (a) => a.tool('arrow') },
      { keys: ['W'], label: 'Anchored VWAP', run: (a) => a.tool('vwap') },
      { keys: ['M'], label: 'Measure tool', run: (a) => a.tool('measure') },
      { keys: ['B'], label: 'Brush tool', run: (a) => a.tool('brush') },
      { keys: ['Alt', 'B'], label: 'Highlighter', run: (a) => a.tool('highlight') },
      { keys: ['T'], label: 'Text tool', run: (a) => a.tool('text') },
      { keys: ['O'], label: 'Position Long / Short', run: (a) => a.tool('position') },
      { keys: ['G'], label: 'Magnet mode', run: (a) => a.tool('magnet') },
      { keys: ['/'], label: 'Drawing Tools Tree', run: (a) => a.objects() },
    ],
  },
  /* THE GRID'S OWN GESTURES. Not keys, but the same promise the mouse rows make: every one of
     these is implemented and checked - the drops by tools/verify-grid.mjs, which measures the
     shape each one produces. A layout you cannot find out about is a layout nobody builds. */
  {
    title: 'Panels & layout',
    items: [
      { keys: ['Drag', 'tab'], label: 'Open it in a split - drop on any edge of a panel', mouse: true },
      { keys: ['Drop', 'in the middle'], label: 'The tab joins that panel instead', mouse: true },
      { keys: ['Drag', 'strip'], label: 'Move the whole panel, tabs and all', mouse: true },
      { keys: ['Drag', 'header'], label: 'Move a view - the feed, the wire, the book', mouse: true },
      { keys: ['Drop', 'at the edge'], label: 'That whole side of the window, full height', mouse: true },
      { keys: ['Drag', 'divider'], label: 'Resize the two panes it sits between', mouse: true },
      { keys: ['Double click', 'divider'], label: 'Even those two out', mouse: true },
    ],
  },
  {
    title: 'Mouse, wheel & trackpad',
    items: [
      { keys: ['Ctrl', 'Wheel'], label: 'Zoom in / out', mouse: true },
      { keys: ['Shift', 'Wheel'], label: 'Scroll chart', mouse: true },
      { keys: ['C'], label: 'Toggle wheel mode', mouse: true },
      { keys: ['Swipe'], label: 'Pan left / right', mouse: true },
      { keys: ['Middle', 'Drag'], label: 'Zoom time axis (X)', mouse: true },
      { keys: ['Middle', 'Drag'], label: 'Zoom price axis (Y)', mouse: true },
    ],
  },
];

/* WHAT A FINGER CAN DO, which is a different list entirely.
 *
 * The card above is a KEYMAP, and a phone has no keys. Opening "Keyboard Shortcuts" on one gave a
 * screen of Ctrl+Z, PgUp and Home - forty rows of controls the device does not have, which is
 * worse than an empty page: it reads as an application built for something else and left here.
 *
 * These are the gestures this build actually implements, and every one of them is checked against
 * the code that handles it rather than aspirational: the hold is HOLD_MS in app.js, the pinch on
 * the ladder is the touchmove handler in dom-ladder.js, the axis drags are scaleDrag and timeDrag.
 * A card that lists a gesture which does nothing is the same lie as a key that is not bound.
 */
/* EXPORTED, because the handbook prints this table too - see lib/generate.mjs in the docs repo,
   which imports GROUPS for the keymap page and this for the touch page. A card in the app and a
   page in the manual that disagree about what a gesture does is the same failure as a key that
   is documented and not bound; one table cannot disagree with itself. */
export const GESTURES = [
  {
    /* Every row here is a gesture the code actually implements - see the note above. */
    gestures: true,
    title: 'The chart',
    items: [
      { keys: ['Drag'], label: 'Move through time' },
      { keys: ['Flick'], label: 'Keep moving, and slow to a stop' },
      { keys: ['Pinch'], label: 'More bars, or fewer' },
      { keys: ['Hold'], label: 'Crosshair - hold, then drag to read a price' },
      { keys: ['Double tap'], label: 'On a drawing: open its settings' },
    ],
  },
  {
    /* Every row here is a gesture the code actually implements - see the note above. */
    gestures: true,
    title: 'The price axis',
    items: [
      { keys: ['Drag'], label: 'Stretch or squash the prices' },
      { keys: ['Double tap'], label: 'Auto-scale again' },
      { keys: ['Menu', '>', 'Reset'], label: 'Put the scale back where it started' },
    ],
  },
  {
    /* Every row here is a gesture the code actually implements - see the note above. */
    gestures: true,
    title: 'The time axis',
    items: [
      { keys: ['Drag'], label: 'Zoom in and out of time' },
    ],
  },
  {
    /* Every row here is a gesture the code actually implements - see the note above. */
    gestures: true,
    title: 'The order book',
    items: [
      { keys: ['Drag'], label: 'Walk up and down the ladder' },
      { keys: ['Pinch'], label: 'Taller rows, or more of them' },
      { keys: ['Double tap'], label: 'Back to the last traded price' },
      { keys: ['Tap', '⋯'], label: 'Everything else the book can do' },
    ],
  },
  {
    /* Every row here is a gesture the code actually implements - see the note above. */
    gestures: true,
    title: 'Getting around',
    items: [
      { keys: ['Tap', '+'], label: 'Open a view beside this one' },
      { keys: ['Tap', '⋯'], label: 'The menu, on every screen' },
      { keys: ['Swipe'], label: 'Scroll the view bar when there are more tabs than fit' },
    ],
  },
];

/* ------------------------------------------------------------------- card */

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/** The reference card, rendered from the same table that binds the keys. */
export function shortcutsCard(groups) {
  const root = el('div', 'keys-root');
  const cols = el('div', 'keys-cols');
  for (const g of (groups || GROUPS)) {
    const box = el('section', 'keys-group');
    box.appendChild(el('h3', null, g.title.toUpperCase()));
    for (const item of g.items) {
      /* A GESTURE IS BOUND BY BEING A GESTURE. The keymap marks a row unbound when it has no
         `run`, which is right for a key that does nothing yet and wrong for "drag to pan" - that
         is handled in a pointer listener, not in this table, and printing "not bound yet" beside
         every line of the gestures card said the whole of the touch build did nothing. */
      const bound = !!(item.run || item.mouse || g.gestures);
      const row = el('div', 'keys-row' + (bound ? '' : ' keys-unbound'));
      const keys = el('span', 'keys-combo');
      item.keys.forEach((k) => keys.appendChild(el('kbd', null, k)));
      if (item.alt) {
        keys.appendChild(el('i', 'keys-or', 'or'));
        item.alt.forEach((k) => keys.appendChild(el('kbd', null, k)));
      }
      /* LABEL FIRST, KEYCAPS FLUSH RIGHT. With the caps leading, each row's label started
         wherever that row's combination happened to end - "Undo" at one indent and "Redo", whose
         combination is Ctrl+Shift+Z or Ctrl+Y, eighty pixels further in. Six groups of that is a
         list with no left edge, which is most of what read as unconsidered. Right-aligned, the
         labels share a margin and a long combination grows leftwards into its own row's slack. */
      row.append(el('span', 'keys-label', item.label));
      if (!bound) row.appendChild(el('span', 'keys-todo', 'not bound yet'));
      row.appendChild(keys);
      box.appendChild(row);
    }
    cols.appendChild(box);
  }
  root.appendChild(cols);
  return root;
}

/* ----------------------------------------------------------------- keymap */

/** Normalise a KeyboardEvent into the same token shape the table uses. */
function tokensOf(e) {
  const out = [];
  if (e.ctrlKey || e.metaKey) out.push('Ctrl');
  if (e.shiftKey) out.push('Shift');
  if (e.altKey) out.push('Alt');
  const map = {
    arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓',
    pageup: 'PgUp', pagedown: 'PgDn', delete: 'Del', escape: 'Esc',
    enter: 'Enter', home: 'Home', end: 'End',
  };
  const k = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key.toLowerCase();
  out.push(map[e.key.toLowerCase()] ?? k);
  return out;
}

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Run whatever the pressed combination is bound to.
 * @returns {boolean} true when a binding handled it, so the caller can preventDefault
 */
export function handleKey(e, api) {
  const pressed = tokensOf(e);
  for (const g of GROUPS) {
    for (const item of g.items) {
      if (item.mouse || !item.run) continue;
      if (same(item.keys, pressed) || (item.alt && same(item.alt, pressed))) {
        item.run(api);
        return true;
      }
    }
  }
  return false;
}

/* The card in a window of its own.
 *
 * Kept separate from shortcutsCard so a caller that already has a window - a panel embedding the
 * card in a larger dialog, say - is not forced to take one it did not ask for. */
export function openShortcuts() {
  const foot = document.createElement('div');
  foot.className = 'set-foot';
  const hint = document.createElement('span');
  hint.className = 'kb-hint';
  hint.textContent = 'Press Esc to close';
  const spacer = document.createElement('span');
  spacer.className = 'spacer';
  const ok = document.createElement('button');
  ok.className = 'btn primary';
  ok.textContent = 'OK';
  ok.addEventListener('click', () => closeWindow('shortcuts'));
  foot.append(hint, spacer, ok);

  /* Sized so the whole card is TAKEN IN, not scrolled: a reference card you scroll is a page,
   * and the reference's own card holds one screen.
   *
   * That size was written as 1180x900, which is not a size - it is a bet that the screen is
   * bigger than that. In a half-width browser window the window got clamped to the viewport, the
   * third column no longer fit, fifty-five rows restacked into two, and the card whose whole
   * point is that it holds one screen came up with a scrollbar. It now asks for the room the
   * content needs and takes the smaller of that and the room there actually is, so it opens
   * whole rather than opening cropped. */
  openWindow({
    id: 'shortcuts',
    title: PHONE ? 'Gestures' : 'Keyboard Shortcuts',
    body: shortcutsCard(PHONE ? GESTURES : GROUPS),
    foot,
    w: Math.min(1000, innerWidth - 40),
    h: Math.min(700, innerHeight - 60),
    /* And then whatever height the card turned out to need - see openWindow. Below about 900px
       of width the third column stops fitting and the same fifty-five rows restack into two,
       which is taller; no single number is right for both. */
    fit: true,
  });
}
