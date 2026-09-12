import io

p = 'web/lib/watchlist-view.js'
t = io.open(p, encoding='utf-8').read()

old = "    /* pan-y gives the row its everyday scroll; once the hold has armed the drag, it is ours. */\n    row.addEventListener('touchmove', (e) => { if (active) e.preventDefault(); }, { passive: false });"
assert t.count(old) == 1, 'veto line not found'
t = t.replace(old, """    /* pan-y gives the row its everyday scroll; once the hold has armed the drag, it is ours.
       cancelable=false means the scroll machine already owns the gesture and it cannot be
       taken - vetoing then only prints a console error, so it is left alone. */
    row.addEventListener('touchmove', (e) => { if (active && e.cancelable) e.preventDefault(); }, { passive: false });""")

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('cancelable guard ok')
