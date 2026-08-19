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

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

let host = null;

/**
 * @param {object} handlers { onInstrument(): opens the picker, onBack(): close this tab }
 */
export function showNewTab(handlers) {
  hideNewTab();
  host = el('div', 'newtab');
  /* Cover from the top of the STAGE, measured, not assumed. The stylesheet's 96px default was
     written for one toolbar height; with the tab strip visible the stage starts lower and a
     10px band of the tool rail peeked out above the blank page - a sliver of chart chrome on a
     page whose whole point is that there is no chart yet. */
  const stage = document.querySelector('.stage');
  if (stage) host.style.top = Math.max(0, Math.round(stage.getBoundingClientRect().top)) + 'px';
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

function step1(handlers) {
  host.innerHTML = '';
  const views = [
    { label: 'CHART', live: true },
    { label: 'TPO Flow', live: false, why: 'not built yet' },
    { label: 'DOM', live: false, why: 'needs the order-book panel, not built yet' },
    { label: 'Web', live: false, why: 'not built yet' },
  ];
  for (const v of views) {
    const b = el('button', 'newtab-view' + (v.live ? '' : ' off'), v.label);
    if (v.live) {
      b.addEventListener('click', () => step2(handlers));
    } else {
      b.title = v.why;
      const note = el('span', 'newtab-why', v.why);
      b.appendChild(note);
    }
    host.appendChild(b);
  }
}

function step2(handlers) {
  host.innerHTML = '';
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
