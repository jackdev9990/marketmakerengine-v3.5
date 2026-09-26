/* The alert dialog, create and edit.
 *
 * The reference charting tool's flow, in its order, with its vocabulary: a condition built from a
 * source, a comparison and a value; a trigger; an expiry; a message; and a set of notification
 * channels. People arriving from it should not have to learn where anything moved to.
 *
 * Two honesty rules shaped what is NOT here. The source field is gone rather than a dead input
 * reading "Price": the reference shows a source picker because it has dozens of sources, and we
 * have exactly one - restating it in a read-only box is a row that does nothing. And the channel
 * list offers only what a browser tab can actually do, with the ones that need an account and a
 * server named once, in one line, instead of three checkboxes that silently do nothing.
 */

import { openWindow, closeWindow } from './window.js';
import { lucide } from './icons.js';
import { makePick } from './menu.js';
import { softFocus } from './device.js';

const WIN_ID = 'alert-edit';
const DAY = 86_400_000;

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

/* The expiries offered, as offsets from now. Their tool defaults to a month out and so do we. */
const EXPIRIES = [
  { id: '1d', label: '1 day', ms: 1 * DAY },
  { id: '1w', label: '1 week', ms: 7 * DAY },
  { id: '1m', label: '1 month', ms: 30 * DAY },
  { id: '3m', label: '3 months', ms: 90 * DAY },
  { id: 'none', label: 'No expiry', ms: null },
];

/** Which preset a stored timestamp is, within half a day of slop; 'custom' when none of them. */
function expiryPreset(expiresAt) {
  if (expiresAt == null) return 'none';
  const now = Date.now();
  for (const e of EXPIRIES) {
    if (e.ms != null && Math.abs(expiresAt - (now + e.ms)) < DAY / 2) return e.id;
  }
  return 'custom';
}

/** A labelled row: label column on the left, control on the right. The label carries a tooltip
 *  rather than a printed help line - a form that explains every field in grey 10px prose is a
 *  form someone is reading instead of using (21z.25; 21z.28 moved the last printed line here). */
function row(label, control, tip) {
  const r = el('div', 'al-row');
  const lab = el('div', 'al-label', label);
  if (tip) lab.title = tip;
  r.appendChild(lab);
  const cell = el('div', 'al-cell');
  cell.appendChild(control);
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
 *   symbol, price, lastClose, fmt(price),
 *   existing,                       an alert record when editing, null when creating
 *   save(draft), remove(id),
 * }
 */
export function openAlertDialog(api) {
  const cur = api.existing || null;
  const fmt = api.fmt || ((p) => String(p));
  const draft = {
    price: Number(cur ? cur.price : api.price) || Number(api.lastClose) || 0,
    mode: cur ? (cur.mode === 'auto' ? cur.dir : cur.mode) : 'cross',
    once: cur ? cur.once !== false : true,
    /* Stored as a timestamp so an expired alert can be dropped without parsing a display string
       back into a date. A month out, which is what theirs offers by default. */
    expiresAt: cur ? (cur.expiresAt ?? null) : Date.now() + 30 * DAY,
    name: (cur && cur.name) || '',
    note: (cur && cur.note) || '',
    sound: cur ? cur.sound !== false : (api.defaults?.sound !== false),
    browser: cur ? cur.browser !== false : (api.defaults?.browser !== false),
    touched: !!(cur && cur.note),
  };
  let expiryMode = expiryPreset(draft.expiresAt);

  const body = el('div', 'al-root');

  /* ---- condition: comparison and value, one row ---- */
  /* The comparison's one-line description rides the pick as a tooltip, not as a printed row -
     a form that explains every field in grey 10px prose is a form someone is reading instead of
     using. The distance hint stays visible: it is live data, not documentation. */
  const dist = el('div', 'al-dist');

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
  price.value = fmt(draft.price);

  const condPick = picker(CONDITIONS, draft.mode, (v) => {
    draft.mode = v;
    condPick.title = CONDITIONS.find((c) => c.id === v).note;
    syncMessage();
  });
  condPick.title = CONDITIONS.find((c) => c.id === draft.mode).note;

  const cond = el('div', 'al-cond');
  cond.append(condPick, price);
  const condCell = el('div', 'al-cell');
  condCell.appendChild(cond);


  /* How far the level sits from where the market is, in the axis's own numbers - the reading that
     turns "a price" into "a price worth watching". */
  function syncDist() {
    const last = Number(api.lastClose);
    if (!Number.isFinite(draft.price) || !Number.isFinite(last) || last <= 0) {
      dist.textContent = '';
      return;
    }
    const d = draft.price - last;
    if (Math.abs(d) < last * 1e-9) {
      dist.textContent = 'at the last close';
      return;
    }
    const pct = (d / last) * 100;
    const side = d > 0 ? 'above' : 'below';
    dist.textContent =
      `${fmt(Math.abs(d))} ${side} the last close \u00b7 ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
  }

  price.addEventListener('input', () => {
    draft.price = Number(price.value.replace(/\s/g, '').replace(',', '.'));
    price.classList.remove('al-bad');
    syncMessage();
    syncDist();
  });
  condCell.appendChild(dist);
  body.appendChild(row('Condition', condCell));
  syncDist();

  body.appendChild(el('div', 'al-sep'));

  /* ---- trigger, expiry ---- */
  body.appendChild(row('Trigger', picker(TRIGGERS, draft.once ? 'once' : 'every',
    (v) => { draft.once = v === 'once'; })));

  /* Expiry is a choice of horizons, not a calendar field: the OS date picker renders its own
     light-theme chrome in the middle of a dark dialog, and nobody plans an alert around a specific
     Tuesday - they think "for a week". A stored alert matching no preset shows as Custom, with
     the date field beside it. */
  const expWrap = el('div', 'al-cell');
  const customWrap = el('div', 'al-custom');
  /* what happens at the end rides the pick as a tooltip, like every other one-liner here */
  const paintExpHelp = () => {
    expPick.title =
      draft.expiresAt == null ? 'Stays armed until deleted' : 'Dropped once it expires';
  };
  const expPick = picker(
    [...EXPIRIES.map((e) => ({ id: e.id, label: e.label })), { id: 'custom', label: 'Custom' }],
    expiryMode,
    (v) => {
      expiryMode = v;
      const preset = EXPIRIES.find((e) => e.id === v);
      draft.expiresAt = preset ? (preset.ms != null ? Date.now() + preset.ms : null) : draft.expiresAt;
      customWrap.style.display = v === 'custom' ? '' : 'none';
      paintExpHelp();
    },
  );
  const custom = el('input', 'al-input al-custom-date');
  custom.type = 'text';
  custom.inputMode = 'numeric';
  custom.placeholder = 'YYYY-MM-DD';
  custom.autocomplete = 'off';
  custom.spellcheck = false;
  if (expiryMode === 'custom') {
    custom.value = new Date(draft.expiresAt).toISOString().slice(0, 10);
  } else {
    customWrap.style.display = 'none';
  }
  custom.addEventListener('change', () => {
    const t = Date.parse(custom.value.trim() + 'T23:59:59Z');
    if (Number.isFinite(t)) draft.expiresAt = t;
  });
  customWrap.appendChild(custom);
  expWrap.append(expPick, customWrap);
  paintExpHelp();
  body.appendChild(row('Expiration', expWrap));

  body.appendChild(el('div', 'al-sep'));


  /* ---- message ---- */
  /* The separate "Alert name" field is gone. The message already writes itself from the alert
     and the list shows the note first, so two fields for one sentence was bulk nobody needed.
     An old alert's stored name rides along untouched - draft.name is never cleared here. */
  const msg = el('textarea', 'al-input al-msg');
  msg.rows = 2;
  /* An edited alert that already carries a note must SEE it: syncMessage early-returns for a
     hand-touched message, which used to leave this box empty over a note the record held. */
  msg.value = draft.note;
  msg.addEventListener('input', () => { draft.note = msg.value; draft.touched = true; });
  body.appendChild(row('Message', msg));

  /* The message writes itself from the alert until it is edited by hand, which is what theirs
     does - and it stops being a field you must fill in to get a useful notification. */
  function syncMessage() {
    if (draft.touched) return;
    const label = CONDITIONS.find((c) => c.id === draft.mode).label;
    msg.value = api.symbol + ' ' + label + ' ' + fmt(draft.price);
    draft.note = msg.value;
  }
  syncMessage();

  body.appendChild(el('div', 'al-sep'));

  /* ---- notification channels ---- */
  const chan = (label, help, checked, onChange) => {
    const wrap = el('label', 'al-chan');
    wrap.title = help;
    const box = el('input');
    box.type = 'checkbox';
    box.className = 'fld-input';
    box.checked = !!checked;
    box.addEventListener('change', () => onChange && onChange(box.checked));
    wrap.append(box, el('span', 'al-chan-label', label));
    return wrap;
  };

  const chans = el('div', 'al-chans');
  chans.appendChild(chan('Notify in this browser', 'A desktop notification from this tab',
    draft.browser, (v) => { draft.browser = v; }));
  chans.appendChild(chan('Play sound', 'An audio cue when it triggers',
    draft.sound, (v) => { draft.sound = v; }));
  /* The channels that need an account and a server say so once - on the row's label as a
     tooltip, not as a third line of printed prose at the foot of the form. */
  body.appendChild(row('Notifications', chans,
    'Email, webhook and phone push need an account on a server \u2014 not built yet.'));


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
    if (expiryMode === 'custom' && !Number.isFinite(draft.expiresAt)) {
      custom.classList.add('al-bad');
      softFocus(custom);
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
    w: 420,
    h: 444,
  });
  requestAnimationFrame(() => softFocus(price));
}

