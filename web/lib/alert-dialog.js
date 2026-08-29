/* The alert dialog, create and edit.
 *
 * The reference charting tool's flow, in its order, with its vocabulary: a condition built from a
 * source, a comparison and a value; a trigger; an expiry; a message; and a set of notification
 * channels. People arriving from it should not have to learn where anything moved to.
 *
 * What is DIFFERENT is which channels actually exist. Theirs can send email, call a webhook and
 * push to a phone, because there is an account and a server behind every alert. Ours runs in the
 * browser tab that placed it. So the channels that work are offered, and the ones that cannot are
 * shown disabled with the reason printed on them - the same rule the settings tree already
 * follows, and a better answer than a checkbox that silently does nothing.
 */

import { openWindow, closeWindow } from './window.js';
import { lucide } from './icons.js';
import { makePick } from './menu.js';
import { softFocus } from './device.js';

const WIN_ID = 'alert-edit';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* Their three, named as they name them. "Crossing" watches both directions and is the default
 * because it is the one that needs no thought about where price is standing right now. */
const CONDITIONS = [
  { id: 'cross', label: 'Crossing', note: 'Fires when price passes the level either way' },
  { id: 'above', label: 'Crossing Up', note: 'Fires when price rises through the level' },
  { id: 'below', label: 'Crossing Down', note: 'Fires when price falls through the level' },
];

const TRIGGERS = [
  { id: 'once', label: 'Once only', note: 'Triggers once when the condition is met' },
  { id: 'every', label: 'Every time', note: 'Stays armed and fires again on the next crossing' },
];

/** A labelled row: label column on the left, control on the right. */
function row(label, control, help) {
  const r = el('div', 'al-row');
  r.appendChild(el('div', 'al-label', label));
  const cell = el('div', 'al-cell');
  cell.appendChild(control);
  if (help) cell.appendChild(el('div', 'al-help', help));
  r.appendChild(cell);
  return r;
}

function picker(options, value, onPick) {
  /* The shared pick control - the OS <select> this replaced was the one platform surface in a
     dialog whose buttons, fields and colours are all the product's own. */
  return makePick(options, value, onPick, 'al-select');
}

/**
 * @param {object} api {
 *   symbol, price, lastClose,
 *   existing,                       an alert record when editing, null when creating
 *   save(draft), remove(id),
 * }
 */
export function openAlertDialog(api) {
  const cur = api.existing || null;
  const draft = {
    price: Number(cur ? cur.price : api.price) || Number(api.lastClose) || 0,
    mode: cur ? (cur.mode === 'auto' ? cur.dir : cur.mode) : 'cross',
    once: cur ? cur.once !== false : true,
    /* A month out, which is what theirs offers by default. Stored as a timestamp so an expired
       alert can be dropped without parsing a display string back into a date. */
    expiresAt: (cur && cur.expiresAt) || Date.now() + 30 * 86_400_000,
    name: (cur && cur.name) || '',
    note: (cur && cur.note) || '',
    sound: cur ? cur.sound !== false : (api.defaults?.sound !== false),
    browser: cur ? cur.browser !== false : (api.defaults?.browser !== false),
    touched: !!(cur && cur.note),
  };

  const body = el('div', 'al-root');

  /* ---- condition: source, comparison, value ---- */
  const source = el('input', 'al-input al-fixed');
  source.value = 'Price';
  source.readOnly = true;
  source.title = 'Only price alerts exist so far. Indicator and order-flow sources are not built yet.';
  body.appendChild(row('Condition', source));

  const hint = el('div', 'al-help', CONDITIONS.find((c) => c.id === draft.mode).note);
  body.appendChild(row('', picker(CONDITIONS, draft.mode, (v) => {
    draft.mode = v;
    hint.textContent = CONDITIONS.find((c) => c.id === v).note;
    syncMessage();
  }), null));
  body.appendChild(row('', hint));

  /* A TEXT field with a decimal inputmode, not `type=number`.
   *
   * A number input renders and parses through the browser's locale: on a machine set to most of
   * Europe it displays 72739,4 and hands back a string the platform's own Number() rejects. A
   * price box that silently becomes NaN for half the world is not a price box. Text plus an
   * explicit parse that accepts either separator is the same field without the trapdoor, and
   * inputmode still brings up the numeric keypad on a phone. */
  const price = el('input', 'al-input al-price');
  price.type = 'text';
  price.inputMode = 'decimal';
  price.autocomplete = 'off';
  price.spellcheck = false;
  price.value = String(draft.price);
  price.addEventListener('input', () => {
    draft.price = Number(price.value.replace(/\s/g, '').replace(',', '.'));
    price.classList.remove('al-bad');
    syncMessage();
  });
  body.appendChild(row('', price));

  /* Where a second leg would go. Not built, and it says so rather than opening a panel that
     cannot commit anything. */
  const addCond = el('button', 'al-add', '+ Add condition');
  addCond.type = 'button';
  addCond.disabled = true;
  /* The title rides a WRAPPER: a disabled button swallows pointer events, so a tooltip set on
     the button itself is a tooltip nobody can raise - and this one carries the honesty. */
  const addWrap = el('span', 'al-addwrap');
  addWrap.title = 'Multi-condition alerts need a rules engine; not built yet';
  addWrap.appendChild(addCond);
  body.appendChild(row('', addWrap));

  body.appendChild(el('div', 'al-sep'));

  /* ---- trigger, expiry ---- */
  body.appendChild(row('Trigger', picker(TRIGGERS, draft.once ? 'once' : 'every',
    (v) => { draft.once = v === 'once'; })));

  const exp = el('input', 'al-input');
  exp.type = 'date';
  exp.value = new Date(draft.expiresAt).toISOString().slice(0, 10);
  exp.addEventListener('change', () => {
    const t = Date.parse(exp.value + 'T23:59:59Z');
    if (Number.isFinite(t)) draft.expiresAt = t;
  });
  body.appendChild(row('Expiration', exp));

  /* ---- message ---- */
  const name = el('input', 'al-input');
  name.placeholder = 'Optional';
  name.value = draft.name;
  name.addEventListener('input', () => { draft.name = name.value; });
  body.appendChild(row('Alert name', name));

  const msg = el('textarea', 'al-input al-msg');
  msg.rows = 2;
  msg.addEventListener('input', () => { draft.note = msg.value; draft.touched = true; });
  body.appendChild(row('Message', msg));

  /* The message writes itself from the alert until it is edited by hand, which is what theirs
     does - and it stops being a field you must fill in to get a useful notification. */
  function syncMessage() {
    if (draft.touched) return;
    const label = CONDITIONS.find((c) => c.id === draft.mode).label;
    msg.value = api.symbol + ' ' + label + ' ' + draft.price;
    draft.note = msg.value;
  }
  syncMessage();

  body.appendChild(el('div', 'al-sep'));

  /* ---- notification channels ---- */
  const chan = (label, help, checked, onChange, disabledWhy) => {
    const wrap = el('label', 'al-chan' + (disabledWhy ? ' al-off' : ''));
    const box = el('input');
    box.type = 'checkbox';
    box.checked = !!checked && !disabledWhy;
    box.disabled = !!disabledWhy;
    box.addEventListener('change', () => onChange && onChange(box.checked));
    wrap.append(box, el('span', 'al-chan-label', label));
    wrap.appendChild(el('div', 'al-help', disabledWhy || help));
    return wrap;
  };

  const chans = el('div', 'al-chans');
  chans.appendChild(chan('Notify in this browser', 'A desktop notification from this tab',
    draft.browser, (v) => { draft.browser = v; }));
  chans.appendChild(chan('Play sound', 'An audio cue when it triggers',
    draft.sound, (v) => { draft.sound = v; }));
  chans.appendChild(chan('Send email', '', false, null,
    'Needs an account and a mail service - not built yet'));
  chans.appendChild(chan('Webhook URL', '', false, null,
    'Needs a server to call it: a browser tab cannot POST to arbitrary hosts'));
  chans.appendChild(chan('Push to phone', '', false, null,
    'Needs a mobile app - not built yet'));
  body.appendChild(row('Notifications', chans));

  /* ---- foot: delete on the left when editing, as theirs is ---- */
  const foot = el('div', 'al-foot');
  if (cur) {
    /* Icon only. A red WORD at the foot competes with Save for the eye, and the one thing this
       button must not do is look like the primary action. The bin is unmistakable and quiet. */
    const del = el('button', 'al-del');
    del.type = 'button';
    del.title = 'Delete this alert';
    del.setAttribute('aria-label', 'Delete this alert');
    del.appendChild(lucide('trash', 15));
    del.addEventListener('click', () => { api.remove(cur.id); closeWindow(WIN_ID); });
    foot.appendChild(del);
  }
  foot.appendChild(el('span', 'al-spacer'));
  const cancel = el('button', 'btn ghost', 'Cancel');
  const save = el('button', 'btn primary', cur ? 'Save' : 'Create');
  cancel.addEventListener('click', () => closeWindow(WIN_ID));
  save.addEventListener('click', () => {
    if (!Number.isFinite(draft.price) || draft.price <= 0) {
      price.classList.add('al-bad');
      softFocus(price);
      return;
    }
    api.save({ ...draft, id: cur ? cur.id : null });
    closeWindow(WIN_ID);
  });
  foot.append(cancel, save);

  openWindow({
    id: WIN_ID,
    title: (cur ? 'Edit alert on ' : 'Create alert on ') + api.symbol,
    body,
    foot,
    w: 460,
    h: 600,
  });
  requestAnimationFrame(() => softFocus(price));
}
