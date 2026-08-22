/* The new-tab page: what a "+" gives you before an instrument is chosen.
 *
 * The reference tool's flow, which the owner asked for by number: (1) a fresh tab opens BLANK with
 * the view types on it, (2) choosing Chart shows "Please select Instrument", (3) the instrument
 * window picks the asset - and only then does the tab become a chart. The old behaviour cloned the
 * active tab and floated the picker over it, which reads as "it copied my chart" with an
 * interruption on top, when the intent of a new tab is a decision not yet made.
 *
 * TPO Flow, DOM and Web are shown where they live in the flow and say plainly that they are not
 * built - a visible admission beats a menu that pretends the product is smaller than the
 * reference's.
 */

import { renderWebLinks } from './weblinks.js';
import { renderFlows, closeFlows } from './flows-view.js';
import { renderWalletView, closeWalletView } from './wallet-view.js';
import { renderLiqmap, closeLiqmapView } from './liqmap-view.js';
import { lucide } from './icons.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

let host = null;

/**
 * @param {object} handlers { onInstrument(): opens the picker, onClose(): close this tab }
 */
export function showNewTab(handlers, initial) {
  hideNewTab();
  host = el('div', 'newtab');
  /* The chart's toolbar belongs to the chart. A symbol, a set of timeframes, a tick size and a
     row of indicator chips describe something this page does not have, and leaving them standing
     over the map or the feed makes a view look like a chart that failed to load. The tab strip
     stays - that is how you leave. */
  document.body.classList.add('view-page');

  /* It covers the STAGE, and only the stage.
   *
   * It used to be pinned `inset: top 0 0 0` - measured at the top, and glued to the bottom of the
   * window. That was right while the tab strip was above the chart. The strip is at the foot now,
   * so the blank page was laid straight over it: the tabs were still there, still live, and
   * unclickable behind an opaque sheet, with no way back to the chart you came from.
   *
   * Measuring both edges means the page can never cover a control again, whatever moves next. */
  const stage = document.querySelector('.stage');
  if (stage) {
    const r = stage.getBoundingClientRect();
    host.style.top = `${Math.max(0, Math.round(r.top))}px`;
    host.style.bottom = `${Math.max(0, Math.round(innerHeight - r.bottom))}px`;
  }

  /* A way out, on the first step as well as the second. Step one offered four view types and no
     cancel, so a tab opened by a mis-click could only be left by choosing something. */
  const close = el('button', 'newtab-close');
  close.type = 'button';
  close.title = 'Close this tab';
  close.setAttribute('aria-label', 'Close this tab');
  close.appendChild(lucide('x', 15));
  close.addEventListener('click', () => { if (handlers.onClose) handlers.onClose(); });
  host.appendChild(close);

  if (initial && initial.startsWith('wallet:')) stepWallet(handlers, initial.slice(7));
  else if (initial === 'liqmap') stepLiqmap(handlers);
  else if (initial === 'flows') stepFlows(handlers);
  else step1(handlers);
  document.body.appendChild(host);
}

export function hideNewTab() {
  document.body.classList.remove('view-page');
  closeWalletView();
  /* The feed holds a live stream and the map holds a refresh timer; leaving the page has to
     close both, or a tab that became a chart keeps working for a view nobody can see. */
  closeFlows();
  closeLiqmapView();
  if (host) {
    host.remove();
    host = null;
  }
}

export const newTabVisible = () => !!host;

/** Empty the page WITHOUT removing the close button, which lives outside the step flow. */
function clearSteps() {
  for (const n of [...host.children]) if (!n.classList.contains('newtab-close')) n.remove();
}

function step1(handlers) {
  clearSteps();
  if (handlers.onView) handlers.onView(null);
  /* The reference's own new-tab grammar, at the owner's word: a compact menu in the corner -
     "not a box" - where each row is a view. The centred tile grid read as a landing page;
     this reads as a chart waiting to be told what it is. */
  const menu = el('div', 'newtab-menu');
  const views = [
    { label: 'Chart', icon: 'candles', live: true, go: () => step2(handlers) },
    { label: 'Liq Map', icon: 'vwap', live: true, go: () => stepLiqmap(handlers) },
    { label: 'Flows', icon: 'zap', live: true, go: () => stepFlows(handlers) },
    { label: 'Web', icon: 'globe', live: true, go: () => stepWeb(handlers) },
    { label: 'TPO Flow', icon: 'tpoCol', live: false, why: 'not built yet' },
    { label: 'DOM', icon: 'dom', live: false, why: 'needs the order-book panel' },
  ];
  for (const v of views) {
    const row = el('button', 'newtab-mrow' + (v.live ? '' : ' off'));
    row.type = 'button';
    row.appendChild(lucide(v.icon, 16));
    row.appendChild(el('span', 'newtab-mlabel', v.label));
    if (!v.live) row.appendChild(el('span', 'newtab-mwhy', v.why));
    if (v.live) row.addEventListener('click', v.go);
    else row.disabled = true;
    menu.appendChild(row);
  }
  host.appendChild(menu);
}

/* The wallet tracker is a PAGE in the build this is ported from, not a floating window - a
   header, four tiles, a segmented tab bar and an eleven-column table do not fit in a panel, and
   trying was the reason it read as a different product. It is a view, like the map and the feed. */
export function stepWallet(handlers, address) {
  clearSteps();
  if (handlers.onView) handlers.onView('Wallet');
  renderWalletView(host, { address, onBack: () => step1(handlers) });
}

function stepFlows(handlers) {
  clearSteps();
  if (handlers.onView) handlers.onView('Flows');
  /* A row names the wallet that took the liquidation, and the wallet inspector is already here -
     so the feed hands the address straight to it rather than making that a copy-paste. */
  renderFlows(host, {
    onBack: () => step1(handlers),
    onWallet: (addr) => { if (handlers.onWallet) handlers.onWallet(addr); },
  });
}

/* The Liquidation Map - the HyperDiscipline heatmap as a panel-filling view. It replaces the
   page for the same reason Flows does: the map is not an overlay on a chart, it IS the view,
   and a panel that is the map is what makes chart-beside-map layouts real. */
function stepLiqmap(handlers, coin) {
  clearSteps();
  if (handlers.onView) handlers.onView('Liq Map');
  renderLiqmap(host, { onBack: () => step1(handlers), coin: coin || handlers.liqmapCoin });
}

/* The Web directory. It replaces the page rather than opening a chart, because there is no
   instrument to choose: it is a list of other people's tools. */
function stepWeb(handlers) {
  clearSteps();
  const back = el('button', 'newtab-back');
  back.type = 'button';
  back.appendChild(lucide('chevronLeft', 14));
  back.appendChild(el('span', null, 'Back'));
  back.addEventListener('click', () => step1(handlers));
  host.appendChild(back);
  renderWebLinks(host);
}

function step2(handlers) {
  clearSteps();
  /* Slim, like the reference: a quiet prompt and a way back - no boxed tile standing in an
     empty room. The picker opens itself; CANCELLING it returns to the menu instead of
     stranding this page ("only a single box and Back underneath - I don't want that flow"). */
  const hint = el('div', 'newtab-hint', 'Please select an instrument…');
  host.appendChild(hint);
  const back = el('button', 'newtab-back');
  back.type = 'button';
  back.appendChild(lucide('chevronLeft', 14));
  back.appendChild(el('span', null, 'Back'));
  back.addEventListener('click', () => step1(handlers));
  host.appendChild(back);
  handlers.onInstrument({ onCancel: () => { if (newTabVisible()) step1(handlers); } });
}
