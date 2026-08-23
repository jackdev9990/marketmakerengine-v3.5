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

/* ------------------------------------------------------------------- card */

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/** The reference card, rendered from the same table that binds the keys. */
export function shortcutsCard() {
  const root = el('div', 'keys-root');
  const cols = el('div', 'keys-cols');
  for (const g of GROUPS) {
    const box = el('section', 'keys-group');
    box.appendChild(el('h3', null, g.title.toUpperCase()));
    for (const item of g.items) {
      const bound = !!(item.run || item.mouse);
      const row = el('div', 'keys-row' + (bound ? '' : ' keys-unbound'));
      const keys = el('span', 'keys-combo');
      item.keys.forEach((k) => keys.appendChild(el('kbd', null, k)));
      if (item.alt) {
        keys.appendChild(el('i', 'keys-or', 'or'));
        item.alt.forEach((k) => keys.appendChild(el('kbd', null, k)));
      }
      row.append(keys, el('span', 'keys-label', item.label));
      if (!bound) row.appendChild(el('span', 'keys-todo', 'not bound yet'));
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
     and the reference's own card holds one screen. */
  openWindow({
    id: 'shortcuts',
    title: 'Keyboard Shortcuts',
    body: shortcutsCard(),
    foot,
    w: 1180,
    h: 900,
  });
}
