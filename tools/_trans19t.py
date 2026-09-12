import io

p = 'web/lib/wheel-picker.js'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

# 1. module vars: the transient state + its pending close
old = "let activeView = null; /* the open drum - the chip forwards its scroll into this (see wheelForward) */"
once(old)
t = t.replace(old, old + """
let transient = false; /* 19t: a scroll-born wheel closes itself once the drum rests after the lift */
let idleTimer = 0;     /* the pending transient close */""")

# 2. closeWheelPicker: clear the pending close
old = """export function closeWheelPicker() {
  if (teardown) { teardown(); teardown = null; }
  if (root) { root.remove(); root = null; }"""
once(old)
t = t.replace(old, """export function closeWheelPicker() {
  if (teardown) { teardown(); teardown = null; }
  clearTimeout(idleTimer);
  idleTimer = 0;
  transient = false;
  if (root) { root.remove(); root = null; }""")

# 3. openWheelPicker: remember how it was born; arm/disarm the transient close
old = "  activeSpec = spec;\n"
once(old)
t = t.replace(old, "  activeSpec = spec;\n  transient = !!spec.transient;\n")

old = """  const view = drum(spec, start);
  panel.appendChild(view);
  activeView = view;"""
once(old)
t = t.replace(old, """  /* 19t, SCROLL-BORN CLOSES (owner: hold-scroll the chip, let go, the middle menu should go):
     a transient wheel - one born from the chip scroll - arms its own close on every drum rest
     and disarms on every new touch, so it only dies when the hand has truly left it alone.
     The 350ms linger lets the settled value be read before the panel goes. A tap-born wheel
     stays up until a tap outside, exactly as the clock model has it. */
  const view = drum({
    ...spec,
    onIdle: () => {
      spec.onIdle?.();
      if (!transient) return;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { idleTimer = 0; closeWheelPicker(); }, 350);
    },
  }, start);
  view.addEventListener('pointerdown', () => clearTimeout(idleTimer));
  panel.appendChild(view);
  activeView = view;""")

# 4. header: document the 19t grammar
old = """ * chip mini drums and the second-surface forwarding are gone: the chip-level drum was the
 * cheap-looking, laggy part, and the chip's native gestures are restored to it.
 *"""
once(old)
t = t.replace(old, """ * chip mini drums and the second-surface forwarding are gone: the chip-level drum was the
 * cheap-looking, laggy part, and the chip's native gestures are restored to it. (19q gave the
 * chip its second surface back; 19s gave the chip its rest drum back.)
 *
 * - 19t, THE TWO BIRTHS: a tap-born wheel stays up (the clock model); a SCROLL-born one -
 * opened by the chip-scroll door - closes itself once the drum rests after the finger lifts.
 * The spec says `transient: true` and the wheel does the rest: arm on rest, disarm on touch,
 * 350ms linger, gone.
 *""")

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('wheel-picker 19t ok, chars:', len(t))
