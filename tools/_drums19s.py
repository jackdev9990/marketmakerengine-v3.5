import io

p = 'web/app.js'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

# 1. the rest-drum block, back before openPhoneSymbolWheel - but the window is the chip's own
#    rect now: nothing rises above the lower tab (that rise was the 19o "cheap" complaint)
anchor = 'function openPhoneSymbolWheel() {'
once(anchor)
block = '''/* THE WHEEL AT REST, BACK IN THE TAB (owner's 19s ask: "the scroll wheels arent showing by
 * default in the lower tab like the old one" - the 19o removal took the preview away entirely,
 * and the pre-19o preview's sin was RISING ABOVE the tab). Each of the period and tick chips
 * carries a small always-on drum again: three rungs of the same list the big wheel spins, drawn
 * in the chip's own rect and CLIPPED to it - nothing leaves the lower tab this time. It stands
 * down while its wheel is open (the panel owns the value then) and on any view page, so no drum
 * floats over the watchlist (19l). */
var REST_THETA = 0.32;   /* rad per rung - the wheel's own turn rate (var: hoisted, because
                            chrome() can run while this part of the module is still evaluating) */
var REST_R = 47;         /* barrel radius, the wheel panel's own curve */
function restDrumEnsure(key, host) {
  restDrumsSync.map ||= {};
  let d = restDrumsSync.map[key];
  if (d) { d.host = host; return d; }
  const box = document.createElement('div');
  box.className = 'wp-rest';
  const slots = [];
  for (let k = 0; k < 3; k++) { const s = document.createElement('span'); box.appendChild(s); slots.push(s); }
  document.body.appendChild(box);
  return (restDrumsSync.map[key] = { box, slots, host, values: [], cur: null, on: false });
}
function restDrumPaint(d, values, cur) {
  const r = d.host.getBoundingClientRect();
  if (!r.width) return restDrumOff(d);
  d.box.style.display = '';
  d.host.classList.add('wp-rest-host');
  const N = values.length;
  const idx = Math.max(0, values.indexOf(cur));
  const at = (i) => values[((i % N) + N) % N];   /* the drum loops - the preview shows the wrap */
  const w = Math.max(Math.round(r.width), 56);
  const H = Math.round(r.height);                /* the chip's own rect is the whole window */
  d.box.style.left = `${Math.round(r.left + r.width / 2 - w / 2)}px`;
  d.box.style.top = `${Math.round(r.top)}px`;
  d.box.style.width = `${w}px`;
  d.box.style.height = `${H}px`;
  const centre = Math.round(H / 2) - 6;
  for (let k = 0; k < 3; k++) {
    const rel = k - 1;
    const ang = rel * REST_THETA;
    const c = Math.cos(ang);
    const off = REST_R * Math.sin(ang);
    const s = d.slots[k];
    const txt = at(idx + rel);
    if (s.textContent !== txt) s.textContent = txt;
    s.classList.toggle('c', k === 1);
    s.style.top = `${centre}px`;
    s.style.transform = 'translateY(' + off.toFixed(2) + 'px)'
      + ' rotateX(' + (-ang * 57.29578).toFixed(2) + 'deg)'
      + ' scale(' + (1 - Math.min(0.3, Math.abs(ang) * 0.2)).toFixed(3) + ')';
    s.style.opacity = (k === 1 ? 1 : c * c * c * 0.42).toFixed(3);
  }
}
function restDrumOff(d) {
  d.box.style.display = 'none';
  d.host.classList.remove('wp-rest-host');
}
function restDrumsSync() {
  if (!PHONE || !document.documentElement.hasAttribute('data-mobile')) return;
  if (!restDrumsSync.wired) {
    restDrumsSync.wired = true;
    window.addEventListener('resize', () => restDrumsSync());
    /* THE WATCHLIST IS A VIEW-PAGE: a drum pinned to the bar would float over it (19l) */
    setInterval(() => restDrumsSync(), 250);
  }
  const viewUp = document.body.classList.contains('view-page');
  const wheel = isWheelOpen();
  const specs = [];
  if (!wheel && !viewUp && cfg('chart.barType') === 'Time') {
    specs.push(['tf', $('tfBtn'), TF_WHEEL, cfg('chart.timeframe')]);
  }
  if (!wheel && !viewUp) {
    const cur = tickMult();
    const rungs = [...new Set([...tickMults(), cur])].sort((a, b) => a - b);
    const host = $('tickVal')?.closest('.stepper') ?? $('tickVal');
    if (host) specs.push(['tick', host, rungs.map(String), String(cur)]);
  }
  for (const [key, host, values, cur] of specs) {
    if (!host) continue;
    restDrumPaint(restDrumEnsure(key, host), values, cur);
  }
  /* drums whose chip stood down this pass hide with it */
  for (const [key, d] of Object.entries(restDrumsSync.map || {})) {
    if (!specs.some(([k]) => k === key)) restDrumOff(d);
  }
}

'''
t = t.replace(anchor, block + anchor, 1)

# 2. the paint call
old = "\n  paintChrome();"
once(old)
t = t.replace(old, "\n  restDrumsSync();\n  paintChrome();", 1)

# 3. tick wheel: drums step down while the wheel owns the chip, return on close
old = """    values: rungs.map(String),
    label: (m) => String(m),
    value: String(cur),
    onClose: () => {},"""
once(old)
t = t.replace(old, """    values: rungs.map(String),
    label: (m) => String(m),
    value: String(cur),
    onClose: () => { restDrumsSync(); },""")

# 4. period wheel: same
old = """    values: TF_WHEEL,
    label: tfWord,
    value: cfg('chart.timeframe'),
    onClose: () => {},"""
once(old)
t = t.replace(old, """    values: TF_WHEEL,
    label: tfWord,
    value: cfg('chart.timeframe'),
    onClose: () => { restDrumsSync(); },""")

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('rest drums restored ok, chars:', len(t))
