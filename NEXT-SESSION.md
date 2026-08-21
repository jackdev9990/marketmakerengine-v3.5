# liquiditycharts.xyz - where things stand, 2026-08-21 (evening)

Production is LIVE and current. `npm run check` passes. Two sessions worked in parallel today -
chrome/CSS lane and canvas lane - committing by path in one shared tree.

Read `STATUS.md` for the product; this file is only the open list.

## Deploy

`bash deploy/deploy.sh`. Ships `git archive HEAD` (never the working tree), FULL `npm install` -
never `--omit=dev`, the unit runs `npx tsx` so tsx is runtime on the box. Host `root@72.5.42.132`
(shared with atjliquidity), key `~/.ssh/atjliquidity_ed25519`.

## Parallel sessions

Commit by PATH only. Never `git add -A`, never `git stash`. Before committing a shared file
(app.js), check `git diff <file>` hunks are yours alone - the canvas session once committed my
in-flight app.js edits inside its own commit because I left them uncommitted too long. Announce
lanes via SendMessage when both sessions are up.

## Shipped today (chrome lane)

- HOVER LAW: ink lights, no plate materialises - everywhere, tv appearance included. The law is
  written at the pressables block in style.css. tools/hover-probe.mjs verifies it live.
- TV SIZE SYSTEM: rail 46px / 21px glyphs, controls 28px, toolbar icons 18, nav 30x26.
  TradingView's icon FILES are proprietary and were not copied - their sizing system plus the
  generated Lucide set (tools/gen-icons.mjs; never hand-edit web/lib/icons.js) is the recipe.
- One PICK control (makePick in menu.js): zero native <select> left in the product. Keyboard
  travel on all generated menus (arrows + Enter).
- Draggable ALERT lines + bell tag at the axis in the axis's own number format; click opens the
  dialog; crosshair hides while carrying. tools/alert-drag-probe.mjs verifies end to end.
- NEW TAB page: centred rounded tiles; tv appearance renders them as flat cards.
- MULTI-CHART terminal opened up: tabs DRAG OUT into the shell grid (edge bands split), and the
  panel File menu carries Split right / Split down / 2 x 2 grid / Close panel - the shell-side
  menu that once held these was dead code, so the terminal had no doors at all.
- Caret reads off-row periods (30m, 2h); boot counter; Web directory heads de-eyebrowed.

## Shipped today (canvas lane)

Exo cluster recipe cell for cell, FPBS as the reference's heat table, //// time-axis artefact
fixed, slot layout (candle in left gutter at wide widths), bid|ask delimiter. FRVP quality was
next in that lane - check git log to see where it landed.

## Open

1. FRVP quality (canvas lane's, if unfinished).
2. Email delivery for alerts - the dialog says "not built yet" honestly. Needs a mail service
   decision (accounts? relay?) - a product call for Gustav, not an autonomous build.
3. The gap-under-time-axis screenshot he circled - never reproduced on a default profile; needs
   his saved theme/state.
4. Remaining audit findings from the 31-item ultracode audit (list lost to compaction; re-run
   the audit if wanted).
5. Deferred polish: drop-zone preview could show a ghost of the chart; drag a PANE back into a
   tab strip (reverse direction) is not built.

## Standing quality bar

Expensive, smooth, clean - Hyperdash-inspired, own identity. No AI tells: no eyebrow labels, no
pulse dots, no hand-drawn glyphs, no plate-on-hover. Geometry identical across themes; themes
change colour only. All buttons and selectors same geometry - stated as final.
