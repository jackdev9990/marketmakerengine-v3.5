# liquiditycharts.xyz - where things stand, 2026-08-21 (night)

Production LIVE and current. Two sessions all day in one shared tree - chrome/dialogs lane and
canvas lane - commit by PATH, check `git diff <file>` hunk ownership before staging shared files,
never git add -A, never stash. Deploy ONLY via `bash deploy/deploy.sh` (PID archives + flock; the
header explains why --omit=dev bricks the box). Stale tabs self-announce: /api/version beacon +
"Updated - reload" pill.

## The day's chrome-lane ships (all deployed, all verified live)

- HOVER LAW everywhere; TV SIZE SYSTEM (46px rail, 21px glyphs); TABLER icon set, generated
  (tools/gen-icons.mjs - never hand-edit icons.js); size-aware stroke (1.5 >= 16px).
- ONE pick control (makePick) - zero native <select>; then ZERO native prompt/confirm/alert:
  web/lib/ask.js (askText/askConfirm/notice) + inline tab rename (dblclick or menu). The
  indicator Template prompt-flow shared templates.js's localStorage KEY with a different shape
  (mutual data corruption) - deleted, button now opens the real Templates window + Defaults.
- Drag-out tabs -> shell grid splits; 2x2 preset; panel File menu carries layout verbs.
- Alerts drag TV-style, bell tag at axis; live colour preview w/ cancel-revert; measure/brush/
  FRVP at reference grade; press-drag-release on all 2-point tools; parity-aware snapPx.
- Toolbar: welded value cluster (sym+venue | tf | tick as adjacent one-face boxes, both
  appearances); overflow arrows on narrow windows; keyboard-icon door to the (rebuilt, no-scroll,
  keycap-faced) reference card; boot screen names its chart via theme-boot poll.
- BIG TRADES: chip now toggles the bubbles (was the tape panel), Rekt template exactly (wash +
  ring + boxed size/price label), 3D opt-in, plain filter names, and TODAY streams from the
  recorder journal server-side (venue archive is T+1 - today 404'd forever; never cache today).
- LIQ MAP arc: click a wall bar -> Liquidation level window (whose, how big, % away) -> click
  address -> WALLET INSPECTOR (/api/hl/account: clearinghouseState incl. builder DEXs summed -
  stock-only whales read $0 before; liq null = fully margined = NaN = dash). "Track a wallet..."
  in Data menu. Mirrored cumulative profile (Hyperdash widget form) in the Liquidations panel.

## Canvas lane shipped (theirs)

Exo cluster recipe, FPBS heat table, slot layout, //// fix, Volume+TC+CS panes, watermark,
wheelMode, seconds timeframes (1s/5s/15s/30s), viewport strip permanent, dom-window WIP.

## Open (updated 19:1x UTC)

0. FLYOUTS: DONE - rail is 6 group buttons (Cursor/Trend/Fib/Brushes/Projection/Measure),
   arrow or right-click opens the category flyout (icon+name+keycap+star-to-pin), last-used
   per group, pins persist (orderflow.railToolPins.v1). Chrome-lane parked list is EMPTY.

## Open (older)

1. DOM & Tape window - canvas lane mid-flight (dom-window.js, chip 'domw').
2. Email for alerts - needs a mail-service/product decision from Gustav; dialog says "not built".
3. Wallet inspector nice-to-haves: click a position's coin -> switch chart; fills/history tabs
   (hyperdash /address has tabs we could mirror using userFillsByTime - see
   reference_hl_fills_history memory).
4. Gap-under-time-axis screenshot (his old red circle) - never reproduced; needs his state.
5. Hyperdash reference shots live in the scratchpad if styling questions come back.

## Standing

Gustav's rule (in auto-memory too): KEEP GOING - his asks, then this list, then quality gaps.
Bar: expensive/smooth/clean, no AI tells, geometry identical across themes, PORT real DNA.
