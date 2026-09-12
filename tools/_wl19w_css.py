import io

p = 'web/mobile.css'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

# 1. tighter, cleaner list top
old = ":root[data-mobile] .wl-phone .wlp-body { flex: 1 1 auto; overflow-y: auto; padding: var(--gap-sec, 24px) 0 12px; }"
once(old)
t = t.replace(old, ":root[data-mobile] .wl-phone .wlp-body { flex: 1 1 auto; overflow-y: auto; padding: 6px 0 12px; }")

# 2. grip rule removed - the icon is gone with the anywhere-hold drag
old = """  /* THE GRIP IS BACK (19p): the six-dot handle is the only reorder surface again - the owner
     found the old grip drag smoother than the 400ms hold, which is gone. touch-action none
     keeps the scroll machine from claiming the gesture, so pointermove feeds the raw drag. */
  :root[data-mobile] .wlp-grip {
    flex: 0 0 auto;
    align-self: stretch;
    display: grid;
    place-items: center;
    padding: 0 3px;
    color: var(--ink-dim, #8a8f98);
    touch-action: none;
    cursor: grab;
  }
"""
once(old)
t = t.replace(old, """  /* THE GRIP IS GONE (19w): no icon, no right-edge aim - a HOLD anywhere on the row reorders
     it (wireDrag in watchlist-view.js). The row keeps touch-action:pan-y for its everyday
     scroll; the armed drag claims the gesture with a non-passive touchmove veto. */
""")

# 3. neutral monogram disc (colour mismatch fix)
old = "  :root[data-mobile] .wlp-ini { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; font-size: 13px; font-weight: 700; color: #fff; }"
once(old)
t = t.replace(old, "  :root[data-mobile] .wlp-ini { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; font-size: 13px; font-weight: 700; color: var(--ink-dim, #8a8f98); background: var(--panel-2, #1a1c26); border: 1px solid color-mix(in srgb, var(--ink) 9%, transparent); }")

# 4. price/colour block: dead background-flash rules out, palette-true fallbacks in
old = """  @keyframes wlpFlashUp { 0% { background-color: color-mix(in srgb, var(--buy-hi, #26a969) 26%, transparent); } 100% { background-color: transparent; } }
  @keyframes wlpFlashDn { 0% { background-color: color-mix(in srgb, var(--sell-hi, #f23645) 26%, transparent); } 100% { background-color: transparent; } }
  :root[data-mobile] .wlp-price.flash-up { animation: wlpFlashUp 550ms ease-out; }
  :root[data-mobile] .wlp-price.flash-dn { animation: wlpFlashDn 550ms ease-out; }
  :root[data-mobile] .wlp-chg { font-size: 12px; font-variant-numeric: tabular-nums; color: var(--ink-dim); }
  :root[data-mobile] .wlp-chg.up { color: var(--buy-hi, #26a969); }
  :root[data-mobile] .wlp-chg.dn { color: var(--sell-hi, #f23645); }"""
once(old)
t = t.replace(old, """  :root[data-mobile] .wlp-chg { font-size: 12px; font-variant-numeric: tabular-nums; color: var(--ink-dim); }
  :root[data-mobile] .wlp-chg.up { color: var(--buy-hi, #35c46f); }
  :root[data-mobile] .wlp-chg.dn { color: var(--sell-hi, #e85449); }""")

old = "  :root[data-mobile] .wlp-foot.stale { color: var(--sell-hi, #f23645); }"
once(old)
t = t.replace(old, "  :root[data-mobile] .wlp-foot.stale { color: var(--sell-hi, #e85449); }")

# 5. the smoother live tick: the digits rise in from below on an up, drop in on a down, tinted
#    in the house green/red and easing back to ink - colour moving through the tape, no boxes
old = """@keyframes wlpTickUp { 0% { color: var(--buy-hi, #26a969); } 100% { color: var(--ink); } }
@keyframes wlpTickDn { 0% { color: var(--sell-hi, #f23645); } 100% { color: var(--ink); } }
:root[data-mobile] .wlp-price { transition: color 240ms ease-out; }
:root[data-mobile] .wlp-price.flash-up { animation: wlpTickUp 900ms ease-out; }
:root[data-mobile] .wlp-price.flash-dn { animation: wlpTickDn 900ms ease-out; }"""
once(old)
t = t.replace(old, """@keyframes wlpTickUp {
  0% { color: var(--buy-hi, #35c46f); transform: translateY(4px); opacity: 0.35; }
  25% { opacity: 1; }
  100% { color: var(--ink); transform: translateY(0); }
}
@keyframes wlpTickDn {
  0% { color: var(--sell-hi, #e85449); transform: translateY(-4px); opacity: 0.35; }
  25% { opacity: 1; }
  100% { color: var(--ink); transform: translateY(0); }
}
:root[data-mobile] .wlp-price { transition: color 260ms ease-out; }
:root[data-mobile] .wlp-price.flash-up { animation: wlpTickUp 1000ms cubic-bezier(0.22, 0.61, 0.36, 1); }
:root[data-mobile] .wlp-price.flash-dn { animation: wlpTickDn 1000ms cubic-bezier(0.22, 0.61, 0.36, 1); }""")

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('mobile.css 19w ok, chars:', len(t))

# ============ stamps ============
p = 'web/chart.html'
t = io.open(p, encoding='utf-8').read()
n1 = t.count('20260907at')
t = t.replace('20260907at', '20260907au')
io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('chart.html at->au tokens:', n1)

p = 'web/lib/newtab.js'
t = io.open(p, encoding='utf-8').read()
old = "watchlist: () => import('./watchlist-view.js?v=20260907aj'),"
once(old)
t = t.replace(old, "watchlist: () => import('./watchlist-view.js?v=20260907ak'),")
io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('newtab.js watchlist-view aj->ak ok')
