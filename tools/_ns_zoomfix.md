## 09-06 (later) - ZOOM-OUT HOLES FIXED (live stamp app.js?v=20260906j)

- "When I zoom out there's holes in the chart, when I zoom in they disappear." Root cause: the
  distance-view candle substitution in drawBar used `candleMode: bw < 3 ? 'HL' : 'Color Candle'`
  and HL draws ONLY the one-pixel wick - so at a 1-3px bar pitch neighbouring wicks stopped
  touching and bare background showed between every pair of candles. Worst band was bw ~1.4-3
  (clusters auto-hide below ~1.5px, full bodies return above 3px). At FULL zoom-out (bw 0.89)
  neighbouring wick centres round onto the same column and the chart seals - which is why the
  far end never looked broken and zooming in "fixed" it.
- FIX (app.js drawBar, ~line 5128): threshold is now `bw < 1` - below one pixel HL wicks overlap
  and nothing is lost; from one pixel up the real body spans the whole cell and tiles edge to
  edge. One line plus the comment telling the story.
- VERIFY: tools/_holsteps.mjs pixel-scans the canvas at every zoom notch for columns with no
  saturated ink: bw 1.56 went 255 empty cols -> 3, bw 1.11 74 -> 3 (3 = plot edges). fillRect
  hook (tools/_winops.mjs) proves the body rects tile contiguously (562,563,565,566,568...).
  Residual hairlines in a zoomed-out crop are the exposed 0-1px columns of shorter middle
  candles - inherent to candle charts at ~1.5px/box, same as the reference tools.
- Backups /root/{app.js,chart.html}.bak-holes; chart.html stamp 20260906i -> 20260906j (app.js
  only; lib is no-cache, panes.js unchanged). New probes: _zoomshot _holscan _holsteps _frops
  _winops _zoomfix_patch.

