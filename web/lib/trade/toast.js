/* TOASTS - HyperDiscipline's notification pattern, in this product's palette.
 *
 * His ask: "it played a sound as well when filled and a notification popped in the bottom right
 * corner. Can you transfer it here too?"
 *
 * What came across from HD is the BEHAVIOUR, which is the part that was worked out:
 *
 *   BOTTOM RIGHT, stacked upward, newest at the bottom. Out of the way of a chart, and on the same
 *   side as the panel that raises them.
 *
 *   A PENDING TOAST IS UPDATED, NOT REPLACED. "Buying $5,000 of BTC..." becomes "Bought 0.05 BTC
 *   at 109,804" in place, so an order is one line in the corner rather than three. That is HL's
 *   own pattern and HD copied it deliberately.
 *
 *   FOUR SECONDS, except an error, which stays until it is dismissed or replaced - a failure you
 *   did not read is a failure you will hit again.
 *
 *   IT EXITS BY SLIDING DOWN AND FADING, fast - 90ms, a snap rather than a glide - so a toast does
 *   not simply pop out of existence.
 *
 * What did NOT come across is HD's teal-and-cyan: these wear this product's own surfaces, and the
 * accent stripe uses the buy/sell/warn colours the charts already use.
 */
const DEFAULT_MS = 4000;
const EXIT_MS = 90;

let host = null;
let seq = 0;
const live = new Map();   // id -> { el, timer, tone }

function ensureHost(parent) {
  if (host && host.isConnected) return host;
  host = document.createElement('div');
  host.className = 'tst-host';
  host.setAttribute('aria-live', 'polite');
  (parent || document.body).appendChild(host);
  return host;
}

function dismiss(id) {
  const t = live.get(id);
  if (!t) return;
  clearTimeout(t.timer);
  live.delete(id);
  t.el.classList.add('is-out');
  setTimeout(() => t.el.remove(), EXIT_MS);
}

function arm(id, ms) {
  const t = live.get(id);
  if (!t) return;
  clearTimeout(t.timer);
  /* Zero means "stay": a pending toast waits for its own resolution, and an error waits for a
     human. Everything else has a life. */
  if (ms > 0) t.timer = setTimeout(() => dismiss(id), ms);
}

/**
 * Raise a toast. Returns its id so a pending one can be resolved in place.
 *
 * @param {string} text
 * @param {'ok'|'error'|'warn'|'pending'} tone
 * @param {{ parent?: Element, duration?: number }} opts
 */
export function toast(text, tone = 'ok', opts = {}) {
  ensureHost(opts.parent);
  const id = ++seq;
  const el = document.createElement('div');
  el.className = `tst tst-${tone}`;
  const msg = document.createElement('span');
  msg.className = 'tst-msg';
  msg.textContent = text;
  const x = document.createElement('button');
  x.className = 'tst-x';
  x.type = 'button';
  x.setAttribute('aria-label', 'Dismiss');
  x.textContent = '×';
  x.addEventListener('click', () => dismiss(id));
  el.append(msg, x);
  host.appendChild(el);
  /* One frame at the start position, so the entrance actually animates rather than being the
     element's first painted state. */
  requestAnimationFrame(() => el.classList.add('is-in'));
  live.set(id, { el, timer: 0, tone, msg });
  arm(id, opts.duration ?? (tone === 'error' || tone === 'pending' ? 0 : DEFAULT_MS));
  return id;
}

/**
 * Resolve a pending toast IN PLACE - the same line becomes the outcome, rather than a second toast
 * appearing under the first. Falls back to raising a new one if the original is already gone.
 */
export function resolveToast(id, text, tone = 'ok', opts = {}) {
  const t = live.get(id);
  if (!t) return toast(text, tone, opts);
  t.msg.textContent = text;
  t.el.className = `tst tst-${tone} is-in`;
  t.tone = tone;
  arm(id, opts.duration ?? (tone === 'error' ? 0 : DEFAULT_MS));
  return id;
}

export { dismiss as dismissToast };

/** Take every toast down - the panel closing, or the mode changing under them. */
export function clearToasts() {
  for (const id of [...live.keys()]) dismiss(id);
}
