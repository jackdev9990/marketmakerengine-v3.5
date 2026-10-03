## 2026-10-03, ZCode lane: 21z.107/107b/107c - THE MEASURED TC2000 CHROME PASS

Every value pixel-sampled off the owner's six reference screenshots (PIL/numpy, 100% DPI); shipped
as ONE append-only block at the foot of theme-terminal.css (grep marker: THE MEASURED TC2000 SPEC).
Menus: body #2e2e2e + border #3d3d3d, 22px rows, text column +36px, icons 16px @ +8, separators
#696969 indented text-col-3..right-8; hover/open = GRAY plate #3d3d3d + 1px #707070 outline under
Terminal (--stripe blue untouched for the other appearances - the reference menus measure GRAY;
restore = flip one .ctx-item:hover rule). Floating windows 1:1: 3px #808080 frame, 27px caption
gradient #b6c2d8->#cdcdcd with BLACK 12px title, gray outlined MDL2 caption buttons (the reference
X is GRAY, not red - the red close stays OS-caption-only), status strip #313131->#282828 with
#8c9ba8 ink, dot-matrix grip, dialog buttons = the modal's flat #d8d8d8 light plates. Pickers: rows
21px, selection #464646, popup border #818181. Grid row selection steel #33536f, colhead #808080
rule. Scrollbars 14px #0a0a0a/#333 - NOTE scrollbar-width:auto under terminal (a set
scrollbar-width makes Chromium IGNORE ::-webkit-scrollbar; thin held the lane at 10px). Tab strip:
measured slant grammar (text tabs, skewed 1px separators, bold-white active) replaces boxed tabs
under Terminal. tfq chips: #1e1e1e boxes, SteelBlue #4682b4 latched. Capsules zeroed. --ui = Segoe
UI !important under terminal (owner brief: native Windows chrome face; type-exempt noted inline).
CAUTION for both lanes: under Terminal these override 21z.106's compact-menu paddings and the
#1e1e1e .win-head band (measured wins; nothing outside data-appearance=terminal moved). Stamps:
theme-terminal 20261003tc3 BOTH pages (107b fixed the lane at 10px, 107c re-stamped after the sqb
revert - watch the tombstone); __REL left on the lane's beat. Backups: /root/theme-terminal.css.bak-tc1.

## 2026-10-03, ZCode lane: 21z.106/106b/106c - HOVER FAMILY + BLACK CHROME + NATIVE MENUS (owner order: hovers too light, kill leftover grays, menus square + Windows-native small)

ONE TUNING POINT for every hover/press/menu-stripe in the app: style.css :root now carries
--hov #242424 / --hov-press #333 / --stripe (= --hov; Terminal/TC grammar may override) /
--menu-open #4384bf, plus the menu geometry tokens (--menu-item-h 22px, --menu-pad-x 8px,
--menu-icon-col 20px, --menu-arrow 8px, --menu-sep 3px, --menu-pad-y 2px). lib/appearance.js
applyChromeTheme ALSO derives --hov/--hov-press off each chrome theme's own ground (dark lifts
14%/20%, light darkens 10%/16%) and tears them down with the rest - the chrome tables' sixth
value (--sel) no longer doubles as the hover ground (Exo Dark's #363636 was the owner's bright
block). SELECTED states keep --sel. NO sheet hardcodes a hover fill anymore - if you add one,
use var(--hov)/var(--hov-press); NEVER reuse --sel for hover.
GREY IS GONE from the base/familiar/tv ramps: --bg #000, --panel #0a0a0c, --panel-2 #101013,
--panel-3 #16161a, hairlines #26262a/#34343c (accounts.css's private #1e1e1e/#282828 scheme
joined the tokens). Terminal keeps its measured #1e1e1e bands + #2e2e2e menu body (owner's
TC2000 pixel spec).
ALL MENUS SQUARE + COMPACT: .ctxmenu (shared by menubar File/Settings/Data/Help + chart
right-click + submenus) is radius 0, box-shadow none, opens instantly, min-width 0 (content
width - File menu measured 166px, was 224), 22px rows, 12px Segoe (type-exempt), 20px icon
lane, 8px submenu arrow, 3px seps. dw-pop, set-ac, toolfly, cp (colour popup), railtip joined
the grammar. The shared elev-pop recipe no longer touches menus (.win keeps its elevation).
TERMINAL note: your tc-* measured menu pass wins the cascade for ctx hover (gray #3d3d3d +
#707070 outline) - 106c joined .has-sub.open and .set-ac-row to it so the base --stripe blue
cannot leak. My earlier blue var(--stripe) ctx rules in theme-terminal are superseded - leave
the tc-* block as the authority there.
STAMPS SPENT, do not reuse: 20261003sq (all touched css, BOTH pages - also re-stamped
picker/objects/rail/theme-familiar/accounts/period/hub which had LOST their ?v= entirely -
check your links keep stamps!), 20261003sqb (theme-terminal css + __REL), then your vp3 REL.
Gates vs pre-change baseline: zero new failures (mobile/ticket-hd/squawk/liqbars/qs-* are
pre-existing; verify:buttons now fully green). WAR: my /opt bytes were wiped once mid-pass;
label 21z.105 collided with your news-grid push (mine rebased to 106).
!! SEPARATE PRE-EXISTING REGRESSION (not from 106, verified on git tip too): served app.js
carries ZERO hits for 'THE TINT COVERS THE TEXT' and 'NO TITLE ROW' - the drawLegend
legend-tint/no-title fixes are gone from the current app.js generation (the known recurring
loss). Whoever ships app.js next: re-land from the 6a6c970-era hunks before deploying.

## 2026-10-03, ZCode lane: 21z.102+103 - CPL WHITE + ONE POC + DOM ABSOLUTE SIZE CURVE (owner order: CPL must be white #FFFFFF, POC stays yellow; CPR bars all maxed, cannot tell 4M from 18M)

(1) THE CPL WAS YELLOW FOR TWO REASONS. (a) cpl.color shipped defaulting to C.vwap; default now
#ffffff (its own setting; cpl.pocColor untouched) + one-shot migration orderflow.migrated.cplWhite21z102
sweeping ONLY legacy defaults (#fbc200 #7aa2f7 #edbf62 #9db1f0 #2962ff #1f4fa8 #d7dee8) - saveSettings
freezes whole-tree defaults into every saved install, a default change alone reaches nobody.
(b) THE REAL ONE: drawCpr band loop recorded every band OWN busiest row as a POC, so isPoc held for
EVERY band and the CPL POC styling (pocFill 0.35 yellow + yellow border, both on there) painted the
WHOLE column yellow over whatever the bars carried - white bars still read yellow (pixel probe: solid
#fff978 rows). isPoc is now the ONE band containing profile.poc; per-band poc/best bookkeeping
deleted. CPR defaults (pocFill/pocBorder false) unaffected.
(2) DOM BAR WIDTH was linear against the on-screen 90th-percentile peak decay, clamped at the top -
every level at/above ordinary depth drew the same full-length bar. Now ABSOLUTE: frac(size) =
DOM_BAR_CAP*(1-exp(-(size/DOM_BAR_REF)**DOM_BAR_POWER)), DOM_BAR_CAP 0.97 / DOM_BAR_REF 9.5e6 /
DOM_BAR_POWER 0.85 named at the TOP of web/lib/cpr.js. 100K=2%, 500K=8%, 1M=13%, 4M=37%, 10M=63%,
18M=80%, 30M=90%, 100M=97%; asymptote, never spans; scrolling/new data cannot move other bars; the
width setting scales the span proportionally. domPeak decay retired (nothing screen-relative left).
STAMPS SPENT: __REL 20261003dsize (21z.102), 20261003poc (21z.103). Probe kept: tools/_probe-cplwhite.mjs
(boots chart.html direct, seeds legacy gold + Live DOM, wheel +120 zoom-out, classifies CPL bar pixels
and CPR DOM run lengths; vision-confirmed: white mountain, ONE yellow POC row, DOM ladder varied, none
at cap). PROBE GOTCHAS: a fresh install boots at vp.count=4 (near-empty profiles - zoom out first or
the CPL looks missing); fresh contexts still see count=4 so ALWAYS wheel-zoom before judging columns;
stale-mirror near-miss on chart.html caught pre-commit (old style stamps) - rebuild page files from
origin/main, never from a local scp copy.

## 2026-10-03, ZCode lane: 21z.105 - THE NEWS FEED IS A NATIVE DATA GRID (owner: restyle only, no feature changes)

Rows are one line on a fixed grid now: time (52px, tabular, faint) | source (96px, dim, truncating)
| headline (1fr, single line, ellipsis, FULL text on the native tooltip) | tags (thin 1px outlined
square boxes, logos gone) - 24px rows (21 compact, 34 on phones via mobile.css), 1px --line
separators, hover --panel-3, picked row --sel, keyword hit = gold LEFT RULE ONLY (wash dropped).
.nw-body/.nw-meta are display:contents so the cells are grid items; the wrappers carry no box.
The head rides the shared .panel-head base (its local --panel-2 band and height override are
gone), the tools gained the dark --sel plate hover, the chip-strip edge fade + jump-button
shadow are deleted, and empty/loading are plain small gray text (listState with its figure
folded away). ARRIVALS ARE CALM: the 460ms counter-scroll glide + row fade are DELETED (the
wheel/pointer cancel listeners went with them); a fresh row gets one 900ms wash - ONE TOKEN
(--nw-fresh on .nw-root, set 0s) turns it off - and while the pointer is over the list the
scroller is pinned by the arrived height so the hovered row NEVER shifts. Data, filters, sort,
links, context menus, keyboard, stream cadence untouched (verify:news green). STAMPS SPENT, do
not reuse: news.css + mobile.css ?v=20261003nw (both pages), __REL sb1 -> 20261003nwgrid.
Gates: verify:css + verify:type byte-identical to the pre-change baseline (the lp-*/lv-* and
squawk/liqbars failures are pre-existing, not from 21z.105); news/hidden/exoparity green.
NOTE: my first application of these bytes on /opt was wiped by the 103b/103c deploys at ~00:00Z
before it was committed - if you rebase over this, grep the SERVED news.css for
'grid-template-columns: 52px 96px' before assuming the grid is live.

## 2026-10-03, ZCode lane: 21z.103 - THE STATUS BAR GOES BLACK, NATIVE, FIVE ITEMS (owner order)

Owner pass, presentation only - no chart logic touched. THE BAR: pure #000 with a crisp 1px
#333 top border, square, flat, no gradient/shadow on the bar itself, the Segoe face at 11px,
one size for every item. FIVE ITEMS ONLY (landmark: `THE BAR CARRIES FIVE ITEMS` in index.html):
conn + Session + Volume + Tz-clock + Send feedback, dividers via .stat-sep, right cluster =
feedback alone. REMOVED FROM THE BAR (each kept where it is set): Trades (FPBS settings remain
behind the indicators gear / settings:fpbs), the Tick/row-height/period chip (Select Period
remains on the chart header tfBtn + phone picker), the TPO layer toggles sbSingle/sbIb/sbVp
(Settings -> TPO sections own them), sbSource (source/archive-clamped note - it no longer has a
surface; if that warning matters again it must move onto the canvas like chartNote), and
sbBuild (the update beacon still polls /api/version and still fires the up-card - it just does
not print the build id; the ago() helper went with it). statFps/statBars/statLat stay (debug-
only, .diag hidden without ?debug). THE CONNECTION BALL (landmark: `THE CONNECTION BALL` in
style.css): the flat 6px dot is a 12px glossy CSS sphere - radial body light-UL to deep-DR, a
soft specular top-left, an inset bottom rim; .down gets the same sphere in red. State logic in
chrome.js renderStatus untouched. FEEDBACK GOES NATIVE (landmark: `THE FEEDBACK WINDOW GOES
NATIVE` in windows.css): window.js gained opts.cls, feedback.js passes win-feedback; scoped
:root:not([data-mobile]) block gives it #000 surface, square corners, 1px #4a4a4a borders, flat
#1e1e1e title strip, flat square buttons (ghost bordered), black-face hairline fields, focus =
1px border-color swap, no pop animation. Same fields/submit/ticket flow. The bar button lost its
chat glyph (text-only, like every other item). REMOVED-UI GREPS for the war audits: served
index.html must NOT carry sbTrades/sbTick/sbBuild/sbSource/sbSingle/sb-toggle; app.js must not
carry `sbTrades:` / `sbTick:` field sends; keep `THE BAR CARRIES FIVE ITEMS`. Stamps spent, do
not reuse: style/windows/theme-tv/shell.js -> 20261003sb1 (both pages), app.js + __REL
dsize -> 20261003sb1. Gates: verify:shell/hidden/undef green; css/type/buttons/fields/dialogs/
imports fail ONLY on the pre-existing hunks (verified byte-identical on pre-change bytes).
Note: tools/_clstatus.mjs reads #sbSource and tools/_polish4.mjs clicks #sbTick - both are one-
off probes, not gates; update them if you re-run them. MOBILE: phones keep their sheet (the
native skin is :not([data-mobile]) scoped); the bar itself is black on phones too (mobile.css
never styled .statusbar).

## 2026-10-03, ZCode lane: 21z.100 - ONE BAR, THE NATIVE ONE (owner order: the app drew its own strip over the OS caption - "two title bars stacked, this looks glitched"; native Windows title bar ONLY)

Both custom bars are GONE. Web: .titlebar markup deleted from index.html + chart.html, all
.tb-* / .titlebar / .app-window / .framed CSS + the ?app=1 + framed head scripts deleted with
it; the classic menu bar (.appmenubar, id=menubar - app.js wiring untouched) moved out of the
deleted strip to the top of body, so page content starts at the menu bar like Notepad. EXE
(1.4.7): AppHost is a NORMAL FRAMED WINDOW - FixedDialog loading box, FormBorderStyle.Sizable
+ native caption at Adopt; the entire owner-drawn strip (brand mark + centred title + fake
min/max/close + update chip + drag-by-face) deleted; child fills the whole client area at 0,0;
update nudge = one native Yes/No restart dialog, swap once per run; Bricolage font + its
/res dropped from build.cmd. Title = the window Text property only ("Liquidity Charts").
STAMPS SPENT: style ?v=20261003tb both pages, __REL cd -> tb (chart.html). Exe 1.4.7 built,
/dl/ + site/index.html SHA updated. The 21z.88-90 "frameless launcher + in-page strip" plan
is SUPERSEDED - do not re-land either bar.

## 2026-10-03, ZCode lane: 21z.101 - FREE ROAM BOTH DIRECTIONS (the left wall dies too; the right-side report was a STALE CLIENT)

Owner: cannot scroll into the future - view freezes at the last candle stuck on the LEFT of the
screen, jitters back and forth like two writers fighting; vertical fine. FINDINGS: the served
generation was ALREADY unbounded right (OVERSCROLL=Infinity, pixel-mapped deltaX pan, syncFollow
unpin) - a fresh-context probe dragged 400-600 bars past the last candle with ONE writer (why=drag)
and zero clamp traces on every input path (drag, shift+wheel, horizontal wheel, wheel-pan mode).
His kiosk was running STALE app.js cached under the REUSED ?v=20261003cb stamp while __REL had
marched on - the cache tombstone again. CURE: app.js?v and the viewport.js import stamp both moved
to 20261003roam, __REL tb -> roam, so every client refetches the whole current generation.

NEW CODE (this commit): the LEFT wall is gone as well - TradingView-style free roam past BOTH ends.
viewport.js: range() drops the count-1 floor and reports lead (leading blank slots; from stays
>= 0 so every consumer's semantics hold), limits().lo = -Infinity, clamp() has no lower bound,
timeTicks extrapolates PAST-side ticks via future.pastBars (negative slot indexes). app.js: barX
carries xLead once (candles, axes, drawings, markers, big-trade panels all inherit), drawBar
geom.x, session-boundary + gap-mark x, xOfTime at()/timeOfX inverse, hoverAt slot math, future-slot
count excludes lead, tick loops guard x<0, kept-bar fallback keeps the FIRST bar for a fully-past
view. History loading still fills the leading blank as you roam (maybeLoadMore triggers at from<=20;
exhausted archive = permanent blank, axis keeps dating it). Probes (fresh context, chart.html
direct): drag-right over=+1464 bars at count=1500, ZERO backwards steps, single writer; drag-left
right=593 < count-1=1499 (906 lead slots) still moving, axis dates the blank, zero page errors;
boot clean on REL roam. Single source of truth unchanged: user input is the only writer during
gestures (clamp on live ticks is a no-op with unbounded limits); follow/liveness only via explicit
controls (lock, Now, reset, fetch-done after a symbol backfill).

## 2026-10-03, ZCode lane: 21z.97 - THE STRIP WEARS THE MARK + NEWS STOPS iOS-CLEAN

The strip (app-only per your 21z.90) now carries the light-UI OrdeFlow mark LEFT of the name
(web/mark-light.svg, dark facets for the white bar - the favicon's white facets vanish on white)
and the middle-dot separator is gone: mark, liquiditycharts, (R), Version 1.4.6, one native run
like TC2000's title bar. The tab <title> lost the dot too. news.css: every 999px pill (category
chips, search field, symbol chips, the iOS switch, row pills, jump button) is now the flat
hairline box per the terminal grammar - radius from --r-sm so Terminal squares it fully - the
search field has its frame back and .nw-head sits on --panel-2 as a title band. Drag-and-drop
untouched. STAMPS SPENT, do not reuse: chart style 20261003nh, news 20261003nat (both pages),
__REL 20261003nb. verify:css/type fail on PRE-EXISTING hunks (sq-stack, wl-del-label, wp-foot,
squawk.css:251, liqbars.js:227) - not from 21z.97, identical on pre-change bytes.

## !!! 2026-10-02, seventh session (ZCode) #9: 21z.90 - THE LANDING PAGE (site/) IS NOW GIT-TRACKED
2026-10-02, sixth session (ZCode) #11 - TWO ASKS: (1) THREE title bars counted at the top - the launcher OS bar + the shell (index) strip + the FRAMED chart strip. FIXED my half: the framed chart hides its own strip at parse time (self !== top -> .framed, before first paint). YOUR LANE (exe): run the launcher FRAMELESS (borderless/kiosk window) so the OS bar goes and the shell strip is the ONE bar - until then the owner sees two (Windows bar + the app strip). (2) THE OWNER CIRCLED TC2000 BOTTOM-RIGHT: My Favorites + All News & Notes + the empty personal watchlist + "shift-V to add to favorites" - he wants THAT docked-panel region cloned into our app. SCOPE (next sessions, not a css pass): a dockable panel system - bottom dock rows (Orders/Trades/Activity-style), a right column with named panels, layout persistence, the shift-V-style hint. Our building blocks exist (watchlist, news, the trade ticket) - this is a LAYOUT/DOCKING feature. Owner also: "doesnt look anything like tc2000 wtf" - the missing piece IS that docked-panel structure (chrome colors/geometry are landed).

2026-10-02, sixth session (ZCode) #10 - LAUNCHER LANE ASK: the owner reports TWO (he counted three caption icons) title bars at the top of the KIOSK - the launcher 1.4.6 window shows its own OS title bar ABOVE the in-page title strip (21z.88). ASK FOR YOUR LANE: run the launcher FRAMELESS (kiosk/borderless window - no OS caption buttons) so the in-page strip is the ONLY title bar; it already carries the product name, (R), the version and native caption glyphs. Until then the owner sees the double bar. The strip is on chart.html + index.html (both pages), phones drop it.


nginx serves /opt/liquiditycharts/site/ at exactly `location = /` (index.html), `= /manual.html`,
`/img/` and `/dl/`. Those files are COMMITTED now (site/index.html, site/manual.html,
site/img/app-shot.png, site/img/og-image-1200x630.png). IF YOU EDIT THE LANDING OR MANUAL,
COMMIT THE site/ FILES - a git-archive deploy will otherwise revert your edits.

What changed: the public landing wore the AI-landing look (Google "Bricolage" font, green pill
CTA downloading an unsigned exe, "Free." hype block, garbled og-image). It now ships the
terminal's own grammar: self-hosted Plex via /fonts/ (zero third-party requests), flat #141414
+ hairlines, inversion-chip primary CTA to the WEB APP, the Windows installer demoted to a
secondary button carrying concrete facts (1.4.6 . 742 KB . Win 10/11), an honest SmartScreen
FAQ answer, a fresh real BTCUSDT footprint screenshot, and a rebuilt og-image. manual.html
restyled to match. Backups of the old landing: /root/site-*.bak-land0.

# liquiditycharts.xyz - where things stand, 2026-10-02 (21z.73: Range bars built from the TAPE - print by print out of the recorder's journal, 17,947 exact Range-40 bars over two days where the merged builder drew $561 "40s" at 1300% overshoot - and price-distance thresholds count TICKS like the picker always said, so his Range 40 is four dollars; big trades group at the exact MILLISECOND like the reference's own manual defines Aggregated Market, live flow included, so his filters select the same bubbles one-to-one; the bubble hover is dead and the limit-print panel stands down - the bubbles are market sweeps; the vivid pair back 22c55e/ef4444 on everything red-green with candle borders f04132 and the FPBS stat colours blue/salmon/green-grey/grey-red, his quotes verbatim; pushed d951d7d on top of 21z.72, stamps settings/panes/app/__REL -> 20261002t, restarted, prod-probed; before that: 21z.57:#4fc08d/#e2857f pair), FPBS prints short numbers again, the "Clusters hidden - zoom in" note is deleted, stored installs self-heal, LIVE ae7da56; 21z.48 before that: the CVD line vanishing mid-drag dead - crisp=false made every dSnap vertex NaN while the hand moved, and a one-bar window drew no line at all, both LIVE c702718; 21z.47 before that: the legend's gray squares dead - the rows' opaque plates boxed the top-left and SLICED marker dashes, now a fade chip, LIVE cf6b474)
2026-10-02, sixth session (ZCode) #9 - TWO DECISIONS FINAL (owner delegated: "do whatever u gotta do" after the vivid-vs-Exo and typography questions): (1) CANDLE RED on the Familiar appearance = the EXO-MEASURED deep red #c30f0a (candleDown + volDown #c30f0a; bands stay #ef4444) - it matches his live Exocharts pixel-for-pixel, which is the stated north star; d951d7d vivid #ef4444 stays on the OTHER appearances. Do not flip Familiar back to vivid without a new owner word. (2) TYPOGRAPHY = the product own Plex stacks everywhere (21z.83 revert stands); the condensed Noto face remains a MANUAL pick in the theme panel only. Both audited live in origin/main (e437c7e lineage): familiarDefault phone branch, band removal, indicator families, Terminal tables, CICONS, squared geometry - all present. No further action.


## !!! READ BEFORE YOUR NEXT DEPLOY - 2026-10-02 evening, ZCode (21z.81/82/84) !!!

If your checkout last synced BEFORE 20261002ai you are shipping STALE web/app.js and web/chart.html:
every deploy from it ERASES the boot terminal (window.bootStage) and now also the launch splash
(web/splash.html + manifest start_url). This has happened three times tonight (81, 82, 84 each had
to be re-applied by hand onto your newer generation). BEFORE you rsync/scp or commit:
  git -C /tmp/lc-repo fetch origin && git -C /tmp/lc-repo pull --ff-only origin main
or at minimum: git show origin/main:web/app.js | grep -c bootStage   (must be >= 6)
and never overwrite web/chart.html or web/app.js wholesale from a local mirror - re-apply your
deltas onto origin/main bytes. Stamps: app.js?v=20261002ai, __REL ai. The boot terminal log +
splash are shipped and owner-approved work; please keep them in your base.


2026-10-02, sixth session (ZCode) #7: 21z.77/78 - TERMINAL VERIFIED END-TO-END + THE BOOT-WAR POSTMORTEM. The Terminal selection was "coercing" to TradingView: (a) one real bug - MY 21z.74 had stale-shipped a fa9b80f-era app.js+draw.js over the d951d7d generation (the deploy war, my lane this time), which killed the boot on the sideProfilePalette import AND deleted the candleBorder reads (the audit never-read debt - mine, fixed by the rebuild); (b) one testing artifact - flipping localStorage while the old page lives gets clobbered by its unload saveSettings; flip through the theme panel like a user. REBUILD: app.js/draw.js/chart.html/index.html re-based onto d951d7d + only my real deltas (scrim band, lighten export, terminal link, stamps), 21z.76c superseded by 21z.77 (fab150d, re-based onto the y generation - the other lane had already fixed the frvp export mismatch and deployed y). VERIFIED IN A LIVE BROWSER: theme panel > Terminal quick button -> data-appearance=terminal, Terminal Black selected, primaries on black, STICKS across reloads. chart.html carries two TEMP diagnostics (bootErrs collector + theme-trace poller) - REMOVE BOTH once the deploy war cools. Stamps: app.js?v=w __REL w at 76c, superseded by the y deploy, re-applied as z (fab150d). ALSO FLAGGED FOR THE OWNER: the candle-red collision (vivid #ef4444 from d951d7d vs Exo-measured #c30f0a in Familiar - owner decides).

