/* THE HUB: the phone's whole menu, as one summoned sheet - styled 1:1 after TradingView's
 * "Analysis hub" (the owner brought the reference and asked for the clone: true-black sheet,
 * rounded handle, 28px title, circular X, flat #1C1C1E card grids two- and three-wide, one
 * gradient-bordered CTA, uppercase section labels, dimmed cards for anything unavailable).
 * CONTENT is ours - order flow doors, not broker tools - but the visual system, spacing and
 * interaction feel are the reference's, exactly: no shadows, no glass, no colour except the
 * gradient CTA; system font; one icon vocabulary (the site's own set).
 *
 * It replaces the row-list sheet the hub used to borrow from mobile-chrome: that surface was
 * built for settings rows; this menu is a launcher, and launchers are grids.
 *
 * API is unchanged (openHub(onPick), isHubOpen, closeHub) - the dock's Menu door and the thumb
 * bar's ellipsis both land here, and every tile calls the SAME action its desktop door calls.
 */

import { lucide } from './icons.js';
import { pulse, armHapticClose } from './haptics.js';
import { VIEWS } from './views.js';

/* The layout, in the order the reference reads: a pair of hero tools, the one gradient CTA,
 * then labelled groups. cols picks the grid width per group (the reference mixes a 2-wide hero
 * row with 3-wide groups); disabled renders the card at reduced opacity instead of hiding it -
 * a menu that hides its doors teaches nobody they exist. */
const SECTIONS = () => [
  {
    cols: 2,
    items: [
      { id: 'indicators', icon: 'studies', label: 'Indicators' },
      { id: 'alerts', icon: 'bell', label: 'Price alert' },
    ],
  },
  {
    head: 'Chart',
    cols: 3,
    items: [
      { id: 'period', icon: 'clock', label: 'Period' },
      { id: 'symbol', icon: 'search', label: 'Symbol' },
      { id: 'clusterMode', icon: 'layers', label: 'Cluster type' },
      { id: 'textMode', icon: 'grid', label: 'Cluster text' },
      { id: 'candleMode', icon: 'candles', label: 'Candle type' },
      { id: 'templates', icon: 'squarePlus', label: 'Templates' },
    ],
  },
  {
    head: 'Tools',
    cols: 3,
    items: [
      { id: 'objects', icon: 'layers', label: 'Object tree' },
      { id: 'replay', icon: 'rewind', label: 'Bar replay' },
      { id: 'frvp', icon: 'frvp', label: 'Fixed range' },
      { id: 'resetScale', icon: 'resetView', label: 'Reset scale' },
      { id: 'autoScale', icon: 'fitHeight', label: 'Auto scale' },
      { id: 'now', icon: 'toEnd', label: 'Jump to now' },
    ],
  },
  {
    head: 'Views',
    cols: 3,
    items: VIEWS.map((v) => ({ id: v.action, icon: v.icon, label: v.label })),
  },
  {
    head: 'Info',
    cols: 3,
    items: [
      { id: 'theme', icon: 'sun', label: 'Theme' },
      { id: 'snapshot', icon: 'camera', label: 'Save an image' },
      { id: 'shortcuts', icon: 'keyboard', label: 'Gestures' },
      { id: 'settings', icon: 'settings', label: 'Chart settings' },
      { id: 'feedback', icon: 'send', label: 'Send feedback' },
    ],
  },
];

/* THE ONE GRADIENT ON THE SHEET: the CTA's border is a thin magenta-to-blue stroke - the
 * reference's connect/trade card, and the only colour on an otherwise monochrome surface. */
const CTA = { id: 'trade', icon: 'chevronRight', label: 'Trade' };

export const isHubOpen = () => !!document.querySelector('.ahub-back');
export function closeHub() {
  const back = document.querySelector('.ahub-back');
  if (!back) return;
  const sheet = back.querySelector('.ahub-sheet');
  /* The exit is the entrance run backwards: the sheet drops, the dim fades, then the node goes. */
  sheet.style.transition = 'transform 240ms cubic-bezier(0.32, 0.72, 0, 1)';
  sheet.style.transform = 'translateY(100%)';
  back.classList.add('closing');
  setTimeout(() => back.remove(), 240);
}

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const card = (item, onPick) => {
  const b = el('button', 'ahub-card' + (item.disabled ? ' off' : ''));
  b.type = 'button';
  b.appendChild(lucide(item.icon, 24));
  b.appendChild(el('span', 'ahub-card-label', item.label));
  b.addEventListener('click', () => {
    if (item.disabled) return;
    pulse(10);
    closeHub();
    onPick(item.id);
  });
  return b;
};

export function openHub(onPick) {
  if (isHubOpen()) { closeHub(); return; }

  const back = el('div', 'ahub-back');
  const sheet = el('div', 'ahub-sheet');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', 'Menu');

  /* The grab bar and the header are the drag surface: a finger there pulls the sheet down, and
     past ~110px (or a fast fling) it dismisses; short of that it springs home. */
  const grab = el('div', 'ahub-grab');
  sheet.appendChild(grab);

  const head = el('div', 'ahub-head');
  head.appendChild(el('h1', 'ahub-title', 'Menu'));
  const x = el('label', 'ahub-x');
  x.setAttribute('aria-label', 'Close menu');
  x.appendChild(lucide('x', 16));
  head.appendChild(x);
  sheet.appendChild(head);
  /* THE CLOSE VIBRATES, both phones: the same switch-checkbox arming every other close uses. */
  armHapticClose(x, closeHub, { stopPropagation: true });

  const body = el('div', 'ahub-body');

  for (const [i, sect] of SECTIONS().entries()) {
    /* A hairline divider before every labelled group. The gradient CTA is NOT its own group:
       it sits directly under the hero pair, the reference's connect card under its two top
       tiles, with the first divider coming after it. */
    if (i > 0) body.appendChild(el('div', 'ahub-div'));
    if (sect.head) body.appendChild(el('div', 'ahub-sect', sect.head));
    const grid = el('div', `ahub-grid c${sect.cols || 3}`);
    for (const item of sect.items) grid.appendChild(card(item, onPick));
    body.appendChild(grid);
    if (i === 0) {
      const cta = el('button', 'ahub-cta');
      cta.type = 'button';
      const chevrons = el('span', 'ahub-cta-ic');
      chevrons.appendChild(lucide(CTA.icon, 22));
      chevrons.appendChild(lucide(CTA.icon, 22));
      cta.appendChild(chevrons);
      cta.appendChild(el('span', 'ahub-cta-label', CTA.label));
      cta.addEventListener('click', () => { pulse(10); closeHub(); onPick(CTA.id); });
      body.appendChild(cta);
    }
  }
  sheet.appendChild(body);
  back.appendChild(sheet);
  document.body.appendChild(back);

  /* IN, then live: the slide-up needs one frame at translateY(100%) before the transition. */
  requestAnimationFrame(() => {
    sheet.style.transition = 'transform 320ms cubic-bezier(0.32, 0.72, 0, 1)';
    sheet.style.transform = 'translateY(0)';
  });

  /* Dismiss: a tap on the dim, Escape on a desk that borrowed the phone layout. */
  back.addEventListener('pointerdown', (e) => { if (e.target === back) closeHub(); });
  const onKey = (e) => { if (e.key === 'Escape') { closeHub(); document.removeEventListener('keydown', onKey); } };
  document.addEventListener('keydown', onKey);

  /* THE DRAG. One pointer on the grab or the header; the sheet follows the finger 1:1 downward,
     and the release either dismisses past 110px or on a fast fling, or springs home. */
  let drag = null;
  const onDown = (e) => {
    if (e.target.closest('.ahub-x')) return;
    drag = { y0: e.clientY, dy: 0, t0: performance.now() };
    sheet.style.transition = 'none';
    sheet.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e) => {
    if (!drag) return;
    drag.dy = Math.max(0, e.clientY - drag.y0);
    sheet.style.transform = `translateY(${drag.dy}px)`;
  };
  const onUp = () => {
    if (!drag) return;
    const ms = performance.now() - drag.t0;
    const fast = drag.dy > 24 && ms < 160;
    sheet.style.transition = 'transform 240ms cubic-bezier(0.32, 0.72, 0, 1)';
    if (drag.dy > 110 || fast) closeHub();
    else sheet.style.transform = 'translateY(0)';
    drag = null;
  };
  for (const surf of [grab, head]) {
    surf.addEventListener('pointerdown', onDown);
    surf.addEventListener('pointermove', onMove);
    surf.addEventListener('pointerup', onUp);
    surf.addEventListener('pointercancel', onUp);
  }
}
