import io, sys

def sub(path, pairs):
    t = io.open(path, encoding='utf-8').read()
    for old, new in pairs:
        if old not in t:
            print(f'MISS in {path}: {old[:60]!r}')
            sys.exit(1)
        t = t.replace(old, new, 1)
    io.open(path, 'w', encoding='utf-8', newline='').write(t)

# SESSION 19c recipe, as it actually landed: the bottom bar rebuild (end cluster into the scroll
# row, glued start sticky) and the marker label side following the setting on every screen.
# chart.html __REL y -> z, app.js v y -> z, watchlist.css y -> z (chart.html's reference moved
# with it), mobile.css y -> z. panes.js STAYS y, watchlist-view.js STAYS y - untouched this run.
# markers.js ships unversioned through opt() (no-cache), like fpbs-dialog.js - its comment fix
# needed no stamp.
# Next letters after this run: chart/app/mobile/watchlist on z, panes + watchlist-view on y.
sub('web/chart.html', [
    ('window.__REL = \'20260907y\';', 'window.__REL = \'20260907z\';'),
    ('/app.js?v=20260907y', '/app.js?v=20260907z'),
    ('/mobile.css?v=20260907y', '/mobile.css?v=20260907z'),
    ('/watchlist.css?v=20260907y', '/watchlist.css?v=20260907z'),
])
print('stamped -> chart/app/mobile/watchlist z')


