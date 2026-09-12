import io

# ============ mobile.css: hub follows theme + settings-sheet polish ============
p = 'web/mobile.css'
t = io.open(p, encoding='utf-8').read()

block = """
  /* ============ 19x: THE CHROME FOLLOWS THE THEME ============ */

  /* THE ANALYSIS HUB WEARS THE THEME (owner: "when I changed theme, the menu didn't change").
     Every colour here was a hardcoded dark - the sheet stayed true black under a white page.
     The vars are the ones every other surface reads, with the shipped blacks kept as fallbacks
     so a first paint without them still looks like the sheet that shipped. */
  :root[data-mobile] .ahub-sheet { background: var(--bg, #0a0a0a); }
  :root[data-mobile] .ahub-title { color: var(--ink, #fff); }
  :root[data-mobile] .ahub-x { background: var(--panel-3, #2c2c2e); color: var(--ink, #fff); }
  :root[data-mobile] .ahub-grab::before { background: color-mix(in srgb, var(--ink, #fff) 28%, transparent); }
  :root[data-mobile] .ahub-cta::before { background: var(--panel-2, #1c1c1e); }
  :root[data-mobile] .ahub-div { background: color-mix(in srgb, var(--ink, #fff) 8%, transparent); }
  :root[data-mobile] .ahub-sect { color: var(--ink-faint, #8e8e93); }
  :root[data-mobile] .ahub-card { background: var(--panel-2, #1c1c1e); color: var(--ink, #fff); }
  :root[data-mobile] .ahub-card:active { background: var(--panel-3, #2c2c2e); }

  /* THE INDICATOR SETTINGS SHEETS, to the instruments menu's standard (owner: "they feel a bit
     cheap"). The bones were right - themed ground, one row per field - and three details were
     off: the page chips were two mud-greys with nothing saying which one was live; the help
     box was a bordered rectangle, a box for the sake of a box; and the close button washed out
     on a light ground. */
  :root[data-mobile] .win.sheet .set-navitem {
    height: 32px;
    padding: 0 14px;
    border-radius: 16px;
    background: transparent;
    border: 1px solid color-mix(in srgb, var(--ink) 16%, transparent);
    color: var(--ink-dim);
  }
  :root[data-mobile] .win.sheet .set-navitem.on {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--bg);
  }
  :root[data-mobile] .win.sheet .set-info {
    margin: 10px 16px;
    padding: 12px 14px;
    border: 0;
    border-radius: 12px;
    background: color-mix(in srgb, var(--ink) 5%, transparent);
    color: var(--ink-dim);
    white-space: pre-line;
  }
  :root[data-mobile] .win.sheet .win-close {
    color: var(--ink);
    border: 1px solid color-mix(in srgb, var(--ink) 12%, transparent);
  }
  :root[data-mobile] .win.sheet .set-foot {
    border-top: 1px solid color-mix(in srgb, var(--ink) 8%, transparent);
  }
"""
t = t.rstrip() + block
io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('mobile.css 19x ok, chars:', len(t))

# ============ chart.html: stamps au -> av ============
p = 'web/chart.html'
t = io.open(p, encoding='utf-8').read()
n = t.count('20260907au')
t = t.replace('20260907au', '20260907av')
io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('chart.html au->av tokens:', n)

# ============ v30: hub bg assertion follows the theme now ============
p = 'tools/_verify30.mjs'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

old = "    black: cs.backgroundColor === 'rgb(10, 10, 10)',"
once(old)
t = t.replace(old, "    black: cs.backgroundColor === getComputedStyle(document.body).backgroundColor,")
old = "ok('sheet is up, true black, 16px top radius', hub.up && hub.black && hub.radius === '16px');"
once(old)
t = t.replace(old, "ok('sheet is up, theme-matched bg, 16px top radius', hub.up && hub.black && hub.radius === '16px');")
io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('verify30 19x ok')
