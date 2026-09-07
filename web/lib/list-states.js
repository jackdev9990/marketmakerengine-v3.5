/* THE ONE EMPTY / LOADING / ERROR PATTERN.
 *
 * Every list on the site used to answer "nothing here" in its own dialect - a bare dim line in
 * one menu, a centered block in another, a plain "none" in a third - and the inconsistency read
 * as unfinished even where each individual choice was fine. One component now answers for all of
 * them: an icon in a soft disc, one short message, and an optional action, in that order.
 *
 *   listState({ kind, icon, message, action, onAction })
 *     kind    'empty' | 'error'  - error tints the disc red
 *     icon    any name from icons.js; pick by domain, not by decoration
 *     message one sentence. No full stop is enforced; keep the house style (plain, short)
 *     action  optional button label; onAction fires on click
 *
 *   listSkeleton(rows, { height })  - the loading state: gray bars matching the list's own row
 *     shape (disc + two lines), pulsing. Never a spinner: a spinner says "machine busy", a
 *     skeleton says "your rows are coming", and only one of those is true.
 *
 * CSS lives in panel.css (.lstate-*, .lstate-sk-*), phone overrides in mobile.css. */
import { lucide } from './icons.js';

function div(cls, tag) {
  const n = document.createElement(tag || 'div');
  n.className = cls;
  return n;
}

export function listState({ kind = 'empty', icon = 'search', message = '', action = '', onAction = null } = {}) {
  const root = div(`lstate lstate-${kind}`);
  const fig = div('lstate-fig');
  fig.appendChild(lucide(icon, 20));
  root.appendChild(fig);
  if (message) {
    const msg = div('lstate-msg');
    msg.textContent = message;
    root.appendChild(msg);
  }
  if (action) {
    const b = div('lstate-act', 'button');
    b.type = 'button';
    b.textContent = action;
    if (onAction) b.addEventListener('click', onAction);
    root.appendChild(b);
  }
  return root;
}

/** Placeholder rows matching a 44px list row: disc, full line, short line. */
export function listSkeleton(rows = 4) {
  const root = div('lstate-sk');
  for (let i = 0; i < rows; i++) {
    const row = div('lstate-sk-row');
    row.appendChild(div('lstate-sk-dot'));
    const lines = div('lstate-sk-lines');
    lines.appendChild(div('lstate-sk-bar'));
    lines.appendChild(div('lstate-sk-bar'));
    row.appendChild(lines);
    root.appendChild(row);
  }
  return root;
}
