import io, shutil, sys

APP = '/opt/liquiditycharts/web/app.js'
HTML = '/opt/liquiditycharts/web/chart.html'

OLD = """       * cells" is a reason to simplify what is drawn, never to draw something that was
       * unchecked. */
      drawCandle(ctx, b, geom, { ...cc, candleMode: bw < 3 ? 'HL' : 'Color Candle' });"""

NEW = """       * cells" is a reason to simplify what is drawn, never to draw something that was
       * unchecked.
       *
       * The HL fallback used to start at THREE pixels, and between one and three it read as
       * holes: an HL candle is ONLY its one-pixel wick, so at a 1-3px pitch neighbouring wicks
       * no longer touched and bare background showed between every pair of candles - "when I
       * zoom out there's holes in the chart, when I zoom in they disappear" (the holes were the
       * same bars, the bodies just came back above 3px). Wicks only seal up below ONE pixel,
       * where neighbouring centres round onto the same column; from one pixel up the body spans
       * the whole cell and the candles tile edge to edge, so the body color carries the
       * direction and the wick keeps the high-low tails. */
      drawCandle(ctx, b, geom, { ...cc, candleMode: bw < 1 ? 'HL' : 'Color Candle' });"""

STAMP_OLD = 'app.js?v=20260906i'
STAMP_NEW = 'app.js?v=20260906j'

def patch(path, old, new, backup):
    shutil.copy2(path, backup)
    with io.open(path, 'r', encoding='utf-8') as f:
        s = f.read()
    n = s.count(old)
    assert n == 1, '%s: anchor found %d times (want 1)' % (path, n)
    s = s.replace(old, new)
    with io.open(path, 'w', encoding='utf-8', newline='') as f:
        f.write(s)
    print('patched', path)

patch(APP, OLD, NEW, '/root/app.js.bak-holes')
patch(HTML, STAMP_OLD, STAMP_NEW, '/root/chart.html.bak-holes')
print('OK')