import io, sys

def sub(path, pairs):
    t = io.open(path, encoding='utf-8').read()
    for old, new in pairs:
        if old not in t:
            print(f'MISS in {path}: {old[:60]!r}')
            sys.exit(1)
        t = t.replace(old, new, 1)
    io.open(path, 'w', encoding='utf-8', newline='').write(t)

# SESSION 19f recipe, as it actually landed: "+ -> New chart" opens the INSTRUMENTS MENU
# (sheetNewChart - the pick lands as a real chart tab via openInstrumentRow, never the chooser
# page) and the phone picker's SEARCH was found dead - its input listener never wrote
# `query = search.value`, so the 400-row wall never narrowed. Fixed (instrument-picker.js).
# chart.html __REL aa -> ab, app.js aa -> ab, instrument-picker import v -> ab (STALE since the
# wheel2x era - v predated the phone picker; the watchlist-view import went y -> aa in 19e).
# mobile.css / markers.js / haptics.js untouched this run (unversioned or unchanged).
# The wheel is TWO-LETTER now: next rolls are ac, ad... plain string replaces, no letter math.
sub('web/chart.html', [
    ('window.__REL = \'20260907aa\';', 'window.__REL = \'20260907ab\';'),
    ('/app.js?v=20260907aa', '/app.js?v=20260907ab'),
])
sub('web/app.js', [
    ("from './lib/instrument-picker.js?v=20260907v'", "from './lib/instrument-picker.js?v=20260907ab'"),
])
print('stamped -> chart/app ab, instrument-picker import ab')




