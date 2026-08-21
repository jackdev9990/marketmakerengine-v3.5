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

  if (initial === 'liqmap') stepLiqmap(handlers);
  else if (initial === 'flows') stepFlows(handlers);
  else step1(handlers);
  document.body.appendChild(host);
}

export function hideNewTab() {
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
  /* Four TILES, centred on the empty stage.

     The first pass stacked four skinny text buttons in the top-left corner, which read as a
     debug menu on a blank page. A fresh tab is a decision not yet made, and the decision
     deserves the middle of the room: each choice is a rounded tile carrying its icon, its name,
     and one quiet line of what it is - the same tile grammar as the phone hub, because a grid of
     large choices is the same problem there and here.

     The two that are not built stay on the page, dimmed, saying so. A menu that hides them
     pretends the product is smaller than the reference's; a tile that fakes them pretends it is
     bigger. */
  const views = [
    { label: 'Chart', icon: 'candles', what: 'Footprint, candles, TPO', live: true, go: () => step2(handlers) },
    { label: 'Liq Map', icon: 'vwap', what: 'Hyperliquid liquidation heatmap', live: true,
      go: () => stepLiqmap(handlers) },
    { label: 'Flows', icon: 'zap', what: 'Live liquidations, every market', live: true,
      go: () => stepFlows(handlers) },
    { label: 'Web', icon: 'globe', what: 'The desk directory', live: true, go: () => stepWeb(handlers) },
    { label: 'TPO Flow', icon: 'tpoCol', what: 'Not built yet', live: false },
    { label: 'DOM', icon: 'dom', what: 'Needs the order-book panel', live: false },
  ];
  const wrap = el('div', 'newtab-tiles');
  for (const v of views) {
    const b = el('button', 'newtab-view' + (v.live ? '' : ' off'));
    b.type = 'button';
    b.appendChild(lucide(v.icon, 20));
    b.appendChild(el('span', 'newtab-name', v.label));
    b.appendChild(el('span', 'newtab-why', v.what));
    if (v.live) b.addEventListener('click', v.go);
    else { b.disabled = true; } // the tile's own 'what' line already says why
    wrap.appendChild(b);
  }
  host.appendChild(wrap);
}

/* The liquidation feed. It replaces the page for the same reason the Web directory does - there
   is no instrument to choose, the feed IS every instrument - and because a panel that IS the feed
   is what makes the split-screen layout work: chart on one side, forced exits on the other. */
function stepFlows(handlers) {
  clearSteps();
  if (handlers.onView) handlers.onView('Flows');
  renderFlows(host, { onBack: () => step1(handlers) });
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
  /* The picker opens itself; this page is what shows behind it and after a cancel. One centred
     tile to reopen it, one quiet line saying where you are, one way back. */
  const wrap = el('div', 'newtab-tiles');
  const pick = el('button', 'newtab-view');
  pick.type = 'button';
  pick.appendChild(lucide('search', 20));
  pick.appendChild(el('span', 'newtab-name', 'Instrument'));
  pick.appendChild(el('span', 'newtab-why', 'Choose what to chart'));
  pick.addEventListener('click', () => handlers.onInstrument());
  wrap.appendChild(pick);
  host.appendChild(wrap);
  const back = el('button', 'newtab-back');
  back.type = 'button';
  back.appendChild(lucide('chevronLeft', 14));
  back.appendChild(el('span', null, 'Back'));
  back.addEventListener('click', () => step1(handlers));
  host.appendChild(back);
  // the picker is the point of this page; open it without demanding a second click
  handlers.onInstrument();
}
