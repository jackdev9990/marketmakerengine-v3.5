/* THE FEED'S CALENDAR.
 *
 * The first cut of "go to a day" opened the platform's own date picker from a hidden input, on the
 * reasoning that the operating system already knows about locales, week starts and keyboards and a
 * hand-drawn month grid is a second calendar to keep in step. The owner looked at it and said it
 * was cheap - and he is right, for a reason worth writing down: a native picker is the ONE surface
 * in this application that ignores its theme. It arrives in the platform's greys, at the
 * platform's size, with the platform's type, in the middle of a dark terminal. It does not matter
 * how correct it is; it is visibly not part of the product.
 *
 * So this is the month grid, drawn in the application's own control grammar - the same panel
 * chrome every dropdown uses via `showPanelAt`, the same type rungs, the same hover and latch.
 *
 * IT SHOWS WHAT THE ARCHIVE ACTUALLY HOLDS. Days before the feed started, and days after today,
 * cannot be picked: offering them and answering with an empty list is how a calendar teaches a
 * reader not to trust it. Days inside the range that have no file are dimmed rather than blocked,
 * because the archive names its files in UTC and a reader's own day straddles two of them
 * everywhere but Greenwich - a hint is honest at that precision, a hard rule is not.
 */
import { showPanelAt, closeMenus } from './menu.js';
import { lucide } from './icons.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
/* Monday first. Every venue this product sits beside runs a trading week, and a grid that starts
   on Sunday puts the weekend in the middle of it. */
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const pad = (n) => String(n).padStart(2, '0');
const key = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const todayKey = () => { const t = new Date(); return key(t.getFullYear(), t.getMonth(), t.getDate()); };

/** Monday-first index for a Date's day-of-week. */
const dowMon = (d) => (d.getDay() + 6) % 7;

/**
 * @param {object} o
 * @param {{x:number,y:number}} o.at        where the trigger is
 * @param {string|null} o.value             the day already being read, YYYY-MM-DD
 * @param {string[]} o.days                 days the archive holds, YYYY-MM-DD, sorted
 * @param {(day:string)=>void} o.onPick
 */
export function openDayPicker({ at, value, days = [], onPick }) {
  const have = new Set(days);
  const today = todayKey();
  /* The archive's floor. With nothing to go on, a month back is a bound that is honest about
     being a guess and still stops the grid offering 1970. */
  const first = days.length ? days[0] : null;
  const floor = first || key(new Date().getFullYear(), new Date().getMonth() - 1, 1);

  const body = el('div', 'dp');
  const head = el('div', 'dp-head');
  const prev = el('button', 'ctl dp-nav');
  prev.type = 'button';
  prev.setAttribute('aria-label', 'Previous month');
  prev.appendChild(lucide('chevronLeft', 13));
  const label = el('div', 'dp-month');
  const next = el('button', 'ctl dp-nav');
  next.type = 'button';
  next.setAttribute('aria-label', 'Next month');
  next.appendChild(lucide('chevronRight', 13));
  head.append(prev, label, next);
  body.appendChild(head);

  const dows = el('div', 'dp-dows');
  for (const d of WEEKDAYS) dows.appendChild(el('span', 'dp-dow', d));
  body.appendChild(dows);

  const grid = el('div', 'dp-grid');
  body.appendChild(grid);

  const foot = el('div', 'dp-foot');
  const live = el('button', 'ctl dp-live');
  live.type = 'button';
  live.textContent = 'Live';
  foot.appendChild(live);
  const span = el('span', 'dp-span');
  foot.appendChild(span);
  body.appendChild(foot);

  const start = value || today;
  let [vy, vm] = [Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1];
  /* Where the keyboard is, which starts on the day being read. */
  let cursor = start;

  function paint() {
    label.textContent = `${MONTHS[vm]} ${vy}`;
    grid.textContent = '';
    const firstOfMonth = new Date(vy, vm, 1);
    const lead = dowMon(firstOfMonth);
    const count = new Date(vy, vm + 1, 0).getDate();
    /* The tail of the previous month, drawn dim, so the weeks are whole rows. A grid with holes in
       it reads as a broken table rather than a month. */
    const prevCount = new Date(vy, vm, 0).getDate();
    for (let i = lead - 1; i >= 0; i--) grid.appendChild(outside(prevCount - i));
    for (let d = 1; d <= count; d++) grid.appendChild(cell(d));
    const trail = (7 - ((lead + count) % 7)) % 7;
    for (let i = 1; i <= trail; i++) grid.appendChild(outside(i));

    prev.disabled = key(vy, vm, 1) <= floor;
    next.disabled = key(vy, vm, 1) >= today.slice(0, 8) + '01';
    span.textContent = days.length
      ? `${days.length} day${days.length === 1 ? '' : 's'} recorded`
      : '';
  }

  function outside(n) {
    const b = el('div', 'dp-day dp-out', String(n));
    b.setAttribute('aria-hidden', 'true');
    return b;
  }

  function cell(d) {
    const k = key(vy, vm, d);
    const b = el('button', 'dp-day');
    b.type = 'button';
    b.textContent = String(d);
    b.dataset.day = k;
    const tooEarly = k < floor;
    const tooLate = k > today;
    if (tooEarly || tooLate) {
      b.disabled = true;
      b.classList.add('dp-none');
      b.setAttribute('aria-label', `${d} ${MONTHS[vm]} - nothing recorded`);
    } else {
      /* A day of tolerance either side: the files are UTC and the reader's day is not. */
      const near = have.has(k) || have.has(shift(k, -1)) || have.has(shift(k, 1));
      if (!near) b.classList.add('dp-quiet');
      if (k === today) b.classList.add('dp-today');
      if (k === value) b.classList.add('dp-sel');
      if (k === cursor) b.classList.add('dp-kb');
      b.addEventListener('click', () => { closeMenus(); onPick(k); });
    }
    return b;
  }

  const shift = (k, by) => {
    const d = new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)) + by);
    return key(d.getFullYear(), d.getMonth(), d.getDate());
  };

  const step = (by) => {
    vm += by;
    if (vm < 0) { vm = 11; vy--; }
    if (vm > 11) { vm = 0; vy++; }
    paint();
  };
  prev.addEventListener('click', (e) => { e.stopPropagation(); step(-1); });
  next.addEventListener('click', (e) => { e.stopPropagation(); step(1); });
  live.addEventListener('click', () => { closeMenus(); onPick(null); });

  paint();
  const panel = showPanelAt(at, body, 'dp-panel');

  /* ARROWS TRAVEL THE MONTH, because a grid a mouse can drive and a keyboard cannot is half a
     control. The listener dies with the panel - the panel is removed by closeMenus, and this
     checks it is still in the document before acting. */
  const onKey = (e) => {
    if (!panel.isConnected) { document.removeEventListener('keydown', onKey, true); return; }
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in moves) {
      e.preventDefault();
      e.stopPropagation();
      const nextDay = shift(cursor, moves[e.key]);
      if (nextDay < floor || nextDay > today) return;
      cursor = nextDay;
      vy = Number(cursor.slice(0, 4));
      vm = Number(cursor.slice(5, 7)) - 1;
      paint();
      panel.querySelector('.dp-kb')?.focus({ preventScroll: true });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      closeMenus();
      onPick(cursor);
    } else if (e.key === 'Escape') {
      closeMenus();
    }
  };
  document.addEventListener('keydown', onKey, true);
  panel.querySelector('.dp-kb, .dp-today')?.focus({ preventScroll: true });
  return panel;
}
