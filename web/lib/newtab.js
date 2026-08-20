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
export function showNewTab(handlers) {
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

  step1(handlers);
  document.body.appendChild(host);
}

export function hideNewTab() {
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
  const views = [
    { label: 'CHART', live: true, go: () => step2(handlers) },
    { label: 'WEB', live: true, go: () => stepWeb(handlers) },
    { label: 'TPO Flow', live: false, why: 'not built yet' },
    { label: 'DOM', live: false, why: 'needs the order-book panel, not built yet' },
  ];
  for (const v of views) {
    const b = el('button', 'newtab-view' + (v.live ? '' : ' off'), v.label);
    if (v.live) {
      b.addEventListener('click', v.go);
    } else {
      b.title = v.why;
      const note = el('span', 'newtab-why', v.why);
      b.appendChild(note);
    }
    host.appendChild(b);
  }
}

/* The Web directory. It replaces the page rather than opening a chart, because there is no
   instrument to choose: it is a list of other people's tools. */
function stepWeb(handlers) {
  clearSteps();
  const back = el('button', 'newtab-back', 'Back…');
  back.addEventListener('click', () => step1(handlers));
  host.appendChild(back);
  renderWebLinks(host);
}

function step2(handlers) {
  clearSteps();
  host.appendChild(el('div', 'newtab-hint', '^ Please select Instrument…'));
  const pick = el('button', 'newtab-view', 'Instrument…');
  pick.addEventListener('click', () => handlers.onInstrument());
  host.appendChild(pick);
  const back = el('button', 'newtab-back', 'Back…');
  back.addEventListener('click', () => step1(handlers));
  host.appendChild(back);
  // the picker is the point of this page; open it without demanding a second click
  handlers.onInstrument();
}
