/* DOM & Tape as a floating window.
 *
 * Everything that is actually a book now lives in dom-ladder.js, because the same ladder is what
 * the docked column on the right of the chart draws - and two implementations of an order book
 * is how one of them quietly stops matching the other. This file is the window frame and nothing
 * else: open it, hand the ladder a host element, close it, tell the chart it was closed.
 */
import { createLadder } from './dom-ladder.js';
import { openWindow, closeWindow } from './window.js';

const WIN_ID = 'domtape';

let st = null;   // { api, ladder, win, closed }

const winTitle = (api) => `DOM & Tape - ${api.symbol()} ${api.venue()}`;

/** Open (or re-point) the DOM & Tape window. Safe to call again on symbol change. */
export function openDomTape(api) {
  if (st) {
    st.api = api;
    st.ladder.repoint();
    st.win?.setTitle?.(winTitle(api));
    return;
  }

  const body = document.createElement('div');
  body.className = 'domwin-body';

  st = { api, ladder: null, win: null };

  st.win = openWindow({
    id: WIN_ID,
    title: winTitle(api),
    body,
    w: 560,
    h: 640,
    onClose: () => {
      if (!st) return;            // closed programmatically; nothing left to unwind
      st.ladder?.destroy();
      const a = st.api;
      st = null;
      a.closed();
    },
  });

  st.ladder = createLadder(body, {
    symbol: () => st.api.symbol(),
    venue: () => st.api.venue(),
    tick: () => st.api.tick(),
    get: (path) => st.api.get(path),
    set: (path, value) => st.api.set(path, value),
    time: (ts) => st.api.time(ts),
    quote: () => (st.api.quote ? st.api.quote() : ''),
    market: () => (st.api.market ? st.api.market() : ''),
    openSettings: (g) => st.api.openSettings && st.api.openSettings(g),
    colors: st.api.colors ? () => st.api.colors() : null,
    setColors: (b2, s2) => st.api.setColors && st.api.setColors(b2, s2),
  });
}

export function closeDomTape() {
  if (!st) return;
  st.ladder?.destroy();
  st = null;                      // before closeWindow: its onClose must not re-enter
  closeWindow(WIN_ID);
}

/** Re-read settings changed elsewhere. */
export function syncDomTape() {
  st?.ladder?.sync();
}
