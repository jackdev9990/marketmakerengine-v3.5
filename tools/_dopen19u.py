import io

p = 'web/app.js'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

# dOpen's price chip hides under the live price tag whenever the market sits on its open
# (owner: "the price label is mangled, not centered, sitting there when it should be in the
# right side price axis"). The live tag paints AFTER this pass and always wins, so a chip
# whose row falls inside the live tag's band now draws stacked flush ABOVE it: same column,
# its own full row, centred, readable - and back on its true height the moment price moves.
old = """      axisTag(ctx, plotW, t.y, full(t.price, S.priceDp ?? 1), PALETTE.panel2, PALETTE.ink, t.colour, null, PHONE);
    }
  }"""
once(old)
t = t.replace(old, """      /* THE COVERED CHIP STEPS ASIDE. The live price tag paints after this pass and always
         wins its band, so a level sitting at (or within half a tag of) the live price - dOpen
         on a flat morning, exactly the owner's screenshot - had its chip half-printed under a
         solid tag: mangled, off-centre, unreadable. That chip now draws stacked flush ABOVE
         the live tag: same column, its own full row, centred, readable. The dashed leader
         below still points at the level's true height, and the chip returns to it the moment
         price moves away. */
      const chipH = axisTagH();
      const chipY = Math.abs(t.y - lastBandY) < chipH / 2 ? lastBandY - chipH : t.y;
      axisTag(ctx, plotW, chipY, full(t.price, S.priceDp ?? 1), PALETTE.panel2, PALETTE.ink, t.colour, null, PHONE);
    }
  }""")

# stamp roll ar -> as
n = t.count('20260907ar')
t = t.replace('20260907ar', '20260907as')
print('ar tokens in app.js:', n)

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('app.js dopen-axis fix ok, chars:', len(t))
