import io

p = 'web/mobile.css'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

# the grey bar: drop the band's fill, keep whisper-thin hairlines
old = """    border-top: 1px solid rgba(255, 255, 255, .16);
    border-bottom: 1px solid rgba(255, 255, 255, .16);
    background: rgba(255, 255, 255, .05);"""
once(old)
t = t.replace(old, """    border-top: 1px solid rgba(255, 255, 255, .12);
    border-bottom: 1px solid rgba(255, 255, 255, .12);""")

# the rest drums, back - clipped to the chip's own rect, nothing above the lower tab
t = t.rstrip() + """

  /* THE WHEEL AT REST, BACK IN THE TAB (19s): the chip's own rect is the drum's whole window -
     overflow clips it, so nothing rises above the lower tab (that rise was the 19o complaint).
     The chip's own label stands down while the drum shows; the stepper's +/- stay live. */
  :root[data-mobile] .wp-rest {
    position: fixed;
    overflow: hidden;
    perspective: 220px;
    pointer-events: none;
    color: #fff;
    z-index: 44;
  }
  :root[data-mobile] .wp-rest span {
    position: absolute;
    left: 0;
    right: 0;
    height: 12px;
    line-height: 12px;
    font-size: 11px;
    font-weight: var(--w-med);
    text-align: center;
    color: #fff;
    will-change: transform, opacity;
    backface-visibility: hidden;
  }
  :root[data-mobile] .wp-rest span.c { font-size: 13px; font-weight: var(--w-semi); }
  :root[data-mobile] #tfBtn.wp-rest-host { color: transparent; }
  :root[data-mobile] .wp-rest-host.stepper .val { visibility: hidden; }
"""

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('css ok, chars:', len(t))
