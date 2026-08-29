/* The stream broker: one EventSource per distinct URL, shared by whoever is listening.
 *
 * The chart's DOM column, its tape panel, and the DOM & Tape window each opened their own
 * stream - so a chart showing its book NEXT TO the window that shows the same book held two
 * subscriptions to identical data. On HTTP/2 that is only waste; on anything that downgrades
 * to HTTP/1.1 it spends the six-connection pool that once made refreshes hang, which is why
 * this exists as a broker and not as a per-window fix.
 *
 * Sharing is by EXACT url. Two /api/dom consumers asking different depths are two different
 * conversations and stay separate; the win is every case where the parameters agree - the
 * tape always, the book whenever column and window want the same depth. The last listener
 * out closes the socket.
 *
 * KNOWN LIMITS, both deliberate:
 *   - onmessage only. A stream that speaks NAMED SSE events (the flow feed's `symbols`
 *     header event) would lose them here - such consumers keep their own EventSource.
 *   - per document. Panels are separate iframes and an EventSource cannot cross one, so
 *     this dedupes within a panel, never across the grid. Within one document a module
 *     singleton (the flow feed again) already has nothing to share.
 */

const streams = new Map(); // url -> { es, subs: Set<fn> }

/**
 * Subscribe to an SSE url. Returns the release function; the underlying EventSource closes
 * when the last subscriber releases. The handler receives the raw MessageEvent.
 */
export function acquireStream(url, onMessage) {
  let s = streams.get(url);
  if (!s) {
    const es = new EventSource(url);
    s = { es, subs: new Set() };
    es.onmessage = (ev) => {
      for (const fn of s.subs) fn(ev);
    };
    streams.set(url, s);
  }
  s.subs.add(onMessage);
  let released = false;
  return () => {
    if (released) return; // releasing twice must not strand the stream's other listeners
    released = true;
    s.subs.delete(onMessage);
    if (!s.subs.size) {
      s.es.close();
      streams.delete(url);
    }
  };
}
