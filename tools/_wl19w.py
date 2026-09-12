import io

# ============ watchlist-view.js: hold-anywhere drag, grip gone, neutral discs ============
p = 'web/lib/watchlist-view.js'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

# 1. the neutral monogram disc - category colours (bitcoin orange, fx blue, metal gold) are the
#    colour mismatch: a row of orange/blue discs against a monochrome chart.
old = """  const ini = el('span', 'wlp-ini', assetOf(base).slice(0, 2));
  /* CATEGORY DISC, not a grey box: a solid colour by asset class with the white monogram on it.
     Real art replaces the disc when the cache has it (paintLogos). */
  ini.style.background = PHONE_CAT_COLOR[phoneCat(r)] || PHONE_CAT_COLOR.crypto;
  mark.appendChild(ini);"""
once(old)
t = t.replace(old, """  const ini = el('span', 'wlp-ini', assetOf(base).slice(0, 2));
  /* QUIET DISC (owner: the list's colours were mismatching): a neutral plate with a dim
     monogram - the same restraint as the desktop initials - until real art replaces it
     (paintLogos). The old per-category paints (bitcoin orange, fx blue, metal gold) were the
     loudest thing on the page and matched nothing else on it. */
  mark.appendChild(ini);""")

# 2. the grip icon leaves the row; drag becomes a HOLD anywhere on the row.
old = """      /* THE GRIP IS BACK (owner's 19p ask: the old drag was better). Six dots at the row's
         right edge - the only reorder surface, so scroll, tap and swipe keep the rest of the
         row to themselves. */
      const grip = el('span', 'wlp-grip');
      grip.appendChild(lucide('gripVertical', 14));
      grip.addEventListener('click', (e) => e.stopPropagation());
      inner.append(mark, id, nums, grip);"""
once(old)
t = t.replace(old, """      /* THE GRIP IS GONE (owner's ask): the icon at the row's right edge left, and with it the
         need to aim - a HOLD anywhere on the row now reorders it (see wireDrag). */
      inner.append(mark, id, nums);""")

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('watchlist-view.js pass1 ok')
