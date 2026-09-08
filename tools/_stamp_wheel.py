import io, sys

def sub(path, pairs):
    t = io.open(path, encoding='utf-8').read()
    for old, new in pairs:
        if old not in t:
            print(f'MISS in {path}: {old[:60]!r}')
            sys.exit(1)
        t = t.replace(old, new, 1)
    io.open(path, 'w', encoding='utf-8', newline='').write(t)

# SESSION 19d recipe, as it actually landed: the "+" sheet makes a chart in ONE step
# (openChartTabNow - no fresh start page), and every view door (news/flows/watchlist/book/
# wallets/liq map/TPO) now SELECTS an already-open tab instead of spawning twins.
# chart.html __REL z -> aa, app.js z -> aa, watchlist.css z -> aa. mobile.css and markers.js
# untouched this run (markers.js stays unversioned no-cache; the z stamp existed for ~30
# minutes before aa replaced it - aa is the stamp that shipped to the owner).
# NEXT: the single-letter wheel is DEAD - aa is two letters and the next roll is ab, ac...
# update this recipe accordingly (plain string replace, no letter math anywhere).
sub('web/chart.html', [
    ('window.__REL = \'20260907z\';', 'window.__REL = \'20260907aa\';'),
    ('/app.js?v=20260907z', '/app.js?v=20260907aa'),
    ('/watchlist.css?v=20260907z', '/watchlist.css?v=20260907aa'),
])
print('stamped -> chart/app/watchlist aa')



