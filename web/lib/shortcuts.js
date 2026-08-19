/* The keyboard reference card.
 *
 * This is the ONE place the keymap is written down, and the tool rows are generated from the tool
 * table rather than retyped. A reference card that is maintained separately from the handler is a
 * card that lies within a month, and a keymap you cannot trust is worse than none: you stop
 * reaching for shortcuts entirely.
 *
 * Laid out in columns the way the reference does it, so the card can be read at a glance rather
 * than scrolled.
 */

import { openWindow, closeWindow } from './window.js';
import { TOOLS } from './tools.js';

const WIN_ID = 'shortcuts';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/** A row is [keys, description]; keys is an array of chips, or nested arrays for "or". */
const DRAWING = [
  [['Ctrl', 'Z'], 'Undo'],
  [['Ctrl', 'Shift', 'Z'], 'Redo'],
  [['Ctrl', 'Y'], 'Redo (alternate)'],
  [['Ctrl', 'C'], 'Copy drawing'],
  [['Ctrl', 'V'], 'Paste drawing'],
  [['Del'], 'Delete drawing'],
  [['Esc'], 'Cancel / deselect'],
  [['Shift'], 'Hold while finishing to keep the tool armed'],
];

const NAVIGATION = [
  [['←'], 'Move chart left'],
  [['→'], 'Move chart right'],
  [['PgUp'], 'Zoom in'],
  [['PgDn'], 'Zoom out'],
  [['Home'], 'Jump to oldest'],
  [['End'], 'Reset chart'],
  [['V'], 'Lock to last candle'],
  [['C'], 'Toggle wheel mode'],
  [['X'], 'Auto price scale'],
];

const CHART = [
  [['S'], 'Open Settings'],
  [['Enter'], 'Select instrument'],
  [['+'], 'Tick multiplier up'],
  [['-'], 'Tick multiplier down'],
  [['Ctrl', 'F'], 'Maximise / restore focused window'],
  [['Ctrl', 'P'], 'Re-center all windows'],
];

const MOUSE = [
  [['Wheel'], 'Zoom in / out'],
  [['Shift', 'Wheel'], 'Scroll chart'],
  [['Wheel'], 'Over the price axis: scale price'],
  [['Drag'], 'Price axis: scale   |   double-click: auto'],
  [['Drag'], 'Pane edge: resize the indicator'],
  [['Right-click'], 'On a drawing: its own menu'],
];

/* Tool rows come from the tool table, so a tool added there appears here automatically and a
 * shortcut changed there is changed here. */
const toolRows = () =>
  TOOLS.filter((t) => t.points).map((t) => [t.key.split(' '), t.title])
    .concat([[['G'], 'Magnet mode (snap to OHLC)']]);

function section(title, rows) {
  const box = el('div', 'kb-sec');
  box.appendChild(el('div', 'kb-title', title));
  const list = el('div', 'kb-rows');
  for (const [keys, desc] of rows) {
    const row = el('div', 'kb-row');
    const chips = el('span', 'kb-keys');
    for (const k of keys) chips.appendChild(el('kbd', null, k));
    row.append(chips, el('span', 'kb-desc', desc));
    list.appendChild(row);
  }
  box.appendChild(list);
  return box;
}

export function openShortcuts() {
  const root = el('div', 'kb-root');
  root.appendChild(el('div', 'kb-head', 'Keyboard Shortcuts'));
  root.appendChild(el('div', 'kb-sub', 'liquiditycharts — chart keymap'));

  const cols = el('div', 'kb-cols');
  const c1 = el('div', 'kb-col');
  c1.append(section('Drawing', DRAWING), section('Navigation', NAVIGATION));
  const c2 = el('div', 'kb-col');
  c2.append(section('Tools', toolRows()));
  const c3 = el('div', 'kb-col');
  c3.append(section('Chart', CHART), section('Mouse & wheel', MOUSE));
  cols.append(c1, c2, c3);
  root.appendChild(cols);

  const foot = el('div', 'set-foot');
  foot.appendChild(el('span', 'kb-hint', 'Press Esc to close'));
  foot.appendChild(el('span', 'spacer'));
  const ok = el('button', 'btn primary', 'OK');
  ok.addEventListener('click', () => closeWindow(WIN_ID));
  foot.appendChild(ok);

  openWindow({ id: WIN_ID, title: 'Keyboard Shortcuts', body: root, foot, w: 900, h: 600 });
}
