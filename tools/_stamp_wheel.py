import io, sys

def sub(path, pairs):
    t = io.open(path, encoding='utf-8').read()
    for old, new in pairs:
        if old not in t:
            print(f'MISS in {path}: {old[:60]!r}')
            sys.exit(1)
        t = t.replace(old, new, 1)
    io.open(path, 'w', encoding='utf-8', newline='').write(t)

# t -> u recipe (session 17b: TPO phone legibility floor + zoom cap, liq dock as phone sheet).
# panes.js untouched (stays s). style.css untouched (stays p). tpo-render.js / profile.js are
# static unversioned lib imports - served no-cache, no stamp.
sub('web/chart.html', [
    ('window.__REL = \'20260907t\';', 'window.__REL = \'20260907u\';'),
    ('/app.js?v=20260907t', '/app.js?v=20260907u'),
    ('/mobile.css?v=20260907t', '/mobile.css?v=20260907u'),
])
print('stamped -> 20260907u')

