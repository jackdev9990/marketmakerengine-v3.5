/* The order book as a WHOLE PANEL, not a column beside a chart.
 *
 * The new-tab menu used to list DOM greyed out with "needs the order-book panel" printed on it.
 * The panel exists now, so this is that admission being paid off rather than a new feature: the
 * same ladder the chart docks on its right edge, given the whole cell.
 *
 * Why it earns a panel of its own: the split grid means four cells, and a book that can only live
 * attached to a chart cannot be one of them. A book beside a chart of the same instrument is a
 * different tool to a book beside a book of two instruments, and the second one is what a market
 * maker actually wants on a second monitor.
 *
 * It is the SAME module the docked column mounts. Two implementations of an order book is how one
 * of them quietly stops matching the other.
 */
import { createLadder } from './dom-ladder.js';
import { lucide } from './icons.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

let mounted = null;   // { wrap, ladder }

/**
 * @param {HTMLElement} host      the view page
 * @param {object} opts { onBack, api }  api is the same shape createLadder wants, plus venue/symbol
 */
export function renderBookView(host, opts) {
  closeBookView();
  const wrap = el('div', 'bookview');

  /* `panel-head` marks this as the panel's title bar: when the view is a cell in the shell's
     grid it boots bare, with no tab strip, so its header is the handle someone drags to move
     it. One class, so the page arms whichever view it mounted - see armPanelHandle. */
  const head = el('div', 'bookview-head panel-head');
  const back = el('button', 'newtab-back');
  back.type = 'button';
  back.appendChild(lucide('chevronLeft', 14));
  back.appendChild(el('span', null, 'Back'));
  back.addEventListener('click', () => opts.onBack && opts.onBack());
  head.appendChild(back);
  head.appendChild(el('span', 'bookview-sym', `${opts.api.symbol()} ${opts.api.venue()}`));
  wrap.appendChild(head);

  const body = el('div', 'bookview-body');
  wrap.appendChild(body);
  host.appendChild(wrap);

  mounted = { wrap, ladder: createLadder(body, opts.api) };
}

/** The ladder holds two streams; leaving the view has to close them. */
export function closeBookView() {
  if (!mounted) return;
  mounted.ladder.destroy();
  mounted.wrap.remove();
  mounted = null;
}
