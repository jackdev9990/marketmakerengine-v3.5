import io, sys

def sub(path, pairs):
    t = io.open(path, encoding='utf-8').read()
    for old, new in pairs:
        if old not in t:
            print(f'MISS in {path}: {old[:60]!r}')
            sys.exit(1)
        t = t.replace(old, new, 1)
    io.open(path, 'w', encoding='utf-8', newline='').write(t)

# SESSION 19 final recipe, as it actually landed: chart.html and mobile.css ride v -> x (the w
# stamp existed for a few minutes mid-session while panes.js was being iterated), app.js v -> x,
# and panes.js - iterated heavily the same day, so its import stamp ends at y. fpbs-dialog.js
# ships no-cache (unversioned import); newtab.js untouched this run. Next letter after this run:
# chart/mobile x, panes y.
sub('web/chart.html', [
    ('window.__REL = \'20260907v\';', 'window.__REL = \'20260907x\';'),
    ('/app.js?v=20260907v', '/app.js?v=20260907x'),
    ('/mobile.css?v=20260907v', '/mobile.css?v=20260907x'),
])
sub('web/app.js', [
    ("from './lib/panes.js?v=20260907s'", "from './lib/panes.js?v=20260907y'"),
])
print('stamped -> chart/app/mobile x, panes y')

print('stamped -> chart w / panes x')

