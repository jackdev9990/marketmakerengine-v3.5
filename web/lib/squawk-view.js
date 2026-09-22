/* SQUAWK: the wire with a voice.
 *
 * The server lane (src/news/squawk.ts) decides WHAT gets spoken; this file is the desk side:
 * one EventSource for the text, one AudioContext for the sound, one strictly-serial queue so two
 * headlines can never talk over each other, and a small window that shows what was heard.
 *
 * THE ARM IS LOAD-BEARING. A browser will not let a page make sound until a person has acted, so
 * the squawk ships disarmed and one press ("Squawk") creates the AudioContext, pushes a silent
 * buffer through it, and from then on every later headline is allowed to speak. Until then the
 * lane still runs - the text arrives and the window keeps the log - it just does not open its
 * mouth. That is the browser's rule, not a preference; every squawk on the web obeys it.
 *
 * THE QUEUE NEVER STALLS. While one headline is speaking, the next ready WAV is already fetched
 * and decoded, so the gap between items is a fixed 350ms of breath, not network time. If a burst
 * out-paces the voice, the OLDEST queued headline is dropped (counted, shown) rather than letting
 * the box read minutes of stale numbers into a market that moved - an NFP morning prints a dozen
 * wires in a minute and a squawk that catches up ten minutes later is a squawk nobody uses.
 *
 * Per mount, like every view here: the engine is a module singleton (one voice per page, ever),
 * the window is a view of it that can open and close freely.
 */
import { ago } from './news-format.js';
import { openWindow, focusWindow, isOpen } from './window.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const K = 'orderflow.squawk.v1';
const read = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* session only */ }
};

const saved = read(K, {});
const s = { armed: !!saved.armed, volume: typeof saved.volume === 'number' ? saved.volume : 0.9 };
const save = () => write(K, { armed: s.armed, volume: s.volume });

/* ------------------------------------------------------------------ state */
const items = new Map(); /* id -> item */
const order = []; /* ids, oldest first */
const queue = []; /* ids waiting to speak, oldest first */
const QUEUE_MAX = 4;
const GAP_MS = 350;
let es = null;
let ctx = null;
let gain = null;
let playing = false;
let skipped = 0;
let spokenCount = 0;

const changeFns = new Set();
export function onChange(fn) {
  changeFns.add(fn);
  return () => changeFns.delete(fn);
}
const emitChange = () => { for (const fn of [...changeFns]) { try { fn(); } catch { /* one dead view */ } } };

/* ------------------------------------------------------------------ sound */
/* The gesture-driven unlock: called from the Arm click. After one silent buffer has passed
   through the graph under a user gesture, programmatic sources are allowed to sound. */
function unlockAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = ctx || new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    gain = gain || ctx.createGain();
    gain.gain.value = s.volume;
    gain.connect(ctx.destination);
    const silent = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = silent;
    src.connect(gain);
    src.start(0);
  } catch { /* no audio on this device: the text still works */ }
}

const urlFor = (item) => `/api/news/squawk/audio/${encodeURIComponent(item.id)}`;

async function decode(item) {
  if (item.buf) return item.buf;
  const res = await fetch(urlFor(item));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = await res.arrayBuffer();
  item.buf = await ctx.decodeAudioData(bytes);
  return item.buf;
}

/* ------------------------------------------------------------------ queue */
async function pump() {
  if (!s.armed || playing || !ctx || !queue.length) return;
  const item = items.get(queue[0]);
  if (!item || item.state !== 'ready') return; /* its audio event re-kicks the pump */
  playing = true;
  queue.shift();
  try {
    const buf = await decode(item);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(gain);
    item.playing = true;
    emitChange();
    src.onended = () => {
      item.playing = false;
      item.spoken = true;
      spokenCount += 1;
      playing = false;
      emitChange();
      setTimeout(pump, GAP_MS);
    };
    src.start();
    /* The next one is already fetched and decoded while this speaks: the gap after this WAV is
       breath, not network. */
    const next = items.get(queue[0]);
    if (next && next.state === 'ready') decode(next).catch(() => {});
  } catch {
    playing = false;
    item.state = 'failed';
    emitChange();
    setTimeout(pump, 200);
  }
}

function enqueue(item) {
  if (queue.includes(item.id)) return;
  queue.push(item.id);
  /* A burst out-paces the voice: drop the OLDEST, say so, keep the desk current. */
  if (queue.length > QUEUE_MAX) {
    const dropped = queue.shift();
    skipped += 1;
    const d = items.get(dropped);
    if (d) d.spoken = true; /* it will never play; stop offering it to the UI as queued */
    emitChange();
  }
  pump();
}

/* ------------------------------------------------------------------ stream */
function ensureStream() {
  if (es) return;
  /* A browser global. Anything that evaluates this module outside a page (a gate importing the
     graph, a future server-side import) must get the module, not a ReferenceError. */
  if (typeof EventSource === 'undefined') return;
  es = new EventSource(`/api/news/squawk?armed=${s.armed ? 1 : 0}`);
  es.onmessage = (m) => {
    let data;
    try { data = JSON.parse(m.data); } catch { return; }
    if (Array.isArray(data)) {
      for (const it of data) addKnown(it);
      return;
    }
    if (!data || typeof data !== 'object') return;
    if (data.type === 'item') addLive(data.item);
    else if (data.type === 'audio') {
      const it = items.get(data.id);
      if (it) { it.state = data.state; it.hash = data.hash; it.ms = data.ms; }
      emitChange();
      pump();
    }
  };
  /* EventSource reconnects itself, and the URL already carries the current armed flag. */
}

function addKnown(it) {
  if (!it || !it.id || items.has(it.id)) return;
  remember(it);
  emitChange();
}

function addLive(it) {
  if (!it || !it.id || items.has(it.id)) return;
  remember(it);
  /* Only LIVE items queue. The seed fills the log with what the desk already heard before this
     page existed - speaking it would be the exact thing a squawk must never do. */
  if (s.armed) enqueue(it);
  emitChange();
}

function remember(it) {
  items.set(it.id, it);
  order.push(it.id);
  if (order.length > 150) {
    const old = order.shift();
    const gone = items.get(old);
    if (gone && !gone.playing) items.delete(old);
  }
}

/* ------------------------------------------------------------------ controls */
export function isArmed() { return s.armed; }

export function setArmed(on) {
  const next = !!on;
  s.armed = next;
  save();
  if (next) unlockAudio();
  /* The server's armed count is per-connection: re-open with the flag in the URL. */
  if (es) { es.close(); es = null; }
  ensureStream();
  emitChange();
}

export function getVolume() { return s.volume; }

export function setVolume(v) {
  s.volume = Math.min(1, Math.max(0, Number(v) || 0));
  save();
  if (gain) gain.gain.value = s.volume;
  emitChange();
}

/* ------------------------------------------------------------------ the desk window */
const SQ_WIN_ID = 'squawk';

export function openSquawkWindow() {
  if (isOpen(SQ_WIN_ID)) { focusWindow(SQ_WIN_ID); return; }
  const body = el('div', 'sq-winbody');

  const head = el('div', 'sq-head');
  const arm = el('button', 'ctl sq-arm');
  arm.type = 'button';
  const vol = el('input', 'sq-vol');
  vol.type = 'range';
  vol.min = '0';
  vol.max = '1';
  vol.step = '0.05';
  vol.value = String(s.volume);
  vol.setAttribute('aria-label', 'Squawk volume');
  vol.addEventListener('input', () => setVolume(vol.value));
  const status = el('div', 'sq-status');
  head.appendChild(arm);
  head.appendChild(vol);
  head.appendChild(status);

  const note = el('div', 'sq-note');
  const list = el('div', 'sq-list');
  const stack = el('div', 'sq-stack');
  list.appendChild(stack);
  body.appendChild(head);
  body.appendChild(note);
  body.appendChild(list);

  const rec = openWindow({
    id: SQ_WIN_ID,
    title: 'Squawk',
    body,
    w: 430,
    h: 540,
    side: 'right',
    onClose: () => off(),
  });
  rec.node.classList.add('squawk-win');

  function stateWord(it) {
    if (it.playing) return 'speaking';
    if (it.spoken) return 'spoken';
    if (it.state === 'ready') return 'queued';
    if (it.state === 'failed') return 'no voice';
    return 'text only';
  }

  function render() {
    arm.textContent = s.armed ? 'Armed' : 'Disarmed';
    arm.classList.toggle('on', s.armed);
    status.textContent = s.armed
      ? (playing || queue.length || spokenCount
        ? `${spokenCount} spoken · ${queue.length} queued`
        : 'armed - waiting for the next headline')
      : 'disarmed - one press lets the page speak';
    note.hidden = !skipped;
    note.textContent = skipped ? `${skipped} dropped to stay current` : '';
    stack.replaceChildren(
      ...order
        .slice()
        .reverse()
        .map((id) => {
          const it = items.get(id);
          const row = el('div', `sq-row${it.playing ? ' playing' : ''}`);
          const top = el('div', 'sq-rowtop');
          top.appendChild(el('span', 'sq-time', ago(it.ts)));
          top.appendChild(el('span', 'sq-state', stateWord(it)));
          row.appendChild(top);
          row.appendChild(el('div', 'sq-title', it.title));
          return row;
        }),
    );
  }

  ensureStream();
  const off = onChange(render);
  render();
}

/* The stream runs from the moment the news view loads, armed or not: text is free, and a window
   opened later already has the log. */
ensureStream();

