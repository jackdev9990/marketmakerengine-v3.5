import io

# ---- app.js: chip width measures what the chip draws; OI labels say Open Interest ----
p = 'web/app.js'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

# 3. chipW: on the phone the chip drops its text for every pane but FPBS - measure the label
#    the chip actually draws, so paneFrame's title starts beside the gear, not after a phantom
#    label-width of blank (owner: "moved the text to the left side closer to the gear wheel",
#    same on CVD).
old = """  {
    ctx.font = `600 ${cfg('chart.indicatorLabelFontSize') || 11}px ${PALETTE.uiNum || PALETTE.ui}`;
    const m = {};
    for (const pane of L.list) m[pane.id] = 2 + 22 + ctx.measureText(paneChipLabel(pane.id)).width + 8;
    pg.chipW = m;
  }"""
once(old)
t = t.replace(old, """  {
    ctx.font = `600 ${cfg('chart.indicatorLabelFontSize') || 11}px ${PALETTE.uiNum || PALETTE.ui}`;
    const m = {};
    for (const pane of L.list) {
      /* Measure the label the chip actually DRAWS: on the phone every pane but FPBS draws a bare
         gear (paneFrame carries the name), so counting the phantom label left a blank gap the
         width of "Volume" between the gear and the header text. */
      const lbl = PHONE ? (pane.id === 'fpbs' ? paneChipLabel(pane.id) : '') : paneChipLabel(pane.id);
      m[pane.id] = 2 + 22 + ctx.measureText(lbl).width + 8;
    }
    pg.chipW = m;
  }""")

# 4. OI's name is Open Interest, in the legend and the chip alike.
old = "const LABEL = { vol: 'Volume', tc: 'Trade Count', dbars: 'DBars', oi: 'OI', nl: 'NL', ns: 'NS', btPane: 'Big Trades', rsi: 'RSI', macd: 'MAC"
once(old)
t = t.replace(old, "const LABEL = { vol: 'Volume', tc: 'Trade Count', dbars: 'DBars', oi: 'Open Interest', nl: 'NL', ns: 'NS', btPane: 'Big Trades', rsi: 'RSI', macd: 'MAC")
old = "const PANE_CHIP = { vol: 'Volume', tc: 'Trade Count', dbars: 'DBars', oi: 'OI', nl: 'NL', ns: 'NS', btPane: 'Big Trades', rsi: 'RSI', macd: 'MAC"
once(old)
t = t.replace(old, "const PANE_CHIP = { vol: 'Volume', tc: 'Trade Count', dbars: 'DBars', oi: 'Open Interest', nl: 'NL', ns: 'NS', btPane: 'Big Trades', rsi: 'RSI', macd: 'MAC")

# 5. stamp roll as -> at
n = t.count('20260907as')
t = t.replace('20260907as', '20260907at')
print('as tokens in app.js:', n)

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('app.js 19v ok, chars:', len(t))
