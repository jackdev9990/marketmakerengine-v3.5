## 09-06 (latest) - MOBILE SYMBOL + PERIOD WHEELS (live stamp app.js?v=20260906k)

- OWNER ASK: replace the phone's symbol menu and period grid with an iOS UIPickerView-style wheel -
  centred glass panel, flick with momentum, snap to rows, fade/scale/tilt by distance from centre,
  infinite loop, apply on stop, tap-outside dismisses. SHIPPED as a component plus two wirings.
- NEW web/lib/wheel-picker.js (the component, knows nothing about symbols/timeframes):
  openWheelPicker({title, values, value, onSettle, footer}); one continuous `pos` in rows, items
  wrapped to half a turn by modulo = the infinite loop with no cloning; coast decays exp(-dt/325ms)
  then snaps (tau 70ms) and fires onSettle only when the landed index CHANGES; tap-on-a-row spins
  the shortest way to it; setPointerCapture wrapped in try/catch (synthetic/cancelled pointers
  throw). CSS appended to mobile.css (no-cache, no stamp dance).
- WIRED: openPhonePeriod (app.js) now opens the PERIOD wheel - full 21-rung ladder 1s..1M, bar-type
  segment (Time/Tick/Volume/Range/Delta) + "Session, time zone, tick and filters" door kept in the
  panel footer; same writes/reload the chip grid ran. symBtn on PHONE opens the SYMBOL wheel - the
  tab's venue catalogue on the drum (1764 rows on bybit, majors first in catalogue order), current
  symbol centred, "Search every market" link opens the old searchable sheet; settle = switchInstrument
  (same row object). Desktop untouched (PHONE gate). Hub/data-menu doors route through the same
  handlers so they get the wheel too.
- VERIFY (tools/_wheelshot.mjs, iPhone 13 profile vs prod, CDP Input.dispatchTouchEvent = REAL
  touch): wheel opens centred on the live value (15m / BTCUSD); hard flick coasts 15m -> 1h AND
  applies (tfBtn label + tab header follow); slow drag snaps with centre gap 0px; outside tap
  dismisses; symbol tap-pick BTCUSD -> BTCPERP applies; 0 page errors. Desktop shot unchanged.
- GOTCHA: drum's first paint must wait a frame (view.clientHeight is 0 before insertion - painting
  then scatters rows). startSnap() re-targets Math.round(pos) - do not call it after setting a row
  target manually. Backups /root/web_{app.js,chart.html,mobile.css}.bak-wheel. period-sheet.js is
  now unused by the phone path (left in place, harmless); instrument picker still the deep door.

