/* The phone's own chrome: the view bar at the top, and the sheet grammar the rest of the phone
 * build now shares.
 *
 * WHY A VIEW BAR EXISTS AT ALL. On a desktop this app answers "chart beside the liquidation feed"
 * by splitting the grid - drag a tab onto a pane edge and the two stand side by side. A phone has
 * no second half of the screen to put anything in, so the same question has to be answered in
 * TIME rather than in space: one surface at a time, and a switch between them that costs one tap
 * and no thought. That is a tab bar, and it is the one piece of navigation every phone app with
 * more than one screen converges on.
 *
 * It is not a second tab system. It renders the SAME `TABS` record the desktop strip renders,
 * through the same handlers - select, close, add - so a tab opened on a phone is the tab that
 * comes back on the desktop, in the same order, on the same view.
 *
 * WHAT MAKES IT A PHONE BAR RATHER THAN A SHRUNKEN DESKTOP ONE:
 *   - the tab says WHAT IT IS with a glyph, because "15m BTCUSD Bybit" does not fit and the
 *     first thing being asked of this row is "which of these is the feed"
 *   - the close cross is on the ACTIVE tab only. Six crosses in a 390pt row is six ways to lose
 *     a tab by a thumb's width, to close something you cannot see
 *   - the active tab scrolls itself into view, because a bar you have to scroll to find your
 *     place in is worse than no bar
 *   - one row, always, even at one tab: a navigation bar that appears and disappears is a
 *     navigation bar nobody trusts. The "+" is the door to everything else.
 */

import { lucide } from './icons.js';
import { pulse, armHapticClose } from './haptics.js';
import { VIEWS, viewIcon } from './views.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* 20j, REORDER BY LONG PRESS. The owner asked for drag and drop "but only the square tabs at
 * the top" - and the strip is exactly that. Hold a tab still for 280ms and it lifts; slide it
 * past a neighbour and the neighbour slots aside; let go and the order is saved through
 * handlers.onReorder. A tap never arms the drag (it arms on a still hold, so taps and the
 * strip's own scroll keep every gesture they had), the active tab's cross is a close button
 * and not a handle, and the drop swallows the click a lifted finger would fire through the
 * button behind it. */
const reorder = { sup: false };

function wireTabReorder(b, i, scroller, state, handlers) {
  if (state.tabs.length < 2 || typeof handlers.onReorder !== 'function') return;
  let sx = 0, sy = 0, pid = -1, timer = 0, live = false, rects = null, to = i;

  const measure = () => {
    rects = [...scroller.children].map((n) => ({ n, x: n.offsetLeft, w: n.offsetWidth }));
  };
  /* Where original index k sits once the dragged tab is imagined at slot `to`: everything
     between its home and its target steps over by one slot. */
  const slotOf = (k) => (k > i && k <= to ? k - 1 : k < i && k >= to ? k + 1 : k);

  const lift = (e) => {
    live = true;
    pid = e.pointerId;
    try { b.setPointerCapture(pid); } catch { /* the drag works uncaptured too */ }
    measure();
    to = i;
    scroller.style.overflow = 'hidden';   /* the strip's own scroll stands down while a tab is up */
    b.classList.add('mtab-drag');
    pulse(18);
  };
  const drop = () => {
    clearTimeout(timer);   /* a plain tap lifts nothing - the armed hold dies with the pointer */
    if (!live) return;
    live = false;
    clearTimeout(timer);
    scroller.style.overflow = '';
    for (const r of rects || []) r.n.style.transform = '';
    b.classList.remove('mtab-drag');
    if (to !== i) {
      reorder.sup = true;
      setTimeout(() => { reorder.sup = false; }, 150);
      handlers.onReorder(i, to);
    }
  };

  b.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.mtab-x')) return;   /* the cross closes the tab; it is not a handle */
    pid = e.pointerId; sx = e.clientX; sy = e.clientY;
    clearTimeout(timer);
    timer = setTimeout(() => lift(e), 280);
  });
  b.addEventListener('pointermove', (e) => {
    if (!live) {
      if (e.pointerId === pid && (Math.abs(e.clientX - sx) > 9 || Math.abs(e.clientY - sy) > 9)) clearTimeout(timer);
      return;
    }
    if (e.pointerId !== pid) return;
    const dx = e.clientX - sx;
    b.style.transform = `translateX(${dx}px) scale(1.07)`;
    /* The lifted tab's centre against every slot but its own: a crossing hands the slot over
       and the neighbours re-slot around it. The slot rectangles are the strip at rest - the
       neighbours' own slides are only costume, the slots are the arithmetic. */
    const me = rects[i];
    const centre = me.x + me.w / 2 + dx;
    let changed = false;
    for (let s = 0; s < rects.length; s++) {
      if (s === to) continue;
      const r = rects[s];
      if (centre >= r.x && centre < r.x + r.w) { to = s; changed = true; break; }
    }
    if (changed) {
      for (let k = 0; k < rects.length; k++) {
        if (k === i) continue;
        const r = rects[slotOf(k)];
        rects[k].n.style.transform = `translateX(${r.x - rects[k].x}px)`;
      }
    }
  });
  b.addEventListener('pointerup', drop);
  b.addEventListener('pointercancel', drop);
}

/* A chart tab's label. The instrument, with the quote currency dropped - BTCUSD, BTCUSDT and
 * BTCUSDC are three different contracts and one word of a phone tab, and the venue below the
 * chart already says which. The period rides in its own chip, the way the desktop strip carries
 * it, because two tabs on one instrument differ by exactly that. */
const shortSymbol = (sym) => String(sym || '')
  .replace(/[-_]?(USDT|USDC|USD|PERP)$/i, '')
  .slice(0, 7) || '—';

/**
 * THE DOCK: a second bottom row, under the bar it sits on, so the foot carries TWO rows - the
 * chart's own controls above, and below them three destinations that out to be reachable from
 * anywhere: the watchlist, the chart, the menu. Each is an icon with its name in small white
 * text beneath it, plain, the way the wheel's words are plain. It is a different DRAWING of the
 * same navigation the strip offers, not a second system: Watchlist opens (or returns to) the
 * watchlist tab, Chart returns to whatever chart is running, Menu is the hub the strip's "..."
 * opens.
 *
 * @param {HTMLElement} host
 * @param {{onWatchlist:Function,onChart:Function,onMenu:Function,isChart:Function}} handlers
 */
export function renderDock(host, handlers) {
  if (!host) return;
  host.innerHTML = '';
  const btns = {};
  const items = [
    ['watchlist', 'star', 'Watchlist', handlers.onWatchlist],
    ['chart', 'candles', 'Chart', handlers.onChart],
    ['menu', 'ellipsis', 'Menu', handlers.onMenu],
  ];
  for (const [key, icon, label, fn] of items) {
    const b = el('button', 'dock-btn');
    b.type = 'button';
    b.dataset.dock = key;
    b.appendChild(lucide(icon, 21));
    b.appendChild(el('span', 'dock-label', label));
    b.addEventListener('click', () => { if (fn) fn(); });
    host.appendChild(b);
    btns[key] = b;
  }
  return {
    /* Which door is lit: the watchlist while a view page is up, the chart while the chart is.
       Rebuilt with the rest of the chrome, so this just reads the live state. */
    update() {
      const viewOpen = !!document.querySelector('.newtab');
      btns.watchlist.classList.toggle('on', viewOpen);
      btns.chart.classList.toggle('on', !viewOpen && !!(handlers.isChart && handlers.isChart()));
    },
  };
}

/**
 * @param {HTMLElement} host
 * @param {{tabs:Array,active:number}} state
 * @param {{onSelect:Function,onClose:Function,onAdd:Function,onMenu:Function,activePeriod:Function}} handlers
 */
export function renderMobileTabs(host, state, handlers) {
  if (!host) return;
  host.innerHTML = '';

  const scroller = el('div', 'mtabs-scroll');
  state.tabs.forEach((t, i) => {
    const on = i === state.active;
    const b = el('button', 'mtab' + (on ? ' on' : ''));
    b.type = 'button';
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.setAttribute('role', 'tab');

    const isView = !!t.view;
    b.appendChild(lucide(isView ? viewIcon(t.view) : 'candles', 15));

    if (isView) {
      b.appendChild(el('span', 'mtab-label', t.name || 'View'));
    } else if (t.fresh && !t.symbol) {
      /* A FRESH TAB HAS NO PERIOD - there is no chart on it yet, so "15m New Tab" named a chart
         that did not exist. The strip says New Tab, bare, until something real runs on it. */
      b.appendChild(el('span', 'mtab-label', t.name || 'New Tab'));
    } else {
      /* The running period, not the stored one: a tab on Range bars stores a timeframe it is not
         using, and a chip that says 15m over a range chart is the tab lying about itself. */
      const period = (on && handlers.activePeriod) ? handlers.activePeriod() : t.timeframe;
      b.appendChild(el('span', 'mtab-tf', period || ''));
      b.appendChild(el('span', 'mtab-label', t.name || shortSymbol(t.symbol)));
    }

    /* The cross, on the active tab only - see the header. It is a real 34pt target sitting
       inside the tab rather than a 12pt glyph beside the label. A LABEL, not a button or span:
       the hidden switch-checkbox inside it is what fires iOS's own haptic on a real touch
       (armHapticClose) - Apple disabled navigator.vibrate in Safari tabs. */
    if (on) {
      const x = el('label', 'mtab-x');
      x.setAttribute('role', 'button');
      x.setAttribute('aria-label', 'Close this view');
      x.appendChild(lucide('x', 13));
      armHapticClose(x, () => handlers.onClose(i), { stopPropagation: true });
      b.appendChild(x);
    }

    wireTabReorder(b, i, scroller, state, handlers);
    b.addEventListener('click', () => {
      /* A drop fires a click too - the drag ate the gesture, the switch must not have it. */
      if (reorder.sup) return;
      if (i !== state.active) handlers.onSelect(i);
    });
    scroller.appendChild(b);
  });
  host.appendChild(scroller);

  const add = el('button', 'mtabs-btn mtabs-add');
  add.type = 'button';
  add.setAttribute('aria-label', 'Open a view');
  add.appendChild(lucide('plus', 17));
  add.addEventListener('click', () => handlers.onAdd());
  host.appendChild(add);

  /* THE MENU LIVES ON THE BAR THAT IS ALWAYS THERE.
   *
   * The hub's other door is in the action bar at the thumb, which belongs to the chart and stands
   * down on a view - correctly, since draw, undo and full screen are all about a chart that is
   * not on screen. The toolbar goes with it for the same reason. So while the news feed or the
   * liquidation feed was open there was no way to reach the theme, the shortcuts, feedback, or
   * anything else in the hub without switching back to a chart tab first. This row is the only
   * chrome that is drawn on every surface, which makes it the place the app menu belongs. */
  const menu = el('button', 'mtabs-btn mtabs-more');
  menu.type = 'button';
  menu.setAttribute('aria-label', 'Menu');
  menu.appendChild(lucide('ellipsis', 17));
  menu.addEventListener('click', () => handlers.onMenu());
  host.appendChild(menu);

  /* Put the active tab where a thumb can see it. Without this, opening a fifth view leaves the
     bar showing the first three and the thing you just asked for off the right edge. */
  const live = scroller.querySelector('.mtab.on');
  if (live && typeof live.scrollIntoView === 'function') {
    live.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

/* -------------------------------------------------------------------------- the sheet grammar */

let sheet = null;
let backdrop = null;

export const isSheetOpen = () => !!sheet;

export function closeSheet() {
  if (backdrop) { backdrop.remove(); backdrop = null; }
  if (sheet) { sheet.remove(); sheet = null; }
}

/**
 * The sheet itself, empty, for the surfaces that fill it with something other than a list - the
 * period sheet's grids of chips, for one. Returns the body to append into and the way to close.
 *
 * It exists so there is exactly ONE bottom sheet on this device. There were two: this and the
 * hub's, which the period sheet borrowed with a comment saying "a second sheet that looked
 * different would read as a second product" - and then the hub grew a third when it stopped
 * being a grid. Same material, same grip, same head, same spring, one place to change them.
 *
 * @param {{title:string, cls?:string}} spec
 */
export function openSheetShell(spec) {
  closeSheet();

  backdrop = el('div', 'msheet-back');
  backdrop.addEventListener('click', closeSheet);

  sheet = el('div', 'msheet' + (spec.cls ? ` ${spec.cls}` : ''));
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', spec.title || 'Menu');

  const grip = el('div', 'msheet-grip');
  grip.setAttribute('aria-hidden', 'true');
  sheet.appendChild(grip);

  const head = el('div', 'msheet-head');
  head.appendChild(el('h2', 'msheet-title', spec.title || ''));
  /* Same haptic contract as the tab cross: a label over a hidden switch, so an iPhone ticks. */
  const close = el('label', 'msheet-close');
  close.setAttribute('aria-label', 'Close');
  close.appendChild(lucide('x', 16));
  armHapticClose(close, closeSheet);
  head.appendChild(close);
  sheet.appendChild(head);

  const body = el('div', 'msheet-body');
  sheet.appendChild(body);

  document.body.append(backdrop, sheet);

  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    closeSheet();
    document.removeEventListener('keydown', onKey);
  };
  document.addEventListener('keydown', onKey);

  return { sheet, body, close: closeSheet };
}

/**
 * A bottom sheet of LABELLED ROWS.
 *
 * The hub shipped as a grid of tiles: twenty of them, each carrying an icon, a name and a
 * sentence, at about 135 points a tile. That is three screens of scrolling to reach Theme, which
 * is the whole of "I don't know where to change it" - and a two-column grid is the one layout
 * where scanning for a word means reading in a zig-zag.
 *
 * A row is 52 points, so the same twenty fit in one screen and a bit. Rows also scan straight
 * down, which is what you do when you are looking for a name you already know.
 *
 * @param {{title:string, groups:Array<{head:string, items:Array}>, onPick:Function}} spec
 */
export function openListSheet(spec) {
  const { body } = openSheetShell({ title: spec.title });

  for (const group of spec.groups) {
    if (group.head) body.appendChild(el('div', 'msheet-section', group.head.toUpperCase()));
    const list = el('div', 'msheet-list');
    for (const item of group.items) {
      const row = el('button', 'msheet-row' + (item.on ? ' on' : ''));
      row.type = 'button';
      /* `icon: null` means the row does not want one. A glyph repeated down a list where it says
         nothing - the same square beside x1, x2, x3 - is decoration standing where information
         should be, which is most of what makes a menu look generated. */
      if (item.icon !== null) row.appendChild(lucide(item.icon || 'grid', 17));
      else row.classList.add('msheet-row-plain');
      row.appendChild(el('span', 'msheet-label', item.label));
      /* The value, where the row HAS one - "Dark", "15m", "x10". A settings row that does not
         say what it is currently set to makes you open it to find out, which on a phone is two
         taps and a sheet animation to read one word. */
      if (item.value != null) row.appendChild(el('span', 'msheet-value', String(item.value)));
      if (item.on) row.appendChild(lucide('check', 15));
      row.addEventListener('click', () => {
        closeSheet();
        spec.onPick(item.id);
      });
      list.appendChild(row);
    }
    body.appendChild(list);
  }

  /* PUT THE CURRENT ANSWER ON SCREEN. A ladder of twenty rungs opens at the top; the one you are
     standing on can be fifteen rows down, so the sheet says nothing about where you are until
     you scroll looking for it. */
  const here = body.querySelector('.msheet-row.on');
  if (here && typeof here.scrollIntoView === 'function') {
    here.scrollIntoView({ block: 'center' });
  }
}

/**
 * The "+" on the view bar: what a new tab can be.
 * @param {(id: string) => void} onPick  a chromeApi action id, or 'chartTab'
 */
export function openViewSheet(onPick) {
  openListSheet({
    title: 'Open',
    groups: [
      { head: 'Chart', items: [{ id: 'chartTab', icon: 'candles', label: 'New chart' }] },
      { head: 'Views', items: VIEWS.map((v) => ({ id: v.action, icon: v.icon, label: v.label })) },
    ],
    onPick,
  });
}
