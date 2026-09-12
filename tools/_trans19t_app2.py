import io

p = 'web/app.js'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

# period wheel: transient + live drum follow
old = "function openPhonePeriod() {"
once(old)
t = t.replace(old, "function openPhonePeriod(transient) {")

old = """    values: TF_WHEEL,
    label: tfWord,
    value: cfg('chart.timeframe'),
    onClose: () => { restDrumsSync(); },"""
once(old)
t = t.replace(old, """    values: TF_WHEEL,
    label: tfWord,
    value: cfg('chart.timeframe'),
    transient: !!transient,
    onClose: () => { restDrumsSync.live = null; restDrumsSync(); },""")

old = """    onSync: (tf) => {
      /* the chip wears the drum's centre live - text node only, the chevron stays put */"""
once(old)
t = t.replace(old, """    onSync: (tf) => {
      /* the LOW-TAB DRUM FOLLOWS the spin live - rung for rung with the big wheel */
      restDrumsSync.live = { key: 'tf', value: tf };
      restDrumsSync();
      /* the chip wears the drum's centre live - text node only, the chevron stays put */""")

# tick wheel: same
old = "function openPhoneTickWheel() {"
once(old)
t = t.replace(old, "function openPhoneTickWheel(transient) {")

old = """    value: String(cur),
    onClose: () => { restDrumsSync(); },
    onSync: (m) => { const i = $('tickVal'); if (document.activeElement !== i) i.value = m; },"""
once(old)
t = t.replace(old, """    value: String(cur),
    transient: !!transient,
    onClose: () => { restDrumsSync.live = null; restDrumsSync(); },
    onSync: (m) => {
      /* the low-tab drum follows the spin live */
      restDrumsSync.live = { key: 'tick', value: m };
      restDrumsSync();
      const i = $('tickVal');
      if (document.activeElement !== i) i.value = m;
    },""")

# stamps: app.js import of wheel-picker o->p; any aq tokens -> ar
old = "./lib/wheel-picker.js?v=20260907o'"
once(old)
t = t.replace(old, "./lib/wheel-picker.js?v=20260907p'")
n = t.count('20260907aq')
t = t.replace('20260907aq', '20260907ar')
print('aq tokens in app.js:', n)

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('app.js 19t part2 ok, chars:', len(t))
