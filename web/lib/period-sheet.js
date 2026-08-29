/* The phone's Period sheet: the one decision, at thumb size.
 *
 * The desktop Select Period window is right for a desktop - three list columns, a session picker,
 * a time zone, trade filters, tick override, and an Apply & Reload that commits the lot. Opened on
 * a 390pt phone it became the worst surface in the product: seventy controls under forty points,
 * three columns of eight-point gaps, and the two fields anyone came for buried under filters that
 * need a backfill to take effect.
 *
 * A phone changes ONE thing here, and the audit of what people actually press says which: the
 * timeframe. So that is what this sheet is - a grid of timeframes at 48 points, grouped the way a
 * trader thinks about them, with the current one lit. Bar type comes second because it changes
 * what closes a bar rather than which bars are asked for. Everything else keeps its door, one row
 * at the bottom that opens the full window for the rare visit.
 *
 * It is NOT a second implementation: picking a timeframe here runs the same two settings writes
 * and the same reload the header's quick buttons run, handed in by the caller.
 */
import { lucide } from './icons.js';
import { openSheetShell, closeSheet, isSheetOpen } from './mobile-chrome.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* The timeframes a phone offers, grouped by how a trader reaches for them. Deliberately not every
   rung the desktop lists: a phone showing thirty timeframes is the desktop window again. */
const GROUPS = [
  ['Seconds', ['1s', '5s', '15s', '30s']],
  ['Minutes', ['1m', '2m', '3m', '5m', '10m', '15m', '30m', '45m']],
  ['Hours', ['1h', '2h', '3h', '4h', '6h', '12h']],
  ['Days', ['1d', '1w', '1M']],
];

/* What closes a bar, when it is not the clock. Same list the desktop Type column carries, minus
   the unit rows - those ARE the grid above. */
const BAR_TYPES = ['Time', 'Tick', 'Volume', 'Range', 'Delta'];

let sheet = null;

export const isPeriodSheetOpen = isSheetOpen;

export function closePeriodSheet() {
  sheet = null;
  closeSheet();
}

/**
 * @param {{
 *   timeframe: () => string,
 *   barType: () => string,
 *   onPick: (label: string) => void,
 *   onBarType: (type: string) => void,
 *   onMore: () => void,
 * }} api
 */
export function openPeriodSheet(api) {
  if (isSheetOpen()) { closePeriodSheet(); return; }

  /* THE ONE SHEET, from mobile-chrome.js. This used to build the hub's markup by hand, with a
     comment saying a second sheet that looked different would read as a second product - which
     was right, and then the hub changed and there were two anyway. Backdrop, grip, head, close,
     the spring and the glass all come from the shell now, so there is one of each. */
  const shell = openSheetShell({ title: 'Period', cls: 'ps-sheet' });
  sheet = shell.sheet;
  const body = shell.body;
  body.classList.add('ps-body');

  const current = api.timeframe();
  const isTime = api.barType() === 'Time';

  for (const [title, labels] of GROUPS) {
    body.appendChild(el('div', 'ps-group', title));
    const grid = el('div', 'ps-grid');
    for (const label of labels) {
      const b = el('button', `ps-tf${isTime && label === current ? ' on' : ''}`, label);
      b.type = 'button';
      b.addEventListener('click', () => {
        api.onPick(label);
        closePeriodSheet();
      });
      grid.appendChild(b);
    }
    body.appendChild(grid);
  }

  body.appendChild(el('div', 'ps-group', 'What closes a bar'));
  const types = el('div', 'ps-grid ps-types');
  for (const t of BAR_TYPES) {
    const b = el('button', `ps-tf${api.barType() === t ? ' on' : ''}`, t);
    b.type = 'button';
    b.addEventListener('click', () => {
      api.onBarType(t);
      closePeriodSheet();
    });
    types.appendChild(b);
  }
  body.appendChild(types);

  /* The door to everything else. Named for what is behind it rather than "Advanced", which is a
     label that tells you nothing about whether what you want is in there. */
  const more = el('button', 'ps-more');
  more.type = 'button';
  more.appendChild(el('span', null, 'Session, time zone, tick and filters'));
  more.appendChild(lucide('chevronRight', 14));
  more.addEventListener('click', () => {
    closePeriodSheet();
    api.onMore();
  });
  body.appendChild(more);
}
