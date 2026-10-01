/* The alerts manager: one window that answers "what is armed, what fired, what did I set".
 *
 * Before this the toolbar bell could only open the create dialog, so the only way to review alerts
 * was to find each line on the chart - and a fired alert placed while away, which is exactly the
 * alert that matters, was easy to never notice at all. The list is the instrument's own (the store
 * is per-instrument, like drawings), sorted by price so it reads top-to-bottom like the axis, and
 * it answers at a glance the three questions the chart lines answer too: armed, fired, expired.
 *
 * Rows are quiet by design: armed is the normal state and wears no chip, so the fired and expired
 * chips are the only things raised - the list, like the chart, should point at what needs acting on.
 */

import * as Alerts from './alerts.js?v=20261001h';
import { openWindow, closeWindow } from './window.js';
import { lucide } from './icons.js';

const WIN_ID = 'alert-list';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const DIR_GLYPH = { above: 'arrowMarkUp', below: 'arrowMarkDown', cross: 'swap' };

/** The words for how an alert watches, used when a row has no note of its own. */
const MODE_TEXT = { above: 'Crossing up', below: 'Crossing down', cross: 'Crossing either way' };

/** "+0.8% above the last close", the one number that says whether this level is near. */
function distText(a, last) {
  if (!Number.isFinite(last) || !Number.isFinite(a.price) || last === 0) return '';
  const d = a.price - last;
  const pct = (d / last) * 100;
  const side = Math.abs(d) < Number.EPSILON ? 'at' : d > 0 ? 'above' : 'below';
  return `${a.price === last ? 'at' : side} last ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
}

/**
 * @param {object} api {
 *   symbol, last,                     the instrument's last traded price, for the distance column
 *   fmt(price),                       the axis's own formatter
 *   edit(alert), create(),            both hand the row to the alert dialog
 *   onChange(),                       fired after any mutation, so the chart can redraw
 * }
 */
export function openAlertList(api) {
  const list = el('div', 'alw-list');
  const root = el('div', 'alw-root');
  root.appendChild(list);

  const paint = () => {
    list.textContent = '';
    const items = [...Alerts.items()].sort((a, b) => b.price - a.price);

    if (!items.length) {
      /* An empty manager still has to teach the one thing it does. */
      const empty = el('div', 'alw-empty');
      empty.appendChild(lucide('bell', 22));
      empty.appendChild(el('div', 'alw-empty-h', `No alerts on ${api.symbol}`));
      empty.appendChild(el('div', 'alw-help',
        'Watch a price level and get notified when the market trades through it.'));
      const mk = el('button', 'btn ghost', 'New alert');
      mk.type = 'button';
      mk.addEventListener('click', () => api.create());
      empty.appendChild(mk);
      list.appendChild(empty);
      return;
    }

    for (const a of items) {
      const fired = !!a.firedAt;
      const expired = fired && a.expired;
      const row = el('div', 'alw-row' + (fired ? ' fired' : ''));

      const glyph = el('span', 'alw-dir ic');
      glyph.appendChild(lucide(DIR_GLYPH[a.dir] || 'swap', 13));
      row.appendChild(glyph);

      const main = el('div', 'alw-main');
      main.appendChild(el('div', 'alw-px', api.fmt ? api.fmt(a.price) : String(a.price)));
      const own = a.note || a.name;
      main.appendChild(el('div', 'alw-sub', own || MODE_TEXT[a.mode === 'cross' ? 'cross' : a.dir]
        || MODE_TEXT.cross));
      row.appendChild(main);

      const side = el('div', 'alw-side');
      const dist = distText(a, api.last);
      if (dist && !fired) side.appendChild(el('span', 'alw-dist', dist));
      if (fired) side.appendChild(el('span', 'alw-chip', expired ? 'Expired' : 'Fired'));

      const acts = el('span', 'alw-acts');
      if (fired && !expired) {
        const rearm = el('button', 'alw-act alw-rearm', 'Re-arm');
        rearm.type = 'button';
        rearm.addEventListener('click', () => { Alerts.rearm(a.id); api.onChange(); paint(); });
        acts.appendChild(rearm);
      }
      const edit = el('button', 'alw-act');
      edit.type = 'button';
      edit.title = 'Edit';
      edit.setAttribute('aria-label', 'Edit this alert');
      edit.appendChild(lucide('pencil', 13));
      edit.addEventListener('click', () => api.edit(a));
      acts.appendChild(edit);
      const del = el('button', 'alw-act');
      del.type = 'button';
      del.title = 'Delete';
      del.setAttribute('aria-label', 'Delete this alert');
      del.appendChild(lucide('trash', 13));
      del.addEventListener('click', () => { Alerts.remove(a.id); api.onChange(); paint(); });
      acts.appendChild(del);
      side.appendChild(acts);
      row.appendChild(side);
      list.appendChild(row);
    }
  };
  paint();

  /* Clear fired only appears when there is something for it to clear - a button that is always
     there and usually does nothing is one more thing to read past. */
  const foot = el('div', 'al-foot');
  if (Alerts.items().some((a) => a.firedAt)) {
    const clear = el('button', 'btn ghost', 'Clear fired');
    clear.type = 'button';
    clear.addEventListener('click', () => {
      Alerts.clearFired();
      api.onChange();
      closeWindow(WIN_ID);
    });
    foot.appendChild(clear);
  }
  foot.appendChild(el('span', 'al-spacer'));
  /* The empty state already offers "New alert" in the body; two identical verbs on one window is
     one more than the eye needs, so the foot keeps it only once there are rows under it. */
  if (Alerts.items().length) {
    const create = el('button', 'btn primary', 'New alert');
    create.type = 'button';
    create.addEventListener('click', () => api.create());
    foot.appendChild(create);
  }

  openWindow({
    id: WIN_ID,
    title: 'Alerts on ' + api.symbol,
    body: root,
    foot,
    w: 420,
    h: 400,
  });
}
