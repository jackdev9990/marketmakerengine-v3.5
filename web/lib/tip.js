/* The product's own tooltip - one hover language for every surface.
 *
 * Browsers answer `title` with the operating system's yellow bubble: its own font, its own
 * delay, its own corner of the screen. Inside a product that owns every other pixel, that
 * bubble is a seam - the owner's words for it were "not the native hover, a thing inside the
 * website". So this module takes the attribute over: the first time a titled element is
 * hovered, the text moves from `title` (where the browser would find it) to `data-tip`
 * (where only we look), and the card that appears is ours - the product's type, the
 * product's panel, the product's timing.
 *
 * Nothing else changes at the call sites. Everything that sets `title` today - and
 * everything that will set it next month - gets the product card for free, because the
 * takeover happens at hover time, not at build time. Code that re-sets `title` later
 * (the build stamp updates on every beacon) is re-taken on the next hover.
 *
 * Timing is the reference's: a cold hover waits long enough to prove intent; once a card
 * has shown, neighbours open warm, so reading along a toolbar does not mean waiting at
 * every stop. The rail keeps its richer card (shortcut keys, the set hint) - this one
 * skips anything the rail already owns.
 */

import { claimHover, releaseHover } from './hover-guard.js';

const COLD_MS = 420;
const WARM_MS = 70;
const WARM_WINDOW_MS = 450;

export function installTips(doc) {
  /* A document without a window - the boot verifier's stub DOM - has no pointer and will never
     hover anything. Installing nothing there is the truthful behaviour, not an error path. */
  const win = doc.defaultView;
  if (!win) return;
  let card = null;
  let timer = 0;
  let current = null;   // the element a card is showing (or pending) for
  let lastHide = 0;

  const ensureCard = () => {
    if (card && card.isConnected) return card;
    card = doc.createElement('div');
    card.className = 'tipcard';
    card.setAttribute('hidden', '');
    doc.body.appendChild(card);
    return card;
  };

  const hide = () => {
    win.clearTimeout(timer);
    timer = 0;
    if (current) current = null;
    if (card && !card.hasAttribute('hidden')) {
      card.setAttribute('hidden', '');
      lastHide = Date.now();
    }
    releaseHover(hide);
  };

  const show = (el) => {
    const text = el.getAttribute('data-tip');
    if (!text || !el.isConnected) return;
    const c = ensureCard();
    claimHover(hide);
    c.textContent = text;
    c.removeAttribute('hidden');
    // measure, then place: centred under the element, clamped to the window, above if cramped
    const r = el.getBoundingClientRect();
    const cr = c.getBoundingClientRect();
    let x = Math.round(r.left + r.width / 2 - cr.width / 2);
    x = Math.max(6, Math.min(x, win.innerWidth - cr.width - 6));
    let y = Math.round(r.bottom + 7);
    if (y + cr.height > win.innerHeight - 6) y = Math.round(r.top - cr.height - 7);
    c.style.left = x + 'px';
    c.style.top = y + 'px';
    current = el;
  };

  doc.addEventListener('pointerover', (e) => {
    /* Touch taps fire pointerover too, and a card raised by a tap has no pointerout coming to
       clear it - it would just stand there. Hover cards are for pointers that hover. */
    if (e.pointerType === 'touch') return;
    const t = e.target.closest?.('[title], [data-tip]');
    if (!t || t === current) return;
    /* the rail's own card carries shortcuts and the set hint - leave it the room */
    if (t.closest('.rail')) return;
    /* NEVER OVER AN IFRAME. A frame swallows the pointer: the parent document sees the crossing
       in and then nothing at all - no move, no out - so a card raised over a panel stands there
       until something else in the shell is touched. It was showing the frame's accessible name
       over the middle of a chart, which is both a stuck card and a label nobody asked for. */
    if (t.tagName === 'IFRAME') return;
    const titled = t.getAttribute('title');
    if (titled != null) {
      if (titled.trim()) t.setAttribute('data-tip', titled);
      t.removeAttribute('title');
    }
    if (!t.getAttribute('data-tip')) return;
    win.clearTimeout(timer);
    current = null;
    const warm = Date.now() - lastHide < WARM_WINDOW_MS || (card && !card.hasAttribute('hidden'));
    timer = win.setTimeout(() => show(t), warm ? WARM_MS : COLD_MS);
  });

  doc.addEventListener('pointerout', (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (!t) return;
    if (e.relatedTarget && t.contains(e.relatedTarget)) return;
    hide();
  });

  // a card never outlives an interaction: any press, scroll or key puts the pointer's
  // intent somewhere else
  doc.addEventListener('pointerdown', hide, true);
  doc.addEventListener('wheel', hide, { capture: true, passive: true });
  doc.addEventListener('keydown', hide, true);
  win.addEventListener('blur', hide);
}
