/* Send feedback.
 *
 * One window, two fields, one button: how to reach you, what happened, Send. It posts to
 * /api/feedback, which writes a ticket to disk on the server and forwards it wherever the
 * operator has configured. The reply carries a ticket id, which is shown so a person who writes
 * in twice about the same thing has something to quote.
 *
 * Opened from the Help menu and from the status bar. It is a window like every other window here
 * - same title bar, same close box, same Escape - rather than a floating chat bubble, because a
 * support widget that looks bolted on from a SaaS kit is the first thing that would make this
 * stop looking like a tool.
 */

import { openWindow, closeWindow, isOpen, focusWindow } from './window.js';
import { softFocus } from './device.js';

const WIN_ID = 'feedback';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* What the sender was looking at, attached to the ticket so a "the chart is blank" report comes
   with the symbol, the build and the screen it was blank on. Nothing here identifies the person;
   the contact field is the only thing that does, and they typed it. */
function defaultContext() {
  const ctx = {
    /* The build lives on the title attribute now, not in the visible text - a ticket that says
       "liquiditycharts" without a number is a ticket nobody can place. */
    version: (() => {
      const n = document.getElementById('appver');
      return n?.getAttribute('data-tip') || n?.getAttribute('title') || n?.textContent || document.title || '';
    })(),
    url: location.pathname + location.hash,
    viewport: `${innerWidth}x${innerHeight}@${devicePixelRatio || 1}`,
    lang: navigator.language,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
  };
  try {
    const tabs = JSON.parse(localStorage.getItem('orderflow.tabs.v2') || 'null');
    const t = tabs?.tabs?.[tabs.active || 0];
    if (t) ctx.chart = `${t.venue}:${t.symbol} ${t.timeframe} tick ${t.tick} ${t.date || ''}`.trim();
    ctx.appearance = localStorage.getItem('orderflow.appearance.v1') || '';
  } catch { /* context is a courtesy, never a requirement */ }

  /* WHAT THE CONNECTION IS ACTUALLY DOING.
   *
   * "It says disconnected" is unanswerable from the outside: the readout is one word, the state
   * behind it lives in a document nobody else can reach, and a fresh automated browser cannot
   * reproduce a stale cache or a blocked stream by construction. So the ticket carries the state
   * itself - what the chip says, whether the live stream is open, what the last frame served, and
   * how long since anything arrived. Every field is about THIS page's plumbing; none of it is
   * about the person. */
  try {
    const doc = window.parent && window.parent !== window ? window.parent.document : document;
    ctx.conn = doc.getElementById('conn')?.textContent?.trim() || '(no readout)';
  } catch { ctx.conn = '(cross-document)'; }
  try {
    const d = window.__connDiag && window.__connDiag();
    if (d) ctx.diag = d;
  } catch { /* diagnostics are a courtesy too */ }
  return ctx;
}

async function send(payload) {
  const res = await fetch('/api/feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  let body = null;
  try { body = await res.json(); } catch { /* a non-JSON body is reported as the status below */ }
  if (!res.ok || !body?.ok) {
    throw new Error(body?.error || (res.status === 429
      ? 'Too many messages in a short time. Try again in a few minutes.'
      : `Couldn't send right now (${res.status}). Try again in a moment.`));
  }
  return body;
}

/**
 * Open the feedback window. `getContext` may return extra key/value pairs to attach (the chart
 * panel's symbol and timeframe, say); they are merged over the defaults.
 */
export function openFeedback(getContext) {
  if (isOpen(WIN_ID)) { focusWindow(WIN_ID); return; }

  const root = el('div', 'fb-root');
  /* The reference carries its own title INSIDE the sheet rather than relying on the frame's, at
     22/600 - the frame's title bar is chrome, this is the first line of the thing you came to do. */
  root.appendChild(el('div', 'fb-title', 'Feedback'));

  const contactLabel = el('label', 'fb-label', 'How should we reach out to you?');
  contactLabel.htmlFor = 'fb-contact';
  const contact = el('input', 'fb-input');
  contact.id = 'fb-contact';
  contact.type = 'text';
  contact.autocomplete = 'off';
  contact.spellcheck = false;
  contact.placeholder = 'X, Telegram, or email * (Required)';
  contact.maxLength = 200;

  /* The reference asks ONE question and lets the textarea's placeholder carry the second - two
     bold questions stacked is a form, one is a conversation. The label element stays for the
     textarea's htmlFor binding and is simply empty. */
  const bodyLabel = el('span');
  bodyLabel.htmlFor = 'fb-body';
  const body = el('textarea', 'fb-input fb-text');
  body.id = 'fb-body';
  body.rows = 7;
  body.placeholder = 'Tell us what you think…';
  body.maxLength = 4000;

  const err = el('div', 'fb-error');
  err.hidden = true;

  root.append(contactLabel, contact, bodyLabel, body, err);

  const foot = el('div', 'set-foot');
  const hint = el('span', 'kb-hint', 'Bugs and requests land with the person who builds this.');
  const spacer = el('span', 'spacer');
  const cancel = el('button', 'btn', 'Cancel');
  cancel.type = 'button';
  cancel.addEventListener('click', () => closeWindow(WIN_ID));
  const sendBtn = el('button', 'btn primary', 'Send');
  sendBtn.type = 'button';
  foot.append(hint, spacer, cancel, sendBtn);

  let sending = false;
  const refresh = () => {
    const ok = !sending && contact.value.trim().length > 0 && body.value.trim().length > 0;
    sendBtn.disabled = !ok;
    sendBtn.textContent = sending ? 'Sending…' : 'Send';
  };
  contact.addEventListener('input', refresh);
  body.addEventListener('input', refresh);
  refresh();

  const submit = async () => {
    if (sendBtn.disabled) return;
    sending = true;
    refresh();
    err.hidden = true;
    contact.disabled = body.disabled = true;
    try {
      const extra = typeof getContext === 'function' ? (getContext() || {}) : {};
      const r = await send({
        contact: contact.value.trim(),
        message: body.value.trim(),
        context: { ...defaultContext(), ...extra },
      });
      /* The confirmation replaces the form in the same window rather than closing it: a window
         that vanishes the instant Send is pressed leaves a doubt about whether it went. */
      root.innerHTML = '';
      const done = el('div', 'fb-done');
      done.append(
        el('div', 'fb-done-title', 'Thanks. We’ll read it.'),
        el('div', 'fb-done-sub', `Ticket #${r.id}. If you left a way to reach you, you’ll hear back there.`),
      );
      root.appendChild(done);
      foot.innerHTML = '';
      const close = el('button', 'btn primary', 'Close');
      close.type = 'button';
      close.addEventListener('click', () => closeWindow(WIN_ID));
      foot.append(el('span', 'spacer'), close);
      close.focus();
    } catch (e) {
      err.textContent = e?.message || 'Couldn’t send right now. Try again in a moment.';
      err.hidden = false;
      contact.disabled = body.disabled = false;
      sending = false;
      refresh();
    }
  };
  sendBtn.addEventListener('click', submit);
  // Ctrl/Cmd+Enter sends from inside the textarea, as in every mail client
  body.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); }
  });

  openWindow({
    id: WIN_ID,
    title: 'Send feedback',
    body: root,
    foot,
    /* Taller: the reference's fields are 40px and its textarea six rows at 16px with a 1.55
       leading, which does not fit a 372px sheet without the send button falling off. */
    w: 460,
    h: 470,
    resizable: false,
  });
  setTimeout(() => softFocus(contact), 0);
}
