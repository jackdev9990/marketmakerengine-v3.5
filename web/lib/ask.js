/* In-app replacements for window.prompt / confirm / alert.
 *
 * The native boxes are the operating system's chrome in the middle of a product that styles
 * every other surface itself - the same platform-surface problem the native <select> had, plus
 * two behaviours a chart cannot afford: they BLOCK the thread (the tape stops while one is
 * open), and on some browsers they steal focus to the OS with no theming at all.
 *
 * Three shapes, all promises, all on the same window chrome as everything else:
 *
 *   askText(title, label, value)     -> string | null
 *   askConfirm(title, message, verb) -> boolean         (verb styles danger when destructive)
 *   notice(title, message)           -> void
 *
 * Enter commits, Escape cancels (the window manager already closes the top window on Escape;
 * closing without choosing resolves false/null, so a dismissed question is a declined one).
 */

import { openWindow, closeWindow } from './window.js';
import { softFocus } from './device.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

let seq = 0;

function base(title, build, w = 380, h = 190) {
  return new Promise((resolve) => {
    const id = `ask${++seq}`;
    let settled = false;
    const done = (v) => {
      if (settled) return;
      settled = true;
      resolve(v);
      closeWindow(id);
    };
    const body = el('div', 'ask-root');
    const foot = el('div', 'set-foot');
    build(body, foot, done);
    openWindow({ id, title, body, foot, w, h, onClose: () => done(null) });
  });
}

/** One line of text in, a string out - or null on cancel. */
export function askText(title, label, value = '') {
  return base(title, (body, foot, done) => {
    const lab = el('label', 'ask-label', label);
    const input = el('input', 'fld-input ask-input');
    input.type = 'text';
    input.value = value;
    body.append(lab, input);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') done(input.value.trim() || null);
    });
    const cancel = el('button', 'btn', 'Cancel');
    cancel.addEventListener('click', () => done(null));
    const ok = el('button', 'btn primary', 'OK');
    ok.addEventListener('click', () => done(input.value.trim() || null));
    foot.append(el('span', 'spacer'), cancel, ok);
    /* Focus after the window mounts; selecting the text makes "type a new name" one gesture. */
    setTimeout(() => softFocus(input, true), 0);
  });
}

/**
 * A yes/no with a verb. The verb button carries the danger face when the action destroys
 * something, which is what tells the hand this OK is not like the others.
 */
export function askConfirm(title, message, verb = 'OK', danger = false) {
  return base(title, (body, foot, done) => {
    body.appendChild(el('div', 'ask-msg', message));
    const cancel = el('button', 'btn', 'Cancel');
    cancel.addEventListener('click', () => done(false));
    const ok = el('button', 'btn ' + (danger ? 'danger' : 'primary'), verb);
    ok.addEventListener('click', () => done(true));
    foot.append(el('span', 'spacer'), cancel, ok);
    setTimeout(() => ok.focus(), 0);
  }).then((v) => !!v);
}

/** A statement, not a question: one OK. */
export function notice(title, message) {
  return base(title, (body, foot, done) => {
    body.appendChild(el('div', 'ask-msg', message));
    const ok = el('button', 'btn primary', 'OK');
    ok.addEventListener('click', () => done(true));
    foot.append(el('span', 'spacer'), ok);
    setTimeout(() => ok.focus(), 0);
  }).then(() => undefined);
}
