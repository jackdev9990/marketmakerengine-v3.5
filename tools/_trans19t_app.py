import io

p = 'web/app.js'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

# 1. restDrumsSync: drums STAY while the wheel is open; the spun chip's drum wears the live centre
old = """  const viewUp = document.body.classList.contains('view-page');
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
  }"""
once(old)
t = t.replace(old, """  const viewUp = document.body.classList.contains('view-page');
  /* THE DRUM FOLLOWS THE SPIN (owner 19t: "it only shows the big menu in the center of the
   * screen, but not the lower tab"): while a wheel is open its chip's drum STAYS up and wears
   * the wheel's live centre - the low tab tracks the big wheel rung for rung. Only a view page
   * still clears the bar (19l). */
  const live = restDrumsSync.live;
  const specs = [];
  if (!viewUp && cfg('chart.barType') === 'Time') {
    specs.push(['tf', $('tfBtn'), TF_WHEEL, live?.key === 'tf' ? live.value : cfg('chart.timeframe')]);
  }
  if (!viewUp) {
    const cur = tickMult();
    const rungs = [...new Set([...tickMults(), cur])].sort((a, b) => a - b);
    const host = $('tickVal')?.closest('.stepper') ?? $('tickVal');
    if (host) specs.push(['tick', host, rungs.map(String), live?.key === 'tick' ? live.value : String(cur)]);
  }""")

# 2. the door: scroll-born opens are transient (born=true); taps keep the clock model
old = """        started = true;
        open();
        wheelForward('pointerdown', startY);"""
assert t.count(old) == 2, t.count(old)
t = t.replace(old, """        started = true;
        open(true);   /* scroll-born: transient - it closes itself when the finger lifts */
        wheelForward('pointerdown', startY);""")

old = "phoneWheelDoor($('symBtn'), () => { if (!S.pairs.length) loadCatalogue().then(openPhoneSymbolWheel); else openPhoneSymbolWheel(); });"
once(old)
t = t.replace(old, "phoneWheelDoor($('symBtn'), (born) => { if (!S.pairs.length) loadCatalogue().then(() => openPhoneSymbolWheel(born)); else openPhoneSymbolWheel(born); });")

# 3. door header comment
old = """ * its second surface: the forwarded drag spins the drum directly. The wheel still stays up after
 * the spin (no transient fade) and a tap outside dismisses it. */"""
once(old)
t = t.replace(old, """ * its second surface: the forwarded drag spins the drum directly, and the low-tab drum follows
 * the spin rung for rung. TWO BIRTHS (19t): a tap-born wheel stays up until a tap outside; a
 * scroll-born one is transient - when the finger lifts and the drum rests, it closes itself. */""")

# 4. symbol wheel: accept transient
old = "function openPhoneSymbolWheel() {"
once(old)
t = t.replace(old, "function openPhoneSymbolWheel(transient) {")
old = """      : (item) => item.classList.add('wp-hint'),
    onClose: () => { stopMarks(); },"""
once(old)
t = t.replace(old, """      : (item) => item.classList.add('wp-hint'),
    transient: !!transient,
    onClose: () => { stopMarks(); },""")

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('app.js 19t part1 ok, chars:', len(t))
