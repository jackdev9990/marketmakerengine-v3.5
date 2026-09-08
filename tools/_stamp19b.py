import io

def sub(path, pairs):
    t = io.open(path, encoding='utf-8').read()
    for old, new in pairs:
        assert old in t, (path, old[:60])
        t = t.replace(old, new, 1)
    io.open(path, 'w', encoding='utf-8', newline='').write(t)

sub('web/chart.html', [
    ("window.__REL = '20260907x';", "window.__REL = '20260907y';"),
    ('/app.js?v=20260907x', '/app.js?v=20260907y'),
    ('/watchlist.css?v=20260907m', '/watchlist.css?v=20260907y'),
])
sub('web/lib/newtab.js', [
    ("import('./watchlist-view.js?v=20260907v')", "import('./watchlist-view.js?v=20260907y')"),
])
print('stamped -> chart/app/watchlist.css y, watchlist-view y')
