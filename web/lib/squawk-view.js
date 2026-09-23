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
/* ARMED IS A SESSION STATE, and keeping it in localStorage was the lie that made the box feel
 * broken: the browser takes audio permission back on every visit, so a persisted "on" produced
 * a box that claimed to be on and said nothing. Now the truth is structural - a visit starts
 * OFF, one press turns the voice on for that visit, Replay always works because a press IS the
 * gesture the browser requires. Only volume and the first-run intro persist. */
const s = {
  armed: false,
  volume: typeof saved.volume === 'number' ? saved.volume : 0.9,
  speed: typeof saved.speed === 'number' ? Math.min(1.15, Math.max(0.85, saved.speed)) : 1,
};
const save = () => write(K, { volume: s.volume, speed: s.speed });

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
let currentSrc = null; /* the buffer source speaking RIGHT NOW - speed changes act on it live */
let speedPostTimer = null;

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
  /* pending is FINE here: the audio route synthesizes on demand, so the client never has to
     trust the server's eager path to have run - a headline that landed while this tab was
     suspended still gets a voice the moment the queue reaches it. Only a proven failure skips. */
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
      /* A reconnect IS a resume: whatever landed while this tab was suspended arrives as seed.
         The freshest of it still deserves a voice - only the actual backlog stays silent. */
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
     page existed - speaking it would be the exact thing a squawk must never do. catchUp() is the
     narrow exception: brand-new items met on a reconnect. */
  if (s.armed) enqueue(it);
  emitChange();
}

/* THE RESUME RULE. A phone that slept through a headline should not be lied to about it - but an
   hour of backlog read aloud is its own failure. So a reconnect speaks only what is genuinely
   fresh: seen by the server within the last 90 seconds. Everything older stays a row. */
const CATCHUP_MS = 90_000;

function catchUp() {
  if (!s.armed) return;
  const now = Date.now();
  const fresh = [];
  for (const id of order) {
    const it = items.get(id);
    if (it && !it.spoken && !it.playing && !queue.includes(id) && now - (it.seen ?? it.ts) < CATCHUP_MS) {
      fresh.push(it);
    }
  }
  for (const it of fresh) enqueue(it);
  if (fresh.length) pump();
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

/* REPLAY, rewritten around the one rule the browser gives us: a press is a gesture, and a
 * gesture is all it takes to let a page speak. So Replay unlocks the audio itself and plays
 * the most recent headline DIRECTLY - it works with the voice on, and it works with the voice
 * off, and it never depends on the queue. While it talks, the queue holds; when it ends, the
 * desk carries on exactly where it was. */
export function replayLast() {
  unlockAudio();
  if (!ctx) return false;
  let target = null;
  for (let i = order.length - 1; i >= 0; i--) {
    const it = items.get(order[i]);
    if (it && !it.playing && it.state !== 'failed') { target = it; break; }
  }
  if (!target) return false;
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

export function setVolume(v) {
  s.volume = Math.min(1, Math.max(0, Number(v) || 0));
  save();
  if (gain) gain.gain.value = s.volume;
  emitChange();
}

const speedValText = () => (s.speed < 0.95 ? 'Slower' : s.speed > 1.05 ? 'Faster' : 'Normal');

/* SPEED, live. The slider acts on the source that is speaking THIS SECOND through playbackRate,
 * and posts the value to the server (debounced - one POST per rest, not per tick) so every
 * future headline is synthesized at the same pace. 1/scale because Piper's length_scale reads
 * "seconds per unit" - bigger is slower - while playbackRate reads "units per second". */
export function setSpeed(scale) {
  const v = Math.min(1.15, Math.max(0.85, Number(scale) || 1));
  s.speed = v;
  save();
  if (currentSrc) {
    try { currentSrc.playbackRate.value = 1 / v; } catch { /* a source that just ended */ }
  }
  emitChange();
  clearTimeout(speedPostTimer);
  speedPostTimer = setTimeout(() => { saveSettings({ lengthScale: v }); }, 600);
}

/* THE TOOLBAR BUTTON. One job, one job only: open the desk. Start, stop, replay and settings
 * live IN the desk where they can be seen and pressed - nothing about the squawk is ever
 * hidden behind a hover, a right-click or a toggle. The dot is the only state it shows. */
export function squawkButton(cls) {
  const b = el('button', cls || 'ctl');
  b.type = 'button';
  const dot = el('span', 'sq-dot');
  b.appendChild(dot);
  b.appendChild(el('span', null, 'Squawk'));
  b.title = 'Open the squawk desk';
  b.addEventListener('click', () => openSquawkWindow());
  onChange(() => { dot.classList.toggle('on', s.armed); });
  return b;
}

/* ------------------------------------------------------------------ the desk window */
const SQ_WIN_ID = 'squawk';

export function openSquawkWindow() {
  if (isOpen(SQ_WIN_ID)) { focusWindow(SQ_WIN_ID); return; }
  const body = el('div', 'sq-winbody');

  /* The head of the desk: state pill + one-line status, then ONE WIDE VERB that says what it
     does in the words a person would use, flanked by the two quiet tools. */
  const stateRow = el('div', 'sq-staterow');
  const pill = el('span', 'sq-pill', 'VOICE OFF');
  const status = el('div', 'sq-status');

  const actions = el('div', 'sq-actions');
  const arm = el('button', 'ctl sq-arm');
  arm.type = 'button';
  arm.addEventListener('click', () => setArmed(!s.armed));
  const rep = el('button', 'ctl sq-replay', 'Replay last headline');
  rep.type = 'button';
  rep.title = 'Say the most recent headline again';
  rep.addEventListener('click', () => replayLast());
  const gear = el('button', 'ctl sq-gear', 'Settings');
  gear.type = 'button';
  actions.appendChild(arm);
  actions.appendChild(rep);
  actions.appendChild(gear);

  const volRow = el('div', 'sq-volrow');
  const volLabel = el('span', 'sq-vollabel', 'Volume');
  const vol = el('input', 'sq-vol');
  vol.type = 'range';
  vol.min = '0';
  vol.max = '1';
  vol.step = '0.05';
  vol.value = String(s.volume);
  vol.setAttribute('aria-label', 'Squawk volume');
  vol.addEventListener('input', () => {
    setVolume(vol.value);
    volVal.textContent = `${Math.round(s.volume * 100)}%`;
  });
  const volVal = el('span', 'sq-volval', `${Math.round(s.volume * 100)}%`);
  volRow.appendChild(volLabel);
  volRow.appendChild(vol);
  volRow.appendChild(volVal);

  /* SPEED rides beside volume and both are LIVE: they act on the line being spoken this
     second, not on the next one. */
  const speedRow = el('div', 'sq-speedrow');
  const speedLabel = el('span', 'sq-vollabel', 'Speed');
  const speed = el('input', 'sq-vol');
  speed.type = 'range';
  speed.min = '0.85';
  speed.max = '1.15';
  speed.step = '0.05';
  speed.value = String(s.speed);
  speed.setAttribute('aria-label', 'Squawk speed');
  const speedVal = el('span', 'sq-volval', speedValText());
  speed.addEventListener('input', () => {
    setSpeed(speed.value);
    speedVal.textContent = speedValText();
  });
  speedRow.appendChild(speedLabel);
  speedRow.appendChild(speed);
  speedRow.appendChild(speedVal);

  stateRow.appendChild(pill);
  stateRow.appendChild(status);
  body.appendChild(stateRow);
  body.appendChild(actions);
  body.appendChild(volRow);
  body.appendChild(speedRow);

  /* NOW: what the voice is saying this second. Hidden the rest of the time - a strip that is
     always there is noise, and this one only exists while it is true. */
  const now = el('div', 'sq-now');
  now.hidden = true;

  const panel = el('div', 'sq-panel');
  panel.hidden = true;

  const note = el('div', 'sq-note');
  const list = el('div', 'sq-list');
  const stack = el('div', 'sq-stack');
  list.appendChild(stack);
  body.appendChild(now);
  body.appendChild(panel);
  body.appendChild(note);
  body.appendChild(list);

  const rec = openWindow({
    id: SQ_WIN_ID,
    title: 'Squawk',
    body,
    w: 360,
    h: 540,
    side: 'right',
    onClose: () => { off(); settingsUi = null; },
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
    const speaking = order.some((id) => items.get(id)?.playing);
    pill.textContent = speaking ? 'SPEAKING' : s.armed ? 'VOICE ON' : 'VOICE OFF';
    pill.classList.toggle('on', s.armed);
    pill.classList.toggle('live', speaking);
    arm.textContent = s.armed ? 'Stop the voice' : 'Start the voice';
    arm.classList.toggle('on', s.armed);
    rep.disabled = !order.length;
    rep.title = s.armed
      ? 'Say the most recent headline again'
      : 'Say the most recent headline once - the voice itself stays off';
    status.textContent = !s.armed
      ? 'Voice is off. Replay still works. Turn the voice on to hear headlines as they land.'
      : speaking || queue.length
        ? 'Reading the wires. New headlines are read as they land.'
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

  /* Settings live in the panel; the panel paints from the server's answer, and every control
     writes straight back. See settingsUi / paintSettings below - module level, because the
     helpers and the fetch plumbing have nothing to do with this one window. */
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


/* The stream runs from the moment the news view loads, armed or not: text is free, and a window
   opened later already has the log. */
ensureStream();

/* Support hook: one call from a console (or the probe) that answers "what does the desk think
   is happening right now" - armed, how much log, what is queued, is the stream alive. */
if (typeof window !== 'undefined') {
  window.__sq = () => ({
    armed: s.armed,
    log: order.length,
    queue: queue.length,
    playing,
    skipped,
    speed: s.speed,
    rate: currentSrc ? currentSrc.playbackRate.value : null,
    stream: es ? es.readyState : 'no stream',
    audio: ctx ? ctx.state : 'no context',
  });
}

/* iOS stops the clock on a backgrounded tab: the audio context suspends and the stream dies.
   Coming back to the tab is a resume - wake the context, let EventSource reconnect, and speak
   anything the resume caught. Browser-only: anything evaluating this module outside a page
   (a gate, a server-side import) gets the module, not a ReferenceError. */
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (ctx && ctx.state === 'suspended') void ctx.resume().then(() => pump()).catch(() => {});
    pump();
  });
}

/* --------------------------------------------------------------- desk settings
 *
 * Voice, speed and the speak filter are the INSTALL's settings - one desk, one voice - so they
 * live on the server and this panel is a remote control, not a per-browser preference. Volume
 * stays local: how loud YOUR room is has no business on the server. The controls mirror the
 * news panel's rows and segments (same shapes, sq- names) so the two settings surfaces read as
 * one product.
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
  const wrap = el('div', 'sq-seg');
  for (const [id, label] of options) {
    const b = el('button', `sq-segbtn${id === value ? ' on' : ''}`, label);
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

function paintSettings() {
  if (!settingsUi || !settings) return;
  const p = settingsUi.panel;
  const keep = p.scrollTop;
  p.textContent = '';
  const filterKey = settings.cats.length === 0 ? 'all'
    : settings.cats.length === 2 && settings.cats.includes('macro') && settings.cats.includes('crypto') ? 'macro+crypto'
      : settings.cats.join(',');
  p.appendChild(el('div', 'sq-pgroup', 'Voice'));
  p.appendChild(panelRow('Voice', segmented(
    [['norman', 'Norman (fast)'], ['ryan', 'Ryan (rich)']],
    settings.voice,
    (v) => saveSettings({ voice: v }),
  )));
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
  p.appendChild(el('div', 'sq-pgroup', 'What gets spoken'));
  p.appendChild(panelRow('Categories', segmented(
    [['all', 'Everything'], ['macro+crypto', 'Macro & crypto'], ['macro', 'Macro'], ['crypto', 'Crypto']],
    filterKey,
    (v) => saveSettings({ cats: v === 'all' ? [] : v === 'macro+crypto' ? ['macro', 'crypto'] : [v] }),
  )));
  p.appendChild(el('div', 'sq-pnote',
    'Voice applies from the next headline. Speed and volume are live - drag them while a line '
    + 'is being read. The voice is shared by every desk and survives deploys. Closing this '
    + 'window never stops the voice.'));
  p.scrollTop = keep;
}


