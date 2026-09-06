/* THE HAPTIC PULSE. One short vibration on the gestures that delete or dismiss something - the
 * finger's receipt for "that went through". navigator.vibrate is Android-only (iOS Safari ignores
 * it silently), so everywhere it is wired it must be guarded and best-effort: a desktop click, or
 * an iPhone, just falls through and nothing else changes. */

export function pulse(pattern = 10) {
  if (!navigator.vibrate) return;
  try { navigator.vibrate(pattern); } catch { /* not permitted - haptics are a garnish */ }
}
