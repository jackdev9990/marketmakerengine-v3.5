# liquiditycharts.xyz - where things stand, 2026-08-21

Production is LIVE and current: commit `91f3990`, public 200, liqmap serving 217 coins, Bybit
feeds connected, recorder writing bars. `npm run check` passes 35/35.

Read `STATUS.md` first for the product; this file is only the open list.

## Deploy

`bash deploy/deploy.sh`. It ships `git archive HEAD` (never the working tree) and runs a FULL
`npm install` - **not** `--omit=dev`, because the unit runs `npx tsx src/server/index.ts` and tsx
is therefore a runtime dependency of the box. Omitting dev deps crash-loops the service. The
script's header explains both traps.

Host is `root@72.5.42.132`, key `~/.ssh/atjliquidity_ed25519` - the box is SHARED with the
atjliquidity site, which is why the unit caps memory.

## Careful: a second session edits this same directory

Commit **by path**, never `git add -A`, and never `git stash` (it has already swallowed the other
session's in-flight edits once).

## Just done

- Icon set is now GENERATED from the installed `lucide-static` package by `tools/gen-icons.mjs`.
  It used to be typed in by hand and several entries were geometry from memory. To add or change
  an icon, edit `MAP` in that script and re-run it; do not hand-edit `web/lib/icons.js`.
  TradingView's own set is proprietary and was not copied.
- Boot screen with a live counter, stopping at first paint.
- Themes are colour-only: no theme changes a size or a typeface.

## Open, roughly in the order he asked for it

1. **Hover language.** Highlight the TEXT or NUMBER only - no square background plate - on every
   button, selector and menu item, on every theme. He named the tick stepper `+` / `-` as the
   example. This is the current "expensive, smooth, clean" thread and the biggest visible win.
2. **New-tab page.** Clean, round, Hyperdash-weight. Same geometry for every button and selector
   across all themes; that was stated as a hard, final requirement.
3. **Draggable alert lines.** Drag to move, TradingView-style. He also called the current alert
   line "ugly as hell" - restyle it, and the line-less right-pointing triangle style is already
   spec'd in settings.
4. **4x4 chart grid.** Drag a tab out into a multi-chart terminal layout, each pane adjustable.
5. **FRVP quality** - he called it "glitched, really cheap and poor".
6. **The `////` artefact** near the `08-20` date labels at the bottom of the chart. Not yet
   reproduced - look at the time-axis label collision logic.
7. **Gap under the time axis** (he circled it in red). Could not reproduce on a default profile;
   likely needs his saved theme/state.
8. **Left toolbar** still renders `VP`, `MRK`, `VA`, `POC` as TEXT labels rather than icons - the
   icon fallback path. Visible in any screenshot of the rail.
9. Settings "big clean" pass; email delivery for alerts; period-picker icon; favourite-tools star
   bottom-left.
10. ~11 remaining findings from the 31-item audit, mostly medium/low.

## Standing quality bar

Expensive, smooth, clean - Hyperdash-inspired but our own identity. No AI tells: no eyebrow
labels, no pulse dots, no hand-drawn glyphs, no invented typography. He has said "all buttons and
selectors and geometry same" and meant it literally.
