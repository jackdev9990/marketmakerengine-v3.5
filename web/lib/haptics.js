/* THE HAPTIC PULSE. One short vibration on the gestures that delete or dismiss something - the
 * finger's receipt for "that went through". navigator.vibrate is Android-only (iOS Safari ignores
 * it silently), so everywhere it is wired it must be guarded and best-effort: a desktop click, or
 * an iPhone, just falls through and nothing else changes. */

export function pulse(pattern = 10) {
  if (!navigator.vibrate) return;
  try { navigator.vibrate(pattern); } catch { /* not permitted - haptics are a garnish */ }
}

/* THE iOS HAPTIC, the way HyperDiscipline shipped it (src/components/AaveUI.jsx, HapticTap).
 *
 * Apple disabled navigator.vibrate in Safari TABS - the only haptic that still fires on an
 * iPhone outside an installed PWA is the native UISelectionFeedbackGenerator behind the
 * non-standard `<input type="checkbox" switch>` + `<label for>` pair: a REAL user touch on the
 * label toggles the hidden checkbox and iOS ticks. Confirmed there on iOS 18; the same rules
 * hold here, because each one is load-bearing:
 *   - `switch` set via setAttribute (it is not a real IDL attribute),
 *   - the checkbox hidden by clip + opacity, NEVER display:none and NEVER appearance:none -
     either kills the haptic,
 *   - the change handler blurs immediately so focus never rests on a hidden control,
 *   - and the visible children are pointer-events:none so the touch lands on the label itself.
 * The element stays whatever tag it was, so every existing class and layout rule keeps holding;
 * it simply gains a `for`. Android still gets navigator.vibrate(10) off the same change, so one
 * arming covers both platforms. */
let hapticSeq = 0;

export function armHapticClose(node, onPress, opts = {}) {
  if (!node || node.dataset.hapticArmed) return node;
  node.dataset.hapticArmed = '1';
  const id = `haptic-x-${++hapticSeq}`;
  const box = document.createElement('input');
  box.type = 'checkbox';
  /* THE SWITCH ATTRIBUTE IS THE HAPTIC. It is not a real IDL attribute, so it goes through
     setAttribute - and it is the one thing that makes iOS treat this checkbox as a switch and
     fire the selection tick. It shipped MISSING once: closes worked everywhere but vibrated
     nowhere on an iPhone, because the checkbox was a plain checkbox and plain checkboxes are
     silent. His report: "where is the vibration when I click close icon?" */
  box.setAttribute('switch', '');
  box.tabIndex = -1;
  box.className = 'haptic-switch';
  box.setAttribute('aria-label', 'Haptic feedback');
  box.id = id;
  box.addEventListener('change', (e) => {
    e.currentTarget.blur();
    /* 18, not 10: ten milliseconds is inaudible on a lot of Android motors. iOS ignores the
       number - its tick is the native generator, fixed strength - so this only ever helped or
       hurt the platform that was actually reading it. */
    pulse(18);
    if (opts.stopPropagation) e.stopPropagation();
    if (onPress) onPress();
  });
  node.setAttribute('for', id);
  node.appendChild(box);
  for (const n of node.children) {
    if (n !== box) n.style.pointerEvents = 'none';
  }
  /* A closing tap must not also reach whatever wraps the close (the tab under .mtab-x). */
  node.addEventListener('click', (e) => {
    if (opts.stopPropagation) e.stopPropagation();
  }, true);
  return node;
}

