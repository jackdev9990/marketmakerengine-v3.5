/* SQUAWK: the wire with a voice.
 *
 * The server lane (src/news/squawk.ts) decides WHAT gets spoken; this file is the desk side:
 * one EventSource for the text, one AudioContext for the sound, one strictly-serial queue so
 * two headlines can never talk over each other, Replay that always answers a press, and Speed
 * + Volume sliders that act on the line being spoken THIS SECOND.
 *
 * THE THREE RULES THE BROWSER FORCES, handled honestly:
 *   1. A page may not make sound until a person presses something. So "voice on" needs one
 *      press per visit - Start the voice, Replay, anything: the press itself unlocks the
 *      context. After that, every headline speaks hands-free.
 *   2. A locked/backgrounded tab is silenced by the OS, not by us. On return, anything the desk
 *      saw in the last 90 seconds still gets said - older stays as text, because reading an
 *      hour of backlog at somebody is its own failure.
 *   3. Only one voice, ever, strictly serial, with the next WAV pre-fetched while the current
 *      one speaks. A burst that out-paces the voice drops its OLDEST queued line (counted)
 *      rather than reading stale numbers into a market that already moved.
 *
 * PERSISTENCE: on/off, volume and speed are remembered per device. After a refresh the voice
 * comes back on with the first click anywhere on the page (a browser needs one gesture per
 * visit - the site gets it from whatever you were going to click anyway).
 */
import { ago } from './news-format.js';
import { openWindow, focusWindow, isOpen } from './window.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* A slider that reads as the product's: a 4px teal-to-hairline track with the filled share
   tracking the value. Painted from JS because the filled-left look needs a gradient that
   native range inputs will not draw for you. */
const paintSlider = (input) => {
  const min = Number(input.min) || 0;
  const max = Number(input.max) || 1;
  const p = ((Number(input.value) - min) / (max - min)) * 100;
  input.style.background = `linear-gradient(to right, var(--buy-hi) 0%, var(--buy-hi) ${p}%, var(--line-2) ${p}%, var(--line-2) 100%)`;
};

const K = 'orderflow.squawk.v3';
const read = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* session only */ }
};

/* v3, 2026-09-24: the default flips to ARMED. v3.1, 2026-09-25: ARMED EVERY VISIT - the owner
   hit the desk coming back grey and said "should be on". A pressed Stop is now a SESSION MUTE
   (until refresh), not a stored setting; volume and speed are still remembered per device. The
   saved `armed` field is read no longer, so an old stored false stops biting. */
const saved = read(K, {});
const clampSpeed = (v) => Math.min(1.15, Math.max(0.85, Number(v) || 1));
const s = {
  armed: true,
  volume: typeof saved.volume === 'number' ? saved.volume : 0.9,
  speed: typeof saved.speed === 'number' ? clampSpeed(saved.speed) : 1,
};
const save = () => write(K, { volume: s.volume, speed: s.speed });

/* ------------------------------------------------------------------ state */
const items = new Map(); /* id -> item */
const order = []; /* ids, oldest first */
const queue = []; /* ids waiting to speak, oldest first */
const QUEUE_MAX = 4;
const GAP_MS = 350;
const CATCHUP_MS = 90_000;
let es = null;
let ctx = null;
let gain = null;
let currentSrc = null; /* the buffer source speaking RIGHT NOW */
let playing = false;
let skipped = 0;
let speedPostTimer = null;

const changeFns = new Set();
export function onChange(fn) {
  changeFns.add(fn);
  return () => changeFns.delete(fn);
}
const emitChange = () => { for (const fn of [...changeFns]) { try { fn(); } catch { /* one dead view */ } } };

/* ------------------------------------------------------------------ sound */
/* Unlocks the context. Called on load when the desk boots armed (Chrome's engagement heuristic
   lets a daily-used site resume its own audio), and from the fallback listeners below, whose
   gesture may be anything - the first click, key or touch anywhere on the page. After it, the
   page speaks hands-free for the rest of the visit. */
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
  } catch { /* a device that cannot make sound still gets the text */ }
}

/* THE AUTO-ARM FALLBACK. Browsers gate sound behind a user gesture, but the gesture does not
   have to be a button WE drew: any click, key or touch anywhere on the page is one, and the
   first one unlocks the context and starts the queue. Passive capture listeners, never
   removed, no button to hunt for - the desk is a kiosk, and any input is the kiosk in use. */
for (const type of ['pointerdown', 'keydown', 'touchstart']) {
  document.addEventListener(type, () => {
    if (!s.armed) return;
    if (ctx && ctx.state !== 'suspended') return;
    unlockAudio();
    pump();
  }, { passive: true, capture: true });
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

/* ------------------------------------------------------------------ the queue */
async function pump() {
  if (!s.armed || playing || !ctx || !queue.length) return;
  const item = items.get(queue[0]);
  /* pending is fine: the audio route synthesizes on demand. Only a proven failure skips. */
  if (!item || item.state === 'failed') return;
  playing = true;
  queue.shift();
  try {
    const buf = await decode(item);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 1 / s.speed;
    currentSrc = src;
    src.connect(gain);
    item.playing = true;
    emitChange();
    src.onended = () => {
      item.playing = false;
      item.spoken = true;
      playing = false;
      emitChange();
      setTimeout(pump, GAP_MS);
    };
    src.start();
    /* the next one is fetched and decoded while this speaks: the gap after this WAV is
       breath, not network */
    const next = items.get(queue[0]);
    if (next && next.state !== 'failed') decode(next).catch(() => {});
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
  if (queue.length > QUEUE_MAX) {
    const dropped = queue.shift();
    skipped += 1;
    const d = items.get(dropped);
    if (d) d.spoken = true;
    emitChange();
  }
  pump();
}
/* ------------------------------------------------------------------ the stream */
function ensureStream() {
  if (es) return;
  /* Browser-only: anything evaluating this module outside a page gets the module, not a
     ReferenceError. */
  if (typeof EventSource === 'undefined') return;
  es = new EventSource(`/api/news/squawk?armed=${s.armed ? 1 : 0}`);
  es.onmessage = (m) => {
    let data;
    try { data = JSON.parse(m.data); } catch { return; }
    if (Array.isArray(data)) {
      for (const it of data) addKnown(it);
      catchUp();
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
  es.onopen = () => { catchUp(); pump(); };
  /* EventSource reconnects itself; the URL already carries the current armed flag. */
}

function addKnown(it) {
  if (!it || !it.id || items.has(it.id)) return;
  remember(it);
  emitChange();
}

/* SPEAK WHAT YOU SEE. The desk inherits the news feed's own filters - muted sources and the
 * category chips - straight from their settings, so the voice never says a word about a
 * headline the feed is hiding. No second filter to maintain: change the chips in the feed and
 * the voice follows on the next headline. */
const NEWS_FILTER_KEYS = { cats: 'orderflow.news.cats.v1', muted: 'orderflow.news.muted.v1' };

function passesNewsFilter(it) {
  try {
    const muted = read(NEWS_FILTER_KEYS.muted, []);
    if (Array.isArray(muted) && muted.includes(it.src)) return false;
    const cats = read(NEWS_FILTER_KEYS.cats, []);
    if (Array.isArray(cats) && cats.length && !(it.cats || []).some((c) => cats.includes(c))) return false;
  } catch { /* filters unreadable: speak */ }
  return true;
}

function addLive(it) {
  if (!it || !it.id || items.has(it.id)) return;
  remember(it);
  /* Only LIVE items queue. The seed fills the log with what landed before this page existed -
     speaking that would be the exact thing a squawk must never do. catchUp() is the narrow
     exception: genuinely fresh items met on a reconnect. */
  if (s.armed && passesNewsFilter(it)) enqueue(it);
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

/* THE RESUME RULE. A tab that slept through a headline gets the fresh part said on return -
   seen by the server within the last 90 seconds - and nothing older. */
function catchUp() {
  if (!s.armed) return;
  const now = Date.now();
  for (const id of order) {
    const it = items.get(id);
    if (it && !it.spoken && !it.playing && !queue.includes(id) && passesNewsFilter(it)
        && now - (it.seen ?? it.ts) < CATCHUP_MS) {
      enqueue(it);
    }
  }
  pump();
}

/* ------------------------------------------------------------------ controls */
export function isArmed() { return s.armed; }

/* STAND-DOWN. The voice belongs to the news view: every control it has lives in that tab, so a
 * page that keeps talking after the tab is gone is a voice nobody can reach - the report that
 * opened this ("why is the squawk box playing when I closed the news tab?"). Closing the DESK
 * window still never stops the voice (its own ruling stands - the desk is a control panel, the
 * voice is not bound to it); closing the news TAB does, because that takes the desk away with
 * it. Not a Stop press: nothing is stored, and the next mount re-arms, because armed-every-
 * visit (v3.1) is about visits a reader actually makes to the news. */
export function standDown() {
  queue.length = 0;
  if (currentSrc) {
    const src = currentSrc;
    currentSrc = null;             /* its onended still runs; the armed gate below holds the pump */
    try { src.stop(); } catch { /* already ended */ }
  }
  playing = false;
  if (s.armed) setArmed(false);
  emitChange();
}

/* The mount-side half: opening the news view IS a visit, and every visit is armed (v3.1). The
 * click that opened the tab is the gesture the browser wants for sound; if activation did not
 * survive the module load, the first-click fallback listeners below finish the job. */
export function rearm() {
  if (!s.armed) setArmed(true);
  unlockAudio();
}

export function setArmed(on) {
  s.armed = !!on;
  save();
  if (s.armed) unlockAudio();
  /* The server counts armed browsers per connection: re-open with the flag in the URL. */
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

export function getSpeed() { return s.speed; }

/* Speed is LIVE twice over: it re-rates the source speaking this second, and (debounced) it
   is posted to the server so every future headline is synthesized at the same pace. */
export function setSpeed(scale) {
  s.speed = clampSpeed(scale);
  save();
  if (currentSrc) {
    try { currentSrc.playbackRate.value = 1 / s.speed; } catch { /* a source that just ended */ }
  }
  emitChange();
  clearTimeout(speedPostTimer);
  speedPostTimer = setTimeout(() => { saveSettings({ lengthScale: s.speed }); }, 600);
}
/* REPLAY. A press is a gesture, and a gesture is all it takes to let a page speak - so Replay
 * unlocks the audio itself and plays the most recent headline DIRECTLY. It works with the
 * voice on (queue holds while it talks) and with the voice off (it speaks once and stops).
 * The WAV is cached on the server and decoded in-tab, so this is instant. */
export function replayLast() {
  unlockAudio();
  if (!ctx) return Promise.resolve(false);
  let target = null;
  for (let i = order.length - 1; i >= 0; i--) {
    const it = items.get(order[i]);
    if (it && !it.playing && it.state !== 'failed') { target = it; break; }
  }
  if (!target) return Promise.resolve(false);
  return decode(target).then((buf) => {
    playing = true;
    target.playing = true;
    emitChange();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 1 / s.speed;
    currentSrc = src;
    src.connect(gain);
    src.onended = () => {
      target.playing = false;
      target.spoken = true;
      playing = false;
      emitChange();
      if (s.armed) setTimeout(pump, GAP_MS);
    };
    src.start();
    return true;
  }).catch(() => {
    playing = false;
    return false;
  });
}

/* The settings panel's test line: one canned sentence in the current voice, straight from the
   server. A press, so it may unlock the context too. */
export async function testSpeakLine() {
  unlockAudio();
  try {
    const r = await fetch('/api/news/squawk/test', { method: 'POST' });
    if (!r.ok) return false;
    const bytes = await r.arrayBuffer();
    const buf = await ctx.decodeAudioData(bytes);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(gain);
    src.start();
    return true;
  } catch { return false; }
}

/* THE TOOLBAR BUTTON. One job: open the desk. Start, stop, replay, speed, volume and settings
 * live IN the desk where they can be seen and pressed - nothing about the squawk hides behind
 * a hover, a right-click or a toggle. The dot answers "is the voice on" at a glance. */
export function squawkButton(cls) {
  const b = el('button', cls || 'ctl');
  b.type = 'button';
  const dot = el('span', 'sq-dot');
  b.appendChild(dot);
  b.appendChild(el('span', null, 'Squawk'));
  b.title = 'Open the squawk desk';
  b.addEventListener('click', () => openSquawkWindow());
  /* The dot states the truth IMMEDIATELY - a control that renders its state only after the
     first event fires boots looking off when it is on (the grey-dot-on-refresh report). */
  dot.classList.toggle('on', s.armed);
  onChange(() => { dot.classList.toggle('on', s.armed); });
  return b;
}
/* ------------------------------------------------------------------ the desk window */
const SQ_WIN_ID = 'squawk';

export function openSquawkWindow() {
  if (isOpen(SQ_WIN_ID)) { focusWindow(SQ_WIN_ID); return; }
  const body = el('div', 'sq-winbody');

  /* ROW 1 - the state, in words. */
  const stateRow = el('div', 'sq-staterow');
  const pill = el('span', 'sq-pill', 'VOICE OFF');
  const status = el('div', 'sq-status');
  stateRow.appendChild(pill);
  stateRow.appendChild(status);

  /* ROW 2 - the two verbs and the door to settings. */
  const actions = el('div', 'sq-actions');
  const arm = el('button', 'ctl sq-arm');
  arm.type = 'button';
  arm.addEventListener('click', () => setArmed(!s.armed));
  const rep = el('button', 'ctl sq-replay', 'Replay last');
  rep.type = 'button';
  rep.title = 'Say the most recent headline again';
  rep.addEventListener('click', () => replayLast());
  const gear = el('button', 'ctl sq-gear', 'Settings');
  gear.type = 'button';
  actions.appendChild(arm);
  actions.appendChild(rep);
  actions.appendChild(gear);

  /* ROW 3 - volume. */
  const volRow = el('div', 'sq-volrow');
  volRow.appendChild(el('span', 'sq-vollabel', 'Volume'));
  const vol = el('input', 'sq-vol');
  vol.type = 'range';
  vol.min = '0';
  vol.max = '1';
  vol.step = '0.05';
  vol.value = String(s.volume);
  vol.setAttribute('aria-label', 'Squawk volume');
  vol.addEventListener('input', () => setVolume(vol.value));
  paintSlider(vol);
  const volVal = el('span', 'sq-volval', `${Math.round(s.volume * 100)}%`);
  volVal.title = 'Volume';
  volRow.appendChild(vol);

  /* ROW 4 - speed. */
  const speedRow = el('div', 'sq-speedrow');
  speedRow.appendChild(el('span', 'sq-vollabel', 'Speed'));
  const speed = el('input', 'sq-vol');
  speed.type = 'range';
  speed.min = '0.85';
  speed.max = '1.15';
  speed.step = '0.05';
  speed.value = String(s.speed);
  speed.setAttribute('aria-label', 'Squawk speed');
  speed.addEventListener('input', () => setSpeed(speed.value));
  paintSlider(speed);
  const speedVal = el('span', 'sq-volval', speedText(s.speed));
  speedVal.title = 'Speed';
  speedRow.appendChild(speed);

  const now = el('div', 'sq-now');
  now.hidden = true;

  const panel = el('div', 'sq-panel');
  panel.hidden = true;

  const note = el('div', 'sq-note');
  const list = el('div', 'sq-list');
  const stack = el('div', 'sq-stack');
  list.appendChild(stack);

  body.appendChild(stateRow);
  body.appendChild(actions);
  body.appendChild(volRow);
  body.appendChild(speedRow);
  body.appendChild(now);
  body.appendChild(panel);
  body.appendChild(note);
  body.appendChild(list);

  const rec = openWindow({
    id: SQ_WIN_ID,
    title: 'Squawk',
    body,
    w: 360,
    h: 600,
    side: 'right',
    onClose: () => { off(); settingsUi = null; },
  });
  rec.node.classList.add('squawk-win');
/* __SQCUT_5__ */
  function speedText(v) {
    return v < 0.95 ? 'Slower' : v > 1.05 ? 'Faster' : 'Normal';
  }

  function stateWord(it) {
    if (it.playing) return 'speaking';
    if (it.spoken) return 'spoken';
    if (it.state === 'ready') return 'queued';
    if (it.state === 'failed') return 'no voice';
    return 'text only';
  }

  function render() {
    const speaking = order.some((id) => items.get(id)?.playing);
    pill.textContent = speaking ? 'SPEAKING' : s.armed ? 'VOICE ON' : 'VOICE OFF';
    pill.classList.toggle('on', s.armed);
    pill.classList.toggle('live', speaking);
    arm.textContent = s.armed ? 'Stop the voice' : 'Start the voice';
    arm.classList.toggle('on', s.armed);
    rep.disabled = !order.length;
    vol.value = String(s.volume);
    volVal.textContent = `${Math.round(s.volume * 100)}%`;
    paintSlider(vol);
    speed.value = String(s.speed);
    speedVal.textContent = speedText(s.speed);
    paintSlider(speed);
    status.textContent = !s.armed
      ? 'Voice is off. Start it and every new headline is read as it lands. Replay works either way.'
      : speaking || queue.length
        ? 'Reading the wires.'
        : 'Voice is on. The next headline gets read the moment it lands.';
    const playingItem = order.map((id) => items.get(id)).find((it) => it && it.playing);
    now.hidden = !playingItem;
    if (playingItem) now.textContent = `speaking - ${playingItem.title}`;
    note.hidden = !skipped;
    note.textContent = skipped ? `${skipped} dropped to stay current · closing this window never stops the voice` : '';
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

  gear.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    gear.classList.toggle('open', !panel.hidden);
    if (!panel.hidden) {
      settingsUi = { panel };
      void loadSettings().then(() => { if (settingsUi) paintSettings(); });
    } else {
      settingsUi = null;
    }
  });

  ensureStream();
  void loadSettings();
  const off = onChange(render);
  render();
}

/* ------------------------------------------------------------------ desk settings
 *
 * Voice, speed and the speak filter belong to the INSTALL - one desk, one voice - so they live
 * on the server (data/news/squawk-config.json) and this panel is a remote control. On/off and
 * volume stay on the device. Every control writes straight back and is validated server-side.
 */
let settings = null;
let settingsUi = null;

const panelRow = (label, node) => {
  const r = el('div', 'sq-prow');
  r.appendChild(el('div', 'sq-plabel', label));
  r.appendChild(node);
  return r;
};

const segmented = (options, value, onPick) => {
  /* The NEWS settings' own segment classes, on purpose: one grammar for every settings surface,
     so a control in the desk and the same control in the feed panel are the same button. */
  const wrap = el('div', 'nw-seg');
  for (const [id, label] of options) {
    const b = el('button', `nw-segbtn${id === value ? ' on' : ''}`, label);
    b.type = 'button';
    b.addEventListener('click', () => onPick(id));
    wrap.appendChild(b);
  }
  return wrap;
};

async function loadSettings() {
  try {
    const r = await fetch('/api/news/squawk/settings');
    if (!r.ok) return;
    settings = await r.json();
    if (settingsUi) paintSettings();
  } catch { /* the panel paints from whatever it last knew */ }
}

async function saveSettings(patch) {
  try {
    const r = await fetch('/api/news/squawk/settings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!r.ok) return;
    settings = await r.json();
    if (settingsUi) paintSettings();
    emitChange();
  } catch { /* offline: the panel keeps the last known values */ }
}

function paintSettings() {
  if (!settingsUi || !settings) return;
  const p = settingsUi.panel;
  const keep = p.scrollTop;
  p.textContent = '';
  const filterKey = settings.cats.length === 0 ? 'all'
    : settings.cats.length === 2 && settings.cats.includes('macro') && settings.cats.includes('crypto') ? 'macro+crypto'
      : settings.cats.join(',');
  p.appendChild(el('div', 'sq-pgroup', 'Voice'));
  /* The voice picker is a proper choice list, not a strip of buttons: one row per voice, name
     and a word about its character, the active row carrying the dot and the ink. Radio grammar
     - one of a small set - reads natively; six equal buttons said nothing about what differed. */
  const VOICE_ROWS = [
    ['andrew', 'Andrew', 'Deep, steady - the network-anchor read'],
    ['guy', 'Guy', 'Neutral anchor, a touch faster'],
    ['ava', 'Ava', 'Bright female voice'],
    ['emma', 'Emma', 'Softer female voice'],
    ['brian', 'Brian', 'Calm male, low key'],
    ['norman', 'Norman (old engine)', 'The original offline voice'],
  ];
  const vlist = el('div', 'sq-vlist');
  for (const [key, name, sub] of VOICE_ROWS) {
    const b = el('button', 'sq-vrow' + (settings.voice === key ? ' on' : ''));
    b.type = 'button';
    b.appendChild(el('span', 'sq-vdot'));
    b.appendChild(el('span', 'sq-vname', name));
    b.appendChild(el('span', 'sq-vsub', sub));
    b.addEventListener('click', () => {
      if (settings.voice !== key) {
        settings.voice = key;
        for (const r of [...vlist.children]) r.classList.remove('on');
        b.classList.add('on');
        saveSettings({ voice: key });
      }
    });
    vlist.appendChild(b);
  }
  p.appendChild(vlist);
  const test = el('button', 'ctl sq-test', 'Speak a test line');
  test.type = 'button';
  test.addEventListener('click', async () => {
    test.disabled = true;
    test.textContent = 'Synthesizing';
    const ok = await testSpeakLine();
    test.textContent = ok ? 'Speak a test line' : 'Voice unavailable';
    test.disabled = false;
  });
  p.appendChild(panelRow('Check it', test));
  p.appendChild(el('div', 'sq-pgroup', 'Desk feed'));
  p.appendChild(panelRow('What speaks', segmented(
    [['breaking', 'Breaking wires'], ['all', 'Everything']],
    settings.lane ?? 'breaking',
    (v) => saveSettings({ lane: v }),
  )));
  p.appendChild(panelRow('Min impact', segmented(
    [['mid', 'Medium+'], ['high', 'High only'], ['low', 'Everything']],
    settings.minImpact ?? 'mid',
    (v) => saveSettings({ minImpact: v }),
  )));
  p.appendChild(el('div', 'sq-pgroup', 'What gets spoken'));
  p.appendChild(panelRow('Categories', segmented(
    [['all', 'Everything'], ['macro+crypto', 'Macro & crypto'], ['macro', 'Macro'], ['crypto', 'Crypto']],
    filterKey,
    (v) => saveSettings({ cats: v === 'all' ? [] : v === 'macro+crypto' ? ['macro', 'crypto'] : [v] }),
  )));
  p.appendChild(el('div', 'sq-pnote',
    'Voice applies from the next headline. Speed and volume are live in the desk - drag them '
    + 'while a line is being read. The voice is shared by every desk and survives deploys.'));
  p.scrollTop = keep;
}

/* ------------------------------------------------------------------ init */
/* The stream runs from the moment the news view loads, armed or not: text is free, and a desk
   opened later already has the log. */
ensureStream();

/* PERSISTED VOICE, browser-legal. "Voice on" is remembered, but a refreshed page may not speak
   until its first user gesture. The first click ANYWHERE on the site is that gesture - the
   chart, a pill, anything he was going to press anyway - and the voice simply comes back. */
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', () => {
    if (s.armed && (!ctx || ctx.state === 'suspended')) unlockAudio();
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (ctx && ctx.state === 'suspended') void ctx.resume().then(() => pump()).catch(() => {});
    pump();
  });
}

/* Support hook: paste window.__sq() in a console (or let the probe call it) and the desk
   answers exactly what it thinks is happening - armed, log depth, queue, stream, audio. */
if (typeof window !== 'undefined') {
  window.__sq = () => ({
    armed: s.armed,
    log: order.length,
    queue: queue.length,
    playing,
    skipped,
    speed: s.speed,
    volume: s.volume,
    stream: es ? es.readyState : 'no stream',
    audio: ctx ? ctx.state : 'no context',
  });
}


