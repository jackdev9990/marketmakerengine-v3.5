/* THE FILL SOUND - ported from HyperDiscipline, asset and all.
 *
 * A short message pop (Mixkit, free for commercial use; the file is web/sounds/fill.mp3, copied
 * from HD's public/sounds). It plays ONLY when an order actually FILLS - a limit coming to rest is
 * silent, because a sound that fires for everything stops meaning anything.
 *
 * The raw MP3 is decoded once into an AudioBuffer and played through a small Web Audio graph so it
 * is quieter and crisper than the bare file: a high-pass trims the low-end mud and a high-shelf
 * lifts the top. Best-effort throughout - no Web Audio, a decode error or an autoplay block all
 * end in silence rather than in an exception.
 *
 * The mobile unlock is the part worth keeping verbatim: iOS and Android create the AudioContext
 * SUSPENDED and only let it resume inside a real user gesture. A fill follows a tap, but resuming
 * that late is unreliable - so it unlocks once on the first gesture after the panel opens.
 */
let ctx = null;
let buffer = null;
let fetchStarted = false;
let pendingPlay = false; // a fill arrived before the buffer finished decoding
const VOLUME = 0.28; // lower than the raw file

function ensure() {
  if (typeof window === "undefined") return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!ctx) { try { ctx = new AC(); } catch { return; } }
  if (!buffer && !fetchStarted) {
    fetchStarted = true;
    fetch("/sounds/fill.mp3")
      .then((r) => r.arrayBuffer())
      .then((ab) => ctx.decodeAudioData(ab))
      .then((buf) => { buffer = buf; if (pendingPlay) { pendingPlay = false; playFillChime(); } })
      .catch(() => { /* missing / undecodable -> stays silent */ });
  }
}

// iOS/Android browsers create the AudioContext SUSPENDED and only let it resume
// inside a real user gesture. A fill follows a tap, but on mobile resuming that
// late is unreliable — so unlock once on the first gesture after mount: resume +
// play a 1-sample silent buffer, which fully arms Web Audio for later fills.
let unlocked = false;
function unlockOnGesture() {
  if (unlocked) return;
  try {
    ensure();
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const s = ctx.createBufferSource();
    s.buffer = ctx.createBuffer(1, 1, 22050);
    s.connect(ctx.destination);
    s.start(0);
  } catch { /* ignore */ }
  unlocked = true;
  ["pointerdown", "touchend", "keydown"].forEach((ev) => window.removeEventListener(ev, unlockOnGesture));
}

/**
 * Preload the AudioContext + decode the fill sound up front (call on terminal
 * mount) so the FIRST fill actually plays — without this, the first fill kicked
 * off the decode and returned silent, and only the 2nd/3rd fill had a buffer.
 * Also arms a one-time gesture listener so the context is unlocked on mobile.
 */
export function preloadFillSound() {
  try { ensure(); } catch { /* ignore */ }
  if (typeof window === "undefined" || unlocked) return;
  ["pointerdown", "touchend", "keydown"].forEach((ev) => window.addEventListener(ev, unlockOnGesture, { passive: true }));
}

/**
 * Play the fill sound. The legacy `up` argument is ignored (one consistent pop).
 */
export function playFillChime() {
  try {
    ensure();
    if (!ctx) return;
    // Buffer still decoding (very first fill) -> play it the moment it's ready.
    if (!buffer) { pendingPlay = true; return; }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    // High-pass: trim sub-200Hz mud so the pop reads tight/crisp, not boomy.
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 280;
    // High-shelf: lift the top end for the "crispy" sparkle.
    const hs = ctx.createBiquadFilter();
    hs.type = "highshelf";
    hs.frequency.value = 3800;
    hs.gain.value = 6;
    const g = ctx.createGain();
    g.gain.value = VOLUME;
    src.connect(hp); hp.connect(hs); hs.connect(g); g.connect(ctx.destination);
    src.start();
  } catch { /* blocked / unsupported — no-op */ }
}
