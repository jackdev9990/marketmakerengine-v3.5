import io

# ---- panes.js: OI header says Open Interest; FPBS tiers full-or-nothing ----
p = 'web/lib/panes.js'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

# 1. the OI pane header: the venue/source string read as gibberish on the strip (owner: "make
#    it say open interest"). The source still lives in the OI settings where it is a decision,
#    not a caption.
old = """  /* The venue stays in the header, because open interest is published per venue and this pane is
     often showing a DIFFERENT symbol's OI than the chart's - dropping it would be dropping a
     caveat, not a decoration. The text-type setting goes; it is a setting. */
  const oiSource =
    `${cfg.source === 'binance-um' ? 'Binance USD-M' : cfg.source === 'binance-cm' ? 'Binance COIN-M'
      : cfg.source}${cfg.sourceSymbol ? ' ' + cfg.sourceSymbol : ''}`;
  const headerEnd = paneFrame(ctx, pane, geom, oiSource,
    readOi ? short(readOi.close) : '');"""
once(old)
t = t.replace(old, """  /* THE HEADER SAYS WHAT THE PANE IS (owner: the venue-and-symbol string read as gibberish on
     the strip - "make it say open interest"). The venue still lives in the OI settings, where
     it is a decision someone made, not a caption to decode. */
  const headerEnd = paneFrame(ctx, pane, geom, 'Open Interest',
    readOi ? short(readOi.close) : '');""")

# 2. FPBS/footprint cell numbers: full numbers when they fit, NO numbers when they do not -
#    the two significant-figure tiers printed abbreviations that read as a different scale.
old = """    /* THE ROW SIMPLIFIES ITS FIGURES BEFORE IT SHRINKS THE TYPE, AND SHRINKS THE TYPE BEFORE IT
     * GIVES UP.
     *
     * The row already measured its widest figure and stepped its font down to fit - but "down to
     * seven pixels" was the whole ladder, so a zoomed-out chart crossed from full numbers to NO
     * numbers in one step (his report: zoomed out, the boxes are blank). Three formatters now -
     * the full short form, two significant figures, one - each measured against the bar like
     * before, in the widest-string sense the row always used. A row prints at a zoom that used
     * to blank it, in fewer digits, which is what distance means on every reference tool; and
     * because the TIER is a row decision the cells still compare against each other honestly. */
    const fmtTiers = name === 'Time'
      ? [(v) => hhmm(cfg.zone || 'UTC', v)]
      : name === 'POC'
        ? [(v) => full(v, 0)]
        : [
          (v) => (row.pct && mx ? `${Math.round((Math.abs(v) / mx) * 100)}%` : shortNums ? short(v) : full(v, 0)),
          (v) => sigShort(v, 2),
          (v) => sigShort(v, 1),
        ];"""
once(old)
t = t.replace(old, """    /* FULL NUMBERS OR NO NUMBERS (owner's ruling, replacing the three-formatter ladder): the
     * rows used to step down through abbreviated forms as the zoom tightened - decimals near,
     * two significant figures further, one further still - and the same row changed what its
     * digits MEANT as it shrank, which read as a glitch. Now a row prints its true figures for
     * as long as they fit and, past that, is only its colour boxes: the abbreviation ladder is
     * gone. The font still steps down first; that was never the complaint. */
    const fmtTiers = name === 'Time'
      ? [(v) => hhmm(cfg.zone || 'UTC', v)]
      : name === 'POC'
        ? [(v) => full(v, 0)]
        : [
          (v) => (row.pct && mx ? `${Math.round((Math.abs(v) / mx) * 100)}%` : shortNums ? short(v) : full(v, 0)),
        ];""")

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('panes.js 19v ok, chars:', len(t))
