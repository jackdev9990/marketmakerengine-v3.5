import io

# ============ app.js: automarker tags dock at the scale + drums hide under sheets ============
p = 'web/app.js'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

anchor = """} catch { /* private mode: the default simply stays */ }

/* One-shot migration: marker labels get their boxes BACK."""
once(anchor)
newblock = """} catch { /* private mode: the default simply stays */ }

/* One-shot migration: EVERY MARKER TAG GOES TO THE SCALE (owner: the automarkers' price labels
 * sat in a column INSIDE the plot, adjacent-left of the axis - "it should be where it says
 * 2,445 on the right side" - and mangled against the bars whenever the view scrolled). dOpen
 * led in 19u; the rest follow: all six periods, all nine levels, both the name box and the
 * price box, docked at the RIGHT end centred ON the line - the same seat the axis tags wear,
 * which is the answer to "should the other levels dock too". Total, not conditional (the
 * spent-flag lesson again); the Markers page grid still rules afterwards. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkTagsRight')) {
    for (const g of ['mrkDay', 'mrkPrevDay', 'mrkWeek', 'mrkPrevWeek', 'mrkMonth', 'mrkPrevMonth']) {
      for (const lv of ['open', 'high', 'low', 'close', 'vwap', 'eq', 'poc', 'vah', 'val']) {
        setV(S.settings, `${g}.${lv}LabelPos`, 'Right on');
        setV(S.settings, `${g}.${lv}PricePos`, 'Right on');
      }
    }
    localStorage.setItem('orderflow.migrated.mrkTagsRight', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }

/* One-shot migration: marker labels get their boxes BACK."""
t = t.replace(anchor, newblock)

old = "  const viewUp = document.body.classList.contains('view-page');"
once(old)
t = t.replace(old, """  const viewUp = document.body.classList.contains('view-page');
  /* A MODAL SHEET OWNS THE SCREEN (19x): the settings sheets, the hub and the picker sit above
   * the bar, and a drum pinned to the bar bleeding through them is the 19l defect in a new
   * costume - his settings screenshot had the period wheel's rungs printed over the footer. */
  const modalUp = !!document.querySelector('.win.sheet, .ahub-sheet, .ips-sheet');""")

old = "  if (!viewUp && cfg('chart.barType') === 'Time') {"
once(old)
t = t.replace(old, "  if (!viewUp && !modalUp && cfg('chart.barType') === 'Time') {")

old = """  if (!viewUp) {
    const cur = tickMult();"""
once(old)
t = t.replace(old, """  if (!viewUp && !modalUp) {
    const cur = tickMult();""")

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('app.js 19x ok, chars:', len(t))
