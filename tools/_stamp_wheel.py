import io, sys

def sub(path, pairs):
    t = io.open(path, encoding='utf-8').read()
    for old, new in pairs:
        if old not in t:
            print(f'MISS in {path}: {old[:60]!r}')
            sys.exit(1)
        t = t.replace(old, new, 1)
    io.open(path, 'w', encoding='utf-8', newline='').write(t)

# SESSION 19 final recipe, as it actually landed: chart.html, mobile.css and watchlist.css ride
# to y (w and x existed for minutes mid-session while panes.js and the watchlist swipe were being
# iterated), app.js v -> y, panes.js s -> y (iterated heavily the same day), watchlist-view.js
# v -> y (its own import stamp lives in newtab.js - newtab.js itself is stamped by chart.html's
# __REL fetch chain). fpbs-dialog.js ships no-cache (unversioned import).
# Next letters after this run: everything on y -> z.
sub('web/chart.html', [
    ('window.__REL = \'20260907v\';', 'window.__REL = \'20260907y\';'),
    ('/app.js?v=20260907v', '/app.js?v=20260907y'),
    ('/mobile.css?v=20260907v', '/mobile.css?v=20260907y'),
    ('/watchlist.css?v=20260907m', '/watchlist.css?v=20260907y'),
])
sub('web/app.js', [
    ("from './lib/panes.js?v=20260907s'", "from './lib/panes.js?v=20260907y'"),
])
sub('web/lib/newtab.js', [
    ("import('./watchlist-view.js?v=20260907v')", "import('./watchlist-view.js?v=20260907y')"),
])
print('stamped -> chart/app/mobile/watchlist y, panes y')


print('stamped -> chart w / panes x')

