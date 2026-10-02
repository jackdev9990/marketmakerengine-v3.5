# liquiditycharts.xyz - where things stand, 2026-10-02 (21z.73: Range bars built from the TAPE - print by print out of the recorder's journal, 17,947 exact Range-40 bars over two days where the merged builder drew $561 "40s" at 1300% overshoot - and price-distance thresholds count TICKS like the picker always said, so his Range 40 is four dollars; big trades group at the exact MILLISECOND like the reference's own manual defines Aggregated Market, live flow included, so his filters select the same bubbles one-to-one; the bubble hover is dead and the limit-print panel stands down - the bubbles are market sweeps; the vivid pair back 22c55e/ef4444 on everything red-green with candle borders f04132 and the FPBS stat colours blue/salmon/green-grey/grey-red, his quotes verbatim; pushed d951d7d on top of 21z.72, stamps settings/panes/app/__REL -> 20261002t, restarted, prod-probed; before that: 21z.57:#4fc08d/#e2857f pair), FPBS prints short numbers again, the "Clusters hidden - zoom in" note is deleted, stored installs self-heal, LIVE ae7da56; 21z.48 before that: the CVD line vanishing mid-drag dead - crisp=false made every dSnap vertex NaN while the hand moved, and a one-bar window drew no line at all, both LIVE c702718; 21z.47 before that: the legend's gray squares dead - the rows' opaque plates boxed the top-left and SLICED marker dashes, now a fade chip, LIVE cf6b474)

2026-10-02, seventh session (ZCode) #5: 21z.76 + 76b/c/d - THE AUTOMARKER PLATE GLUES TO THE LAST CANDLE, the auto volume profile takes the TradingView four-colour look, the FPS flag goes session-only, and the deploy war wiped this session's tree pushes three times (commit fast, that is the only defence). MARKERS: tip plate anchored at min(lastX, frameX) - the newest candle, right side of it, docking at the frame (owner live: "should be sitting at last candle... glued to the last candle"; confirmed good); PLATE_STEP_X 18 -> 0 (the step left a dash stub left of every plate - "covers the end of the left horizontal ray"); the history fold fires at 2px of overshoot - a half-bar cut put the pop mid-pan ("a twitch... when my right side of the screen touches the last candle"), 2px still swallows the drag-release float residue that read as live while docked. CHK20X = 8 contracts. AUTO VOLUME PROFILE (the right-gutter visible-range one, NOT the fixed range): four-colour up/down VA grammar from frvp.js sideProfilePalette, default Type Volume Profile + one-shot vpFourColour21z64. FPS FLAG: ?debug planted orderflow.debug=1 forever; now sessionStorage-only, planted flags retire on boot (theme-boot). ALSO: repaired appearance.js committed broken at HEAD (unterminated comment swallowed the Win32 preset; boot-check refused the ship, prod served the broken tree) - 67093b3; deploy.sh LC_FORCE cannot finish from this box (scps to root@72.5.42.132 with an absent key - it runs from the Windows machine); stamps rewound to spent letters repeatedly - served as of this note: __REL 20261002x, markers.js 6e59525e, app.js 5bc9e9dd (fa13650). Commits: d9dc75c (21z.76 main), 9709b2a (76b touch fold + app rebase), 67093b3 (76c appearance), fa13650 (76d stamp x). LABEL COLLISION: a parallel session's theme-terminal work is also "21z.76" (149e7f2). Backups: /root/*.bak-21z64, chart.html.bak-21z64, appearance.js.bak-21z76c.

2026-10-02, sixth session (ZCode) #6: 21z.76 - THE THIRD LOOK: TERMINAL (TC2000). Owner sent his TC2000 screenshot: "wait we could try a terminal look like this software instead but still exocharts familiarizing so im familiar where everything is but cosmetic wise". Built as a SELECTABLE appearance, not a flip - Familiar (Exo) stays the default; Settings > appearance > Terminal (or the theme panel's Terminal quick button) wears the TC2000 grammar over the Exo layout. Pixel-sampled his screenshot first: pure #000 everywhere, RAW primaries #00ff00/#ff0000 on data, #2d2d2d grid, #404040 hairlines, #1e1e1e header bands, SteelBlue #4682b4 selection, bordered layout-tab boxes, #EDBF62 tan OHLC/POC accents. NEW FILES/KEYS: web/theme-terminal.css (data-appearance=terminal: --r 0, steel sel/focus, #1e1e1e header bands, bordered tab boxes with the green latch); lib/appearance.js THEMES+'Terminal', APPEARANCE_ATTR, PALETTES.Terminal, CHART_SETTINGS.Terminal (Exo level families over the primary ground - TC2000 has no level feature to copy), CHROME_THEMES 'Terminal Black' (#000/#1e1e1e/#404040/#e8e8e8/#9a9a9a/#0a5fb4); lib/theme-panel.js PACK_APPEARANCE + Terminal quick preset. Stamp theme-terminal.css?v=20261002u (new file, stamped for consistency; u - t is the other lanes).

2026-10-02, sixth session (ZCode) #5: 21z.75 - THE INDICATORS JOIN THE MEASURED SET (owner: "do the other indicators as well try do study them pixel by pixel"). Histogrammed every drawn element on his live Exocharts: VWAP #fbc200; level families are HUE-CODED - day #69cf57 (dPOC/dVAL/dOpen/dLow all identical), prev-day #09adc4, week #2563eb - with tags as the #1e1e1e box + level hairline + #d3d3d3 ink; liquidations #109904 fill / #1ee82a rim; volume up #109904; UTC-day dashes #838586. Familiar takes all of it: vwap/volUp/volDown/rektShort in the palette, mrkDay/mrkPrevDay/mrkWeek line+label per level in CHART_SETTINGS (theme-scoped). COORDINATION + A COLLISION TO RESOLVE WITH THE OWNER: 21z.73 (d951d7d, the other lane) restored the VIVID pair as owners verbatim values AND a one-shot migration; THIS pass set Familiar candleDown #c30f0a + volDown #c30f0a (his Exocharts actual candle/volume reds, per the pixel-by-pixel instruction he gave THIS lane AFTER the vivid request). On Familiar the theme table wins at apply time, so his chart shows the Exo reds; if the owner wants the vivid #ef4444 body instead, flip Familiar candleDown/volDown back - one table, one line each. ALSO: audit:settings now FAILS on colors.candleBorderUp/Down (d951d7d added the fields; draw.js references candleBorder once but the audit counts them never-read) - d951d7d lane debt, not this pass. vwap #fbc200 lands on FRESH installs only; the hand-pick rule protects stored #e7c74a (old Familiar value reads as a hand-pick - no history of prior tables exists to test against).

2026-10-02, sixth session (ZCode) #4: 21z.71 - THE DIRECTION IS THE TERMINAL (owner: "more terminally look, terminal look like XO charts ... almost like Windows native terminal ... more like an instrumental tool and not clean like mmt ... let's try more the other one"; AND "i told this to the other chat but anyways try work together with the other chat" - COORDINATION NOTE for the other lanes: the shipped look is now Familiar + Exo Dark; do NOT migrate users to TradingView; aim new appearance work at the Familiar grammar). WHAT WAS ACTUALLY BROKEN: the app REFUSED to stay on Familiar - loadAppearance() fell back to TradingView AND the orderflow.migrated.win32 round rewrote Familiar -> Win32 and 'Exo Dark' -> 'Windows' on any boot it had not yet fired on (repro'd live: hand-set Familiar, watched the boot coerce it straight back to tv). THREE moves: (1) lib/appearance.js loadAppearance() default 'TradingView' -> 'Familiar' - fresh installs land in the reference grammar (the defaults tree carries no appearance.theme, so this fallback IS the fresh-install story); (2) app.js gains orderflow.migrated.familiarDefault, the third one-shot round, same both-halves rule as tvDefault/tvDefault2: installs holding the old shipped pair 'TradingView' + 'TradingView Dark' move ONCE to 'Familiar' + 'Exo Dark' (TradingView Light is a deliberate pick and never moves); chromeVars/appearance.attr/chromeNative/appearance.v1 cleared with the move or the old look wins the next boot; (3) the win32 round is RETIRED - its key still sets so it never re-fires, but the Familiar->Win32 and Exo Dark->Windows rewrites are gone. Stamps app.js 20261002n -> r, __REL q -> r (one relBeat reload - the owner lands in the terminal look without touching anything). Gates: typecheck, audit:settings, verify:type, verify:themeboot, verify:buttons. OTHER CHAT: if you were mid-flight on the same call, this commit is the base - rebase onto it and put Familiar polish on top, not a second flip.

2026-10-02, sixth session (ZCode) #3: 21z.70 - THE IDENTITY PASS ON THE DIALOGS (owner: "work on the settings menu as well and other stuff so all core identity match" - riding the edges-hover standard he approved). Audited the open Settings dialog in a live browser (computed metrics of every control class) before touching anything; the row grammar, fields, crumb, foot and OK chip are already on the system. FOUR css moves, all in windows.css: (1) .set-tab:hover is the rail plate now, :not(.on) - the dialog's own top edge joins the edge language (it was an ink lift alone, the one top strip in the app without the plate); (2) THE WINDOW FURNITURE ANSWERS THE POINTER - .win-btn had NO hover fill at all (the design law's native-hover-fills line), so min/max/expand/collapse now wear the quiet sel plate, close keeps its red glyph over it, and the furniture corner follows the one radius instead of a literal 0; (3) .set-ac-row:hover exists - the comment always claimed hover and keyboard select were the same state but only the keyboard half shipped, so settings-search results now plate under the pointer exactly like the arrow keys put them; (4) .ip-row:hover joins the list-row plate (panel-3, same as ctx-item/set-ac-row) instead of its private 4% ink wash - the third hover answer in one app is gone; ON stays the stronger sel. Stamps windows.css 20261002j -> 20261002q on chart.html AND index.html, __REL p -> q (one relBeat reload). Gates: verify:css verify:type verify:buttons verify:themeboot. No restart - css only.

2026-10-02, sixth session (ZCode) #2: 21z.69 - THE LIVE-STREAM 500 (owner: "i cant right click ... no pop up also when i restarted the app the candles was gone"). Found by probing prod after his report: /api/live 500s "venueId is not defined" whenever tick<=0 - the no-tick branch called serverTickFor(venueId,...) with NO venueId in scope (the /api/fetch route defines it from the query; /api/live only has venue). The client boots with cfg(chart.tickSize) possibly unset and sent tick=0 (seen in the resource timing on a fresh profile) -> the boot EventSource died -> no live feed. FIX: const venueId = url.searchParams.get(venueId) ?? venue (ticks table keys are venue:symbol, bybit:BTCUSD; unknown venues fall through to serverTickFor own default of 10 - the documented old default). typecheck green. __REL o -> p so open sessions reload once and reconnect live. NOTE: fresh-profile candles DO draw from /api/bars - his "candles gone" is the dead live connect on his desk; if a reload does not cure a tab, the shell layout backup restores it. Right-click repro on a fresh profile was INCONCLUSIVE (synthetic contextmenu does not carry the app pointer state); if his right-click is still dead after this reload, it is a separate client regression to chase with his own state.

2026-10-02, sixth session follow-up (ZCode): 21z.68 - THE TOMBSTONE RE-LAND. The 14:03Z deploy (21z.67, browser-only file copies) shipped chart.html at __REL n with my m-stamps but the PRE-cfdb614 controls/style/theme-tv bytes - so every session that loaded after it cached the old css under the new m URLs. This round deploys origin/main IN FULL via deploy.sh (first full deploy since the 13:40Z mess; running build was 3001d85, not an object on origin) and bumps style/controls/theme-tv -> 20261002o + __REL n -> o on chart.html and index.html so every client refetches. The edges-hover bytes themselves are unchanged from cfdb614.


2026-10-02, latest: 21z.65c - RE-LAND Tools.cancelDraft (the deploy war casualty). The 21z.66/67 round (FRVP TradingView pass, edges hover) rewrote web/lib/tools.js WHOLESALE from a checkout whose tools.js predated 21z.64 - the whole-file CRLF diff hid that my cancelDraft export was dropped while app.js kept calling it, so the right-click cancel was DEAD on prod the moment their re-land landed (no gate catches it: verify:undef passes, the call is namespaced). Found by byte-checking the served tools.js during the 65b selection verify; re-landed the export with the lesson written INTO the file. Chain now: 2d9f3da (21z.67) + 6033fd2 (65b selection, style.css -> n) + 5f03aa5/21a073b (docs + stamp note) + 3afd08e (re-land). Deployed LC_FORCE (service restarted - the merged round carried tts service files; settled active/0-restarts/200). FINAL PROOF at 20261002n, both probes green, 0 page errors: _shot63-rcancel 7/7 (mid-drag rc = no menu + draft dead; parked draft killed, no resurrection; fresh anchor new; Escape intact) and _shot64-newtab 8/8 (9 rows / 0 subs; fresh close no dialog; centred confirm "Close 15m BTCUSD Bybit?" x=662; Cancel keeps; Close -> chooser). THE STANDING WAR RULE for this shared tree: deploys flip - after YOUR deploy, curl the BARE urls (chart.html, /lib/tools.js, /app.js), grep YOUR markers, re-check 20s later; on flip, LC_FORCE=1 bash deploy/deploy.sh re-extracts git archive HEAD. Before trusting any merge here, grep whole-file-diff files (tools.js!) for the exports the callers use. PUSHED after this entry.


2026-10-02, later still: 21z.65b - the selection mark becomes seeable (owner: the tick box, "the background is gray and the marking is gray... I can't see if I mark... change the marking color"). ROOT CAUSE one line: style.css had `::selection { background: var(--sel); }` and --sel is the selected-GROUND token - a neighbour of the background in EVERY theme (#26262b on #141414 base) - so drag-selecting the tick number in Select Period (pp-custom/pp-onum inputs) sat grey on grey. FIX: `::selection { background: var(--focus); color: var(--primary-ink); }` - dark-on-grey on base/familiar, white-on-blue under TradingView (the pair each theme already pairs; theme-familiar defines neither, base tokens apply). style.css stamps -> 20261002n BOTH pages (re-resolved onto 21z.67 after their m landed first - the j URL went stale mid-rebase). THE BIG SCARE THIS ROUND: after the deploy, served app.js/chart.html flip-flopped between my bytes and Oct-1-era bytes (bare curls returned chart.html with style.css?v=20261001i and app.js WITHOUT cancelDraft, minutes after my deploy; then stamps n/m nobody wrote). FINDING: /api/version said build 3001d85 throughout, VPS disk mtimes = 13:59:30 (my deploy) and web/lib/tools.js md5 == my local - the DISK was always mine; the flip-flop was served-response churn (a parallel session's deploy interleaving + short-lived stale responses, now settled). RULE hard-learned: after ANY deploy, verify served bytes with the SAME bare URLs the owner's browser uses (curl chart.html + /lib/tools.js + /app.js, grep for your markers) and re-check 20s later; if they flip, LC_FORCE=1 bash deploy/deploy.sh re-extracts the full archive (git archive HEAD) and settles it. A parallel session's working copy was still pre-21z.64 for tools.js at one point - IF right-click cancel ever "stops working" again, first curl /lib/tools.js and grep cancelDraft before touching code. Committed 3001d85, pushed. Probe: served-bytes verified (rule present at ?v=20261002j x2 checks 20s apart).


2026-10-02, sixth session: 21z.65 - the new-tab chooser goes one line + the close confirm (owner: "if you could remove those underlines or descriptions there... make a new tab feel cleaner"; and "when I click the close icon on, for example, BTC/USD chart, and I did some settings changes, then it should do a warning pop-up in the middle of the screen... click OK or no... on new tab they shouldn't be one of those warnings"). (1) CHOOSER: the nine .newtab-msub subtitles are GONE (21z.6 added them; the owner cut them) - rows are icon + name on one line, the .newtab-mtext wrapper deleted, menu min-width 240 -> 200 (panel.css; phone keeps its 48pt rows). (2) CLOSE CONFIRM: closing a non-fresh tab opens a CENTRED window - "Close <name>?" / "The chart, its tick and its camera go with it." / ghost Cancel + primary Close, Cancel focused (the safe default), Enter confirms, Escape cancels (the window manager's Escape = close = cancel). window.js gains opts.center: a saved geometry is a workspace decision, not a dialog answer, so the confirm ignores it and centres EVERY open. The FRESH chooser tab closes straight to the view page with no dialog (nothing to lose - the owner's exact carve-out). onClose split into the ask (openCloseConfirm) + closeTabNow (the old body - last-tab-closes-panel / becomes-fresh logic untouched). Stated limits: the confirm asks on EVERY real-tab close, not only after changed settings - per-tab dirty tracking needs the chart page to report every mutation, a bigger wire; and the PHONE close (.mtab-x in panel.js) has no confirm yet - he is on desktop. Commits 0edbfdb + 5986740, deployed browser-only (build 0edbfdb, streams kept); stamps panel.css 20260924a/20260922d -> 20261002j + windows.css 20261002i -> 20261002j (BOTH pages) + app.js 20261002k -> l + __REL l. Probe tools/_shot64-newtab.mjs 8/8 on prod at 20261002l, 0 page errors: 9 rows / 0 subs; fresh close = no dialog; real close = centred confirm (x=662 of 1680, "Close 15m BTCUSD Bybit?"); Cancel keeps; Close returns to the chooser. GOTCHAS: seeding a FRESH tab into tabs.v2 does not survive the boot - seed a real tab and click .tab-add; page.click('.tab-x') hits the FIRST tab's cross, not the active one - scope '.tab.on .tab-x'. verify:undef/buttons green; verify:css still 1 pre-existing (list shrank - newtab-msub gone, no cf-* added).


2026-10-02, fifth session: 21z.64 - right-click kills a half-deployed tool gesture (owner: "I hold left click and drag it out to measure something... then I right click, then it disappears. But if I click left click again, it deploys the thing where I measured it... I want so when I click right click while I half deployed to measure something it removes it"). TWO causes, both found by driving prod with real gestures (kept probe tools/_shot63-rcancel.mjs, counts drawings in localStorage orderflow.drawings.*): (1) the chart contextmenu handler had no draft handling - a right-click mid-drag opened the chart menu and left the draft armed, so the next left click committed it from its OLD anchor ("it deploys the thing where I measured it"). FIX: Tools.cancelDraft() (the onKey Escape cancel, exported) runs FIRST in the contextmenu handler and when it fired the menu is skipped - a cancel is not a menu request; mid-drag this works because with the left button held, a second button is a CHORDED pointermove, not pointerdown/up, so contextmenu was the only right-button event. (2) THE DEEPER ONE, found when the parked-draft case (click arms a draft, right-click) STILL committed: on Windows contextmenu fires on the right button's RELEASE - after pointerup - and endDrag had no button guard, so the right button's up ran Tools.pointerUp and the press-drag-release branch took the right-click's position as the second anchor: the right-click COMMITTED the thing it was meant to kill (_dbg63.mjs dump: cnt 0->1 + chart menu on top). FIX: endDrag returns on `e.pointerType === 'mouse' && e.button !== 0` - touch/pen lifts report button 0 and pass. Commits fbc670f (cancel + probe) + 1eccba4 (endDrag guard) + 8924c72 (stamps app.js 20261002h -> j -> k + __REL k; j went stale MID-LETTER when 64b's bytes rode it - bump on every byte change, even a follow-up). Deployed browser-only x3 (build 8924c72, streams kept); after-probe 7/7 PASS at 20261002k, 0 page errors; verify:undef + verify:buttons green. DEBUG LESSON: Playwright mouse.click(button:'right') = move + down + up and the preceding move sets draft.cursor/pxLast - a probe must expect the Windows contextmenu-after-release order, not the Mac one.


2026-10-02, fourth session: 21z.63 - the clean pass on the Send feedback window + the note witness (owner: "we need to try to make it cleaner... the send feedback box looks kind of AI... not like clean iOS app"; and "right now it says cell numbers need taller rows. Text at the bottom. I don't want that"). THE NOTE IS ALREADY DEAD ON PROD: 21z.57d removed every chartNote writer and the only "taller rows" strings in the served bytes are comments; the kept probe tools/_shot61-clean.mjs zooms prod deep under the old text floor (cellH 0.03px, mergeK 1, textDrawn 0) and asserts __chartNote==='' plus zero narration fillText - PASS before AND after this round (rel 20261002h, then 20261002i). HE IS RUNNING STALE BYTES: the cure is a full app restart, twice - the same stale-kiosk pattern as the 21k.19 clock-seconds and the 21z.53 stamp finds. THE DIALOG (web/lib/feedback.js + windows.css .fb-*): the AI-tells were a SECOND in-body title ("Feedback" at 22/600 thirty pixels under the title bar's "Send feedback"), the chatty copy ("How should we reach out to you?", "X, Telegram, or email * (Required)", "Tell us what you think", the foot hint "Bugs and requests land with the person who builds this."), and frozen hex inks (#e4e1e9/#86868d/#ff7a8a) that also baked dark-ink greys onto a light chrome - a latent light-theme bug. NOW: no heading (the window bar is the only title), one small dim "Contact" label + "email, X, or Telegram" + "What happened?", hint deleted, Cancel -> ghost, done state "Message sent. / Ticket #N. We'll reply at the contact you left.", window 460x470 -> 440x400, and the fields wear the app's own .fld-input grammar (var(--bg) fill, var(--line) hairline, var(--r) corner, :focus-visible in var(--focus)) so tv/familiar/light each theme the dialog for free. Commit 6621ad8 (landed on the parallel 21z.61/62 picker+hover tip - no rebase needed, the shared main had already moved), deployed browser-only (no restart, streams kept, build 6621ad8 settled), windows.css stamps 20261001d(chart)/20260926m(index) -> 20261002i on BOTH pages in the same commit as the bytes + __REL h -> i (one relBeat refresh for open sessions; app.js bytes untouched, its stamp stays 20261002h). GATES: node --check + verify:undef + verify:buttons green; verify:css and verify:polish fail EXACTLY as at HEAD (stash-proven: the UNSTYLED lp-*/lv-*/pick-* list and the transition/font-family budgets predate this round). LABELS: 21z.61/62 were taken by the parallel sessions mid-flight - this round is 21z.63 (the commit records the relabel). STATUSBAR LEFT ALONE on measurement: 20px bar, 11px type, facts left / meta right, clock already HH:MM - his "time" complaint maps to the stale kiosk, not to live bytes.


2026-10-02, third session: 21z.62 - the hover polish (owner voice: hover pop-ups "black and maybe smaller, because right now they're kind of big", and the top toolbar gets "the hover effect... on the left side panel... a light gray outline square with round edges" - cluster/candle/text/indicator/alert icons currently had NO hover). TWO changes, css-only, commit 4ae9047, LIVE 20261002a stamps: (1) .railtip (the shared attachTip label - chrome.js) restyled fixed near-black #0a0a0d + hairline #2a2c31, font --t-xs, padding 2px 6px, gap 6px; greys on it are FIXED (#e7e8ea/#97999e/#b4b6ba), not palette vars, so it stays legible on both appearances; theme-tv.css L418 was re-grey-ing the tip under data-appearance=tv - now pins the same black. (2) THE QUIET-HOVER LAW (controls.css "a control with no face at rest never gains one on hover") is OVERRIDDEN FOR THE BAR BY OWNER ASK: #bar .ctl:hover, #bar .tfq:hover now wear the rail plate - background var(--sel) + border-color var(--line-2) + the radius they already carry (the law's comment records the exception). STAMPS: style.css/controls.css/theme-tv.css all -> ?v=20261002a in chart.html (SAME-COMMIT RULE - all three were stamped). Deploy no-restart, prod byte-verified 4/4 (rule present, comment present, railtip black, tv black). Gotcha: web/lib/feedback.js was DIRTY in the tree from the parallel session mid-edit - committed only my 4 named files; never `git add -A` on this shared tree. Still open from the owner batch: his Exo screenshots for the native-look pass (unfetchable - he must drop them in chat).

2026-10-02, later the same day (second session): 1.4.6 Windows app - the boot flash dies (Bing for a second on his second screen at launch): the launcher seeds browser-profile/Default/Preferences before every kiosk start (startup = the app url, placement = primary maximized, exit clean) + msFirstRunExperience killed, sha256 4c8cd7b052b6ffdc7278e36e91a4ffeb2d0dd3bcfe2cbd31e38b743a689d9d4, site dl/ updated (version.txt 1.4.6 -> installed launchers self-update), pushed 965d8aa. AND the automarker FOLD (21z.57b, owner: "dashed lines or labels sit in the wrong place - floating mid-chart or at a wrong price"): 21z.50's hold-still pinned dashes to the screen while candles slid under them; scrolled into history the dash now folds flat at the frame (gone, plates docked) exactly like the pre-20o year, at live unchanged (column park), period-anchored starts ride their bars; markers.js e2e04e7 deployed (md5 AB12E46365A9504E81A36DF013168FEE under stamp 20261002f), CHK20X re-anchored (incl. plate docking), _shot50-markers now judges the LINE on canvas hooks and carries a generation tag because THIS app's own relBeat reloads the page mid-probe when a parallel deploy bumps the stamp - probe lessons recorded in MEMORY.md. (Label note: the viewport session took "21z.57" first; the fold is 21z.57b here.)


Owner, 2026-09-25: "i need the actual source" (institutional wires), then "very strict quality or
emergency type news filters, or medium to high impact, but no low impact - if it can turn into
something big, a small news might be useful", then the four ground-lane OSINT channels "fast for
new stuff ... small things that could be big later ... for geo news inflation risks" (he scalps
semis), then "why cant u translate it and is it millisecond delay now or can u fix", then "make
the start button more clean non ai look and the menu too and icons close and stuff have bugs ...
the minimize icon bugs ... its grey when i refresh ... should be on", then "settings buttons are
different should be same ... userfriendly and nice buttons", the instruments menu that cannot
scroll left-right with venues cut off at the right edge, "nicer alerts ... glitched bulky ai
cheap generated bs sloppy", and "sometimes i jsut click on the chart and an alert gets placed" —
then "settings menu feels ai and cheap pls fix some bugs in there too and cehck so all settings
work properly and not glitched", then THIRD TIME: "chart still wont leme go into the future it
stops at last candle on the fram window on btcusd? i asked multiple times to fix so i can go to
2028?", then "cpl isnt adjusting same as cpr also cpr candels should be so tall because i cant
tell how big they are, make them shorter so theyre not maxed... i want to see them like a
mountain yk so i can kinda gauge what they are", then (2026-10-01) "The alerts notification is
absolutely bad. I don't like it. Everything about it feels like AI made it, like 100% AI
generated content... the label, the plus icon is in the uttermost right side on the price
thing... I accidentally click it and it plays an alert when I didn't want to place an alert.
The label should be to like the left side of the CPR that I have enabled by default.", then
"make any details on the website you think a user would look at and say oh wow an engineer built
this cause its clean", then the voice-note FRVP batch (2026-10-01): ticks per row 500 "like big
bulky candles it should be super small ones so it's wrong"; hovering the profile "highlights like
the hover effect... a label 4.63 million... remove that"; adjusting the range drags "a weird gray
field that's going to the top of my chart and the bottom. It should only be like a square, like
the rectangle"; "so I can make the value area, low value area, high, POC lines thicker or smaller
we need settings for that... we have it on horizontal line already, just add it to the volume
profile"; "it shouldn't show text via edge POC value area low, should just be lines and maybe in
settings you can add the text if you want"; rows: "my tradingview profile has a mix 50-50, red on
the top and orange on the bottom... maybe we can do red and orange"; lines: "value area low, value
area high, plain blue. POC line color, red. By default"; and "Long stretch, short stretch, it's
not showing on the label on the profile. OI isn't showing. But CVD is showing. So fix those.";
and then, after 21z.46 shipped: "Auto markers are still the same, they're glitched."; and then
(2026-10-01, voice) "when I left click hold down on the chart and then move for example left or
right or up and down the CVD yellow line is disappearing... it's going dark like black when I
move left to right on the chart... I think OI and others may also do that."






# 21z.67 - FRVP one-to-one with his TradingView (owner, 2026-10-02, with his own TV screenshots on the desk: "im trying to make it 1 to 1 to theirs pls help me, same settings too so users that are familiar with TV can be easily onboarded to ours ... physics too if possible although u might have to guess or custom it a bit like how to adjust it wtc just try as we go its fine")
- THE PALETTE IS HIS, SAMPLED OFF HIS OWN SCREENSHOT: value-area up = crimson `#cd333c`, value-area down = amber `#dc8616`; the tails the same two hues dropped near-dark (`#6b2a30` / `#5c4a1a`, kept just above the visibility floor the gate enforces on the neutral Exo grounds, which is exactly where his reference sits); POC line `#e13c4a`; VAH/VAL `#3163d9` and SOLID - his lines are solid, and the dashed default predated the picture he actually runs. LIGHT_DEFAULTS untouched.
- THE BOX IS THE TOOL'S SURFACE: histogramBox ships as a slate tint (`#2e3d554d`) and now fills the WHOLE range rectangle - the rectangle the anchors describe, not the histogram band - which is what makes the drawing read as one object with a surface. The row gaps show it through (the reference's row separation); the gap is painted in the tint composited OPAQUE over the chart ground (gapCol), so a cluster cell's hue can never leak into the one place the eye reads as between-the-bars - the striping fault in miniature. Old drawings get the tint too; it is a default, not a flag.
- THE UP/DOWN RENDER IS THE REFERENCE'S OVERLAP: both sides measured from the row's ORIGIN against one shared side scale - vp.maxUD, the up/down twin of the ladder's maxSide, because scaling the up/down pair against the bid/ask max let a row outgrow its own histogram (the gate caught it: a mask rect 2000px tall). Down lays first, up sits on top: red from the origin, orange forming the tip, row by row - exactly the mix on his chart. The stacked total-scale draw is gone, and with it the POC row's wash: the busiest row is simply the longest bar now, and the line is the loudest mark the level makes.
- THE PHYSICS: frvpBoxV2. Every NEW profile is bounded by the rectangle its two anchors describe - rows tile the box, volume outside the box does not enter a row, the POC or the value area (buildProfile takes the box; so does developingSeries), and rows are cut at the box's edges like the reference's. Drawings from before the flag carry no opinion: they keep the data-extent behaviour they were drawn with, so nothing already on a chart silently crops, and redrawing one adopts the reference's physics. The handles stand on the CORNERS now (applyFrvpRail stands down for V2) and dragging one moves time and price together, which is the reference's corner drag; edge grabs stay time-only; commit() stamps the flag and the draft wears it so the preview IS the picture that arrives.
- THE DEFAULTS THAT FOLLOWED HIS DIALOG SCREENSHOTS: Extend Right OFF (his Inputs show it unchecked; the lines stop at the box edge, and the switch is one click for his standard-deviation read), the pixel cap OFF (his TV has no cap - the width is 30% of the box and nothing else; the cap stays a switch and the gate now asserts both sides of it). Row Size 500 Ticks Per Row, Up/Down volume and VA 70 were already his numbers and stay.
- THE STYLE TAB IS IN THE REFERENCE'S ORDER: Volume profile, Values, Width, Placement, the four volume colours, VAH, VAL, POC, Developing POC, Developing VA, Histogram Box last of the picture rows - his dialog row for row, with our superset (widths, dashes, level names, info label) kept below.
- THE DEPLOY RACE IS LIVE, READ THIS BEFORE TOUCHING THE TREE: a second session (21z.62-66, chrome polish) pushed cfdb614 mid-pass, and its 13:40Z/13:52Z deploys rolled these bytes back twice off their own unpushed tree - the second revert also carried an app.js this pass had never seen. This entry's deploy re-lands everything ON TOP of cfdb614: origin's app.js/chart.html with the frvp/drawing-dialog import stamps and __REL/app.js re-bumped to 20261002n (origin was still at frvp 20261002a / dialog 20261001p / app 20261002l). RULE this pass re-learnt the hard way: deploy nothing from a stale local base - clone, take origin's shell files, bump, deploy, verify served md5s, in one motion.
- Gates: verify:frvp green local==VPS (141 ok - new: the uncapped share width, the cap-when-on, three box-bounded draw combos, box-excludes-volume maths); clusters, textgrid, colors, opacity, copy, options, cfgkeys, dupkeys, levels, render all green on the deployed tree. verify:polish FAILs byte-identical pre/post on this tree (font-family budget, the Plex webfont does not load off the owner's PC) - it is owner-PC-only by its own header. Prod-probe: tools/shot-frvp.mjs now draws DIAGONALLY (a level drag would draw a two-tick box - honest physics, useless picture) and tools/_frvptv.mjs drives corner-drag and body-move against __frvpDiag (step 50, 12 rows, corner resize moves time+price, body move carries the box). LIVE build 20261002n.





# 21z.73 - Range bars from the TAPE, bubbles that count what his Exocharts counts, and the vivid pair back (owner, 2026-10-02: "the range 40 time frame isn't working... which other time frames do not work as well. We need everything to be working"; "the big market orders aren't accurate... I filter the same as my Exocharts and the bubbles are not the same there. They're similar, but it's not one to one"; "when I hover on those bubbles, is a limit sadly? It should be market sell... they shouldn't even be a hover pop up on them. It should just be a bubble"; and the colour quotes below)
- RANGE WAS MERGED FROM MINUTES. The non-time builder's own header admitted it: bars closed "at least N", quantised to the finest stored grid - one minute. Measured on BTCUSD 2026-10-01, /api/bars type=range param=40 answered with source.overshoot 13.03: the tallest "40" bar ran $561. A tape-exact builder exists now (src/aggregate/tapebars.ts): when EVERY wanted day sits in the recorder's journal, /api/bars builds print by print in arrival order - same predicates, cells on the answering grid, trailing partial kept as the forming bar, CVD recomputed over the new boundaries. Same run: 17,947 bars for two days at Range 40, overshoot 0.27 (one flash print past the line - honest, the same overshoot every tape-driven platform draws). Days the recorder does not hold keep the merge builder, and source.tape says which path answered.
- THE UNIT WAS WRONG TOO. The period picker's Range note says "the threshold in ticks" and the merge path compared the raw number against DOLLARS - his 40 meant $400 (a factor of the 0.1 venue tick). The tape path counts ticks for range / rangey / renko: 40 = four dollars on bybit BTCUSD, matching what his other platforms call Range 40. Auto (no param) converts its price-based suggestion into ticks so 'auto' stays a readable bar. Volume / tick / delta thresholds were always absolute and stay.
- BIG TRADES GROUP AT THE MILLISECOND. The reference's own manual: "In Aggregated Market mode, Big Trades combine all trades at the same instant into a single volume sweep. Grouping is done at the millisecond." Ours merged CONSECUTIVE SAME-SIDE fills inside 100ms - a window, not an instant - so the same tape produced a different set of bubbles than his filters selected: "similar, but not one to one". extractDay now groups by exact timestamp (net-signed side, volume-weighted price, total size), and the client's mergeFills - which the live flow uses - groups identically, so the flow and the archive count the same orders. mergeMs is gone from the accumulator.
- THE BUBBLES ARE MARKET SWEEPS. Hovering a bubble printed "LIMIT BUY/SELL" - the limit-print panel was drawing beside the market one, and the owner called the label wrong because for his reference these ARE market orders. The hover readout is now liquidation-marks-only ("they shouldn't even be a hover pop up on them. It should just be a bubble"), and the one-shot migration stands the limit panel DOWN (btLimit.show false) so the chart draws what his Exocharts draws; the panel stays a switch away for anyone who wants passive prints.
- COLOURS: the vivid pair back. Owner, verbatim: "candles color up, down, mono 22C55EFF / EF4444FF ... candle border up, down, mono 22C55EFF / F04132FF - can u do this on candles colors and vol indicators and all other ones that we run red green on, don't do the faded other than on the fpbs". PALETTE and the settings defaults go back to 22c55e/ef4444 (buy/sell, candles, volume, imbalance, rekt, bt pane, OI-down, cluster high ends, macd histogram), a new one-shot migration (orderflow.migrated.vividPair21z68) moves every value 21z.49 softened - including values that pass reached through the softPair21z49 rewrite - and anything genuinely hand-picked stays. The candle gains a BORDER pair (wick and outline in it): up 22c55e, down f04132, his second value verbatim. FPBS takes the reference's own stat colours, also his verbatim quote: volume and candle-delta rows blue 3c4cd1 over salmon fd8484, a Max. delta source heats green-over-grey 3bcd3b/bebebe (it left the bare-text set - the reference gives it a background), a Min. delta source inks grey-over-red b5b5b5/c22c2c.
- RE-LANDED: tools/verify-frvp.mjs (the 21z.67 gate - uncapped share width, cap-when-on, box-bounded combos) was reverted wholesale by the 21z.68 rebase, exactly like tools.js's cancelDraft; the FAIL on prod was the OLD cap assertion meeting the NEW defaults. Lesson the file carries twice now: after any rebase, grep the tools gates for the assertions the current defaults need.
- Gates: verify:bigtrades, verify:colors, verify:copy, verify:panels, verify:textgrid, verify:clusters green on the deployed tree; tsc carries only the pre-existing findings (verified byte-identical classes). Restart required and done (server bars + bigtrades changed). Stamps settings/panes -> 20261002t, __REL/app -> t (bigtrades.js and draw.js ride etags).


# 21z.57 - the zoom is never locked into targets, the future holds still, and the cell numbers get their taller rows (owner, 2026-10-02: "you didn't fix... the zoom in effect that was going to be smooth and not locked into targets. So I can zoom into the future. I'm not able to do that because it stops me at the last candle"; and "cell numbers need taller rows") (2e04c96 + 91e4da4 + 0f87a21, LIVE build 0f87a21, prod-probed 5/5 green)

- THE STALE-STAMP FIND, READ THIS FIRST: viewport.js's import stamp was ?v=20260919a - the ENTIRE
  21z.53 zoom fix (cursor anchoring, intent re-pin) deployed as new bytes under a URL the kiosk
  already held, so his Chromium served September bytes and NONE of the zoom work ever reached him.
  Same for panes.js (?v=20261001c, stale through 21z.56's verdict-chip removal). "You didn't fix
  it" was literally true ON HIS MACHINE while the server served the fix. Stamps are now
  viewport/panes/frvp -> 20261002a and chart __REL/app.js -> 20261002b. RULE the 21z.46 note
  got backwards: an UNSTAMPED lib (draw.js) is safe on etag revalidation; a STAMPED lib with a
  stale stamp is a cache tombstone - bump the stamp in the same commit as the bytes, always.
- THE LOCK: viewport.js zoom()'s intent re-pin used the cursor-inside-the-LAST-BAR'S-COLUMN rule
  (1/before.count) - at a 4-bar view the last bar is a quarter of the screen, so a hand anywhere
  near the right re-pinned every notch: "locked into targets". Now HALF the column
  (anchorFrac >= 1 - 0.5/count): on the candle keeps the live pin, beside it steers and carries
  the right edge into the future blank.
- THE WALK-HOME (the real "stops me at the last candle"): pan()/zoom() moved vp.right without
  touching S.followNow, so the flag said "glued to live" over a view parked in the future - and
  the next loadBars (TF change, Now-click dataKey flip, UTC rollover watcher) hit restoreTabView's
  else and walked the view home. __vpTrace caught it live: why=restore from 2160.39 to null 450ms
  after the pan. FIX: syncFollow() - setRight and every pan/zoom call site now flip followNow to
  match the view, commitViewSoon writes the camera the moment the flag turns, and the flip also
  cancels S.autofit because a load in flight must not fit/restore over a newer hand (second probe
  find: restore raced the 250ms debounce and ate the first pan). Parked is parked: reload,
  tab-switch and midnight all keep it; Now/lock goes home on demand.
- THE CELL NUMBERS (his "taller rows"): the mechanism existed - chart.clusterAutoMerge +
  chart.clusterMergeText (merge rows to the text floor, print the sum) - but shipped OFF on
  desktop, so a zoomed-out ladder dropped its figures first (minClusterHeightForText 7px).
  One-time migration 'orderflow.migrated.mergeText' turns both on for every install (the phone
  got this in 20c; desktop now too). Cluster settings still own the switches; off stays off.
- PROBE tools/_zoomfix.mjs (kept): fresh storage, REL assert, then __vp()/__vpTrace/__clusDiag -
  mid-screen zoom-in unpins+anchors (right 2154.9), hand-on-candle zoom-in keeps the pin (null),
  ONE horizontal-wheel pan parks at 2160.39 > total-1 2157 and SURVIVES the now()-triggered
  reload, zoomed-out cellH 6.24 < 7 with mergeK 2 (clusCellH 12.5, textDrawn 413). PROD-GREEN.
- THE TEXT HE MEANT (found after asking): the chart was NARRATING at him - an amber advisory at
  the bottom reading "Cell numbers need taller rows - 6.2px now, zoom the price axis or raise
  Tick" (and siblings), plus "100 ticks per cluster row at this zoom". His "cell numbers need
  taller rows text I told you to remove" was a QUOTE of the first string, not a feature request;
  he named the second verbatim too. 21z.57d removes every chartNote writer (the 21z.49 ruling
  kept the merged-ticks line; he has now killed it by name - it would sit on every zoomed-out
  chart forever with the merge on by default). Plumbing + __chartNote stay; the toolbar chip
  still states the row height. Probe asserts __chartNote === '' zoomed out. LESSON: when he
  quotes a UI string back at you, grep for the string FIRST - it is a removal, not a request.
- NO YELLOW AT THE FINE RUNGS (owner: "I'm not sure why when I change the tick size to one, it
  goes yellow"): the tick box painted its `clamped` class whenever the tick sat below the recorded
  grid - a warning describing a limitation that does not exist (the journal folds raw prints, so
  sub-grid ticks are servable; a window past the recording already announces itself through the
  window note). Removed the class paint + the tooltip clause; the row-height line stays. Probe
  asserts tickVal has no clamped class at tick 1 (colours neutral). AND THE FUTURE-DRAG RETEST on
  his exact gesture (hold left click, drag left 2200px, tick 1, userTick): right walks 2164->2169
  monotonic past the old wall, park holds BIT-EXACT after release (2169.2234793181465 twice), 0
  errors - tools/_tick58.mjs kept. THE BUILD HE RUNS MATTERS: the wall+pull-back he describes is
  the pre-Infinity viewport.js his kiosk held until the 20261002d stamp bump - on 20261002g/h the
  gesture is clean. 0740a74, LIVE 20261002h.
- THE GUIDES ARE NOT THE POINTER (owner: "when I go and pick arrow, Exocharts shows arrow plus
  the dashed line x and y like the coordinates, but ours only shows the arrow... run the arrow
  plus crosshair by default, then you can change it in the left side"): the left-side pointer
  pick (Cross/Dot/Arrow/Demo/Eraser) gated the ENTIRE dashed-crosshair block - choosing Arrow as
  the pointer killed the X/Y guides AND the coordinate chips. Pointer and coordinates are two
  settings: the guides now ride the hand in every pointer mode (grid.showCrosshair still owns
  on/off), the left menu keeps changing the pointer glyph. Probe: setLineDash([3,4]) hooked
  pre-boot, cursorType 'arrow' seeded -> 66 guide strokes on one frame (was 0). 5891f28, LIVE
  20261002e.
- THE DIAGONAL ON THE LAST CANDLE IS DEAD (owner: "remove the diagonal horizontal line that
  sometimes gets placed on the last candle for some reason"): SEE THE CHART FIRST - _shot58.mjs
  shoots his default at dpr3 (r21z58-*.png), then the canvas CONFESSED via a lineTo hook: a 1px
  #e2857f (down-candle) stroke (1478,854.5)->(1475,841.5), four frames running, inside the axis
  strip. It is the DELTA-DIVERGENCE swing pair (dbars.divOnMain, "Marks on main chart"), shipped
  ON, firing dashed diagonals onto the newest bars whenever a signal forms - a feature he never
  asked for reading as a glitch. Default now FALSE + one-time migration 'divMainOff' flips stored
  installs; the setting stays for opting back in. (The parallel session's e2e04e7 landed the
  automarker dash FOLD in the same window - the "dashed lines floating mid-chart at a wrong
  price" half of his "automarkers glitched".)
- THE ALERT + STOPS HOVERING MID-CPR: SEED_ZONE_PX 130 -> 28. The old band was a third of the CPR
  column, so with the ratio up the + materialised mid-ladder and sat there while he read it
  ("hovering in the middle of the CPR... it's weird"). 28px = a deliberate walk to the edge; the
  + is pressable only while drawn, so the accidental-click surface shrinks too. Probe: null at
  60px into the plot, hit at 10px. f04734d, LIVE 20261002g, PROBE GREEN 9/9.
- SCREENSHOT FINDINGS (r21z58-*.png, keep): the live candle's full-height wick is LEGITIMATE at
  that zoom (8-bar view, tall range); the gutter candle renders clean. REAL layout debt for the
  native-look round: the cluster field ends mid-plot leaving a large empty band before the CPR
  column; the right-side volume profile bars overprint the price-axis numerals; a stray small
  time fragment ("4:48") printed under the last-price tag in one state.
- EXO REFERENCE PHOTOS: exocharts.com exposes no screenshots to fetch (marketing text only,
  /features and /video-guides 404). The native-look pass needs HIS screenshots dropped into the
  workspace - asked for them explicitly.
- SECONDS ON THE COORDINATES, the correction (owner: "also asked for the date to show ... 15:15:00,
  the 00 included in there yk on the coordinates"): 21z.53b read his original :00 report BACKWARDS
  and removed seconds from the statusbar clock when he wanted seconds ON THE CHART. Fixed:
  timefmt.hhmmss() added; formatTick prints HH:MM:SS on every intraday tick (09:15:00 / 09:30:00,
  midnight still a date); stamp() both styles carry seconds so the crosshair tag reads
  "Fri, Oct 2, 10:30:00" (tv) / "10-02 10:30:00" (iso) - the stamp feeds drawing-dialog's alert
  times, object-tree and replay-bar too, which only makes those lists more precise. The 110px
  per-label budget holds an 8-char label. Probe asserts an HH:MM:SS axis label and a seconds
  chip exist (prod: '09:15:00'... and 'Fri, Oct 2, 10:30:00'). timefmt.js is UNSTAMPED (etag,
  the draw.js pattern); viewport stamp -> 20261002d, app.js?v + __REL -> 20261002d.

# 21z.56 - the verdict chip dies and the pane titles come home to the gear (owner: "indicator at the bottom saying shorts out ... I never said to add something like that. Remove it immediately. And open interest text now at the bottom there is like more to the right. It should be like more to the left, closer to the gear wheel icon. CVD text is also more to the right. It should be closer to the left. Closer to the gear icon.")
- THE VERDICT CHIP (panes.js drawOi, added 21z.35c on the owner's own mobile ask "wanna see if longs or shorts entering") is REMOVED ENTIRELY - the LONGS IN / SHORTS IN / SHORTS OUT / LONGS OUT chip block after paneFrame's headerEnd. He read it as an indicator saying "shorts out" that nobody had asked for; whatever it was meant to say, it said it wrong. The quadrant read lives in the git history if it is ever wanted back.
- THE TITLES (app.js chipW measure, beside the chip paint): the chip DRAWS a bare gear for every pane but FPBS on BOTH phone and desktop (P1#11, the name prints once, in paneFrame), but the chipW measure still counted paneChipLabel's full name on desktop - so paneFrame started "Open Interest" and "CVD" a whole name-width (~70px) right of the gear, floating over blank. The measure now mirrors the paint exactly: lbl = fpbs ? name : ''. The 19u lesson, twice learned: the chipW block and the chip paint are ONE contract - any change there is a change here.
- PROD PROOF (tools/_shot56-panes.mjs, kept; fillText hooked pre-boot, OI + DBars(CVD) panes driven on via the Indicators menu): zero LONGS/SHORTS words anywhere on the canvas; "Open Interest" and "CVD" both start at x=38, hard beside the gear at x=10 (was ~108 through the phantom gap); 0 page errors. GOTCHAS: (1) pane VISIBILITY on boot is owned by the tab record's shown map keyed by cfg PATH ('oi.show'), not by settings and not by pane id - seed orderflow.tabs.v2 with the full path-keyed map, or click the Indicators menu rows (.im-row); (2) an addInitScript helper with a while-loop that never shrinks its key array hangs the init script and the NAVIGATION with it - goto times out while curl says 200 in 300ms, which reads as "the site is down" and is not.
- Gates: node --check x2, verify:undef (eslint). Deploy: lib/panes.js 8cd6b4d8 + app.js a2028635 local==VPS==served, stamps untouched (etag revalidation; the concurrent session owns the chart.html stamp flow).
# 21z.54 - the delta cluster speaks Exo's pair, and the axis spells the tick (owner, comparing row for row with Exocharts: "they show in the center of the tick $221K and then a little bit to the right of that, still in the center of the tick, $7.6K. And the tick is red. Which means there was more selling. Delta sell. $221K is more than 7.6k. But they're still on the same $1 tick. Ours only says $221K. No 7.6K to the right side of that. So I'm wondering if we can do the same as theirs"; and "they show decimals like in 193.4 to 192.4 for one tick on USD. Ours does not show the decimals")
- THE PAIR (draw.js drawClusterText, Delta text mode): on the FILLED cluster cells (Delta Cluster / Volume Cluster / Boxed Cluster) the DOMINANT side's volume keeps the centre where the lone signed delta sat, and the OTHER side's figure seats a gap right of it on the same baseline - both unsigned, the cell's colour already carrying which side won. Equal-volume cells print the pair too (two equal figures IS that reading). The width budget counts the combined string (dominant + gap glyph + other) on those modes, and when the pair no longer fits the cell the dominant figure alone is the honest fallback - the colour still says the side. The LADDERS and PROFILES keep their one signed delta (the owner pinned that voice: "ONE signed white delta per row") and the bare-ground ink rule is untouched, so verify-clusters' contrast model stands.
- THE DECIMALS (app.js priceDp block): the 21k.23 rule - 'if (tickDp <= 1 && livePx >= 10000) priceDp = 0' - is RETIRED. The venue tick's own precision IS the axis precision at every price, which is what a tick is FOR (you can see its size on the scale): BTCUSD (exchangeTick 0.1) reads 84,560.0 / 84,580.0, a $1-tick 193 market reads 193.4 -> 192.4 - his exact example. mrk.lastPriceDecimals (Auto/0-8) still overrides both. 21k.23 shipped the collapse on the same "like Exo" authority; the newer comparison wins.
- PROD PROOF (tools/_shot54-delta.mjs, kept; fillText hooked pre-boot): 1078 axis labels in the grouped-decimal form (84,560.0 style, axis column only); 12 cluster rows print the pair ("46k" + "9.0k", "24k" + "13k" - compact short() figures on one baseline, the second a gap right of the first's centre). GOTCHA: the pair detector must match COMPACT VOLUME strings only - the legend's OHLC values are full grouped numbers on the same baselines and will otherwise masquerade as pairs.
- Gates: node --check x2, verify:clusters (18/0 - the contrast model untouched), verify:textgrid, verify:copy. Deploy: lib/draw.js + app.js md5 local==VPS==served (55b8917d / 33be40f7); app.js stamp NOT bumped (working chart.html/app.js carry a concurrent session's WIP - deploy the committed bytes, not the tree; the etag revalidation carries the bytes, the stamp is hygiene). RACE: origin moved twice during this round (a5ee0ad, f2d78e6 - notes/probes, zero file overlap); the ff-guard caught the first push and the fresh clone (lc-relay2) carried it linearly.
# 21z.53b DIAGNOSIS - "added TPO onto the other chart, then removing it deleted my indicators" (no code written - app.js is dirty with the camera-per-tab fix for the same report; land this WITH that work)

Owner repro: normal BTCUSD chart (tab A, indicators on) -> + -> TPO Flow -> BTC -> "it added the TPO onto the other chart as well" -> removed the TPO -> "it removed all other things that I had, all the indicators". TWO stacked defects, both in the TPO dress machinery (syncTpoMode, app.js ~2994):

1. THE TPO STASH IS KEYED TO NOTHING (liqmap got this fix; TPO never did). Turning TPO on stashes the chart dress + an indicator snapshot in ONE localStorage record, TPO_STASH_KEY = 'orderflow.tpoMode.stash.v1' (3013). The OFF flip (3029-3043) restores it over WHICHEVER TAB IS ACTIVE. tabToState clears the liq stash when arriving on a non-liq tab (`if (t.liqMode !== true) localStorage.removeItem(LIQ_STASH_KEY)`, line ~528, memo: "his 'closed the heatmap and it transferred to my other tab'") - there is NO twin guard for TPO_STASH_KEY, so a tab switch into A can run the OFF flip with B's stash and paint B's dress story over A. THE FIX, mirroring liqmap: beside the LIQ_STASH_KEY removal in tabToState, add `if (t.tpoMode !== true) { try { localStorage.removeItem(TPO_STASH_KEY); } catch { } }` (clear BEFORE the mode setV at ~501, same reasoning as the liq comment).

2. THE STASH'S INDICATOR SNAPSHOT IS CAPTURED AT THE WRONG MOMENT. The +/TPO Flow door makes a FRESH tab B; tabToState(B) applies SHOWN_DEFAULTS (line 534, B has no `shown`) and THEN the tpo dress runs - standDownIndicators(['tpo.show']) (3020) snapshots whatever is in the tree at that instant. If the defaults landed first, the stash holds mostly-false indicator values, and ANY later off flip (on any tab) restoreIndicators() writes those falses over the active tab: "removed the TPO, it removed all the indicators". The dress paths are DRESS_PATHS = INDICATORS + RAIL minus grid.showXGrid (2917) - the full toolbar strip, so a bad stash wipe is total. Guard 1 alone stops the cross-tab paint; making the stash per-tab (keyed by tab index/id like liq's fix intends) or capturing before the defaults loop is the deeper fix.

Also note chart.clusterMode/candleMode/textMode are PANEL-WIDE (not in TAB_SHOWN) - they are only ever un-dressed by the off flip. So a skipped/raced off flip leaves tab A with candles structurally off even after its own `shown` restore: the "TPO onto the other chart" half. The camera half of this report (empty stage after closing TPO) is the in-flight restoreTabView work - same report, keep both halves together.

# 21z.53b - the picker lists exactly what works, and the bottom clock drops its seconds (owner: "in instruments menu, why are we showing all the assets if they're not working? Because we only have like Bitcoin, ETH, and Sol, right? That's only supported. So why not remove the other ones? Like every single one"; and the bottom time "just said 20:00 and then show 00... even on 50 minute time frame it would show 20:00:00... 15:00:00 15:15:00") (22df98f, LIVE, prod-verified)

- PICKER: instrument-picker.js scope is now ONE ALLOW-LIST - `SUPPORTED = new Set(['BTC','ETH','SOL'])`
  by BASE, applied to the columns AND the search loop (the search used to reach the whole
  catalogue past every filter). MAJORS (20 coins), DOLLARS, HL_MIN_NOTIONAL and even the
  local-books escape are gone: an unsupported row is unreachable, not folded away. Result on prod:
  exactly 9 rows - BTCUSD/ETHUSD/SOLUSD (Bybit inverse), BTCUSDT/ETHUSDT/SOLUSDT (Binance UM),
  BTCPERP/ETHPERP/SOLPERP (Bybit USDC) - search XRP = 0 rows, search SOL = 3. Widening SUPPORTED
  is the whole change when a new instrument starts working. NOTE: asset-class tabs (Stocks etc.)
  now come up empty by design, with their dead-end message; venue pills unchanged.
- CLOCK: the statusbar's sbTz chip printed the wall clock HH:MM:SS (toISOString slice(11,19)) -
  the only bottom surface with a seconds field, and the one that reads as "time 20:00 then a
  :00 like a millisecond". Now slice(11,16) = HH:MM (app.js statusFields). Verified NOT the
  crosshair chip/axis: tools/_timedetect.mjs hooks canvas fillText on prod - axis labels are
  hhmm ("22:45"), the crosshair chip is "Thu, Oct 1, 22:45"; NO seconds exist anywhere in the
  web chart. If the owner still sees 15:00:00 after a hard refresh, he is on a stale kiosk cache
  (the 21k.19 pattern: Repair or restart twice) - the current bytes cannot print it.
- STAMPS: chart __REL -> 20261001t; instrument-picker?v=20260925a -> 20261001s (a week-old stamp,
  kiosks held it). Probe: tools/_picker53.mjs (picker contents + XRP/SOL search + statusbar
  clock; the clock chip is shell-only, null on the bare chart page - the shell's #sbTz gets it
  via the status postMessage).


# 21z.53 - the wheel zoom stops fighting the hand: zoom-in anchors at the cursor everywhere (owner: "the mouse zoom in should also act if I ... hold my mouse to the left side, it should go left and zoom in at the same time ... right now when I zoom in, it zooms in to the last candle for some reason ... I move to the right and then it locks into the last candle. But then when I move to the left a bit, it like I can move ... but also it's like zigzagging left to right when I zoom in ... it should be like a smooth zoom in")
- THE MECHANISM: viewport.js zoom() had a pinned-live branch (vp.right == null) that IGNORED the anchor fraction for BOTH directions - pure magnification around the newest bar. grid.zoomToCursor defaults on and the wheel handler computed the cursor anchor, but at the live edge (the default state) it was thrown away: every zoom-in locked onto the last candle wherever the hand was. The cursor only steered after a pan into history ("when I move to the left a bit, it like I can move the way I wanted") - and crossing between the two regimes is the fight he felt as a zigzag.
- THE FIX, split by direction: zoom-OUT at the live edge keeps the wall anchor (the 21z-era "I zoom out and it scrolls to the right" fix stands - anchoring a zoom-out at a mid-screen cursor walked the edge into future overscroll); zoom-IN anchors at the cursor pinned or not, and if the hand is inside the LAST BAR's column the anchored answer is the live edge, so the pin survives (re-pin by INTENT - anchorFrac >= 1 - 1/count - after a first attempt keyed on a half-bar result tolerance re-pinned EVERY zoom at a 4-bar view, where half a bar is an eighth of the screen). Also: zoom-in from parked-in-the-future (over > 0) now anchors at the cursor; the screens-measure of future blank stays a ZOOM-OUT rule. History paths untouched.
- PROBE (tools/_shot53-zoom.mjs, kept; globalThis.__vp is the readout): fresh pinned chart, wheel-in at the right edge x2 = still pinned; wheel-out x2 = still pinned; wheel-in x5 at the LEFT quarter = un-pins and the bar under the cursor drifts 0.40 bars total (the anchor holds); wheel-out x2 there = drift 0.00 (cursor-anchored); 0 page errors. GOTCHA: page.mouse.wheel needs a mouse.move first or it fires wherever the last event sat; __vp().right == null IS the live pin.
- DEPLOY: lib/viewport.js alone (imported stamped ?v=20260919a in app.js - STAMP NOT BUMPED on purpose: lib ships no-cache/etag so the stamp is hygiene, and the working app.js carries a concurrent session's uncommitted edits - deploy the committed bytes, not the tree). md5 e66a4774->f2757c06 local==VPS==served. Gates: node --check, verify:glide. RACE WATCH: committed+pushed BEFORE the redeploy this time - the 21z.52 hot fix was rolled back by a tree-wide deploy while uncommitted.
# 21z.52 - the horizontal line and ray go plain (owner: "horizontal lines are kind of ugly I mean horizontal ray because there's a price label on the right side of it, like a square and then text numbers which is weird. It should be only a plain horizontal line. The edges seem rounded which is weird too. And it doesn't extend all the way to the right side which it should.")
- THREE complaints, three causes, one case block (tools.js case 'hline'/'hray'). (1) THE CHIP: pill() drew a rounded 48x16 box with the price at W-2, ON the line's right end, whenever priceLabel !== false - which was EVERY hline/ray, because the stored key is absent by default and propsOf's dialog view read absence as Show. (2) THE ROUNDED ENDS: render() caps every drawing round for diagonals and joins; a horizontal level's ends are edges, and the round cap curled them. (3) "DOESN'T EXTEND": the line always ran 0..plotW - the chip covered its tip, so it read as stopping short.
- THE FIX: price chip is OPT-IN (painter gates on priceLabel === true; the dialog's "Price label" seg now reads/writes true = Show, null = Hide, and the old false also reads hidden, so every existing drawing lands on the plain line until Show is picked); the stroke sets ctx.lineCap='butt' for itself and restores the pass's round after (no other drawing feels it); the span was already 0..W and now shows it.
- PROBE (tools/_shot52-hline.mjs, kept): hooks moveTo/lineTo/roundRect/rect BEFORE boot, seeds magenta hline + hray + one priceLabel:true hline into orderflow.drawings.bybit:BTCUSD, asserts on the recorded ops against PROD: all three full-span magenta runs reach the right edge (1414/1548 CSS - the rest is the axis gutter), exactly ONE chip and it sits on the labelled level, the other two are plain, 0 page errors. GOTCHAS: ops accumulate across frames - dedupe by y|x or you count frames as drawings; ctx ops are CSS units (ctx is dpr-scaled) while canvas.width is device - compare ratios to clientWidth; the same pill records twice (roundRect hook + its inner rect call) and sub-pixel redraws put a line 1px from itself - bucket y by 8px before matching.
- RACE, SECOND ROUND: the first hot deploy of this fix was on disk ~20 minutes when the concurrent session's next tree-wide deploy rolled it back (served tools.js md5 changed under me; probe caught 3 chips again). Committed e954cb0 and pushed BEFORE redeploying, so every later deploy carries it; then redeployed the two files (tools.js 8d53a258, drawing-dialog.js b71efdb7, VPS==served). LESSON repeated: on this desk a hot fix is not deployed until it is PUSHED - deploy order is commit -> push -> scp -> probe.
- Gates: node --check x2, verify:tools, verify:undef (eslint) green. lib imports: tools.js is unstamped (ETag revalidation picks the bytes up), drawing-dialog.js stamped in app.js (?v=20261001p) - left at p deliberately: the served app.js is feea00e's and the stamp is hygiene, the bytes revalidate.

# 21z.52b - the alert seed + moves onto the chart and only shows when the hand is there (owner: "when I have CPR enabled... the plus icon is on the left side of the CPR... if I remove the CPR the label is still on the right side price axis... move the plus icon out to the chart, not on the right side price axis... only when I move my cursor right, closer to the right side of the screen, that plus button appears. And it disappears when I move more left... I go to the right with my mouse... but then I accidentally place an alert") (f8dfcae, LIVE, prod-verified)

- CHANGE (web/app.js, the crosshair block + SEED_ZONE_PX const): 21z.43's CPR-wall anchor is gone.
  The + is ONE FIXED SPOT just inside the plot's right edge (alertSeed(ctx, plotW - 6, y)) - the
  same with CPR up or not, never on the axis itself (the axis tag keeps the price readout,
  plus=false now). It is drawn ONLY while the cursor is inside the reveal band:
  `x >= plotW - min(SEED_ZONE_PX=130, plotW * 0.25)` (onStrip counts too - the walk to the wall
  keeps it visible). Outside the band it is not drawn, and cursorPlusHit is frame state reset at
  draw start, so an undrawn + cannot be pressed - the accidental-alert sweeps are dead by
  construction, not by discipline.
- SHARED-TREE GOTCHA, the sharpest yet: the other session's uncommitted hunks (tabToState/
  reportToShell area) landed in web/app.js WHILE this round was editing it. Staging the file
  wholesale would have shipped half their round. Route that worked: `git diff` -> keep only the
  hunks whose body matches this round's markers (tools/_mk52.mjs writes the filtered patch) ->
  `git apply --cached patch` -> commit. NOTE: reconstructing the whole file from `git show
  HEAD:web/app.js` + string replace does NOT work here - the blob is CRLF and the round-trip
  normalized it to LF, which staged a whole-file EOL diff (caught by `diff --cached --stat`
  showing 26k lines; reset and used the patch route instead).
- VERIFY: node --check; deployed f8dfcae (browser-only, settled) stamp 20261001s; prod probe
  tools/_plusseed.mjs: REL 20261001s; in band -> hit box {x:1446,w:24} with right edge 1470 <<
  canvas 1548 (ON the chart, clear of the axis strip); 400px left -> null; hovering the axis
  strip -> + still there (the band covers the walk); click its centre -> alerts 0 -> 1; move
  away -> gone; 0 pageerrors.



# 21z.52 - the squawk voice stands down when the news tab closes (owner: "why is the squawk box playing when I closed the news tab? Shouldn't be playing. When I only had the chart open") (08f500a, LIVE, prod-verified)

- ROOT CAUSE: the squawk desk is a MODULE SINGLETON (squawk-view.js: one EventSource, one
  AudioContext, one queue at module scope) whose lifetime is the PAGE. `closeNews()` destroyed the
  news feed INSTANCES only - the voice's state was unreachable from there. And since v3.1 the
  desk is ARMED EVERY VISIT by default, so merely having opened the news tab (any click unlocks
  the context - the auto-arm fallback listeners) meant closing the tab left a talking page with
  no desk anywhere on it. The desk's own note "closing this window never stops the voice" was a
  ruling about the desk WINDOW; nothing handled the TAB closing.
- FIX: `squawk.standDown()` (new export) - drains the queue, cuts the line speaking THIS SECOND
  (currentSrc.stop(); its onended still fires but pump() is gated on armed), playing=false,
  setArmed(false) (which re-opens the stream with armed=0 so the server's armed-browser count
  stays honest). `closeNews()` calls it after the destroy loop. `squawk.rearm()` (new export) is
  called from renderNews on mount: a news tab reopened in the same page session comes back ARMED,
  exactly like a fresh boot - closing the tab was never a Stop press, and v3.1 ("should be on")
  is about visits a reader actually makes. Nothing is stored; a desk Stop press remains a session
  mute within the visit.
- STAMPS: chain is chart.html __REL -> app.js -> newtab.js -> news-view.js -> squawk-view.js, so
  five files rolled to 20261001r (app.js line 69 newtab stamp was 20260907ar - a week old, every
  kiosk had it cached; without this bump the fix was unreachable code).
- GOTCHA (shared tree): the 21z.51 session was committing AROUND this round - it swept the
  newtab.js stamp line into its 91a0a4e before I staged, and its close-X removal briefly sat
  uncommitted in the same file. Lesson: re-run git diff on EVERY file immediately before `git
  add`, and never stage a shared file wholesale mid-flight.
- VERIFY: node --check x4; deployed 08f500a (browser-only, no restart, settled); prod probe
  tools/_sqstand.mjs: REL 20261001r, boot armed=true/stream open, click -> audio running, close
  tab via .tab-x -> __sq() = armed FALSE, queue 0, playing false, 0 pageerrors. (Reopen-door
  assert skipped - no + door in the probe shell state; fresh-boot arm is the same default.)

# 21z.51 - the profile row grid speaks his TradingView: venue ticks, and his number ships as the default (owner, same-day second report: "I click number of rows. I change it to 500 like my trading view chart ... when I have 500 on trading view ticks per row the chart isn't big squares it's like super small candles but here it's like big squares for some reason I wonder if it's like reverted. But then when I move to two, they're super small candles, which start to look like my trading view. But then it looks like it's low volume"; "the label isn't showing long select, short select, and OI. It's only showing like CVD, volume, from and to. And then the price range, high and low"; "make better settings ... I can change the width of the lines I can do that already")
- 21z.46 COUNTED THE WRONG GRID. His TV "Row Size 500 ticks" counts the VENUE's ticks (0.1 on Bybit BTCUSD = a $50 row); 21z.46's fix counted the RECORDED grid (g.finestTick, $1 here), so his 500 drew $500 slabs and only 50 meant "his TV picture" - a translation table where a number should be. He typed his TV number, got a different chart, and called it reverted. THE FIX: rowStepFor's Ticks-Per-Row quantum is now g.exchangeTick - the venue's own quoting step, already in S and already trusted by the price decimals and the cluster grid - then finestTick, then the display tick. The volume still SUMS the recorded $1 cells, so nothing claims a resolution the data lacks; frvpTick keeps override precedence; the step returns +toFixed(8) because 500 x 0.1 lands on float dust and a row edge a hair off the grid is a bucket that comes and goes with the range.
- THE DEFAULT IS HIS TV: DEFAULTS.rowsLayout 'Automatic' -> 'Ticks Per Row', rowSize 24 -> 500. PROOF on prod (tools/_shot46-frvp.mjs): the DEFAULT profile drew step 1 / 126 rows before (a $1 comb over a half hour - his "low volume by default, weird row size") and step 50 / 6 rows after; explicit TPR 500 drew step 500 / 2 rows before and 50 / 6 after. Stored profiles keep what they say (optOf reads stored first, set() deletes defaults) - only never-touched drawings pick the new default up.
- DIALOG (drawing-dialog.js): the TPR note says it in one sentence now - "Counts the venue's ticks (0.1 on this market) - the same unit TradingView counts, so its Row Size 500 is the same 50 row here" - computed from the live chartTick; q===1 / q>1 branches keep honest wording for markets whose venue tick was not answered (app.js setChartTick pushes exchangeTick || finestTick || display tick; toolGeom.exchangeTick added beside finestTick so painter and dialog read one number). The Automatic note points the other way: Ticks Per Row is the shipped layout, Automatic is the Exo model, one click back.
- THE LABEL FIELDS ARE NOT BROKEN: the prod probe again read dOI=-547k live (and SRekt 1.4k earlier today when a short liquidation fired); LRekt/SRekt print "-" only when ZERO liquidations fired in the range - Bybit publishes no liquidation archive, the feed is live+recorded-from-today, and a dash is the honest answer. His report predates a reload of today's builds or sits on a feedless range; the ask is "fully close and reopen the tab/app" (the kiosk keeps old JS until then). No code change.
- verify-frvp: NEW gate - TPR 500 with exchangeTick 0.1 in the geom must step exactly 50; the migration fixture's 'Automatic' literal now reads DEFAULTS.rowsLayout; the paint-contract call names Automatic explicitly (the 10-tick bench geom would turn the new default into one giant row over the fixture's $500 range). GATES: node --check x4, verify:frvp ALL GREEN, verify:copy (the new dialog strings), verify:tools.
- STAMPS/DEPLOY: deployed BEFORE the commit (browser-only, no restart): web/lib/frvp.js, web/lib/drawing-dialog.js, web/app.js, web/chart.html - all four md5 local==VPS==served; served chart.html carries __REL + app.js?v 20261001p and the served app.js imports frvp/drawing-dialog ?v=20261001p. DEPLOY TRAP CONFIRMED: nginx serves /chart.html through the node app, which stamps UNSTAMPED refs per request (?v=8bd9d98 on css/mobile-boot) - served chart.html md5 NEVER matches the file; verify the stamp STRINGS in the served bytes. /opt/liquiditycharts/site/ still holds a stale Sep-19 chart.html+app.js mirror (only =/ and /manual.html read site/; /chart.html goes through the node app) - a loaded gun for anything that ever routes site-ward.
- REDEPLOY ROUND TWO: the concurrent 21z.50b deploy (shipped from the pre-21z.51 tree) rolled prod's frvp.js/app.js BACK - probe caught it (TPR 500 -> step 500 again). Redeployed the four files from the COMMIT (git show feea00e via execFileSync into Node writeFileSync - PowerShell pipes and > redirection both corrupt/bom binary; git archive|tar through a PS pipe dies too), md5 VPS==export (frvp 90b02241, dialog 8b2cc087, app bc46bf7c, chart 35c974e7), served grep green (g.exchangeTick x2 in served frvp.js, toolGeom.exchangeTick x1 in served app.js), probe re-run: default 50/5, TPR 500 -> 50/5, TPR 50 -> 5/33, dOI=-405k, 0 page errors. NOTE: chart.html is feea00e's (20261001p) again - the next 21z.50c+ deploy supersedes it, fine.
- RACE (gotcha for the next session): a concurrent session shipped 21z.50/21z.50b (markers, FPBS ramp) into THIS working tree mid-flight. My scp of chart.html (stamps 20261001p) landed over their stamped chart.html - COSMETIC ONLY (nginx revalidates bytes; markers.js/panes.js were never overwritten, their fixes stayed live); repo chart.html carries their newer stamps and wins on the next deploy. My commit rebased clean: defa1fb sits on 5db4aa7.

# 21z.51 - the new tab goes clean (owner, voice: "on new tab ... at the lower panel it says connected, single P, initial B, volume P, the time, send feedback, the build code - remove that, as clean as possible. Also there's two close icons, one at the top one at the top right corner - only one close icon on new tab") (91a0a4e, LIVE, prod-verified)

- THE BAR WAS STALE, NOT WRONG. The shell's status bar speaks for the focused chart (conn, session,
  volume/trades, the TPO layer toggles, the clock, Send feedback, the build id) and the panel only
  POSTS `status` while it has something to say - so when the chooser replaced the chart, the
  PREVIOUS chart's readouts just stood there (statusFields' `onChart` nulling never got to run; the
  owner's list is verbatim sbSingle/sbIb/sbVp's labels). FIX (web/shell.js): `syncStatusbar()` - a
  400ms poll plus a call from setFocus reads the focused frame DIRECTLY (same origin): the frame
  wears `view-page` AND `.newtab` carries no `.panel-head` => decision flow (chooser, instrument
  ask, the map/TPO/DOM asks, the Web directory) => `footer.statusbar` gains `.gone`
  (`display:none`, web/style.css beside the .statusbar rule). Every real view stands its header on
  `.panel-head` (the seven heads law, 07i), so news/watchlist/wallet/flows/book/tpf KEEP the bar's
  clock+conn - the 21z.24 minimal-bar design is untouched. Polled rather than messaged because the
  page changes through a dozen step functions (step1/2/liqmap/tpoflow/book/news/watchlist/wallet/
  flows/web and every Back) and a poll cannot miss a transition; the panel->shell message shape
  would have needed a tell in each.
- ONE CLOSE PER TAB. The decision page drew its own `.newtab-close` at top right BESIDE the strip's
  cross - and the ACTIVE tab's cross is always showing on desktop (`.tab.on .tab-x` opacity 1), so
  the chooser screen had two X's meaning the same thing. Deleted the button from newtab.js
  (showNewTab); clearSteps lost its special case; the now-unused `pulse` import went with it. The
  strip's cross is the one close - the same law the phone keeps (mobile.css session 17:
  `[data-mobile] .newtab-close` display:none) and bare cells keep (style.css bare-chart rule) -
  and closing the LAST tab hands back the decision page (onClose -> tabToState fresh branch), so
  there is always exactly one way out. app.js's `onClose` wiring for showNewTab is now dead but
  LEFT: app.js carries another session's uncommitted frvp round and was not touched or shipped.
- STEMS/DEPLOY: no stamps - libs and CSS ship by nginx no-cache/etag (21z.48 law). Browser-only:
  tar lib/newtab.js+shell.js+style.css -> scp -> untar into /opt/liquiditycharts/web; md5 x3
  local==VPS; no restart, both hosts 200.
- VERIFY: tools/_shot51-newtab.mjs (KEPT) - 8 checks green against PROD: baseline bar flex; chooser
  bar `none` + zero `.newtab-close` + strip cross opacity 1; Chart row -> picker over the hint page
  bar `none`; close via the strip cross -> bar `flex` again; second chooser `none`; News view ->
  bar `flex` (views keep it); 0 pageerrors. Shots _mrk/r21z51-1-chooser.png (the clean page: menu
  rows, one cross on the tab, no bar), -2-back-on-chart, -3-news-keeps-bar. Probe gotchas paid:
  the SHELL is at app.liquiditycharts.xyz - liquiditycharts.xyz/ is the marketing site (no grid,
  empty body) - and the chooser is `.newtab-menu`/`.newtab-mrow` rows (labels scoped via
  `.newtab-mlabel` exact match; loose hasText also hits the subtitles, "Chart" matches the map's
  "...on the chart").



# 21z.53 - the chooser forgets, the fresh tab stops lying (owner, voice: "not sure why it says last used, you can remove that"; "when I hover on new tab it said it's a BTCUSD for some reason at the hover pop-up") (e12cd3d, LIVE, prod-verified)

- LAST USED, GONE. The chooser's memory chip (.newtab-mlast, localStorage 'newtab.last' - the
  21z.6 subtlety round) is deleted: the read at step1, the chip on the row, and the write on
  click; the dead .newtab-mlast rules left panel.css with it. _menu21z6.mjs re-pointed: chip
  checks INVERTED (none on a fresh profile, none after a choice, newtab.last stays unwritten) -
  and its step 3 had been silently broken since 21z.51 (it "closed" the tab via .newtab-close,
  a no-op since the page lost its own X); it closes by the strip's cross now.
- THE BTCUSD TOOLTIP WAS A RECORD LEAK, not a label bug. stateToTab() stamps the panel's current
  instrument onto whatever tab is active and runs on stream ticks, load tails and settings
  applies - so with the chooser up it wrote the LAST chart (BTCUSD Bybit) onto the fresh tab's
  record, and the strip's tooltip printed it: "BTCUSD · bybit · 15m · tick 100" under a tab
  named "New Tab". Fixed in three layers: (1) stateToTab REFUSES a decision tab (fresh, no
  view) - the stamp can never land again; (2) the tabs.js tooltip reads fresh-no-view as
  'Empty tab - pick a chart or a view' no matter what a stale record carries; (3) tabToState's
  adopt branch now requires t.view (the book's own case - "a view can have an instrument without
  being a chart") and otherwise SCRUBS symbol/venue/market + saves, so records already in
  people's browsers heal the first time the tab is opened. Along the way: the + button's hover
  still said "New tab (duplicates the current one)", wrong since the blank-decision flow - it
  says "New tab" now.
- Stamps: __REL/app.js 20261001r -> 20261001s (app.js bytes changed); libs + panel.css ship by
  etag, no stamps. Browser-only deploy: tar lib/newtab.js lib/tabs.js app.js panel.css
  chart.html -> scp -> untar into /opt/liquiditycharts/web; md5 x5 local==VPS. GOTCHA paid: the
  first untar "succeeded" with silent empty output and the md5 check caught a MISMATCH - always
  end the remote chain with the md5sum and READ it (tar; echo exit=$? under single quotes, or
  PowerShell eats the $).
- VERIFY: tools/_shot51-newtab.mjs extended (kept) - 10 checks green on PROD, 0 pageerrors, the
  two new ones being the round: no .newtab-mlast chip; fresh tab tooltip == 'Empty tab - pick a
  chart or a view', read AFTER a 500ms wait so the stream tick that used to carry the stamp has
  landed. Probe gotcha: intercepting chart.html in LOCALWEB must fulfill as text/html - the old
  css/js MIME map served the frame's document as application/javascript and the app never
  booted (90s timeout, looks like a broken build).



# 21z.50b - the FPBS table's heat starts at WHITE (owner: "the table footprint should be blue to white and then red to white, green to white. So white meaning lowest... white green mix if it's like 10k, middle-ish green when it's like 100k, darker green when it's like 1.2 million") (4a8fe24, LIVE, prod-verified)

- CHANGE (web/lib/panes.js, one line of effect): `fpbsHeat`'s cfg went `colorLow: high` ->
  `colorLow: '#ffffff'`. The ramp each FPBS row runs is now WHITE -> the row colour taken down 40%
  (deepen(high, 0.6) unchanged), through rampColor's OKLab mix with the chroma lag - so 10k is a
  white-green mix, 100k mid, 1.2M the deep end, per row hue (Volume blue, Delta +/- green/red, CVD
  same pair). This is the cluster grid's documented intensity model ("the lower the volume, the
  more the cluster colour tends towards a white") on the table. The old band-0 colours (the light
  row colours) are UNREACHABLE by the new ramp - verified numerically in tools/_ramp50b.mjs, which
  prints all 20 composited bands per row (band0 = 220,220,220 = white @ alpha .85 over #141414).
- INK went back to PER-CELL: `textInk = inkFor(cellFill)` after the filterBg nulling (a ramp that
  starts white cannot carry the always-white CELL_INK; dark digits on pale cells, white on deep,
  interface ink if the filter takes the ground away). Dead code deleted: `fpbsTint` (the washed
  quiet end) and `CELL_INK`; `washed` dropped from the draw.js import.
- GOTCHA x1: rampColor's stopPct is a PERCENT (90), not a fraction - my first band-table script
  passed 0.9 and every band came back pure white (t * 0.9/100 = nothing). Prod code passes
  row.stopPct ?? 90 straight through, so only the probe was wrong.
- VERIFY: node --check + verify:fpbsgrid green post-edit; deployed 4a8fe24 (browser-only, no
  restart, build settled) stamp 20261001q; prod probe tools/_shot50b-fpbswhite.mjs: REL 20261001q,
  0 pageerrors, screenshot _mrk/r21z50b-fpbs.png shows the strip - quiet cells white mixes, 1.37M
  deep slate blue, 417k deep green, digits dark-on-pale / white-on-deep. NOTE for pixel buckets:
  the volume PANE's histogram bars composite to the OLD FPBS band-0 colours, so naive global
  "old colour must be gone" buckets false-positive on the vol pane - use the band table.
- SHARED-TREE NOTE: another session had uncommitted work in the tree (frvp.js, drawing-dialog.js,
  app.js, their own stamp bump to 20261001p, already deployed by them); this session committed
  ONLY web/lib/panes.js + web/chart.html (stamp o -> q, skipping their p) and left their files
  untouched. deploy.sh's archive-HEAD rule is what made that safe.


# 21z.50 - the markers stop moving when you scroll back (owner, FIFTH time: "the label is in the wrong place... when I move them to the left, back in time... the label and the horizontal line is moving with me") (8bd9d98, LIVE, prod-verified)

- THE BUG WAS THE 20x HISTORY PEEL. markers.js draw, the `overshoot > 0` branch:
  `s.x0 = s.x0 + overshoot` - the dash's left end slid RIGHT one pixel per pixel the live
  candle had sunk past the right frame, and labelBox anchors every plate at x0In, so line AND
  name glided right under a still hand until both folded away at the frame. A plate halfway
  along a retracting dash is at neither end - his "wrong place" and "moving with me" were one
  mechanism. The peel was added 20x for the FUTURE direction (pan right, the tip rides the
  candle - HIS ask, kept); the history direction borrowed the same fold and it is what kept
  re-glitching the labels every era.
- THE FIX: delete the `overshoot > 0` branch. Into history the dash keeps its column start
  and runs off the right edge with the bars - a level is a fact about a PRICE, not about the
  live edge. The label sits at the dash's start (flush, 21m), above the line (21z.37), and
  nothing in the history direction can move it. Future ride untouched.
- PROOF (tools/_shot50-markers.mjs, kept): zoom out via navbtn tooltip locator, 'Scroll back
  in time' clicks, per-row ink spans + screenshots. On 20261001o prod the dHigh 85,197 dash
  holds its column start, plate ON the dash's left end after scrolling back
  (_mrk/live-{before,after}.png); 0 pageerrors. Pixel-band metric is noisy (heatmap fills
  pollute rows) - read the screenshots, trust the deleted branch.
- STALE GATES: verify-levels.mjs carried six 21y/21k.5-era assertions that made it fail at
  HEAD (LAST CANDLE defaults, centred left tags, glue-to-candle tip, "nine levels", null
  coverage). Re-anchored to the shipped contracts: flush left-end plate (21m/21z.50), tip
  plate rides the line's own left end +18px clamped at the frame (21z.3, PLATE_STEP_X=18),
  defaults Left end / Above the line (21z.37), ELEVEN shipped levels (day open/high/low/poc/
  vah/val + pd open/high/low/vah/val; weeks/months off), and the "cannot say" fixture is now
  tapeMs-stripped - cells ARE the distribution (levels.js recorder-restart fix), so a
  cells-carrying series is believed; the null path is unreachable in-contract
  (aggregateCells iterates b.cells unconditionally). verify:levels exit 0.
- PRE-EXISTING DEBT AT HEAD af326d0 (NOT touched, identical with and without this branch):
  typecheck fails on src/ (liqmap/worker.ts call args x5, squawk.ts `.seen`, index.ts
  `venueId` typo + null + arity x3); 19 verify:* fail - verify:liqmap on the ORPHANED
  liqmap-view.js/liqheat.js/liqmap.css ("is back - the map is a second chart again"), and
  browser-launch `Error`s in cursors/crosshair/watchlist/logospeed/wallet/rail/mobile/grid/
  tpoflow/tpomenu/render/imports/css/type/fields/refs/dialogs/liqsizes. tools/_run-gates.mjs
  runs the whole check chain minus typecheck/deploypace and lists failures (deploypace needs
  WSL bash, which is broken on this box). Sweep these before they rot the gate's meaning.
- Stamps: __REL + app.js?v = 20261001o ONLY. Commit 8bd9d98, browser-only deploy (no server
  restart), prod-verified.

# OPEN - the liquidation tab (diagnosed this session, NOT shipped)
- Owner asks: fix the liq heat map showing NO CANDLES, and prune the instruments panel to
  Hyperliquid BTC/ETH/SOL only ("just run like three because we have limited space").
- Diagnostics: /api/bars?symbol=BTC&venue=hyperliquid&tf=60&tick=10 returns a full payload
  (data layer healthy). /api/hl/candles 400s on interval=15 but works with 15m (client
  TF_OPTS already sends correct tokens). /api/liqmap?coin=BTC OK; app.js never calls
  /api/liqmap - liqmap.js does (maps BTCUSD->BTC). LIQ_MODE_TF='1h' is the forced liq-tab
  timeframe, HL serves it. KEY: nothing imports liqmap-view.js (renderLiqmap) - a restored
  tab with view:'liqmap' renders NOTHING. Leading suspect for "no candles".
- Architecture: liqmap.js (model) + orphaned liqmap-view.js (renderLiqmap) + liqmap-panel.js;
  picker in instrument-picker.js; routes in src/server/index.ts, src/venues/hyperliquid.ts.
  app.js onInstrument (~2570-2610) opens the chart-dressed map via the full instrument picker
  and calls loadBars for any venue - decide: re-wire liqmap-view OR repair liqMode/loadBars.

# 21z.49 - the soft palette, FPBS short numbers, the bottom note is gone (ae7da56, LIVE, prod-verified)
- FOUR asks, one commit. (1) FPBS full -> short numbers; (2) delete the "Clusters hidden -
  bars/rows are ...px, zoom in" canvas note; (3) volume "too blue" -> lighter blue; (4) candles
  lighter red/green and "all, all colors" blander - indicators, CPR, everything.
- THE SOFT PAIR (one hue pair, +lightness, −saturation): green #22c55e -> **#4fc08d**, red
  #ef4444 -> **#e2857f**; signed-text steps #4ade80/#f87171 -> **#8fdcb4/#f0b3ae**; OI
  #5b8ff9 -> **#8aa9ef**, oiUp #3f7fd4 -> **#7ba3e0** (oiDown joins the pair red); VWAP
  #7c9cf5 -> **#9db1f0**; CVD #e3b341 -> **#e8c76f**; csVolume -> #d4b45f. **POC #fff978 KEPT** -
  the one colour he has named with affection twice. Muted settings-side variants moved in step
  (vwap #93a4ba, cvd #d9b56a, oi #7f95a8). Volume blues: FPBS Volume row bgUp **#3452d8 ->
  #7d9bf0** (fpbsRowDefaults + the FPBS_VOL_HIGH fallback in panes.js) AND the volume-cluster
  pair #3f74ee -> #7d9bf0 (cluster.volumeColor + filterColorVolume). Oscillator lines one step
  lighter: stoch #7fb9e8/#e6a468, rsi #93b1f2, macd #7fb9e8/#e6a468/#4fba96/#dd7a74. Cluster
  ramp highs -> the pair (appearance.js CHART_SETTINGS TradingView AND TradingView Light,
  settings-exo defaults).
- IT LIVED IN SIX FILES (the 21u/21v lesson, again): draw.js PALETTE (canvas fallback),
  settings.js (colors group + oscillators + fpbsRowDefaults), settings-exo.js (cluster
  defaults), appearance.js (PALETTES + CHART_SETTINGS; **TradingView Light wears the soft pair
  too** so the flip between the two TV themes changes nothing but the lights), app.js
  (migration). CPR inherits for free - drawCpr paints PALETTE.candleUp/Down.
- SELF-HEAL (orderflow.migrated.softPair21z49): the MOVE map covers colors.* fields AND
  path-keyed fields (cluster.colorHighPos/Neg, cluster.volumeColor, cluster.filterColorVolume,
  rsi.lineColor, stoch.kColor/dColor, macd.*) AND the fpbs rowSpec LIST (per-row bgUp #3452d8 ->
  #7d9bf0, bgDown #f08080 -> #eb9a94). The untouched-rule finishes: **Familiar and Own identity
  tables deliberately still state the 21u #22c55e/#ef4444** so his stored TradingView defaults
  match "another theme's value" and rewrite at boot - the anchors are documented in
  appearance.js comments; do not "clean them up".
- FPBS SHORT NUMBERS: the "full numbers or none" ruling is REVERSED at the owner's word.
  row.shortNumbers rules again in drawFpbs's fmtTiers: short(v) by default, full(v,0) if the
  row's own dialog toggle (which never stopped existing) asks. ONE form per row still - the
  abbreviation ladder from 21e stays dead. POC stays a price (full), Time stays a clock.
  Widest-string fit gate unchanged; short strings only make more rows print.
- NO "CLUSTERS HIDDEN" NOTE: the branch in app.js (~5338) is deleted; the merged-ticks note
  stays ("N ticks per cluster row" describes what IS on screen). clusCellH/bw/clusterOn all
  still used elsewhere - eslint clean.
- VERIFY: gates green - themeboot, cfgkeys, panescope, colors, **clusters 18/0 (worst contrast
  3.81:1 still clears 3:1 with the new pair)**, legend, dashes, divergence, markers, mrktags,
  copy, eslint (undef), boot. Deployed ae7da56 (deploy/deploy.sh - it lives under deploy/,
  run from repo root via Git-Bash). tools/_shot49-colors.mjs on PROD: REL 20261001n; new-pair
  pixels 34.8k green / 32.2k red and **0 pixels of the old pair**; __fpbsDbg strings
  "1.98M / -2.10M / -2.46M" (SHORT-NUMBERS PASS); no clusters-hidden note through two
  zoom-out regimes; 0 pageerrors; shots _mrk/r21z49-{fpbs,colors}.png - pastel ladder, light
  volume bars, short FPBS numbers, no bottom text.
- Stamps: app.js?v + __REL = 20261001n ONLY; libs unstamped (ETag), per convention.


# 21z.48 - the CVD line that vanished while the hand moved, two causes, both dead
- THE HUNT (tools/_shot48-cvd.mjs kept): five probe variants (rest vs held-drag shots, pixel-band
  yellow counts) showed NOTHING - because screenshots taken between move bursts render STILL
  frames, and the bug lives only in MOTION frames. The repro came from the owner's regime: deep
  history drags + coarse tick left the window at ONE bar, and CVD yellow pixels collapsed
  1960 -> 20 (gone) while candles stayed at 43k. window.__cvdDiag stayed finite throughout - the
  data was fine, the STROKE wasn't.
- CAUSE 1 (the reported flicker): geomBase.crisp = still (app.js 4594) is FALSE while a drag
  moves; paneDpr() then returns 0; and the CVD line's dSnap + lineWidth divided by pdpr
  UNGUARDED - Math.round(t*0)/0 = NaN at every vertex, lineWidth 1/0 = Infinity - and canvas
  drops the whole stroke, not just the bad vertex. The yellow line vanished for exactly as long
  as the hand moved, back on release. Only the CVD line used the unguarded snap (OI and the
  oscillator lines sit on guarded paneSnap/og.snap) - which is why he was sure only about CVD.
- CAUSE 2 (the black pane at his zooms): a polyline of ONE vertex is a lone moveTo and canvas
  strokes nothing. He runs ticks x80-x250 (giant bars), so any drag that leaves one bar in the
  window blanked the pane. The OI line had the same hole twice: `pts.length > 1` skipped its
  single sample, and one non-finite close would poison its path - same class as the CVD running
  sum, where a single NaN cvdClose (freshly re-aggregated bar mid-drag, partial live tail) NaNs
  every later bar and kills the whole line.
- THE FIX: dSnap/lineWidth follow paneSnap's rule (snap when there is a grid, pass through when
  not); strokeLonePoint() in draw.js draws a short round-capped dash of the line's own style at
  a lone value, wired into CVD, the OI line, NetSide's running total and the oscillators'
  shared line() (RSI/Stoch/MACD); the CVD path and the OI point collection now skip non-finite
  vertices (pen lifts across the hole, same as the oscillators always did).
- VERIFY vs prod (tools/_shot48b-verify.mjs kept, the mid-MOTION sampler): n=1 state, CVD yellow
  113 px at rest AND in all 9 mid-motion samples (pre-fix this state measured 20 = nothing);
  _mrk/r21z48b-midmotion.png shows the dash mid-chain; candles untouched; 0 page errors;
  __REL 20261001m live. GATES: legend/markers/mrktags/copy/colors/tdz/panescope/divergence/dashes
  green - panescope's 2 FAILs were PRE-EXISTING at HEAD (its canvas mock throws on the same NaN
  the real canvas ate; the fix turned it green). verify:render RED also proven pre-existing at
  HEAD (stale oi: fillRect ceilings - BACKLOG, 4th stale verifier alongside levels/imports/eol);
  verify:oialign needs a local :8080 server, not run (env, not code).
- Stamps: __REL + app.js?v = 20261001m ONLY. Do NOT stamp lib imports for this chart: 30 files
  import draw.js unstamped and a stamped/unstamped mix loads TWO module instances (split-brain
  PALETTE); lib bytes ship by ETag revalidation. Commit c702718, browser-only deploy, pushed.
- Probe gotchas paid for: enabling panes from a fresh profile = click the Indicators menu rows
  (localStorage writes lose to the app's autosave, and orderflow.tabs.v2 `shown` owns pane
  visibility on boot); the toolbar `[title*=Zoom]` locator OPENS WINDOWS - wheel-zoom instead;
  sample DURING move chains or you test the wrong frames.

# 21z.47 - the legend's gray squares, found and dead (owner line above - the 21b artifact, re-reported)
- THE HUNT (tools/_shot47-mrk.mjs, kept): the chart render itself is CLEAN - dHigh plate + dash +
  85,197 axis chip all draw attached at rest, pan states clean, out-of-view levels drop cleanly
  (the y-out-of-clip check). The real squares were the LEGEND ROWS: app.js drawLegend painted an
  OPAQUE PALETTE.bg fillRect chip behind EVERY row (head lines, overlay rows, phone summary).
  Invisible on a quiet chart (ground on ground), but the moment a cluster column or marker dash
  slides under the legend, each row shows as a hard dark square: the "Auto Markers" plate
  half-swallowed the 37k cluster number, the "CPR" plate CUT the dHigh dash at its right edge
  (line resuming on the other side), the plates had ragged text-width edges, and they popped
  in/out while panning - gray squares at the top, on the row literally named Auto Markers,
  glitching as the chart moves. The 21b "toolbar plates" confirmation was a near miss; this is
  what he has been pointing at since 21b.
- THE FIX: legendChip() in drawLegend - the same ground as a horizontal fade: 0.9-alpha solid
  under the glyphs (the gridline-strikethrough fix these chips existed for is KEPT), then out to
  zero over a 26px tail. Head lines, overlay rows and the phone summary row share it. Nothing has
  a hard edge; a dash under the legend dims instead of breaking; cluster numbers stay readable.
- VERIFY vs prod: _mrk/r21z47f-*.png (dpr3, cluster columns forced under the legend by a drag):
  numbers readable, no boxes, no cut lines, 0 page errors, __REL 20261001l live. GATES:
  node --check; verify:legend/markers/mrktags/copy/colors/tdz green. PRE-EXISTING red (proven
  identical on a HEAD~1 worktree, NOT mine): verify:levels "6 failed" (stale tag-geometry asserts,
  the verify-frvp pattern again), verify:imports "19 broken" (verifier does not strip ?v= stamps),
  verify:eol (old deploy/*.service + tools/_*.sh CRs). BACKLOG: refresh those three verifiers.
- Stamps: app.js?v + __REL = 20261001l (lib import stamps untouched). Commit cf6b474, browser-only
  deploy (no restart), pushed.

# 21z.46 - the profile speaks his TradingView: palette, sizes, and the two artifacts he named (owner voice-note batch above)
- PALETTE (frvp.js DEFAULTS, owner's verdicts taken in order): rows now UP/DOWN split - volume:
  'Up/Down' (was Total) - in AMBER #c8862f up / BRICK #c0463e down inside the value area, muted
  #7a5226 / #75302b outside, light-ground variants in LIGHT_DEFAULTS; POC row takes pocColor mixed
  0.4 toward the ground (line keeps full strength). VAH/VAL lines plain blue #4d82d6 (Dashed kept),
  POC line red #f25c55 (Solid). The old slate/steel ramp and its "a default is nobody's opinion"
  argument are replaced - HIS opinion is the default now; Total/Bid-Ask etc. all still in the dropdown.
- LEVEL WIDTHS: vahWidth/valWidth/pocWidth (1-4, default 1) wired through level() -> crispStroke;
  dialog levelRow grew a 4th control (widthPick) for the three main levels only (developing pair
  stays thin on purpose). verify-frvp's door regex extended to the optional 4th key.
- LEVEL NAMES OFF: levelNames: false - the 9px VAH/VAL/POC words from 21z.36 answer to a new
  "Level names" Style switch (row between POC and Developing POC). level() gates the text on it.
- HOVER READOUT DEAD: the row hairline + the rowText tip label (his "4.63 million") removed -
  hoverPrice computation and the whole 55-line hover block deleted; g.cursor still flows for
  future drawings. Info label (showInfo) untouched - it is the reading, not a hover effect.
- DRAG WASH DEAD: drawFrvp's boundary block dropped the `if (active) fillRect` 5% wash that filled
  the span top-to-bottom while hovered/selected (his "gray field to the top and bottom"); the
  dashed boundary lines keep the full-height active affordance, nothing paints over the chart.
- TICKS PER ROW TRUTH (the real find): his TV "Row Size 500 ticks" = 500 x Bybit's 0.1 = a $50 row;
  THIS stack records $1 steps (/api/bars source.finest = 1 = the recorder's grid; the venue's 0.1
  exists nowhere in our pipeline), so 500 here meant a $500 row = the two slabs he shot. PROOF
  (tools/_shot46-frvp.mjs vs prod): TPR 500 -> step 500 / 2 rows; TPR 50 -> step 50 / 13 rows =
  his TV picture. Plumbing kept honest: rowStepFor's quantum is g.finestTick (server's finest
  grid; today = display tick, follows the recorder if it ever stores finer), Automatic still one
  display tick (Exo rule). NEW dialog note under Row Size (Ticks Per Row selected) states the grid
  and the translation - setChartTick(S.finestTick||cfg tick) pushed from app.js into
  drawing-dialog beside setPriceDecimals. DO NOT "fix" this by hardcoding venue ticks.
- LABEL FIELDS (his "LRekt/SRekt/OI aren't showing"): wired and LIVE - the probe read real numbers
  off prod (Delta OI -676k, SRekt 1.4k (2)); LRekt prints "-" only because ZERO long liquidations
  fired in the probed window (an honest dash, per the standing gate). The feeds load for any
  labelled profile since the frvpLabelOn wiring (oiKey/rektWanted). __frvpDiag gained labelRows
  (the ten fields as printed) + vx0/vx1 so probes can assert without reading pixels.
- GATES: node --check x4, verify:frvp green after updating two STALE asserts (the hover test
  asserted the readout exists - flipped to "cursor anywhere costs nothing, texts identical"; the
  bare-tags test still expected POC-only tags from BEFORE 21z.36 flipped showVah/showVal on -
  now asserts 3 tags in vah/poc/val colors; NEITHER was caught because 21z.36/.45 never ran
  verify:frvp - run it on any frvp lane), verify:copy, verify:colors, verify:tpo, verify:opacity,
  verify:templates, verify:tools green. verify-dialogs FAILS PRE-EXISTING: package.json names
  tools/verify-dialogs.mjs and the file does not exist - separate cleanup, untouched.
- PROBE: tools/_shot46-frvp.mjs (3 passes, throwaway profile, prod-safe): A default palette
  (r21z46-default.png), hover (r21z46-hover.png), boundary drag mid-stroke (r21z46-drag.png - no
  wash), B TPR 500 (r21z46-tpr500.png), C TPR 50 (r21z46-tpr50.png - the TV picture); 0 page
  errors. GOTCHA repeated: page.evaluate closures lose outer variables - pass args explicitly.
- STAMPS: app.js?v + __REL 20261001k; frvp.js/drawing-dialog.js imports 20261001b -> 20261001k.
  Commits cc1f984 + 38fbd19, browser-only deploys, no restart, pushed origin. His stored profiles
  pick the new defaults up only where he never overrode the old values (set() deletes defaults,
  optOf reads stored first - by design).

# 21z.45 - the engineer-clean detail pass: what a fresh eye squints at (owner: "details a user would look at and say oh wow an engineer built this")
- METHOD: screenshot-first magnifier, tools/_shot45-audit.mjs - six surfaces at dpr2 (full chart,
  axis close-up at the last-price tag, status bar, toolbar/legend, alerts manager, settings) plus
  the hub (tools/_shot45b-hub.mjs). Kept both. FINDINGS judged clean and left alone: axis
  close-up (9:33 countdown chip, flush tags), settings dialog (sections, help circles, breadcrumb),
  hub hero, status bar (Session/Tick grammar + the build stamp - owner's deploy-verify aid, left
  on purpose), toolbar's cryptic-but-tooltipped 123, dHigh/pdVAH chip accents (semantic).
- FIXED 1 - LEGEND CONFIG (app.js drawLegend stat row): "Delta Cluster" + "Text Delta" rode as two
  free segments with the row's standard 5px gap - the SAME rhythm as every label-value pair - so
  the config printed as a run-on statistic: "POC 84,690.0 Delta Cluster Text Delta". Now ONE
  slashed faint unit "Delta Cluster / Text Delta" (the reference's own grammar, and what the hub's
  app-shot always showed), and the pair stays home when the cluster is off (mode Void). Phone fold
  untouched (config was never in the first four segments).
- FIXED 2 - ALERTS EMPTY-STATE CTA (alert-list.js): "New alert" was btn ghost - the frameless verb
  meant for the THIRD slot in a footer next to a primary and an outline. Standing alone in an
  empty state it rendered as body text nobody would click. Plain outline btn now (.alw-empty .btn
  margin rule already existed). Verified: class btn, border rgb(72,72,72) 1px, screenshot.
- FIXED 3 - HUB META (deploy/site/index.html): "Bid x ask" -> multiplication sign, description +
  og:description, matching the hero lead.
- INFRA FIND (the big one): nginx's apex root is /opt/liquiditycharts/site - a mirror of
  deploy/site/ that NOTHING copied. The two had only ever matched since the last hand sync
  (09-26). The meta edit landed in deploy/site and the apex kept serving the old file. NOW:
  deploy.sh's remote script overlays deploy/site/. onto site/ on every deploy (copy, never
  delete - site/ carries old single-origin files deploy/site does not own), and the rollback tar
  covers site/ + deploy/. Manual one-time sync done on the box (diff IDENTICAL).
- STAMPS: app.js?v=20261001j (chart.html), alert-list.js?v=20261001j import in app.js; the
  alerts.js store import stays 20261001h in BOTH files (dual-URL hazard). Commit c38e13a,
  browser-only deploy, no restart, box build c38e13a.
- VERIFIED: verify:legend/copy/dashes/buttons green, node --check x2, local boot smoke 0 JS
  errors (static-server API 404s only), _shot45-verify.mjs ALL 9 PASS vs prod (stamps, sha256
  served==disk for both modules, hub meta, CTA class+border, 0 page errors), kept _shot44
  re-run: BANNER PASS + SEED PASS (hit 24px at the CPR wall, tap +1), errors none.
- GOTCHAS: read_files on deploy.sh kept saying "[outdated - see latest]" - use Get-Content
  ranges for that file. PS->bash key paths: use /c/Users/... form (backslashes get eaten);
  remote one-liners via `tr -d '\r' < script | ssh 'bash -s'` (CRLF chokes the box).

# 21z.43 - the alert banner loses the AI look; the alert seed moves off the price axis (owner: "100% AI generated content"; the + sat on the uttermost right of the axis where a hand heading for the scale kept arming alerts)
- BANNER (alerts.js toast() + style.css .alert-toast): rebuilt in the house surface grammar -
  flat --panel ground, 1px --line hairline, --r-surface radius (6px on tv), --t-sm/--lh-ui/--ui
  type, the toolbar's OWN bell (lucide('bell', 14) - icons.js export, matches the manager's
  empty-state bell) in --ink-dim, market name BOLD (600) like an OS banner names its app. DEAD:
  the glowing #ffd60a dot (box-shadow 0 0 10px!), hard #1c1c1e, 999px pill, 11/18px padding,
  34px shadow, 500 13px. A .alert-toast-host flex column (fixed top-centre, gap 8, pointer-events
  none; chips auto) replaces the `marginTop = below * 52` stack hack. Entry/exit 160/120ms on
  --ease; notify() passes sym for the <b>; behaviour kept (top centre, 6s, tap dismiss,
  role=status, browser shelf + title flash untouched).
- SEED (app.js): with a right-side column up (S.colEdges.cpr - CPR is his default), the + is its
  own 20px chip AGAINST THE CPR WALL'S LEFT EDGE: alertSeed() (next to axisTagPath, which it
  reuses - square side welded to the column, rounded side chart-side, readout-tag colours), hit
  box 24px (cursorPlusHit; probe hook globalThis.__plusHit added in draw). The axis readout tag
  drops its + entirely (axisTag's plus arg now false when a column is up); NO column -> tag keeps
  the + exactly as before (fallback untouched). Pointerdown handler unchanged - it only reads the
  hit box, so the move was draw-side only.
- LATENT BUG FIXED EN ROUTE: app.js imported alerts.js?v=20261001c while alert-list.js imported
  ?v=20260907m - TWO module records = TWO stores (the split-store failure MEMORY warns about).
  Both now ?v=20261001h. If dialog-created alerts ever "don't show on chart" or + alerts miss
  the list, THAT was why.
- STAMPS: app.js 20261001g->20261001h (chart.html; __REL stays 20261001g - it is a separate
  token and 21z.42 didn't bump it either); style.css + theme-tv.css 20261001h->20261001i in both
  htmls. Commit 1d88ae6 (probe shipped scrambled in it - see PROBE GOTCHA - fixed in the next
  commit).
- PROBE GOTCHA (new): editor insert_line at a guessed line number SLICES THE FILE mid-structure
  - part 2 landed inside boot(), leaving its tail after process.exit; node --check still PASSED
  (the scramble happened to stay balanced) and the module evaluated silently to exit 0 with no
  output. Anchor inserts on exact TEXT (unique tail lines of the block you're appending after),
  never on line numbers; verify with Get-Content head/tail, not --check alone.
- VERIFIED (tools/_shot44-alertbanner.mjs, kept, vs PROD, exit 0): banner - dot gone, bell svg
  present, bold BTCUSD, exact text, radius 6px (not 999px), ground == --panel token rgb(29,29,29)
  (not hard rgb(28,28,30)), border == --line rgb(42,42,42), no 34px shadow; seed - hit
  {x:1262,w:24} against cpr 1284 (welded, ~162px off the axis on a 1448 canvas), pointerdown on
  the chip places exactly one alert (LS 1->2); 0 page errors both parts. Screenshots
  _mrk/r21z43-banner.png (chip under the tab strip), r21z43-seed.png (+ at the wall, clean
  84,652 readout on the axis). Byte-verify: app/alerts/alert-list/style md5 == local; the two
  htmls match on disk - served md5 differs ONLY by the server's build-hash injection
  (?v=1d88ae6) onto unstamped assets - diff served vs /opt file on the BOX to see it.
- NEXT: unchanged - owner specifics (CPL look / measure tool / alert dialog), Telegram go/no-go,
  confirm the new banner + seed spot feel right. If the + chip reads too subtle against the
  wall, one-line tweaks live in alertSeed() (hairline border / brighter glyph).

# 21z.42 - the tab strip is iOS-clean (owner: "make it plain clean, like as little elements as possible ... like that iOS, Apple"; the two-tone tab read as three designs and a renamed "15" tab went "a bit acting weird" tiny)
- ONE LABEL, ONE COLOUR: the period chip (.tab-tf, dim ink beside the name's ink) is GONE from
  the desktop strip - tabs.js renders a single plain span: unnamed reads "15m BTCUSD Bybit"
  (full tabLabel, the old .replace(period+' ','') strip is gone with the chip), renamed reads
  EXACTLY the name. Dead rules removed from style.css + theme-tv.css (phone .mtab-tf untouched -
  its strip is its own drawing). Same ink on every tab, so the hover is one hover.
- GRABBABLE WIDTH: .tab gained min-width 72px + justify-content center - a tab renamed to "15"
  used to collapse to a sliver ("a bit acting weird ... easy to grab and hold and move around");
  now every tab is a uniform target and long labels grow past it (190px ellipsis unchanged).
- Rename flow itself audited and fine: dblclick -> in-tab input, prefill = current label with
  select-all, Enter/blur commits, Escape keeps, name wins over the composed label everywhere.
- VERIFIED (tools/_shot43-tabclean.mjs, kept, vs PROD, exit 0): 0 .tab-tf chips; unnamed label
  "15m BTCUSD Bybit"; named label "15"; minWidth 72px honoured (named tab width exactly 72);
  identical label ink rgb(152,152,152) on both; 0 page errors. Screenshot _mrk/r21z42-tabs.png.
  Stamps: style.css + theme-tv.css -> 20261001h in BOTH htmls (app.js untouched this round;
  tabs.js unstamped lib). Commit 64edd19.
- NEXT: unchanged - owner specifics (CPL look / measure tool / alert dialog), Telegram go/no-go,
  confirm the strip feels right.


# 21z.41 - TPO zoom-out: days no longer vanish (owner: "when I zoom out, all of the days disappear ... this screen goes dark")
- TWO BUGS STACKED. (1) 21z.40's microscope price zoom used the FULL requested factor per notch,
  but zoom() CLAMPS the count - in TPO chart mode the count wall is perSession*120 (576 bars at
  30m; TPO_MODE_MAX_PROFILES=120 is deliberate: "deeper than the window ever loads"), so past
  ~20 notches the time axis sat at its wall while the price window kept exploding x1.18 a notch:
  profiles shrank to nothing on a chart with no candles = "all of the days disappear", dark
  screen. FIX: the price moves by the EFFECTIVE factor (countAfter/countBefore) - full step in
  the open, a fraction at a soft wall, ZERO at a hard wall. Same guard in navAction zoomIn/Out
  (zoomPrice(fEff)) + zoomPrice refuses f~1. (2) Even bounded, the TPO layer itself then drew
  NOTHING at whole-history zoom: tpo-render's "READABLE OR NOT AT ALL" gate (frame cell floor
  2px; a session whose maxCount letters don't fit its slot is SKIPPED) rejected every session at
  once - 45 days, nothing drawn, the exact dark screen. FIX: tiered cells - readable floor when
  the slot allows it, otherwise a SILHOUETTE (cell = room/maxCount, floor 0.5px/letter; the
  shape is the reading at that depth); skip only below half a pixel. drawProfile gets the
  per-session cellW, not the frame one.
- VERIFIED (tools/_shot42-tpowall.mjs, kept, vs PROD, exit 0): 20 notches to the wall, 6 dead
  notches leave span EXACTLY frozen (81134.78 both sides), lit-pixel samples 2260 (dark) ->
  7465 (profiles drawn) with the threshold at 6000 so a dark screen FAILS; screenshot
  _mrk/r21z41-tpo-wall.png shows every day's profile across two months; verify:tpo green;
  0 page errors. Deploys: a44864b (app.js 20261001g) + 54258dd (tpo-render, unstamped lib).
- NEXT: unchanged - owner specifics (CPL look / measure tool / alert dialog), Telegram go/no-go,
  confirm TPO zoom-out holds on his machine.


# 21z.40 - the wheel zoom is a MICROSCOPE (owner: XO zooms "like an even field, like a microscope ... everything is even, not like it becomes taller or stretches"; ours read as "a linear or horizontal stretch")
- WHAT WAS WRONG: the wheel default was literally grid.wheelMode 'Zoom time axis' - the 21u rule
  froze the price scale after the time zoom (that killed the AUTO-FIT re-stretch, the real bug
  back then, but froze price = bars widen while price never moves = his "linear horizontal
  stretch"). XO's own settings dump in reference/ says mouseZoomToCursor: true - XO magnifies
  the whole field around the cursor. His "stretchy/taller" XO toggle maps to OUR Auto chip
  (re-fit to visible bars) - that stays.
- THE FIX: the default wheel zoom now scales the price window by the SAME step as the bars
  (1.15^(sens*mag), not the old hardcoded 1.12 - lockstep is what makes it EVEN), around the
  price UNDER THE CURSOR (frac = 1 - y/plotH; S.plot now publishes h: L.price.h at 21z.39's
  S.plot line). The window goes manual as it moves (auto-fit cannot re-stretch; Auto hands the
  fit back - unchanged). 'Zoom time axis' remains a cycle option = the old frozen behaviour.
  navAction zoomIn/zoomOut follow: zoomPrice(f) scales the window around plot-centre when
  manualScale (autoscale-on keeps the refit). New one-shot orderflow.migrated.wheelMicroscope21z40
  flips a STILL-SAVED 'Zoom time axis' -> 'Zoom both axis' once (saveSettings writes the whole
  declared group, so the old default was on everyone's disk - the settings.js default change
  alone would never have reached the owner); cycling the mode button afterwards sticks.
- Stamp 20261001f: chart.html __REL + app.js?v AND app.js's lib/settings.js?v (it IS stamped -
  20261001c -> 20261001f; check the import, not just the html, when a lib with a stamped import
  changes). __vp probe hook extended: lo/hi/manual/h join right/count/total.
- VERIFIED (tools/_shot41-microscope.mjs, kept, vs PROD after deploy, exit 0): span ratio
  1.3985 == count ratio 1.3985 (EVEN), anchor drift 0.05pt on a 617pt span (ANCHORED), manual
  unlatched, zoom-out mirrors, migration old-default -> both-axis + flag, time-only-by-choice
  still freezes (span 617.22 -> 617.22); 0 page errors across 3 boots. Deploy gotchas repeated:
  git push | Out-Null HID a failed push (origin stayed 39-notes) - push visible, verify
  origin/main == HEAD; batched ssh untar skipped once more - explicit UNTAR_OK + public bytes
  (stamp 20261001f, public app.js md5 == local, settings.js carries 'Zoom both axis').
- NEXT: unchanged - owner specifics (CPL look / measure tool / alert dialog), Telegram go/no-go,
  confirm the microscope feels like XO.


# 21z.39 - the tab strip swaps LIVE while a tab is dragged over it (owner: "it should be like an effect ... other apps ... switch places while I'm holding left click")
- HOW IT WORKS: during a native tab drag the frames are pointer-inert and the SHELL owns every
  dragover. The shell's own-strip branch (cell.dataset.id === dragFrom) now posts
  {t:'tab-hover', x} to the source frame and NO LONGER draws the translucent band - the parting
  tabs ARE the feedback (another panel's strip keeps the band; whole-panel drags keep the old
  top split). The panel answers: stripSlotAt(x) -> carryTo(slot) -> FLIP: record each tab's
  STATIC left (gBCR minus the transform being applied, so mid-glide reads are honest), splice
  through the existing onReorder (save+repaint), transform every moved tab back to where it
  was, then release - .tabs.reord arms the transform transition (160ms var(--ease)). The
  carried tab wears .tab.carry (opacity .45, cross hidden) = the slot the ghost is filling.
- TWO FRAMES, NOT ONE: the repaint rebuilds every button, and a transform released one frame
  later has no committed before-change style - Chromium SNAPS it. double-rAF before clearing.
- SLOT ARITHMETIC: slots count the strip AS DRAWN, carried tab included. No-ops are
  slot-shaped (slot===from || slot===from+1: own first half, or the next tab's first half);
  conversion to = slot>from ? slot-1 : slot. Bug #1 (caught by probe): the adjacency guard was
  on the converted `to`, which refused REAL moves (from 0, slot 2 -> to 1 = News to middle).
- STALE INDEX FIX: the carried tab is carried as an OBJECT (app.js carryTab, tabs.js carryRef -
  indexes shift under a live reorder, the object does not). releaseDraggedTab and the tab-taken
  path resolve TABS.tabs.indexOf(carryTab) first, so a drag reordered live then taken out can
  never splice a neighbour (probe: armed index and payload both say 0, tab actually at 2 - the
  right one leaves). Bug #2 (probe hook caught it): the tab-hover handler passed the RAW x as
  the slot; slot 200 -> flipReorder(0,199) -> length guard ate it silently.
- OWN-STRIP DROP: tab-return is now vestigial - the hover always did the work, and own-strip
  drops leave no dropHint so the shell's drop handler early-returns (dragend reads 'copy' from
  the real dataTransfer and keeps the tab). Kept as a fallback, sharing flipReorder.
  tabDragOut: setData now runs BEFORE setDragImage, and setDragImage is try/caught (a
  synthetic dragstart throws; the payload is what everything reads).
- Stamps 20261001e: chart.html __REL + app.js?v, chart.html+index.html style.css?v,
  index.html shell.js?v. lib/tabs.js carries no stamp (house rule). Commit 4e2c642, GitHub
  main = 4e2c642. Deploy BROWSER-ONLY: tar web -> scp -> untar /opt/liquiditycharts. GOTCHA
  REPEAT: the batched ssh untar silently didn't run once (empty output) - re-ran explicitly
  and saw UNTAR_OK; verify disk md5 AND public bytes for EVERY shipped file.
- VERIFIED: 6/6 md5 box == HEAD (chart.html, index.html, style.css, app.js, shell.js,
  lib/tabs.js); public chart.html carries 20261001e, public shell.js?v=20261001e, public
  tabs/style/app md5 == local, 200s. Prod probe ALL PASS: live swap + glide (rAF trace shows
  real matrices at 10ms), return, drop, abandon-cleanup, identity release; 0 page errors.
  Full web/ drift scan: every file matched (one phantom panel.css diff disproven - 95a987c8
  both sides; git-bash md5sum writes the `*` marker, normalize before diffing - AGAIN).
- Probe tools/_shot40-tabswap.mjs (kept): full synthetic lifecycle against the REAL shell.
  GOTCHA: a synthetic DataTransfer's dropEffect never sticks (reads 'none') - test the move
  release through the shell's real tab-taken message, not dragend. Old _shot21z32 probe: its
  before/after length invariant breaks when its fresh profile starts at 1 tab (it clicks +,
  then compares 1 vs 2) - the observed reorder [New Tab, BTCUSD Bybit] was correct; NOT a
  regression.
- NEXT: unchanged - owner specifics (CPL look / measure tool / alert dialog), Telegram
  MTProto + X cookies go/no-go, confirm he feels the swap live.


# 21z.38 - the instrument picker, de-AI'd (owner: "make it cleaner ... it's something in there")
- SCREENSHOT-FIRST (tools/_shot39-picker.mjs: opens the picker on prod, shoots rest/search/hover,
  dumps real getComputedStyle boxes + a live :hover probe). MEASURED tells, not vibes:
  1. TWO CORNER VOCABULARIES: the search was a 999px capsule and the venue pills 999px capsules
     while every acting control in the window takes var(--r) - against the house's own "one
     radius; the capsule survives on TAGS only" law. Search now var(--r) on the panel-2 ground
     (still the 36px headline rung, still no edge until hover); pills var(--r).
  2. PILLS SHOUTED: venue filters at button-default height read as a row of sign-up buttons
     above the list. Now the dense rung: height 24 (--c-sm), 11px, pad 0 10px, hairline kept.
  3. WALLPAPER GLYPHS: a dim star on EVERY row and a download arrow on EVERY row said nothing
     four hundred times. Both are hover state now (opacity 0 at rest; row hover / .on /
     focus-within reveals) - the desktop file-list grammar. Live probe: star 0 -> 1 under a
     real mouse; instant rows carry no glyph at all.
  4. DEAD HOVER: rows answered the cursor with ink alone; now the house 4% ink ground
     (color-mix), and the current row keeps --sel and nothing louder.
  5. Spacing retune: searchwrap 10/12/8, pills gap 5 + pad 0 12 8, cols 6 8 12, col 0 6,
     colhead 4 8 8, tabs pad 0 12. Phone picker untouched (its .iprow classes are separate).
- windows.css ?v=20260926m -> 20261001d (chart.html). Commit 90b973b, GitHub main = 90b973b.
  Deploy BROWSER-ONLY (tar windows.css+chart.html -> scp -> untar; no restart, streams kept).
  VERIFIED: public chart.html carries 20261001d; public windows.css md5 == local (8c157311);
  prod probe: metrics landed, hover probe green, 0 page errors; shots _mrk/r21z38-*.png.
- GOTCHA: git-bash ssh HANGS when driven from the Cline shell (no tty) - use Windows OpenSSH
  (ssh.exe) with -o BatchMode=yes and the key at ~/.ssh/liquiditycharts_ed25519. PS eats
  backslashes in GIT_SSH_COMMAND: use forward slashes (C:/Users/...).
- DRIFT SCAN (the session rule): caught the SAME SIX files as 21z.37 (mobile.css, panel.css,
  newtab.js, views.js, watchlist-view.js, wheel-picker.js) STALE ON THE BOX - 21z.37's fixes
  never fully reached it. Re-shipped from HEAD (lc21z38b.tgz), re-scan: 132/132 identical;
  public mobile.css md5 69604f06 == HEAD. When diffing, normalize md5sum's '*' (Windows) vs
  ' ' (box) marker or every line reads drifted.
- NEXT: unchanged - (1) owner specifics on CPL look / measure tool / alert dialog; (2) go/no-go
  on Telegram MTProto push + X cookies; (3) confirm he sees the cleaner picker; (4) pub24 via
  sed 's/lc21z23/lc21z24/g' /tmp/pub23.sh when a JS batch needs publishing.


# 21z.18 - the mountain cap + symmetric column resize
- MOUNTAIN CAP (cpr.js): the profile row's width was (row/maxTotal) * barSpan - the longest row
  took the WHOLE column, so the shape read as one maxed bar with slivers and relative sizes were
  unjudgeable. The tallest bar now tops out at PROFILE_HEADROOM = 0.76 of the span; the profile
  reads like a mountain and the numbers keep their lane (they sit past the bars' new tips).
  BOTH columns draw through this one function (drawCpr), so CPR and CPL are capped alike.
- CPL/CPR RESIZE PARITY: the CPL column was capped at 35% of the plot while the CPR got 40% -
  the asymmetry behind "cpl isnt adjusting same as cpr". Both 40% now, and the seam-drag
  ceiling rose 420 -> 560px (the % cap still bounds on narrow windows).
- VERIFIED on prod: _chkcols21k6 - cpr 1464->1514->1354 across drags, cpl 90->170, 0 page
  errors; deploy 3886ec7 + stamp 73a4af2 (app.js?v=20260926b, __REL 20260926b) browser-only,
  public 200. GitHub main = published past 73a4af2.
- NEXT: (1) POLYGON_API_KEY; (2) Telegram push session for true ms; (3) X session #2 rotation;
  (4) settings-dialog visual pass (screenshot-first); (5) verify:css unstyled list standing debt.

# 21z.19 - CPR/CPL cleanup audit (owner: "see if we are missing or can make something else cleaner in there")
- Screenshot-first (new probe tools/_shot21z18-cplclean.mjs, before/after crops in _mrk/r21z18-*).
- THREE finds, all fixed:
  1. LABEL STRIP ON THE WRONG SIDE (cpr.js barOrigin): the flipSide:false branch reserved the
     numbers' labelW strip on the ORIGIN side, so those columns' bars floated labelW pixels off
     the candle boundary - a dead strip between the column and the chart, contradicting the
     FLUSH-TO-THE-CANDLES note right above it. Now the strip is taken from the away side for both
     orientations (barOrigin = flipSide ? gutterX+gutterW : gutterX); bars run flush and got
     visibly longer on the same 90px default (~30px -> ~55px on the widest row).
  2. PERIOD CANDLE PINNED TO THE WRONG CORNER (cpr.js cx): hardcoded gutterX+gutterW-6 - correct
     while the CPR parked edgePad short of the wall, silently wrong once 21k.22 sat it flush: for
     a flipped right column the candle ended up on the far wall, on the bars' bases. Now
     flipSide-aware: the TIP end for both columns (flipSide ? gutterX+labelW+6 : gutterX+gutterW-6),
     clear of every row by the mountain cap's headroom, next to the numbers.
  3. CPL HAD NO SEAM CLIP (app.js): the CPR draw wraps in "NOTHING CROSSES THE SEAM" per-frame
     clip; the CPL drew raw, so mid-drag a row could spill onto the candles on the left. Same
     save/rect(0,0,cplW,clipBottom)/clip/restore wrap.
- ALSO CONSIDERED, left alone: short-numbers default (his columns run FULL numbers on a 90px
  column - the 50% strip cap already bounds the squeeze; flipping a persisted default changes
  nothing for him and a look call is his); CPL background/themeOverride hardcodes (deliberate
  minimal CPL); VA/POC/edge-line parity (already symmetric).
- VERIFIED on prod: before/after crops (bars flush + longer, numbers clean), seam drags exact
  (cpr 1464->1354, cpl 90->170), 0 page errors, 200. Deploys 45b3524 + stamp 51129bc
  (app.js?v=20260926c, __REL 20260926c - app.js changed twice, stamp bumped each time).

# 21z.20 - CPL IS AN OVERLAY (owner: "cpl is moving whole chart it should be overlay like cpr that what i mean")
- ROOT CAUSE: the 21k.22 overlay conversion stopped halfway. barsW/geomBase.left/S.plot were
  converted (no cplW), but the time<->x MAPPERS still added cplW to every position:
  xOfTime (prints) 4448, xOfBar (events) 4480, geom.xOfTime's at() 4719, timeOfX inverse 4733,
  plus the renderer call sites Liq.render left 4970, drawBookLines left 5000, footprint cell x
  5497, and the time-axis label clamp 6632. cprW never entered any of that math - which is
  exactly why the CPR slid as an overlay and the CPL dragged the whole chart.
- FIX: cplW removed from all of it. Candles span [0, barsW); the CPL column COVERS the leftmost
  ones; resizing slides the column over the chart. The legend still docks at cplW so it never
  hides under the column (chrome, not chart). Time-axis labels clamp to the plot edge now (the
  CPL's gutter does not cover the axis lane).
- VISUAL SIDE EFFECT: one-time ~cplW-px leftward shift of the candles on first load of this
  build (90px more bars on screen; the CPL sits over the leftmost ones) - same change the CPR
  overlay made when it landed.
- PROOF (new tools/_chk21z19-cploverlay.mjs): CPL seam +80 -> colEdges.cpl 90->170 exactly,
  __vp IDENTICAL, and before/after crops of a fixed mid-chart region are pixel-equal (only the
  column's coverage and the crosshair under the parked pointer differ). 0 page errors. Also
  swept web/lib/*.js for cplW: zero hits. Deploy 1233fa0, stamps app.js?v=20260926d +
  __REL 20260926d, public 200.

# 21z.21 - chrome de-AI pass (owner: upper bar + side panels, "new visitors notice ai flaws in the looks")
- SCREENSHOT-FIRST: new tools/_audit21z21-chrome.mjs - full-page shot + computed-style inventory
  of every control in the top 70px and the 330px side columns, grouped into style variants.
  FINDINGS: controls inheriting UA 13.33px font (.tool/.navbtn - svg-only, no visual harm),
  radii 0/2/4 split and two active fills - ON INSPECTION deliberate (rail key-cap ring vs axis
  micro underline are the owner's own specs), NOT touched. The real tells, fixed:
  1. FRVP was the one BARE WORD on an icon+word row (the row's own comment states the grammar).
     Now icon+word with the dprange corner-brackets glyph ("drag a range" before it is read).
  2. "Tick ×" stepper: the multiplication sign read as a typo asterisk at 11px - .cap .lbl
     stepped to opacity .5 so the word carries.
  3. Legend "CL: Delta / TXT: Delta" -> raw mode name + "Text Delta" (TXT read as a typo; the
     cluster value names itself, first pass that prefixed "Cluster" DOUBLED the word -
     chart.clusterMode is literally "Delta Cluster" - caught on the verify shot, fixed).
- VERIFIED on prod: shots r21z21-full/-legend.png - FRVP glyph in, x dimmed, legend reads
  "Delta Cluster Text Delta" clean. Gates green. Deploys ee48af9 + 678d6d6, stamps
  app.js?v=20260926f / __REL 20260926f, public 200.
- STILL OPEN (next visual passes, screenshot-first): settings dialog (the queued "feels ai and
  cheap" pass), watchlist + news panels chrome, hover/active parity sweep, the axis-corner
  micro buttons. The 21z.6-era queued note "labeled groups, tooltips for the cryptic" is now
  half-done (Tick/123 explained here); tooltips on 123 remain title-only.

# 21z.17 - the settings keys all round-trip; the two red gates are green
- RAN THE SETTINGS GATES and both red ones were REAL bugs:
  * verify:cfgkeys (4 mismatches): drawFpbs READ fpbs.minTextBarW that nothing passed - the FPBS
    zoom floor was permanently the default with no setting to move it. Wired end to end:
    settings.js field (num, default 14, 4..80), rows in settings-layout FPBS page AND the
    indicator dialog, passed at app.js's drawFpbs call. drawOi was HANDED source/sourceSymbol/
    fromNote it stopped reading when the pane header went static - args and the recording-since
    computation removed from app.js.
  * verify:hidden (3): .nw-pill-pct could not hide - news.css's `display:inline !important`
    (same-type-as-symbol rule) beat the hidden attribute, so a stale pct showed when the quote
    had no change. `.nw-pill-pct[hidden] { display:none !important }` added; the attribute wins.
  * verify:fields still lists 4 (ipp-search radius, nw-searchwrap height/radius/focus) - those
    are the DELIBERATE pill shapes the owner approved in the 20z polish; documented, not fixed.
- STAMPS: news.css 20260926a (chart.html AND index.html), app.js?v=20260926a + __REL 20260926a.
  Deploy bf7a6fa browser-only, settle green, public 200, served bytes verified.
- The settings-menu VISUAL pass (his "feels ai and cheap") is the next round's main: same recipe
  as the desk (one surface, hairlines, flat controls, uppercase micro-heads), starting with a
  screenshot of the open dialog.

# 21z.16 - the 2028 wall was the DATE PICKER, and every route into the future is now probed
- THE REAL BLOCKER: syncDateInput set `di.max = todayUtc()` on the hidden #dateInput - the one
  control the period menu's "Go to date" opens REFUSED every future date before this code ran.
  Removed. The date change handler now splits: a FUTURE date (t > today UTC) is a DRAWING
  SURFACE - S.followNow=false, S.date stays today, and the view PANS the unbounded axis via
  Tools.barIndexOfTime(t) -> setRight((total-1)+idx, 'go-to-date') - so the axis reads 2028 with
  today's tape loaded behind and levels drawable there; today/past keep loadBars() as before.
- THE PAN PATHS WERE (AND ARE) CLEAN, proven per-path on prod BTCUSD by the kept
  tools/_future21z16.mjs: drag +0.75 screens, shift+wheel +1.25, deltaX wheel +0.75, date jump
  +15,075 screens (right=62496, traceWhy 'go-to-date'), 0 page errors. OVERSCROLL=Infinity and
  clamp() has no auto-pin (the comment says so in caps). If HE still hits a wall: his tab is
  running old JS - relBeat reloads on build change and has bumped on every deploy since 09-23,
  but the session it boots in needs ONE full app restart (not a refresh) to gain the heartbeat.
- STAMPS: app.js?v=20260925c + __REL 20260925d (chart.html). Deploys ee42597 + probe fix
  43d56174, browser-only, public 200, served bytes verified. GitHub main = 43d5617.
- NEXT: (1) POLYGON_API_KEY; (2) Telegram push session for true ms; (3) X session #2 rotation;
  (4) the clean-surface pass continues; (5) verify:css unstyled list is standing debt.

# 21z.15 - one settings grammar, a picker that hides nothing, alerts that wait to be asked
- SQUAWK SETTINGS HAD THE DESK FEED BLOCK TWICE (my 21z.10 insert orphaned the original) - cut.
- ONE SETTINGS GRAMMAR: the desk's segmented() now emits the NEWS panel's own nw-seg/nw-segbtn
  classes (squawk.css's home-grown sq-seg rules deleted) - a control in the desk and the same
  control in the feed panel are pixel-identical by construction, mobile rules included.
- INSTRUMENT PICKER (owner: venues cut off at the right, no way to scroll on PC): the pill row
  now shows only venues WITH a feed - thirteen pills cut to the served few (star + Bybit, Bybit
  Spot, Hyperliquid, Coinbase; the search box still reaches every venue's catalogue, per the
  file's own note) - and .ip-pills gained flex-wrap so nothing can ever hide past the edge again
  (windows.css). Stale first paint (empty catalogue) keeps ALL pills: served.size guard.
- ALERT SELF-PLACING FIXED (app.js): the crosshair tag's + hit box was the whole 22px tag column
  at FULL tag height PLUS 4/6px padding - and the tag follows the pointer, so a stray click
  anywhere near the price axis dropped an alert nobody asked for. The box is now 20x20 centred
  on the + glyph, click test exact.
- ALERT STORE WAS SPLIT IN TWO: alert-list.js imported ./alerts.js?v=20260905a while app.js
  imported ?v=20260907m - two URLs, two module instances, two stores (the exact hazard the
  20c note warns about). One store again: alert-list now imports 20260907m. Both imports bumped
  to 20260925a in app.js (alert-list + instrument-picker) since those files changed.
- ALERTS POLISH (windows.css ?v=20260923a -> 20260925b): the two raw classes got rules -
  .al-custom-date (tabular numerals in the custom expiry field) and .alw-help (the manager's
  empty-state help line, centered, faint). The rest of the al-/alw- grammar was already the
  system's (field role, hairline seps, quiet bin) - the "cheap" read was the unstyled bits.
- STAMPS: windows.css 20260925b, squawk.css 20260925c (chart.html AND index.html), squawk-view
  20260925c (news-view.js), instrument-picker 20260925a + alert-list 20260925a (app.js),
  app.js?v=20260925b + __REL 20260925c (chart.html). Deploy 11b33af was BROWSER-ONLY (no
  restart, streams kept), settle green, public 200; served bytes verified for all five files.
- NEXT: (1) POLYGON_API_KEY; (2) Telegram push session for true ms; (3) X session #2 rotation;
  (4) continue the clean-surface pass (news panel next is his likeliest pick); (5) verify:css's
  pre-existing unstyled list (lp-*, pick-*, sq-stack, wl-del-label, wp-foot) is a standing debt.

# 21z.14 - the grey-on-refresh bug, honest window buttons, calmer desk
- GREY ON REFRESH, TWO TEETH, both fixed (squawk-view.js): (1) `armed` was PERSISTED, so one
  pressed "Stop the voice" came back grey on every refresh forever - armed now boots TRUE every
  visit; Stop is a SESSION MUTE (until refresh), volume/speed still persist, the stored `armed`
  field is simply no longer read (no key bump needed). (2) The toolbar Squawk DOT never got its
  initial class until the first onChange - initialized immediately, so it is teal at first paint.
- WINDOW BUTTONS ANSWER THEIR STATE (window.js): collapse swapped nothing (a click that acts but
  never looks different IS the "minimize icon bug") - bMin now swaps minus/chevronUp + tooltip
  Collapse/Restore; bMax swaps maximize/minimize + Maximise/Restore. window.js itself stays
  UNVERSIONED on purpose: 23 files import './window.js' unversioned, and stamping one importer
  would fork the module (two window managers). It has always shipped unversioned.
- CALMER CHROME (squawk.css, stamps ?v=20260925b on chart.html AND index.html + squawk-view
  ?v=20260925b in news-view.js + __REL 20260925b): arm button is a flat filled quiet button when
  off (panel-2, no outline) and flat teal when on (no color-mix-vs-panel hover games); the pill
  lost its border (bg tint only, still says SPEAKING live); settings panel is ONE surface with
  the desk (panel bg, hairline top+bottom) instead of a second grey box; group labels are
  uppercase micro-labels; segmented control unboxed (joined quiet pills, selected = tinted).
- VERIFY: node --check + eslint clean on both lib files; verify:css exits 1 on a PRE-EXISTING
  unstyled-class list (lp-*, pick-*, sq-stack, wl-del-label, wp-foot - none touched this pass);
  deploy d43cb9d was a BROWSER-ONLY deploy (no server files -> no restart, streams kept) and the
  served chart.html/squawk.css/squawk-view.js all carry the new stamps. PUBLISHED.
- NEXT: (1) POLYGON_API_KEY -> wire + websocket; (2) Telegram push session for true ms
  (api_id/api_hash + one login code); (3) X session #2 rotation; (4) the site-wide clean-menu
  pass he asked for ("same for other menus") - next sessions should keep going surface by
  surface with the same recipe (one background, hairlines, flat controls, state-honest icons).

# 21z.12 - the ground lane translates, and the tape tightens to 30s
- TRANSLATION AT INGEST (src/news/translate.ts): Arabic/Persian titles go through Google's public
  translate endpoint (gtx, no key) before the junk chain, the tagger and the impact scorer.
  needsTranslation = latin-letter ratio < 0.7, so English titles cost ZERO requests; content-hash
  cache (4k entries) + 4-way concurrency + 6s timeout; a failed translation KEEPS THE ORIGINAL
  (row still files, voice stands down on it). RawItem ids are seed-based, so rows keep stable ids
  across restarts and pre-translation rows just age out at midnight. LIVE PROOF: Alibk3 post hit
  the tape in 3.7 SECONDS, translated: "Satellite images show direct hits at Fahd base in Taif".
- ESCALATION VOCABULARY in HIGH_IMPACT: air defenses, sirens sounded/heard, shot down, interceptors
  launched, UAVs, drone (strike/activity/spotted), DIRECT HITS (the Taif headline scored low until
  this was added - fixture now in verify:news).
- CADENCE: all 7 public-page Telegram channels (walter, FJ, osint, mes, alibk3, alfaqaar,
  iraninarabic) 60/45 -> 30s. Average ground-lane latency now ~15s worst-case ~30s + translate
  (~0.3-1s when non-English). X rows stay budget-bound (firstsquawk@60 - tightening it busts the
  50-reads/15min account budget, that is the 2nd-session lever). EDGAR stays 15s (SEC fairness).
- THE HONEST MILLISECOND ANSWER: polling cannot go below its interval; true ms = PUSH. Two paths:
  (1) Telegram MTProto user session (GramJS) - channel posts arrive in ~100-300ms, needs the owner
  to create api_id/api_hash at my.telegram.org and approve one login (same trust model as the X
  cookies); (2) Polygon websocket once POLYGON_API_KEY lands. X cannot stream without paid API.
- VERIFY: verify:news green (77 sources, 12 impact fixtures); tsc clean except the KNOWN
  squawk.ts 'seen' pre-existing; intel probe incl. live translate from the PC ALL GREEN; deploy
  cd88672 (translation) + the direct-hits fix settle 5/5, public 200. Translated rows confirmed on
  the live tape. PUBLISHED via tools/_publish21z11.sh (bundle route).
- NEXT: (1) POLYGON_API_KEY -> wire + websocket; (2) Telegram push session if he wants true
  milliseconds on the ground lane (ask him for api_id/api_hash + one login code); (3) X session #2
  rotation; (4) watch gtx rate behavior over the first days (cache misses only, low volume).

# 21z.13 - Solid Intel off the breaking lane
- REMOVED at the owner's call ("solid intel a bit bs retail dumbo news maybe remove it"):
  'x-solidintel' out of X_DEFAULT_ON (seven -> six handles; single-file lane cycle 23s x 6 is
  about two-eighteen now, and its 360s slot stops spending the 50-reads/15min account budget on
  recaps) and out of VOICE_WIRES. The registry row stays, off by default, with a note saying why
  and that it can be re-enabled by hand. LIVE: boot log "X: reading 6 accounts", sources endpoint
  polled:false. Deploy e2acc18, settle 5/5, public 200.

# 21z.11 - the institutional wires + the impact floor + the ground lane
- SEC EDGAR 8-K LIVE: SourceKind 'edgar'; fetchEdgar in poller.ts polls browse-edgar getcurrent
  atom every 15s under the DECLARED UA (Source.ua, SEC_UA in sources.ts - SEC blocks generic
  agents). Titles CIK-joined to tickers via sec.gov/files/company_tickers.json (secCikMap, daily
  TTL, 8004 CIKs, boot log "[news] sec roster"); only BY_SYM chartable companies become rows,
  title prefixed $TICKER so the tagger does the rest. noVoice + gate:'news' (ticker rows, silent
  on the desk). Health live: ok, fails 0; rows land as chartable 8-Ks file.
- POLYGON ARMED: SourceKind 'polygon', /v2/reference/news adapter, tickers ride the title as
  cashtags, guid polygon:<id>. OFF until POLYGON_API_KEY is in the service env; startNews turns it
  on BY ITSELF when the key appears (same principle as the X accounts). Owner has not supplied the
  key yet. When he does: put it in /etc/liquiditycharts.env (EnvironmentFile), restart.
- IMPACT FLOOR (the "no low impact" ask): impactOf(title) in sources.ts scores high/mid/low off
  HIGH_IMPACT/MID_IMPACT regexes (prints/rates/halts/war/hacks/deals = high; fed-talk/earnings/
  launches = mid; everything else low; OPINION/ANALYSIS/Breakingviews prefixes forced low).
  SquawkConfig.minImpact = 'high'|'mid'|'low', DEFAULT 'mid' -> the desk drops low-impact rows in
  BOTH lanes; 'high only' for emergencies-only mode. Settings panel "Min impact" segmented
  (squawk-view.js; live settings endpoint carries minImpact:'mid'). Arabic lines score low (the
  scorer reads English) so the Arabic ground desks stay on the tape, never on the voice.
- GROUND LANE: four OSINT telegram channels at 45s on the public-page reader, world beat, ON the
  voice lane above the floor: mideastspectator (@Middle_East_Spectator), alibk3 (@Alibk3),
  alfaqaar (@Alfaqaar313), iraninarabic (@IraninArabic, Arabic). OSINT itself 90s -> 45s.
  Live: all four polled, 0 fails, rows on the tape within ~seconds of posting.
- WATCHERGURU OFF THE VOICE LANE (owner: "i dont have bs news like watcher guru") - the row stays
  on the ticker. First Squawk kept; flag the inconsistency next time noise comes up.
- VERIFY: verify:news green (77 sources, +9 impact fixtures, new kinds gated; 30s-poll floor
  exempts edgar/polygon; edgar row must carry the UA); intel probe tools/_intel21z10.ts ALL
  GREEN; typecheck clean except the KNOWN pre-existing squawk.ts 'seen' error (now at :209) and
  the liqmap/server ones. Deploy shipped TWICE (97aacb4, then a0a5dac after the ground lane -
  the first run "aborted" client-side but LANDED; the script's cooldown batched the second).
  settle 5/5 x2, public 200. PUBLISHED to GitHub via the VPS fresh-clone route (local push cannot
  read the repo; bundle -> scp -> /tmp clone -> push; tools/_publish21z11.sh). Local origin/main
  ref is stale by design - GitHub main IS a0a5dac.
- NEXT: (1) POLYGON_API_KEY from owner -> wire lands itself; (2) X session #2 rotation (cookies
  in hand, x.ts single door, per-session budgets); (3) if EDGAR rows read too raw ("8-K - Company
  (CIK) (Filer)"), a label pass could pretty the title; (4) impact tiers are regex - first week
  of miss feedback should tune HIGH/MID (fixtures live in verify:news).

# 21z.10 - the desk lane + the semis noise gate
- THE DESK LANE: SquawkConfig.lane = 'breaking' | 'all', DEFAULT 'breaking'. handle() now skips
  any item whose src is not in VOICE_WIRES (sources.ts) when the lane is breaking: the audio
  squawks (firstsquawk/walterbloomberg/financialjuice/watcherguru/osint), their X originals
  (zerohedge/solidintel/kobeissi/aggr/unusualwhales/lookonchain), the wires (reuters/ap/
  bloomberg x3/cnbc/benzinga/forexlive/investing), econcal, trumptruth, coindesk, theblock.
  Journalism (axios/fortune/forbes/ft/barrons/semafor/aljazeera/bbc/semis-analysis feeds) stays
  ON THE TICKER, out of the audio lane. Settings panel: "Desk feed - Breaking wires/Everything"
  (squawk-view.js; server validates lane in updateSquawkSettings; loadConfig accepts it).
  HIS SAVED CONFIG HAD NO lane FIELD -> defaults to breaking, so it is live for him immediately.
- SEMIS NOISE GATE: Source.gate = 'market' | 'news' (types.ts). prnewswire + the three off PR
  rows are gate:'market' (the isMarketRelease whitelist); tomshardware is gate:'news' =
  isConsumerNoise drops reviews/deals/build guides/gaming laptops/listicles at the door
  (isConsumerNoise in sources.ts, applied in poller's admission for noVoice rows). The semis
  section now reads like a tape of launches/supply-chain/corporate news, not a shopping guide.
- VOICE PICKER (last round's .sq-vlist) + these new controls ride squawk-view.js?v=20260924d
  and __REL dc (stamps rolled THIS time; see 21z.9b for what forgetting costs).
- VERIFY: typecheck clean for the touched files (squawk.ts:201 'seen' remains the known
  pre-existing error); eslint clean; verify:news green (71 sources); twins probe ALL GREEN;
  deploy RESTARTED (src change), settle 5/5, public 200; live settings endpoint carries
  lane:'breaking', voice 'andrew', 7 voices. origin/main = 2e7a710.
- NEXT: (1) second X session -> rotation (the 20s-class latency lever, standing offer);
  (2) PR wires own tab if the ticker still buries breaking rows; (3) if he wants MORE than the
  breaking wires read, the lane switch is one tap in the desk settings.



Owner: "INTEL: bla bla" rows wear a wrong INTC pill ("or is it inflation risks?" - no), and
FinancialJuice + First Squawk repeating each other is "pure noise". SHIPPED 84a819e, LIVE.

# 21z.9c - the INTEL label + the squawk twins
- THE INTEL MYSTERY, SOLVED WITH THE ARCHIVE: the rows are First Squawk-style flashes labelled
  "INTEL: ..." - intelligence/flash shorthand from a crypto aggregator - and the name-matcher
  read the label as Intel Corporation. Not inflation: MACRO_WORDS never tag assets. FIX in
  tag.ts's name pass: a match followed IMMEDIATELY by ':' is the wire-label form, so 'intel'
  stands down there (a whole day of "INTEL: ECB launches...", "INTEL: Iran on highest alert..."
  wore wrong INTC pills). Real Intel news still tags: "Intel" bare, "Intel Corp", $INTC, INTC.
  Probe: tools/_intellabel.sh (label rows in archive), tools/_twins21z9.ts (kept, includes the
  tag fixtures).
- SQUAWK TWINS: financialjuice + firstsquawk (+ walterbloomberg) are transcriptions of the SAME
  audio squawk, and one event arrived twice wearing each other's words ("RATES ON HOLD" vs "NO
  CHANGE TO RATES"). sameStory gained a `relaxed` mode - two shared significant words and half
  the shorter line, instead of three and seven tenths - applied ONLY to the twin pair
  (areTwinWires in sources.ts; wired into all four near-duplicate sites in store.ts: stream,
  scrollback, ring rebuild, nearDuplicate). THE VETOES STILL WIN relaxed: different figures
  (25bp vs 50bp), negation, direction opposites, different instruments - a real follow-up with
  new information stays its own row. New OPPOSITES: hold/hike, hold/rise, hold/cut, unchanged/
  hike... ("rates on hold" vs "may need to rise" was the pair that taught us). Probe
  tools/_twins21z9.ts ALL GREEN; verify:news green (71 sources).
- WatcherGuru speed: its Telegram mirror already polls at 60s - the delay is WatcherGuru itself
  being a re-poster. The fast raw lanes are firstsquawk@60s + walterbloomberg/financialjuice@
  60s. LiveSquawk/RANsquawk have no public Telegram mirrors (measured: t.me/s/ pages empty
  against WatcherGuru's 20 msgs). Real 20s-class speed = second X session (rotation build ready)
  or a paid wire.
- VERIFY: tsx probes ALL GREEN; verify:news consistent; deploy restart + settle 5/5; public 200.



Owner, after 21z.9: the Semis & AI chip "isnt on by default and doesnt save progress when i
reload", the wire "repeats some news", and WatcherGuru "is slow and trash, i need the actual
source". ROOT CAUSE OF THE FIRST TWO-ISH: **I shipped 21z.9 without rolling the view stamps** -
newtab.js still imported news-view.js?v=20260924a (pre-chip code), news-view imported
squawk-view.js?v=20260924a (pre-radio-picker), squawk.css stayed 20260924a (unstyled rows).
He was running the OLD app. Fixed in 04babe0: news-view.js?v=20260924b, squawk-view.js
?v=20260924b, squawk.css?v=20260924b, __REL cz->da. THE RULE, WRITTEN WHERE I WILL READ IT:
**every web/lib/*.js and *.css edit means rolling its ?v= in the importer AND __REL - before
deploy, not after.** The importer for news-view/squawk-view is NEWTAB.JS line 35-38 (the
hardcoded per-module stamps the memory warned about). Persistence itself was never broken:
the chip state saves to localStorage orderflow.news.semis.v1 and restores - it just was not
in the code he was running.
- REPEATS: store.ts's near-duplicate merge skipped SAME-SOURCE pairs ("the exact key's job") -
but a source reposting its own line with one word different ("UPDATE", tightened sentence)
evaded the exact key too. That skip is gone; sameStory (figures veto, opposites, actors,
instruments, 0.7 coverage) now judges every pair, so self-reposts merge while genuine
follow-ups with new numbers stay their own rows.
- SPEED: LiveSquawk/RANsquawk have NO public Telegram mirrors (t.me/s/ pages 200 with zero
messages - calibrated against WatcherGuru's 20), so the fast-lane roster stands as is:
firstsquawk 60s, watcherguru/financialjuice/walterbloomberg TG 60s, osint mirror. The real
"actual source" speed needs the second X session (rotation build ready to go) or a paid wire -
free options were all measured and are off rows with the numbers on them.
- VERIFY: verify:news green (71 sources); served bytes checked (da + 20260924b + SEMIS_SYMS in
served news-view.js); watcherguru healthy. origin/main = 04babe0.



Owner scalps INTC/AMD/NVDA/AVGO/Cerebras, wants AI+semis news, proper filters, and asked if
the voice picker looks cheap (it did). SHIPPED 028c1c1, LIVE and probed.

# 21z.9 - the semis-and-AI lane + native voice picker
- FIVE FEEDS ADDED (all probed fresh from the box before entering the registry): tomshardware
  (volume row, 20+/day, noVoice - a gadget launch an hour would own the desk), hpcwire,
  servethehome, morethanmoore (Ian Cutress), semianalysis (Dylan Patel). 71 sources now.
- "SEMIS & AI" CHIP in the news view's chip row (news-view.js): filters rows by matched asset
  in SEMIS_SYMS (NVDA/AMD/INTC/AVGO/TSM/MU/SMH/SOXL/ARM/CBRS...) OR headline word
  (SEMIS_WORDS: ai/gpu/chip/semiconductor/foundry/hbm/cerebras/data center...). Persisted via
  localStorage key orderflow.news.semis.v1. The rows carry `assets` so the filter is exact on
  tickers; the word regex catches the stories the tagger misses.
- VOICE PICKER REBUILT native-style (squawk-view.js paintSettings + squawk.css .sq-vlist):
  vertical radio rows - dot, name, character note right-aligned - active row gets the accent
  dot (buy-hi, same as the desk's on-dot) and full ink. Old 6-button segmented strip removed.
- THE VOICE QUESTION ANSWERED: the picker WAS cheap (six cramped segmented buttons, no
  explanation of what differed). If other panels feel the same, the segmented pattern is the
  thing to replace panel by panel.
- VERIFY: node --check x2, eslint clean, verify:news green (71 sources). Deploy settle 5/5.
  Live: all five semis feeds polled + ingesting (tomshardware 11 rows in the first minutes).
- ALSO this round (21z.8c, 3e654c0): the X cadence went WEIGHTED - firstsquawk every=60s
  (probed: next-poll 32s), zerohedge 240, aggr/uw 300, si/kb/lo 360; demand 27.9s vs lane
  capacity 23.1s = 83%. THE LANE MECHANIC LEARNED: each row's `every` IS its freshness; the
  23s spacing only throttles the total. Latency tuning = registry numbers, no scheduler work.
- NEXT: (1) second X session -> rotation -> every handle ~1m30s; (2) ask whether PR wires
  should get their own tab so they never bury breaking wires; (3) voice picker pattern could
  replace segmented() in the hub/view sheets too; (4) toolbar cluster pass (21z.6).



Owner: news still "30s-1min late", wants 20s-1min. SHIPPED 3e654c0: the X lane's cadence is
now WEIGHTED per handle instead of one-rate-for-all - firstsquawk every=60s (the wire he
named; reads land ~30-75s after posting), zerohedge 240, aggr/unusualwhales 300,
solidintel/kobeissi/lookonchain 360. Demand sums to one read per 27.9s against the lane's
23.1s capacity = 83% utilization, inside the single account's 39-of-50 budget. Verified on
prod: firstsquawk next-poll 32s after boot. HOW THE LANE ACTUALLY WORKS (learned this
session): each row's own `every` sets its freshness; the 23s xSpacingMs is only the GLOBAL
throttle - so latency tuning is pure registry config (every values), no scheduler change.
The next doubling is still a SECOND X SESSION (owner to provide; x.ts rotation is the build).
Probes kept: tools/_prgate21z8.ts (keep-gate fixtures), tools/_prtitles.sh + tools/_prn.titles
flow (live-feed gate sampling; run the titles check from the BOX - prnewswire blocks this PC).



Owner, after the PR firehose went live: "too much noise my head is getting fried - some of
them are good". SHIPPED 94fdcca: the PR wires now answer a WHITELIST KEEP GATE
(isMarketRelease in sources.ts, wired in poller.ts's admission chain for noVoice sources
only): money changing hands, M&A, buybacks, contracts, FDA, earnings/revenue growth,
guidance changes, dividends, offerings, chapter 11, delistings, settlements, lawsuits,
investigations, layoffs, restructuring, C-suite exits, trials, patents. Verified against
the friend's feed verbatim (tools/_prgate21z8.ts kept: 26 noise drops, 6 real keeps ALL
GREEN) and against the LIVE feed (3 kept of 20: CEO appointment, securities class action,
investor deadline; strikes/franchises/white papers/surveys dropped). LESSON that cost a
test cycle: the first draft wrapped the alternation in \b(...)\b, which kills prefix stems
(acquis/investigat never match inside Acquisition/Investigation) - prefix stems need no
trailing \b. Prod evidence after deploy: prnewswire ok=True, count=0 (the 20 pre-gate rows
are in today's store so dedupe eats re-reads; PRN's RSS refreshes in ~10-15 min batches, so
new gated rows arrive in bursts - expect a handful an hour, not a hundred). Old junk rows
from the first unfiltered hour sit in today's scrollback and age out at midnight. origin/main
= 859fed3+ (notes commit).



Owner sent screenshots of a friend's terminal (app.godelterminal.com) running a live
press-release wire and asked for the same, plus the earlier "friend got it 8 min ago, mine
shows it old". Both shipped this round (97bf6ef + 80c7a93), LIVE and probed.

# 21z.8 - godel recon + the PR wires + the X cycle pruned to breaking
- GODEL RECON: app.godelterminal.com is Next.js; its own news API (api/news/items, api/news/
  categories) is AUTH-GATED (307 to login), so the vendor cannot be read. But the screenshots
  are the answer: the feed is 100% press-release wires - Business Wire, PR Newswire,
  GlobeNewswire, ACCESS Newswire - a source mix, not a filter (GLM reached the same conclusion).
- PR WIRES ADDED (measured from the box, registry law): prnewswire LIVE (their RSS answers
  200 and fresh; 20 rows ingested in the first 2 min on prod); globenewswire (RSS 000 from
  here, v4+v6), accessnewswire (404 on every path), businesswire (retired RSS, 403) are OFF
  rows carrying the measurement - on the day a route answers. ALL FOUR ROWS ARE noVoice (new
  Source flag in types.ts; squawk.ts handle() skips them): a release every half minute is a
  ticker, not a script - the desk stays out of cider-launch readalouds.
- X CYCLE: pruned X_DEFAULT_ON ten -> SEVEN (firstsquawk leads, then zerohedge, solidintel,
  kobeissi, unusualwhales, aggr, lookonchain): the lane is single-file at ~23s/read whatever
  the list, so cycle 3.9min -> 2m45s. GOTCHA: x-treenews ignored the prune until its registry
  row got off:true - X_DEFAULT_ON only ADDS ids; a row without off:true is enabled by the
  default "everything not off" set regardless. Verified on prod: 7 handles, treenews off.
- LATENCY TRUTH for the owner: the friend is faster because X's quota is 50 reads/15min PER
  ACCOUNT; one session on ten handles = a ~4min cycle no matter what code does. The doubling
  lever is a SECOND throwaway X session (x.ts reads one session file today; rotation is the
  next build the moment he brings one). Reuters' 94min median lag is Google News' index, not
  our polling (60s polls).
- VERIFY: verify:news green (66 sources, fixtures consistent); tsx imports clean; deploy
  restart, settle 5/5; live: 7 X handles, treenews off, prnewswire ok with 20 rows in 2min.
  Commits 80c7a93 + 97bf6ef on origin/main.
- GOTCHAS (recurring, cost real time): PowerShell mangles every inline ssh with quotes/parens
  AND eats backslash-r out of scp'd files edited on Windows - strip CRs LOCALLY before scp
  ([IO.File]::WriteAllText with the CR-replaced text), then plain `bash /tmp/x.sh`.
  Also: a git push raced its own clone once - clone THEN push, never parallel.
- NEXT: (1) second X session from the owner -> build rotation in x.ts, cycle ~1m30s;
  (2) Telegram mirrors for prunable handles (watcherguru/walterbloomberg pattern); (3) he may
  want the PR wires in a separate feed tab so they do not bury the breaking wires - ask;
  (4) toolbar cluster pass from 21z.6 still queued.

# 21z.7 - the voice goes human + wire quality gates (LIVE 22606a2)
Owner: the squawk voice "doesnt sound like a real person" and a friend's squawk sounds like
Andrew Tate; the wire carries non-breaking fluff ("tyson face opponent...") and sometimes reads
truncated headlines. All three shipped in one round, LIVE and probed on prod.

# 21z.7 - edge neural voice (primary) + kokoro (fallback) + wire gates
- THREE ENGINES, ONE CONTRACT, TRY ORDER IN CODE (src/news/piper.ts BASES): edge-tts
  (127.0.0.1:5002, Microsoft neural voices - Andrew/Guy/Ava/Emma/Brian, the sound the squawk
  bots use; ~0.6s per line, zero box CPU) -> kokoro-82M (127.0.0.1:5001, offline Apache
  fallback, int8 ONNX, ~15s per line on 2 threads - SLOW, that is why it is fallback #1, not
  primary) -> piper (127.0.0.1:5000, the old norman voice, untouched). Each engine serves
  piper.http_server's contract (GET /info, POST /synthesize {text,voice,length_scale}) so the
  client is engine-agnostic; health is cached PER BASE 15s; any engine answering keeps the
  desk talking. edge is NOT an official API - if Microsoft kills it, the desk falls to kokoro
  automatically and nobody has to be awake.
- UNITS: deploy/edge-tts.service (/opt/edge, venv edge-tts) + deploy/kokoro-tts.service
  (/opt/kokoro, venv kokoro-onnx, model /opt/kokoro/kokoro-v1.0.int8.onnx + voices.bin, 92MB
  + 28MB, OMP 2 threads, MemoryHigh 1200M). Server scripts deploy/edge-server.py (maps desk
  voice keys norman->GuyNeural ryan->AndrewNeural andrew->AndrewNeural etc.; passes native
  en-US-/en-GB- names; returns MP3 - the desk decodes via decodeAudioData so container does
  not matter) and deploy/kokoro-server.py (any unknown voice -> am_michael, WAV out).
- DESK: default voice now 'andrew' (squawk.ts DEFAULTS + piper.ts VOICE + VOICES table keys
  andrew/guy/ava/emma/brian/norman/ryan); settings dropdown (squawk-view.js) offers Andrew
  (deep)/Guy (anchor)/Ava/Emma/Brian + Norman (old). His saved config file did not exist, so
  the default just applies. Audio cache key carries the voice, so nothing old replays.
- WIRE GATES (owner: "give me the breaking stuff... with qual filters"): (1) JUNK += sport
  and showbiz rules (tyson fury|ufc|wwe|nfl|nba|...|wimbledon + box office|oscars|grammys|
  kardashian|celebrity...) - EACH with a market-word STAND-DOWN borrowed from the obituary
  rule, because verify:news itself caught "Sony beats on box office revenue guidance" being
  eaten by v1 of the rule. THE GATE WORKS: trust it. (2) The voice REFUSES headlines the
  wire truncated (trailing ellipsis in squawk.ts handle()) - the row stays on the ticker,
  the desk no longer reads half a story.
- VERIFY: typecheck is RED AT HEAD (pre-existing: src/server/index.ts x4, src/liqmap/
  worker.ts x5, src/news/squawk.ts:193 it.seen - none mine, proven by git show HEAD);
  my files import clean under tsx. eslint web clean. verify:news green (32 fixtures) AFTER
  the stand-down fix. LIVE: POST /api/news/squawk/test on prod returns real LAME MP3 in
  ~1s; edge/kokoro/piper all active; deploy restart, settle 5/5, public 200. Commit 22606a2
  on origin/main.
- SESSION GOTCHAS (all expensive today): (1) NEVER put quotes/parens/pipes in an inline ssh
  command from this Windows box - PowerShell eats them; write a LOCAL file, scp it, run it.
  Heredocs through ssh are worse. (2) Start-Process splits -ArgumentList on spaces - inline
  `bash -c "..."` dies; use a wrapper SCRIPT FILE (tools/_deploy21z6.sh pattern still in
  place; it is the deploy runner now). (3) `bash` on this PC is broken WSL - use
  'C:\Program Files\Git\bin\bash.exe'. (4) Sequential, never parallel, for dependent ssh
  steps (a push raced its own clone this round and failed once). (5) kokoro-onnx voices
  asset is voices-v1.0.bin under model-files-v1.0 (the old voices.bin URL 404s to a 9-byte
  "Not Found"). (6) onnxruntime ignores OMP_NUM_THREADS - do not chase kokoro speed that way.
- NEXT: (1) a "breaking-first" ordering/voice-priority if he wants squawk accounts (First
  Squawk, WatcherGuru, Kobeissi, Unusual Whales) to jump the RSS wires, not just be filtered;
  (2) listen to Andrew vs Guy on a real session and let him pick per taste; (3) 21z.6's held
  chooser items (two-column, + auto-open) still on offer; (4) toolbar cluster pass.

# 21z.6 - the + chooser speaks (subtitles + Last used memory)
Owner: "go" on the menu-cleanliness proposals. Shipped 1-4 of the + chooser list, deployed,
probed local + prod, 0 page errors.
- SHIPPED: every row of the new-tab menu carries a one-line subtitle (.newtab-msub under
  .newtab-mlabel inside .newtab-mtext; menu min-width 200->240): Chart "Candles, footprint,
  clusters", TPO Flow "The chart in market-profile dress", DOM "Depth-of-market ladder",
  Liq map "Liquidation levels on the chart", Liq feed "The live liquidation wire", News
  "Headlines, prices, the calendar", Watchlist "Symbols you follow", Wallets "Positions,
  orders, fills", Web "Directory of outside tools". Plus LAST USED: every choice lands in
  localStorage 'newtab.last' (guarded try/catch) and the row it led to wears a quiet
  "Last used" chip (.newtab-mlast, margin-left auto) the next time the page opens.
- HELD BACK, WITH RECEIPTS: the two-column grid - the code records the owner's own verdict
  ("one running column... a centred block of rows is a landing page"), so the corner-column
  grammar stayed; and + auto-opening the last view - the blank decision tab is the reference
  flow he asked for by number. Both offered again; one word flips either.
- FILES/STAMPS: web/lib/newtab.js, web/panel.css, app.js (newtab.js?v=20260907aq->ar),
  chart.html (panel.css 20260922d->20260924a, app.js 20260923a->20260924b, __REL cy->cz).
  Commit 0b610f4, origin/main, deployed via deploy.sh ("settled: build 0b610f4, no restart,
  every stream kept" - web-only, as designed). Served bytes verified: both hosts carry cz +
  the new classes; served newtab.js/panel.css content-equal to local (md5 differs ONLY by
  CRLF - git archive ships LF, the Windows working copy is CRLF; compare with CRs stripped).
- VERIFY: NEW kept probe tools/_menu21z6.mjs (own static server on 127.0.0.1:8129 - PIN THE
  IPv4 HOST, the split-stack gotcha): 7/7 green (9 rows, 9 subtitles, no chip on fresh
  profile, chip on News alone after picking, no phone row overflow, menu fits phone stage,
  0 page errors). eslint clean. verify:polish FAILS 2 budgets (transition 4 distinct, font
  family 4-5 distinct) - CONFIRMED PRE-EXISTING by running it against prod tunnel at 41d4d38
  BEFORE believing it was ours. Its scene clicks (#settingsBtn, .tab-add...) time out in this
  Playwright env ("visible, enabled and stable" then blocked) - same for _menushots; drive
  clicks through page.evaluate(getElementById().click()) instead.
- THIS PC: `bash` = broken WSL relay. Run deploy.sh via 'C:\Program Files\Git\bin\bash.exe'
  with a wrapper SCRIPT FILE (tools/_deploy21z6.sh pattern) - Start-Process splits the -c
  string on spaces, so inline -c one-liners die.
- PUBLISH/DEPLOY RACE: the squawk plumber's /tmp/lc-repo sat at 7db81fd (2 clean unpushed
  commits); prod build was 41d4d38 = origin tip, so deploying my HEAD reverted nothing.
  Published through a FRESH clone /tmp/lc-21z6 and left their clone untouched - do not
  merge into a clone whose tip you do not share; diff from merge-base remains the law.
- NEXT: (1) settings/indicators/context shots + the toolbar cluster pass (labeled groups,
  tooltips for the cryptic: "Tick* 80", "123"; rare controls into the more menu); (2) owner's
  answer on alerts-sheet restyle still pending; (3) if he wants + auto-open after all, it is
  a five-line change in step1 (localStorage is already there).



Owner: "it wont let me scroll into the future - it stops me at the last candle", plus the
automarker plates "move fast to the right, not smooth the whole way" when he scrolls. Deployed,
probed on prod, all gates green. ONE ACTION FOR THE OWNER: restart the app once more (the
heartbeat cannot save the session it boots in); after that it keeps itself current forever.

# 21z.5 - the version heartbeat (a session that outlives its own code)
- THE WALL IS NOT IN THE CODE. Prod probe tools/_chk21m-pan.mjs (kept since 21k.13): drag into the
  future overshoots +410 bars past the last candle and holds 10s with no snap-back, 0 errors.
  OVERSCROLL=Infinity since 21k.5, limits().hi is Infinity so the touch rubber-band branch never
  arms, and the drag seeds the float vp.right (21k.13's fix). Confirmed against the SERVED bytes,
  not just the repo. His two symptoms (the stop, and the "fast to the right" spring on release)
  are exactly what finite-overscroll code feels like -> he is running a STALE SESSION again: the
  app is left open for days (PC kiosk, phone home-screen tab) and never re-fetches. 21k.13's
  diagnosis, recurring 4 days later, and the marker-plate "fix" he thanked us for last round was
  likely the same ghost.
- THE FIX: relBeat() in app.js - on visibility-wake and every 5 min, fetch /chart.html no-store,
  regex the server's __REL stamp, reload ONCE when it differs from the running one. Guarded: never
  under an active hand (drag/pinch/timeDrag/scaleDrag/touchHold.active), document.hidden skips,
  60s sessionStorage rate-limit against a flapping deploy, no-op when in sync (a few KB per beat).
  chart.html stamps app.js?v=20260921a -> 20260923a. HONEST LIMIT: the heartbeat rides in app.js,
  so a session opened BEFORE this deploy boots without it - one last manual restart for him, then
  the whole "fixed but he doesn't have it" class (walls, ghosts, stale anything) is dead forever.
- VERIFY: node --check + eslint clean; NEW tools/_relbeat21z5.mjs (KEPT) - local static tree AND
  prod: boots, in-sync is a no-op, a differing stamp is detected, no spurious reload, 0 page
  errors; _chk21m-pan on prod still wall-free; verify-trade + verify-paper ALL GREEN against prod
  (they take the ORIGIN AS ARGV: `node tools/verify-trade.mjs https://app.liquiditycharts.xyz` -
  the npm script alone defaults to localhost:8085 and refuses); md5 app.js local==served; served
  chart.html carries 20260923a.
- GIT: race #4 - squawk pushed 2 (desk sliders, speak tweaks) mid-session and chart.html clashed.
  GOTCHA FIXED IN THE PLAYBOOK: the overlap check must diff from the SHARED BASE (git
  merge-base), NOT from my commit - diffing from my commit lists my own files as "theirs". Their
  chart.html == mine minus exactly my one stamp line -> plumbing push took their tip + a re-hashed
  blob of the merged chart.html -> 667424e; mixed reset aligned local, their dirt intact. No
  deploy clobber followed (checked served bytes after the push).
- NEXT: none of this needs code. If he STILL reports the wall after restarting once and the
  heartbeat having run, THEN hunt a phone-specific gesture path; also worth checking whether the
  Windows app's kiosk reload preserves its login gate happily across relBeat reloads (it is a
  plain location.reload, same-origin, so it should).

Owner: nothing new this round - this is the "deeper TV-iOS pass" 21m recorded as NEXT (the
TradingView sheet+pill itself was 21l/21m, Sep 20; the session resumption's "mobile trading panel
not started" note was a misread of that old entry). Deployed, re-shipped after a squawk clobber,
probed on prod, 0 page errors.

# 21z.4 - the trade surface talks back
- SPRING: .tsheet rode generic var(--ease) while the house sheet curve is cubic-bezier(.32,.72,0,1)
  (hub 320ms in / 240ms out, watchlist slab settle). Open now 320ms, close 240ms (trade.css phone
  block; transition on .tsheet.open owns the run up, the base rule the run down).
- HAPTICS, the house contract: pill doors, mid chip, sheet tabs and the phone X are now LABELS over
  armHapticClose's hidden switch (the mtab-x build: el('label',...) + role=button). THE LESSON THAT
  MATTERS: armHapticClose on a real <button> is doubly broken - button[for] is inert (no tick) AND
  the arming replaces the click path so the button silently stops working (the submit stopped
  sending until the local gate caught it; verify-paper would NOT have caught it - it drives the
  engine, not the buttons; verify-trade WOULD - it clicks the form). Buttons that must stay buttons
  (submit, desktop column X) get pulse(18) in their click listener instead - Android receipt, iOS
  silent, like every other button in the app. The dim is a plain silent click-away; drag-dismiss
  pulses(18) on the latch (Android; iOS drags cannot tick, 20g2 limit). paintPill re-mounts the
  armed box its own textContent wipe would delete; .tpill-coin/.tpill-pnl carry pointer-events:none
  (painted after the arming).
- VERIFY: node --check x2, eslint clean; tools/_feel21z4.mjs (NEW, KEPT) - 20 checks: curve resolved
  320/240ms, all five labels armed, submit stays an unarmed button, armed X/door/mid still DRIVE
  open/close/preselect, mid keeps the last side, dim + drag-dismiss close - green against a local
  static tree AND prod; verify-trade + verify-paper ALL GREEN on prod (https origin arg; real
  secp256k1 -> Hyperliquid TESTNET path intact after the submit surgery); _mtrade21 green on prod;
  md5 x3 local==VPS==served; shots _mrk/prod-0*.png (pixel-identical chrome - labels wear the same
  classes).
- GIT SAGA #3 + CLOBBER #3: the squawk session pushed 3 more (ab2b878 voice, 2b1b876 hook,
  8a8129d nginx http2) while this ran -> zero-overlap check -> plumbing push again (temp
  GIT_INDEX_FILE, read-tree their tip, update-index my 6 blobs, commit-tree -p, push SHA:main) ->
  f994383; local main --mixed reset onto it, their WIP dirt untouched. Their redeploy then reverted
  web/lib/trade/panel.js + ticket.js on prod MID-VERIFY (trade.css survived) -> re-scp x3, md5 +
  probe green. THEIR CLONE STILL LACKS f994383: any deploy from it reverts the trade feel - make
  that session git pull FIRST.
- TOOLING: _serve21t.mjs honours PORT - a stale 8123 listener from an old session (IPv4) vs the new
  one (::1) split the stack and served one probe run the PRE-EDIT tree, which looked like the edits
  did nothing; pin probes to http://127.0.0.1:<fresh-port>. tools/_mtrade21.mjs finally lives in
  the repo (21l/21m shipped it from the pre-repo workspace only). verify:css is red AT HEAD
  (pre-existing UNSTYLED list: pick-*, lv-*, sq-stack, wl-del-label, wp-foot) - not ours, don't
  "fix" the watchlist over it.
- NEXT: owner's real-device pass (he feels the ticks now - iPhone ticks on doors/chip/tabs/X,
  Android everywhere incl. submit + dismiss); candidate follow-ups if he asks: armed tabs for the
  ticket's Long/Short + Market/Limit (kept out of this round to keep the money surface minimal),
  tv-iOS spring polish on the pill itself (scale-in on appear).

Owner: "bing opens when i open the app" + "texts inconsistent, blurry, too thin - use bold on some
texts and icons, clean crisp native style, same for cpr and all texts, make them fit the icons".
Both shipped, deployed, verified.

# 21z.2 - the alert + survives the walk to the axis (d4e3e80, LIVE)
- Owner could never reach the + on the crosshair's price tag: the readout drew only while the hand
  was over the candles and died a few pixels before the axis. draw() now splits onBars/onStrip -
  rule + tag + + ride the whole price strip (to plotW + axisWidth()); the snapped vertical line and
  the time chip stay candle-only. Pointer-move/down and the + hit test use the same bound, so the +
  is clickable parked on the axis; the click lands a silent alert at the tag price.
- Deployed app.js?v=20260921a. Verify tools/_plus21z.mjs (walk + tag-in-every-frame + click ->
  alerts 0->1, 0 errors; the + centre is plotW+13, hit box +-4/+6) and verify-crosshair 7/7 via
  URL=https://app.liquiditycharts.xyz/chart.html?static=25 (the gate needs a server; override URL).
- MID-SESSION CLOBBER: the squawk session's own redeploy restored their stale app.js on prod
  (their clone lacks the fix) - caught by the served-md5 check (0 onStrip hits, md5 mismatch);
  re-scp + re-probe PASS. After any deploy race, md5 prod vs local before trusting the deploy.
- chart.html DRIFT RESOLVED: the squawk session's 8e0b345 committed the stamps this tree carried
  (incl. app.js?v=20260921a); fc local==prod. My push raced their 9 commits -> d4e3e80 was assembled
  with plumbing (temp GIT_INDEX_FILE, read-tree their tip, update-index, commit-tree, push SHA:main);
  local main reset --mixed onto it, dirty carry-overs (aggBook.ts BAND, panel.css<CR> deletion)
  intact. GOTCHAS: worktree add fails here ("Could not reset index file"); clone checkout fails on
  the tracked web/panel.css<CR> (Windows "invalid path"); pushes need GIT_SSH_COMMAND with the
  deploy key (IdentitiesOnly).


# 21z - what changed, where
- BING ROOT CAUSE (the last one): v1.4.0 killed the Fallback that Process.Start'ed the default
  browser, but the embed wait still "adopted whatever window existed" when its 20s title wait ran
  out. A Chromium handoff that loses the --kiosk URL opens the browser's OWN start page (Bing feed)
  inside OUR profile's window; the host then embedded that stranger. FIX in Setup.cs BeginLaunch:
  the window must say "liquidity" before adoption - else kill it, let the sweep clear the profile,
  retry; after 3 tries NoBrowser (native message), never a stranger. KillStaleProfileBrowser now
  WAITS until no process carries the profile (poll, was fixed 1.2s - a launch arriving while the
  killed browser still owned the profile is the handoff that loses the URL); launch adds
  --hide-crash-restore-bubble --disable-session-crashed-bubble --noerrdialogs.
- v1.4.5 BUILT (build.cmd) + DEPLOYED: sha256 47c8e4073b5c85d52d68e60e18371bc57a3e56f3bbb189ff1715161c71631a14,
  size 757760. Uploaded Setup.exe + Setup-1.4.5.exe + version.txt to site/dl/; landing links 1.4.4->1.4.5.
  His installed exe is 1.4.4.0 (ARP string stale at 1.4.1 - FileVersionInfo is the truth); the
  auto-update picks 1.4.5 up on his next restart. dl/version.txt on the site is HEALTHY (my first
  probe hit the WRONG url - app./version.txt without /dl/ - and the SPA fallback returned app.js,
  which looked like a missing file; it is not).
- TEXT RUN (the pass, web, live): new crispFont(px, dpr) in draw.js - rounds a canvas font size onto
  the DEVICE grid (10 CSS px at 1.25 = 12.5 device px = glyphs across the half-pixel = the blur he
  saw; 10.4 = 13 device px is sharp; identity at 1x). Applied at every high-traffic site: pane
  headers + values, CVD/OI gutter numerals, both axes, top info, chart note, legend, CPR numbers +
  scale labels, the whole DOM ladder (rows, heads, footer, tape, pills), footprint level tags, TPO
  letters/IB, markers plates + last-price tags, profile value rows.
- WEIGHTS: pane NAME 600 (now matches its value), no-OI/no-data pane notes 500, legend + info line
  default weight 400->500, CPR numbers 500 under the same mono, DOM ladder data rows/pills/footer
  500 with the 600 heads kept, footprint level tags + TPO + IB 500. Footprint CELL text stays 400 on
  purpose - he set that himself in 21k ("a bit too bold"); do not "fix" it back.
- ICONS: Phosphor Light -> REGULAR (tools/gen-icons.mjs DIR/FILE + INSTRUMENT_STROKE 1.125->1.5 =
  Regular's measured 16/256 bar; authored instruments follow at render). icons.js header prose
  updated by hand (the generator only rewrites the blocks). verify-icons.mjs seam assert 1.125->1.5,
  package assert light->regular. TWO DANGLING NAMES found by the gate and fixed properly:
  alarmClock (watchlist badge, was cursor-fallback) -> Phosphor 'alarm'; linreg (tools.js E-key
  Linear regression tool, dangling since the regTrend dedupe) -> authored fit + channel rails.
  Regen: 113 names, all on contract, verify-icons PASS.
- Gates: node --check x8; icons/markers/mrktags/textgrid/clusters/fpbsgrid/legend all green;
  verify-levels = the same 3 documented stale fails as HEAD (no regression).
- LIVE VERIFY: tools/_type21z.mjs (kept) loads prod at deviceScaleFactor 1.25 (his scaling, the
  fractional-pixel case), shots full chart/toolbar/legend+axis to _mrk/21z-probe/, audits computed
  chrome fonts (all Plex, integer px, 400/500/600 - no synth), 0 page errors. md5 x10 local=VPS
  (web/app.js + 6 lib files + site/index.html + dl exe + version.txt).
- Commit d0a1a07 pushed (Setup.exe + version.txt are TRACKED in git; LiquidityCharts-Setup-1.4.3.exe
  stays untracked; aggBook.ts BAND + panel.css\r deletions remain deliberately uncommitted).

NEXT: owner restarts the app once (auto-update to 1.4.5) and confirms Bing is gone + the type reads
right to him. Weights are one-line constants if any surface now reads heavy to him.

# liquiditycharts.xyz - where things stand, 2026-09-21 (21x: WATCHLIST DESKTOP FIXED + DOM head price gone + session levels on + liq map marks/universe - LIVE, pushed 1363951)


Owner's three accused surfaces. All three root-caused, fixed, deployed (5 files scp'd, tsc clean on
VPS, md5 x5 match, service active), prod-verified with probes (tools/_wldiag21x.mjs + tools/_views21x.mjs
-> _mrk/21x-prod-*, 0 page errors). verify:watchlist ALL GREEN incl. the alignment gate.

# 21x - what changed, where
- WATCHLIST DESKTOP (his "full of bugs"): TWO regressions, both born in 19g's swipe rewrite and both
  fixed on the PHONE only back then ("desktop renderer untouched").
  1. THE RED PLATES ON EVERY ROW = PAINT ORDER, not transforms. .wl-del is position:absolute (in the
     plate grammar); .wl-in was static; a positioned element paints ABOVE in-flow content regardless
     of DOM order - so the plate sat on top of every row's right edge at rest, permanently.
     FIX: .wl-in { position: relative } in web/watchlist.css (the slide still uncovers the plate -
     it is a transform, not a z change). 19g's phone sheet already had this; the desktop sheet never did.
  2. THE COLLAPSED HEADER: the colhead is el('div','wl-row wl-colhead') but nothing ever gave the
     colhead display:flex, so its column spans stacked as full-width blocks - "LAST" clipped at the
     edge, headings over nothing, right edges all at panel width (measured: headRight=1680 for every
     column). FIX: .wl-colhead is now a flex row with .wl-in's exact gap 8 / padding 0 10 0 8 - one
     box, so it cannot drift from the cells under it. verify gate: wl-last/chg/pct/vol sit under
     their headings at delta 0px.
  3. PREFS DEFAULTS: spark + turnover now ON by default (watchlist-view.js loadPrefs) - a full-width
     view reads as a desk instead of a price list; the .narrow/.tiny fold rules keep the corner cell
     clean (that was the old default's whole job). verify:watchlist re-run ALL GREEN.
  NOTE: desktop delete stays context-menu + keyboard by design; the swipe plate is touch's grammar.
- DOM VIEW: the top-left price block (arrow + 14px last price) is GONE from the ladder head
  (dom-ladder.js) - the price already lives at the touch ROW and in the tape. The head keeps only the
  spread/inside pill and the reach pill. KNOWN-FALSE ALARM from recon: the DOM view's tape was never
  dead - the canvas tape column streams (verified in shots); the recon had measured the chart view's
  hidden .tape aside instead.
- DOM AUTO-MARKERS: session levels (HIGH/LOW/POC/VWAP hairlines + left tags, data from the day bars
  via loadVap) SHIPPED OFF in settings.js; an owner who never opened the ladder menu read that as "no
  markers". Now default ON (levels: bool('Session levels', true)). Anyone who explicitly unticked
  keeps their false (stored values win over defaults). Verified live on prod: /api/bars tf=1440 200 +
  hairline tags drawn.
- LIQ MAP - SERVER (the real starvation): src/liqmap/worker.ts read marks with
  fetchMarks().catch(() => new Map()) - ONE refused marks read flowed mark:null into EVERY coin for
  the tick, which (a) broke every distance and (b) silently DISABLED aggregateCoin's sane() filter
  (it only bounds px against a mark that exists) - so garbage liqPx (0, $55.6B) rode into the
  buckets. Worse: lastMarks = marks wiped the fallback with the empty map. NOW: an empty marks read
  borrows lastMarks (const marks = marksRead.size ? marksRead : lastMarks) and lastMarks only
  replaces on a read that saw something.
- LIQ MAP - UNIVERSE: LIQMAP_WHALES=12000 set in
  /etc/systemd/system/liquiditycharts.service.d/runtime.conf (was default 6000), daemon-reload +
  restart. Same tick rate (chunk 16/2s), full sweep now ~25 min. Re-check /api/liqmap/coins totals
  once a sweep completes.
- LIQ MAP - CLIENT: reachPct default 12 -> 25 in settings.js PLUS a settings patch
  ({ id: 'liqmap-reach-25-2026-09-21', drop: { liqmap: ['reachPct'] } }) so saved workspaces re-default
  (the owner's stored 12 would otherwise pin the old empty window; 12 answered a full-universe map).
- LIQ HEAT ON CHARTS: NOT BROKEN - the recon had seeded a NONEXISTENT key ('liqlv.show' - no such
  path anywhere) and used fresh:true on a chart tab (which opens the new-tab PICKER, not a chart).
  With 'liq.show' in the tab's shown dress the heat draws fine - prod shot shows the depth columns +
  "755 snapshots" readout. No app change needed; the 19g/20j dress mechanics hold.
- DEPLOY NOTES: prod chart.html is drifted AHEAD of local (style 20260919q, trade 20260920a) - never
  scp chart.html over prod; sed the single stamp line instead (watchlist.css aa -> 20260921a done).
  lib/*.js are served no-cache (no stamps). Git: local main was BEHIND (21v/21w were committed via the
  VPS /tmp/lc-repo flow); local dirty copies of app/draw/style/windows/appearance matched origin byte
  for byte and were discarded before a --ff-only pull; aggBook.ts BAND 0.03 (21k.14) and the deleted
  "web/panel.css\r" remain deliberately uncommitted. Commit 1363951 pushed with
  GIT_SSH_COMMAND='ssh -i C:/Users/elias/.ssh/liquiditycharts_ed25519 -o IdentitiesOnly=yes'
  (forward slashes - PowerShell eats backslashes in -i and the fetch dies with "Repository not found").


# liquiditycharts.xyz - where things stand, 2026-09-20 (21w: THE LADDER NEVER VANISHES - far-view footprint like the reference - LIVE, pushed 0d8fcf7)

Owner, again on the far view, and this time with the decisive test: side by side with his Exo at
the SAME zoom, Exo shows the ticks and ours drew plain candles. Two causes, both found and fixed;
shipped in 0d8fcf7, deployed (app.js + lib/draw.js, md5 match), prod-verified with a NEW probe
(tools/_far21w.mjs -> _mrk/21w-far2).

# 21w - what changed, where
- CAUSE 1 (draw.js, drawClusters): the 21u solid-sign far view keyed on bar WIDTH only (w < 6).
  At wider-but-far zoom the cells still ran the heat ramp, whose quiet end mixes toward the
  ground - rows 1-3px tall painted essentially nothing. NOW: rows under 4 device pixels paint
  SOLID sign colour (delta >= 0 green else red), full slot, no gap; rows under ONE device pixel
  are BUCKETED per device-pixel row (consecutive cells sharing a snapped y), the bucket's SUMMED
  delta picks the tick's colour, one fillRect per pixel row - the merged look the reference
  shows. The ramp itself is untouched once rows are tall enough to be cells; filters still
  re-colour; other cluster modes unchanged.
- CAUSE 2 - THE REAL KILLER (app.js, showClusters gate): `showClusters` dropped the clusters to
  plain candles entirely when clusCellH < chart.minClusterPx (default 1.5) or bw < 2 - the chart
  even PRINTED it: "Clusters hidden - rows are 0.7px, zoom the price axis in". The owner's
  side-by-side distance is exactly under that floor. Delta Cluster no longer hides: the far view
  IS the display (the bucketed/solid paint is cheap - one rect per device-pixel row). The other
  cluster modes keep the old floor; the "clusters hidden" note can now only fire for them.
- PROBE (tools/_far21w.mjs, KEPT): wheels the PRICE AXIS (not the chart wheel) to shrink the row
  grid in two stages - short rows (~1.6px) and sub-pixel rows - and scans the plot for green/red
  tick pixels each stage. Verified on prod AFTER deploy: 1.6px rows -> ~9.2k solid tick pixels in
  Exo-family greens (#206f54/#279570), every candle wearing its tick stack, no hidden-note; the
  absurd 0.05px stage still draws the 1-2px strip the geometry allows. Shots _mrk/21w-far2.
- MICROSCOPE RE-CHECK: one early probe run printed microscope FAIL (cellH moved) - re-ran on the
  new build: PASS, cellH pinned to the last digit (42.22510448191196) across five notches in and
  fourteen out. The FAIL was a bar refetch landing mid-probe; the probe is timing-sensitive, run
  it twice before believing a failure.
- NOTE for the owner: at far distance the ticks are solid sign bands; the NUMBERS appear when
  rows reach the text floor - raise Tick or zoom the price axis in for figures, exactly like the
  reference. His Tick 80 stays his choice; the readable-tick guard still never fights a hand-set
  tick.
- Commits: 0d8fcf7 (web/lib/draw.js + web/app.js + tools/_far21w.mjs). deploy md5: draw.js
  95a5976c7d8cd736227c954b6413c0d9, app.js 42a8fdaa15b5d23fb9a65be39cd4668f. chart.html drift
  stands, JS-only deploys.

# 21v - the chrome detail sweep + the 21u teal-repaint fix (c4dc5df, live)
# liquiditycharts.xyz - where things stand, 2026-09-20 (21v: THE CHROME DETAIL SWEEP + 21u teal-repaint FIX - LIVE, pushed c4dc5df)

Owner after 21u: a full pass over "the places where details are important" - menus, the cuts
between things, smooth/clean effects everywhere, "simplified TradingView / Apple". Shipped as one
chrome sweep + one real bug the sweep's screenshots exposed. All LIVE, md5-verified, probe-shots
_mrk/21v (before) and _mrk/21v-after (after).

# 21v - what changed, where
- CONTEXT MENU CUTS: stacked lists used to stack their separators - the tall dead gap before
  "Object tree" in the chart menu. New rules in style.css (after the .ctx-sep block):
  `.ctx-sep + .ctx-sep` and first/last-child seps display:none; rhythm evened to 4/4.
- SETTINGS HIERARCHY: .set-head (windows.css) was t-sm dim under t-lg/t-md labels - INVERTED
  hierarchy, every page read as one undivided column. Now the app's small-caps head grammar:
  t-xs, ink-faint, semi, tracked uppercase. "WHAT A CELL SHOWS" reads as a group label now.
- NAV GROUPS (punch #15): renderNavStrip inserts .nav-div hairlines before zoomOut and auto -
  pan | zoom | latches. CSS in style.css beside .tabstrip-nav.
- TICK STEPPER ENDS (punch #14): chrome() disables tickDown/tickUp at the tickMults() ladder
  ends; shared :disabled grammar says it.
- NOW AUTO-HIDE (punch #13): chrome() toggles #nowBtn.gone when S.followNow && date===today -
  faded via opacity (polish.css owns the transition), pointer-events:none. Gone at boot, back
  when a past date/replay is on screen.
- PROBE: tools/_chrome21v.mjs - shoots the standing chrome, context menu, axis menu, settings,
  period/indicators/symbols windows in one run (OUT env names the dir). .statusbar does not
  exist on the chart page (it is shell-only) and the settings nav has no "Colours" item - the
  two logged -- steps are known, harmless.
- THE BUG THE SHOTS EXPOSED (21u follow-up): the footprint's positive cells still rendered TEAL.
  Canvas pixel sample on a default load: #2a9f93 = the old TV teal at full saturation. Root
  cause: 21u regraded PALETTES in appearance.js but NOT the CHART_SETTINGS tables in the same
  file - `'cluster.colorHighPos': '#26a69a' / '#ef5350'` in BOTH TradingView and TradingView
  Light - and applyAppearance writes CHART_SETTINGS over the settings tree AT EVERY BOOT, so it
  repainted the solid pair back to teal/coral on every load, default installs included. Fixed:
  both tables now carry #22c55e/#ef4444 (Familiar was already right; Win32 amber is identity).
  Stored installs heal WITHOUT a migration: the untouched-rule replaces a stored value only when
  another table states it - no table states the teal any more, so his stored #26a69a takes the
  new pair. Pixel-verified post-deploy: cells sample green-family (#3e5943 at that row's
  magnitude), teal signature gone.
- GOTCHA worth keeping: the repo search surface indexes a STALE non-repo copy under
  liquiditycharts.xyz/web/ (no .lc-repo) - it still shows teal draw.js/appearance.js and will
  keep lying. Only .lc-repo/web is truth.
- Commit c4dc5df (4 product files + tools/_chrome21v.mjs), deployed app.js/style.css/windows.css/
  lib/appearance.js, md5 x4 match. chart.html untouched (drift stands). docs commit follows.

# 21u - what changed, where (previous session, kept for the migration note)
Owner after 21t: watermark must say "BTCUSD BYBIT" not just BTCUSD; the greens/reds are "AI default,
want more solid... clean smooth... same for all green and red on the website like vol indicator -
change it ALL"; wheel zoom "stretches the chart taller, that's wrong, do same as Exo"; and the
footprint must be readable FROM DISTANCE like his Exo ("not text but just the bars yk green or red
and the yellow outline poc on the 15min candles"). All four shipped in 990f97e, deployed (md5 x4),
prod-probe verified (microscope PASS, 0 errors), shots _mrk/21u/.

# 21u - what changed, where
- SOLID PAIR: the default green/red was TradingView's teal #26a69a / coral #ef5350. Replaced
  EVERYWHERE with the pair MEASURED off the owner's own Exo 3.7.0 (the Familiar theme's histogram,
  appearance.js comments): #22c55e / #ef4444. Four files agree now: draw.js PALETTE (buy/sell,
  candle, vol, imb, nl/ns, rekt; buyHi #4ade80 / sellHi #f87171 stay the lighter steps because they
  carry SIGNED TEXT), appearance.js TradingView + TradingView Light tables (Familiar/Win32/Own
  untouched - alternates with their own identity), settings.js colors defaults (incl. oiDown,
  btPaneBuy/Sell folding into the one pair), and app.js POC #e3b341 -> #fff978 pocFill ditto
  (pocHi #e0d652) - "the yellow outline poc" is his name for that line.
- THE MIGRATION IS LOAD-BEARING: applyAppearance's "untouched" rule compares stored values against
  other themes' tables AND defaults(); once defaults changed, his stored teal would have counted as
  hand-picked and SURVIVED. One-shot migration solidPair21u (app.js, right before the boot
  applyAppearance) rewrites colors.fields still holding ANY old shipped value (#26a69a/#ef5350/
  #c2382f/#21924f/#35c46f/#e85449/#d8483c/#e3b341), sets orderflow.migrated.solidPair21u, saves
  only if something moved. Any other value = hand-picked = stays.
- MICROSCOPE ZOOM: the wheel never touched the price span, yet zooming in made candles TALLER -
  fitPrice re-fits to the VISIBLE bars every frame, fewer bars -> smaller range -> same candles
  taller. Fix: after the time zoom, the non-"both axis" wheel path sets S.vp.manualScale = true
  (zoom() only moves the count; the span is already exactly what it was, so pinning is the whole
  fix). Auto chip / axis dblclick / axis right-click hand the fit back. Verified with
  tools/_zoom21u.mjs (KEPT, BASE env, writes _mrk/21u/): bw 373.5 -> 747 after five notches while
  __clusDiag.cellH stayed 3.328788911611027 to the last digit, and zoom-outs pin too. PASS.
- FAR-VIEW FOOTPRINT: below NARROW_PX (6px slots) the Delta Cluster case in drawClusters now
  paints a SOLID bar - green if the level's delta >= 0 else red - instead of the heat ramp, whose
  pale low end read as grey weather from a distance ("I have to zoom in a lot to start seeing
  ticks"). Filters still re-colour over it; above 6px the ramp and numbers are untouched.
  _mrk/21u/03-far.png shows every candle carrying green/red mass + yellow POC outlines at bw ~71.
- WATERMARK: short form is now `BTCUSD Bybit` (venueLabel(S.venue), already imported at app.js:72);
  long form leads with the venue too. The #10 comment updated - the venue is back, on the one line.
- VERIFY: node --check x4 (app/draw/appearance/settings); the LOCAL smoke CANNOT pass chart-ready
  (A/B proved it: stashed the four edits, identical chart-ready false + five /api/* 404s - the
  static server has no data API, bars never arrive, bootPainted never fires). _smoke21t now also
  logs 4xx URLs. Prod is the gate: zoom probe chart-ready + 0 errors over ~40s of driving; shots
  in .lc-repo/_mrk/21u/ (01 default: solid candles + volume, BTCUSD Bybit watermark; 03 far:
  distant footprint). NOTE the smoke's fixed 15s wait lost to a cold prod hit once (chart-ready
  false, 0 errors) while the 45s probe passed - trust the probe, or wait longer.
- Deployed app.js + lib/{draw,appearance,settings}.js (chart.html still untouched - prod drift
  stands). md5 x4 match. All on 990f97e with the tools (serve21t/smoke21t/zoom21u now tracked).


Owner: "ok go" on POLISH-PUNCHLIST.md P1 (items 1-11), plus "get the details right like exocharts"
with a screenshot on his Desktop (read it - it set the CL:/TXT: grammar). Shipped as commit fd1866c
(web/app.js + web/lib/draw.js + web/lib/dom-ladder.js ONLY), md5 x3 local==VPS, prod re-shoot
tools/_polish21m.mjs -> _mrk/polish-after/*.png, 0 errors, every visible item confirmed on the after
shots. Docs pushed with it right after.

# 21t - the P1 pass, item by item
- #1 SCRIM: drawLegend(ctx, originX, plotW, plotH) gained plotH (call site passes L.price.h) and
  paints a 96px chart-bg gradient 78%->0 across the bars area first - the first ladder row no
  longer prints through the stat line.
- #2 STAT ROW: ends at POC. Dropped: the 'T 319' pair (status bar sbTrades already spells Trades),
  the bar timestamp (crosshair + status bar own time), and the bare `Delta Cluster / Delta` text,
  which came back as LABELLED config at row end: `CL: <mode>` + `TXT: <text>` in inkFaint. The
  punch list said "move next to the Tick control", but the toolbar comment (app.js ~7744) already
  recorded "the info row states it in the legend, which is where the reference prints it
  (CL: / TXT:)" - and the owner's Exo screenshot prints exactly that. Went Exo. OHLC change, D and
  CVD lost their leading '+' (colour carries direction, minus keeps its sign).
- #3 LADDER TEXT AXIS (draw.js drawClusterText): in ladder/profile cluster modes the delta figure
  seats at the BAR'S BASE with a fixed 8px inset - split +/-8 for Delta-Ladder*/Bid-Ask Profile
  (left-aligned on ask bars, right-aligned on bid bars), slot left edge +8 for Volume/Delta
  Profile - one constant vertical axis per column; magnitude scans down it. Full-width cluster
  cells keep centred digits. Gates `ladderBase`/`profileBase` sit next to `twoSided` (~line 1290).
- #4 SIGNS: '+' deleted everywhere. Delta case: sign = delta<0?'-':''; the dropSign narrow-retry
  block is gone and the font budget measures widestOf(false); legend D/change/CVD ditto. GOTCHA
  for the next editor: `gutterEst` is used by widthBudget (~1395), not only by the deleted retry -
  the first pass deleted its const and only a grep caught it (node --check cannot).
- #5 NEUTRAL BARE INK: ladder/profile modes print bare-cell delta digits in PALETTE.ink - colour
  belongs to the BAR. HONEST NOTE: the punch list's `2,556,836` raw sighting never reproduced at
  probe zooms - dom-ladder sizes already abbreviate by default (domWin.shortNumbers !== false) and
  side-profile values were already 9px inkFaint short(). If the owner still sees raw groups, his
  machine has domWin.shortNumbers=false stored - ask first, don't re-edit.
- #6 SPREAD ORPHAN: dom-ladder header's bare `spread 6.14` text now wears its own hairline pill
  (6% ink ground, r8, dim 10px text) left of the reach pill; the 'venues cross' branch unchanged.
- #7 HINT NOTE: chart notes moved to the BOTTOM-CENTRE of the plot (bg knockout chip, inkFaint)
  keeping the existing 6s-per-text-change clock; copies sentence-cased with en dashes, and the
  fit-trim split is ' — ' now. Clusters-hidden copy ditto. `plotH>0` guards the draw.
- #8 LEGEND ROWS: 17->18px (row loop y+=18, legendH *18). The gear STAYS always visible - the
  owner's recorded "GEAR FIRST, ALWAYS" beats the punch list's hover-only gear; what is new on
  hover is an EYE (drawLucide 'eye') that hides the overlay in one click: legendItems items carry
  `flag` now; hits gained part:'eye' (stores flag) and a full-row part:'hover' pushed LAST so
  gear/label/eye match first - 'hover' only keeps S.legendHover warm, and pointerdown skips
  part==='hover' so the press falls through to the chart.
- #9 AXIS INK: price-axis tick labels inkFaint -> inkDim (the niceTicks label loop).
- #10 WATERMARK: single line - venue line deleted, block re-centred on cap height - and alpha
  halved (watermarkOpacity*0.5). GOTCHA: the first edit accidentally deleted `const line1` with
  the venue block; re-added in the follow-up edit. Read your diffs.
- #11 PANE HEADERS: the chip drops its word on every pane whose painter calls paneFrame (paneFrame
  already prints `Volume  175k` - dim name, bright value); FPBS keeps the chip word (its painter
  never calls paneFrame). Phone and desktop now share one rule.
- VERIFY: node --check x3; NEW local boot smoke tools/_smoke21t.mjs (+ tools/_serve21t.mjs static
  server on :8123): chart-ready true, 0 errors. Prod re-shoot 6 states, 0 errors.
- DEPLOY QUIRK: prod chart.html has DIVERGED from both local trees (mobile-boot.js + theme-boot.js
  script tags exist only on the VPS copy). Deployed the three js files ONLY, never chart.html -
  safe because nginx serves js no-cache (header verified), so the unchanged app.js?v=20260919h
  stamp does not pin bytes. Whoever edits chart.html next must reconcile the boot scripts first.
- LOCAL-PROBE GOTCHA: _polish21m against 127.0.0.1 boot-times out on SEEDED tabs (klines fetch
  fails from localhost CORS); the unseeded smoke boots fine. Photo shoots go to prod.

P2 (12-17) still awaits the owner's blessing; P3 (18-20) last. The deviations above are the record
of where 21t chose the Exo-screenshot/recorded-decision over the punch list wording.


Owner: 'fix the mobile trading panel ... rn we have an actual half screen panel below the chart
its kinda weird so pls make it like tradingview instead ... all on the chart like a pop up
toolbar thingy'. Deployed (md5-verified), probed on prod phone + desktop, 0 page errors.

# 21l - the trade sheet (had shipped to the VPS only; committed here for the first time)
- PROCESS WOUND: 21l went live on prod Sep 20 ~14:22 UTC straight from the workspace tree but
  was committed NOWHERE (VPS /tmp/lc-repo sat at 21h, GitHub had no trace). This commit is that
  work with 21m on top. If files ever look ahead of git again: md5 the deploy dir against BOTH
  trees FIRST (tools/_cmpweb.ps1 pattern), then commit before touching anything.
  AND local pushes are impossible - the PC's `Host github.com` ssh key authenticates as the
  HyperDiscipline account, so the push went local -> `git push
  ssh://liquiditycharts-vps/tmp/lc-repo main:refs/heads/tmp21m` -> ff-merge -> `git push origin
  main` on the VPS (deploy key). AGENTS.md now spells the recipe out.
- Phone (<=640px): .tradepanel mounts INSIDE a bottom sheet (.tsheet + .tsheet-back scrim,
  z 62/61) instead of absolute inset:0 over the stage. Grabber drags down to dismiss (>90px
  commits; inline transform cleared on close so the class transition owns the motion). Tabs:
  Trade (the ticket) / Positions (the exacc tables live INSIDE the sheet - accounts.js targets
  the .tsheet-book pane; the desktop bottom dock is untouched). First Trade press opens the
  sheet by itself; afterwards the floating toolbar carries the reopen; the hub Trade CTA still
  toggles trade.show exactly like the desktop button.

# 21m - the toolbar + the fixes the probe exposed
- THE TOOLBAR (the reference's Sell/Buy bar): .tpill is a centered floating toolbar ON the
  chart - [Sell] [coin +PnL] [Buy] - fixed, left:50%, bottom calc(122px + safe-area), 44px tall;
  it clears the 57px wheel-chip bar AND the 56px dock (probe: y 498..542 vs bar at 551 on
  390x664). The Sell/Buy DOORS call openTradeSheet({side}), which preselects the ticket's side -
  ticket.js now exports setSide (bracket fields cleared by it as before). The middle chip opens
  the sheet without touching the side. Toolbar hides while the sheet is open. lucide import
  dropped from panel.js (the zap chip was its only use).
- SHEET HEIGHT IS DEFINITE: height min(64vh,520px) + a dvh override (was max 560 / min 300,
  content-hugging - first open measured 300px, pill reopen 491px; now 425px every time).
- PAPER FIRST-OPEN RACE: paintReady with the coin still null rendered the live-mode 'Not on
  Hyperliquid' pitch IN PAPER (repoint resolves a fetch later, boot repaints after it). Paper
  now shows a quiet 'Loading the market...' line until the real paint.
- VERIFY (all on prod): tools/_mtrade21.mjs (iPhone 13): open/Positions/close/reopen/
  drag-dismiss, SELL-SIDE {sheetOpen:true,shortOn:true,longOn:false}, BUY-SIDE
  {sheetOpen:true,longOn:true}, sheet 425px stable, toolbar 165x44@112 centered, 0 page errors.
  tools/_mtap21.mjs: bar taps identical with/without the trade overlays. tools/_mdesk21.mjs
  (NEW, KEPT): desktop column docked in .stage, ticket renders, NO sheet/pill on desktop,
  0 errors. Prod md5 x3 local==VPS (panel.js, ticket.js, trade.css). No stamps needed - nginx
  serves no-cache, etag revalidation picks the files up.
- NEXT: owner's real-device pass; then the deeper TV-iOS pass he keeps asking for (haptics,
  spring on the sheet, maybe a positions chip on the toolbar).


﻿# liquiditycharts.xyz - where things stand, 2026-09-20 (21k.22: CPR/CPL ARE TRUE OVERLAYS - resizing never moves the chart)

Owner: 'when i adjust cpr or cpl it should move the chart only like a overlay so dont make it
move the chart like it currently is doing... it should be able to move cpr without it moving
the chart'. Deployed, gates + live drag probe verified.

# 21k.22 - overlay columns
- GEOMETRY: barsW = plotW - profW - edgePad (cplW/cprW no longer subtract from the bar
  budget). barX drops the cplW offset - candles span [0, barsW). geomBase.left = 0,
  S.plot = { left: 0, width: barsW }. flow lane: flowLo = barsW + profW, flowHi stays
  plotW - cprW. liqmap ladderW = plotW - profW. side profile gutterX = barsW.
- CPR stays parked on the wall: gutterX = plotW - cprW, colEdges.cpr = plotW - cprW;
  CPL hugs the left wall at [0, cplW); colEdges.cpl = cplW. Both are overlays with their
  opaque gutter backgrounds - resizing covers/reveals chart, the chart itself CANNOT move:
  barsW no longer references cprW/cplW and barX no longer references cplW.
- 6 straggler boundaries 'cplW + barsW' -> 'barsW' (culls, chip x, label clamps).
- markers.js frameX needed NO change: geom.left published as 0 makes frameX = barsW.
- VERIFIED: node --check; _chkcols21k6 (cpl 90, cpr 1464->1514->1354 on drags, 0 errors);
  _chk21m-pan (+410 bars, no snap-back); live overlay drag probe _shot21q-overlay.mjs:
  CPR +120 -> colEdges.cpr 1464->1344 exactly, 0 errors, screenshot r21q-overlay.png shows
  the wider CPR overlaying the chart while candles keep scale/position.
- SIDE EFFECTS: chart gained ~cplW+cprW px of candle space (one-time rescale/shift on first
  load after deploy - expected); wide CPR now COVERS the right-most candles instead of
  squeezing them (that is what overlay means); liqmap ladder can extend under CPR.
- NEXT: owner blessing + Exocharts screenshot pass; sexier site pass; candle colour call;
  indicator-settings pass; PIN return criteria; cert purchase; MS FP submission (owner).

# liquiditycharts.xyz - where things stand, 2026-09-20 (21k.21: TASKBAR ICON FIXED - PNG-frame ICO was the weird-squares bug, v1.4.3)

Owner: 'still got the old logo in the lower thingy and when i hover on it its weird squares
logos instead of the new logo... like tab on windows'. TWO stacked causes: (1) AppHost/AuthGate
never set Form.Icon - the taskbar/Alt-Tab/hover showed the DEFAULT WinForms glyph; (2) even the
new app.ico could not save it, because ALL its frames were PNG-compressed - Explorer reads those
but classic GDI+ (Form.Icon, taskbar draw paths, .NET Icon class) CANNOT decode PNG frames, so
bigger renders came out as noise squares. Direct evidence: New-Object Icon(app.ico,48,48)
returned garbage pixels; frame table listed 4 PNG entries.

# 21k.21 - real multi-size icon end to end
- app.ico REBUILT (tools/_mkico21p.ps1): 7 BMP-format frames 16/20/24/32/48/64/256, each
  downscaled from the kit's own app-icon-N-dark.png (HighQualityBicubic), written as raw
  BITMAPINFOHEADER + bottom-up BGRA XOR + zeroed AND mask (biHeight doubled, biSizeImage
  actual). Verified: frame table all BMP, Icon(path,48,48) renders the crisp kit mark
  (_mrk/r21p-ico48.png). FIRST builder attempt wrote a 125-byte file: PS byte[]+byte[]
  concatenation produced Object[] that BinaryWriter.Write silently swallowed as nothing -
  fixed by assembling into a pre-sized byte[] with [Array]::Copy. ALWAYS verify ICO len +
  first8 bytes (28 00 00 00...) after building.
- Setup.cs: AppIcon() helper (lc.app.ico resource -> new Icon(stream), fallback
  ExtractAssociatedIcon, fallback SystemIcons); AppHost + AuthGate + Wizard all set Icon now
  (AppHost/AuthGate never had one - the default-glyph source). build.cmd embeds
  /res:app.ico,lc.app.ico.
- Live test: marker install -> launch -> full-taskbar CopyFromScreen crop
  (_mrk/r21p-taskbar.png): kit tile icon visible in the taskbar next to Edge.
- v1.4.3 (sha 580be519..., md5 4a8cc297...): exe+version.txt+versioned dl deployed, landing
  links 1.4.3 x3 live. GOTCHA AGAIN: PS .Replace mutation did not persist once - always
  re-read + count after mutating files.
- NEXT unchanged: owner versioned-download + Repair; Exocharts screenshot pass; sexier site
  pass after blessing; candle colour call; indicator-settings pass; cert purchase.

# liquiditycharts.xyz - where things stand, 2026-09-19 (21k.20: DEFAULT THEME NEUTRALIZED - the blue tint is gone from the shipped look, v1.4.2 web)

Continuing 21k.18's colour run: the first pass had neutralized PALETTE + Dark chrome, but the
SHIPPED DEFAULT is the 'TradingView' appearance preset (appearance.js line ~39: 'The default'),
and it still carried bg #131722 + theme-tv.css chrome vars in the blue family - fresh visitors
still saw blue. Fixed at the source.

# 21k.20 - default theme neutralized
- appearance.js 'TradingView' preset: background #131722->#141414, grid #1e222d->#1e1e1e,
  sessionMarker #242835->#242424, dayMarker #454b5e->#4a4a4a. Data colours (teal/red candles,
  poc, vwap, oi, imbs) UNCHANGED - owner's complaint was the black's tint, not data colours.
- theme-tv.css (chrome vars active whenever the default theme is on): --bg #141414, --panel
  #1d1d1d, --panel-2 #222222, --panel-3 #2a2a2a, --line #2a2a2a, --sel #2a2a2a.
- 'Own identity'/'Familiar'/Win32/TV-Light presets untouched (opt-in). picker.css hit was a
  comment only. All other web css already clean (21k.18 sweep).
- Deployed appearance.js + theme-tv.css; live curls NEUTRAL OK both; prod shot
  _mrk/r21p-neutral.png: default view fully neutral, colEdges intact (cpr=1464/plotW=1554),
  0 page errors. node --check appearance.js OK.
- NEXT (unchanged): owner Repair/restart on his box; Exocharts screenshot pass; sexier site
  pass after blessing; candle colour call (teal vs kit); indicator-settings pass; PIN return
  criteria; code-signing cert pending; owner to file the Microsoft FP submission when he can.

# liquiditycharts.xyz - where things stand, 2026-09-19 (21k.19: SmartScreen/Defender mitigation + sign-ready build, v1.4.2)

Owner: 'windows defender activated? how do others fix so there no virus or windows defender
popup each time i open it? can u fix?'. v1.4.2 built (sha 9bbc2c77...), versioned dl + landing
deployed + verified.

# 21k.19 - the popup question
- THE ANSWER: the popups exist because the exe is UNSIGNED - SmartScreen warns on unknown-
  reputation downloads and Defender heuristics distrust what it cannot attribute. Every
  competitor without popups pays for a CODE-SIGNING CERT. Options given to owner: Azure
  Trusted Signing (~$9.99/mo, Microsoft's own service), OV code-signing cert (~$100-240/yr,
  reputation builds over a few weeks of clean downloads), EV (~$300+/yr, instant SmartScreen
  trust). FREE lever: microsoft.com/en-us/wdsi/filesubmission - submit the exe as a false
  positive; after MS analysis Defender detections are pulled. Also: launch via the INSTALLED
  shortcut (no mark-of-the-web on %LOCALAPPDATA% exe = no per-launch SmartScreen); the
  downloaded setup exe is the only file that warns, once per download.
- CODE (Setup.cs): stale-browser sweep now uses Process.Kill() instead of spawning a
  'taskkill /F' command line - same effect, far less like the command-line killers AV
  heuristics hunt. Build is SIGN-READY: build.cmd has the commented signtool line (SHA256
  + timestamp) to uncomment the moment the cert exists - sign BEFORE the SHA-256 step.
- v1.4.2: versioned dl LiquidityCharts-Setup-1.4.2.exe + version.txt + landing links (3)
  updated; md5 local==VPS (98e657db...); live page serves the 1.4.2 links.
- GOTCHA: PS .Replace + WriteAllText silently did NOT persist once (file verified unchanged
  after the command reported success-ish) - re-did with -replace + verified by RE-READING
  the file before deploy. Never trust a mutation without re-reading.

# liquiditycharts.xyz - where things stand, 2026-09-19 (21k.18: SITE REBUILT exocharts-style + NEUTRAL BLACK colour run + native loading box + PIN off + versioned downloads, v1.4.1)

Owner: site 'looks so ai... live tape and this bs its ai sloppy stuff... study how the other
competitors do and 1 to 1 copy theirs and just our uniqueness is that its free'; 'dark blue tint
lets do black or mac grey black mix something other than the blue pls on software'; 'build a
proper loading screen like minimized small window... a spinning circle... clean and native';
'pin is a bit annoying each time... remove the pin for now'. v1.4.1 built (sha baed9337...),
web+site+dl deployed, all curl-verified, live shots taken.

# 21k.18 - competitor-clone site + neutral black + loading box + no pin
- SITE REBUILD (deploy/site/index.html, full rewrite): Exocharts page structure 1:1 - nav
  (mark+word / Features FAQ Manual Open app / green Download), hero (kicker + 'Footprint charts
  for crypto perps. Free.' + real product screenshot img/app-shot.png), Desktop-or-browser two-
  column, plain two-column feature list (no icons/cards), 'Free.' section (THE differentiator,
  owner's words), FAQ as native <details>, minimal footer. LIVE TAPE DELETED (script + /api/tape
  strip gone - zero JS on the page). No changelog section, no testimonials (fake = slop).
- COLOUR RUN to NEUTRAL black (owner: blue tint out, 'black or mac grey black mix'), site AND
  software: draw.js PALETTE bg #131722->#141414, panel->#1d1d1d, panel2->#222222, line->#2a2a2a,
  grid->#1e1e1e, ink->#d4d4d4, inkDim->#989898, inkFaint->#6d6d6d, va->#232323; appearance.js
  CHROME_THEMES.Dark array same values; style.css --bg #141414 (cache v=20260919q); chart.html
  theme-color #141414; Setup.cs BAR_BG 20,20,20 / BAR_LINE 42,42,42 / INK 232,232,232 / AuthGate
  bg 20,20,20. CANDLE/teal data colours UNCHANGED (deliberate - candidate for the sexier pass).
  appearance.js TradingView presets untouched (user-selectable, intentionally TV).
- LOADING BOX (Setup.cs AppHost): window starts as a SMALL 420x280 borderless box - kit mark,
  'Starting Liquidity Charts', version, NATIVE marquee ProgressBar (not a hand-drawn spinner);
  Adopt() GROWS the same window into the 1600x900 app frame when the chart lands (one continuous
  launch). Full-screen splash + dots timer deleted. Shots: _mrk/r21p-loading.png, r21p-grown.png
  (marquee/version overlap found in the first shot and fixed: marquee Top = H-52).
- PIN OFF: REQUIRE_PIN=false const in Main; AuthGate class untouched for the later comeback.
- VERSIONED DOWNLOADS: site serves /dl/LiquidityCharts-Setup-1.4.1.exe (landing links it x3);
  plain LiquidityCharts-Setup.exe kept for the auto-updater. This kills the 're-downloaded but
  still old' trap - his browser was cache/Downloads-serving the stale exe.
- BING (owner: 'still launches bing and then bing disappears'): his box still RUNS the old
  installed exe - v1.4.0+ physically cannot open anything but the kiosk (Fallback deleted in
  21k.17). Fix for his box: download the VERSIONED setup, run it, Repair. Desktop shortcuts get
  the kit icon from the new exe (Windows icon cache may briefly show stale pictures).
- VERIFIED: build clean (155,136b); exe md5 local==VPS (c4edaa8c...); version.txt 1.4.1; landing
  live (versioned links, tape gone, app-shot 200); draw.js/style.css live neutral; chart prod
  0 page errors, colEdges cpr=1464/plotW=1554 (wall park intact); landing full-page shot
  _mrk/r21p-site.png. Web cache-bust: style.css?v=q; draw/appearance ride module graph.
- NEXT: owner re-downloads (versioned!) + Repair, or restarts twice for auto-update; Exocharts
  screenshot pass (save to disk + path); 'sexier' site pass AFTER he blesses this structure;
  candle colour decision (teal vs kit #00C752/#FF6C52); indicator-settings pass (21k.14
  carry-over); PIN return criteria (owner will ask); code-signing cert still OWNER PURCHASE.

# liquiditycharts.xyz - where things stand, 2026-09-19 (21k.17: NEW NATIVE SETUP with Repair/Modify/Remove + BING LAUNCH KILLED, v1.4.0)

Owner: 'its still the old logo and its glitched... when i open the app its the old logo and it
openes it in bing? stop opening it in bing' + 'just make a new stup thingy also in the setup
other apps have repair or modify add that as a step... make it clean and no ai slop in the setup
only native style'. Commit pending, v1.4.0 built (dl/version.txt=1.4.0, sha b0cb6ccd...),
deployed + curl-verified, wizard live-verified via PrintWindow shots.

# 21k.17 - maintenance wizard + the end of Bing
- BING ROOT CAUSE: AppHost.Fallback() did Process.Start(url) whenever the kiosk window was not
  found fast enough - that opens the DEFAULT browser on ITS start page (Bing). Also the window
  find only checked browser.Id, but Chromium hands the URL to a DIFFERENT process and exits, so
  the pid we had was often dead and the find timed out into the fallback.
- FIX (Setup.cs AppHost): Fallback DELETED -> NoBrowser() = native MessageBox + clean close,
  never the default browser. BeginLaunch now tries the embedded kiosk THREE times (profile
  sweep before each); window find is FindOurWindow(): WMI-enumerate msedge/chrome processes
  whose cmdline carries browser-profile, EnumWindows for a visible Chrome_WidgetWin_1 of any
  of those pids, preferring a title containing liquidity; poll up to ~20s (500ms ticks).
- MAINTENANCE WIZARD (owner's repair/modify ask): running the setup exe again on an installed
  machine - or ARP Change (--modify, ModifyPath now registered) - opens the classic
  Repair / Modify / Remove page. Repair = replace InstalledExe with this setup exe + rebuild
  shortcuts + ARP (this is what pulls a stale install to current). Modify = desktop/start-menu
  shortcut + start-with-Windows checkboxes (HKCU Run, StartupSet/StartupOn). Remove = existing
  Uninstall(). --repair/--modify args preselect. Fresh installs keep
  Welcome(kit mark PNG) -> License -> Ready (now with the same options as checkboxes) ->
  Progress -> Finish. All native: SystemColors, Segoe UI 9, standard buttons, FixedDialog -
  zero custom chrome. AppHost.ResBitmap/MarkBig now internal (wizard wears the kit mark).
- REGISTER ARP: NoModify/NoRepair=1 dropped, ModifyPath = "exe" --modify.
- UNINSTALL also clears the Run value. Installer version bump: 1.4.0 (auto-update chain will
  offer it; Repair from the downloaded setup also lands it instantly).
- VERIFIED: build clean (155,136 b); wizard live-tested via tools/_wiz21o.ps1 (Start-Process +
  PrintWindow by title + WM_CLOSE): fresh-flow shot r21o-wizard-*.png + maintenance shot
  (marker exe dropped in %LOCALAPPDATA%\LiquidityCharts then removed) - mark, radios, native
  caption all correct. Deployed exe+version.txt+landing, md5 local==VPS (c776e865...), landing
  v1.4.0+sha curl-verified.
- CPR WALL PARK re-verified on prod (tools/_shot21o-cprwall.mjs): colEdges cpr=1464/plotW=1554
  (=90px column flush to the axis), single plain seam rule visible at the edge, no pill,
  0 page errors. Crop: _mrk/r21o-cpr-crop.png.
- GOTCHAS: PS-in-PS -replace script generation broke (nested quoting) - write probe .ps1 files
  with the editor tool, run directly. git status has PRE-EXISTING noise (src/live/aggBook.ts
  modified, web/panel.css\r deleted) from an earlier session - left untouched, do not commit
  blindly. _-prefixed tools + _mrk/ shots stay untracked by convention.
- NEXT: owner runs the new setup -> Repair (or restarts the app twice for the auto-update
  chain) to finally see the kit logo + wall-parked CPR; CPR 1:1 pass when he sends the
  Exocharts screenshot (SAVE TO DISK + tell Cline the path); indicator-settings row/field pass
  (21k.14 carry-over); kit ground #0D1117 vs kept #131722 owner's call; code-signing cert
  awaiting OWNER PURCHASE.

# liquiditycharts.xyz - where things stand, 2026-09-19 (21k.16: CPR ON THE WALL + PLAIN-LINE SEAMS + KIT-PIXEL LOGO, v1.3.7)

Owner: "the logo looks off; cpr and cpl are wrong with the adjust; cpr should sit more to the
right side on the wall frame side; the handle to adjust changes the chart more than the cpr;
handle should be square just a line like the volume indicator handle adjuster, same size; cpr's
line/red-blue candles are sticking out too much, looks glitched when adjusting". Commit 7bf036e,
v1.3.7 built + uploaded (dl/version.txt=1.3.7, sha 70695cc6...), web+site deployed, both hosts
curl-verified, gates green, pushed.

# 21k.16 - CPR wall park + plain-line seam + logo pixels
- ROOT CAUSE of "adjusting is glitched": CPR was DRAWN at cplW+barsW+profW but the seam handle
  (S.colEdges.cpr) was plotW-cprW - edgePad (up to ~250px of last-candle breathing lane) sat
  between them. The handle floated off the column's true edge; dragging squeezed the bars while
  the column barely seemed to move.
- FIX (app.js): CPR parked ON the wall (cgeom.gutterX = plotW - cprW) - handle x == drawn edge
  by construction; flow lane moved between profile and CPR (flowLo = cplW+barsW+profW,
  geomBase.flowHi = plotW - cprW); side profile gutterX fixed to cplW+barsW (was barsW - it
  overlapped the candles by cplW whenever CPL was on). CPR draw wrapped in save/clip(rect
  plotW-cprW,0,cprW,clipBottom)/restore-in-finally - nothing bleeds past the seam mid-drag
  (the "red and blue candles sticking out").
- SEAM LOOK: grip pill DELETED - column seams are now exactly the volume-pane splitter
  grammar: permanent 2px rule (PALETTE.line, inkDim hot) + 7px hover band, nothing else.
- LOGO (Setup.cs v1.3.7): vector DrawLogo (Stadium/Pill, k=0.0913) DELETED - at strip size the
  six volume pills were ~1px and GDI arcs mushed them ("logo looks off"). DrawLogo now blits
  the kit's own transparent PNGs: mark-32.png (kit app-icon-32-transparent) for the strip
  (s<=1.5), mark-256.png for splash/AuthGate (s>1.5), bicubic + PixelOffsetMode, h=22*s,
  w=h (square). Cached statics like BrandFont - NEVER disposed (GDI+ holds the stream).
  build.cmd: /res:mark-32.png,lc.mark32.png /res:mark-256.png,lc.mark256.png. Strip logoW
  18->20*dpiS; AuthGate mark x cx-33 (was -39); splash cx-44 (was -52).
- GATES: node --check OK; _chkcols21k6: cpr 1464->1514 (right; clamps at min width 40)
  ->1354 (left), cpl 90->170, 0 page errors; _chk21m-pan: +466.7 bars overshoot, holds 10s,
  no snap-back. Stamps __REL cx / app.js?v=20260919f; site v1.3.7 + sha; md5 exe local==VPS.
- GOTCHAS rerun: PS Set-Content put BOM + CRLF into chart.html - normalized via
  [IO.File]::WriteAllText(UTF8Encoding($false)) + CR strip before scp. PS turns git's stderr
  host-key warning into exit-1 NativeCommandError - the PUSH SUCCEEDED (25e8a91..7bf036e);
  read the refmap line, not the exit code. ssh.github.com:443 needed
  StrictHostKeyChecking=accept-new this time (BatchMode refused the prompt).
- NEXT: owner restart (still on <=1.3.6 on his box); Exocharts 1:1 pass when he sends the
  screenshot (have him SAVE IT TO DISK + give Cline the path - chat paste needs a vision
  model his Lite plan lacks); indicator-settings row/field pass (21k.14 carry-over); kit
  ground #0D1117 vs kept #131722 - owner's call; code-signing cert awaiting OWNER PURCHASE.

# liquiditycharts.xyz - where things stand, 2026-09-19 (21k.15: BRAND KIT APPLIED - app strip mark + Bricolage wordmark + kit icons + site lockup, v1.3.6)

Owner: "brandkit on my desktop use it". Kit at C:/Users/elias/Desktop/Liquiditycharts-Brand-Kit
(zip; also unpacked next to it): BRAND-SPEC.md + tokens.json are the law. Icon immutable - three
stadium candles #00C752/#FF6C52/#00C752, wick columns, white volume pills (geometry in
06-svg/mark-for-dark-ui.svg). Wordmark: Bricolage Grotesque 500, -0.02em, never Inter/Arial for
the logo; snow #F3F5F7 on dark. Lockup: mark left + word right, gap 0.72em, navbar mark 36px.
Kit ground token is #0D1117 but we KEPT #131722 as the product black (yesterday's colour run;
flagged to owner - one-token repaint if he wants kit-exact ground). Commit 0b5ee54, v1.3.6 built
+ uploaded (dl/version.txt=1.3.6, sha 3659d3af...), web+site deployed, pushed.

# 21k.15 - brand application
- APP STRIP (Setup.cs): DrawLogo redrawn to the kit mark verbatim (GDI capsules from the SVG's
  own rect+radius numbers, volume pills at kit opacities; Stadium/Pill static helpers - csc is
  C#5, NO local functions). Strip wordmark = Bricolage Grotesque 500: static TTF fetched from
  gstatic (css2 with curl UA), embedded via /res:...,lc.bricolage.ttf, loaded once through
  PrivateFontCollection.AddMemoryFont (BrandFont(); do NOT dispose the cached font - the owned/
  fallback dance in OnPaint handles it). Splash uses the same mark at 4x.
- APP ICON: app.ico rebuilt from kit app-icon-{16,32,48,256}-dark.png (PNG-entry ICO,
  tools-side script was _mkico.ps1, run once manually).
- WEB PWA: web/favicon.svg <- kit mark svg; apple-touch-icon.png <- kit 180; pwa-192/512 +
  favicon-32 added; manifest icons array + background_color #131722 (regex replace had silently
  missed the icons array - verify edits, don't trust -replace exit codes).
- SITE: header lockup per spec (Bricolage links, /img/mark-for-dark-ui.svg 36px + word), favicon
  -> the mark, og:title/description/image added. Assets live under /img/ NOT /brand/ - the site
  nginx block whitelists exact locations (=, /dl/, /img/) and everything else proxies to Node,
  which 404s unknown paths; /img/ is an existing alias. og-image + marks in deploy/site/img/.
- GOTCHAS hit: csc C#5 only; local `f`/`tf` name collisions in OnPaint; /brand/ 404 (moved to
  /img/); manifest icons regex miss. Both hosts verified: manifest pwa-512 OK, /img/* 200,
  favicon brand green, landing lockup + v1.3.6 + sha. Shot: _mrk/r21n-brand.png.
- NEXT: indicator-settings row/field pass (21k.14 carry-over); kit ground #0D1117 vs our
  #131722 - owner's call; code-signing cert still awaiting OWNER PURCHASE.


﻿# liquiditycharts.xyz - where things stand, 2026-09-19 (21k.14: native-quiet caption + ONE-BLACK colour run + settings chrome quieted, v1.3.5)

Owner: caption icons/strip "isnt windows native size... fix it so its exactly the same as theirs
and smaller and more quiet and clean" + "should match in colors... do a color run, frame and
software black and website too" + indicator settings should join the instruments-menu family
("clean and quiet... thats what i want for the whole software"). Commit b36343d, v1.3.5 built +
uploaded (dl/version.txt=1.3.5, sha 4fbb7373...), web+site deployed, pushed. Earlier today:
21k.5 unbounded scroll, 21k.8-11 app polish rounds, 21k.12 column handles, 21k.13 markers/pan.

# 21k.14 - the quiet pass
- ANSWER TO "whats our default colors? just black 0000?": NO - the software black is #131722
  (RGB 19,23,34), a blue-black; pure #000 is only text/shadows. The run made #131722 THE black:
  frame strip + AuthGate (were #0d1117), web chrome --bg (was #0f0f11), site (was #0f1117),
  canvas already #131722. Hairline under the strip now #2a2e39 (web PALETTE.line).
- DEFAULT THEME (web/lib/appearance.js CHROME_THEMES.Dark) rewritten to the canvas palette
  verbatim: #131722/#1a1e29/#2a2e39/#d1d4dc/#9598a1/#2a2e39 - was neutral #0d0d0f, which is why
  the DOM and the canvas wore two blacks. Verified live: getComputedStyle --bg = #131722.
- NATIVE CAPTION (deploy/win-setup/Setup.cs): BAR_H 38->32, title Segoe UI 9pt REGULAR (was
  Semibold 9.75), glyphs MDL2 7.5pt = the native 10px box (was 10pt = ~13px - GDI fonts are
  POINTS; SetProcessDPIAware is on), logo scaled 0.85. Lands in v1.3.5 - owner restarts to get it.
- SETTINGS FAMILY, STARTED (web/windows.css): .win-head 30->28px, .win-title regular t-sm var(--ui)
  (was semibold display face + ticker tracking), .set-tab strip 36->34px + t-sm. NEXT: the
  row/field pass inside indicator settings (labels, inputs, selects, gear rows) to finish the
  instruments-menu quiet; then the rest of the software in that direction.
- STAMPS: __REL cv->cw (appearance.js has no ?v= of its own - served no-cache). Verified:
  dl/version.txt=1.3.5, installer 200, style.css/windows.css/appearance.js live on both hosts,
  landing v1.3.5 + sha updated. site/lib does not exist (site host proxies /lib -> web/lib).
- CARRY-OVERS: code-signing cert awaiting OWNER PURCHASE; aggBook BAND + panel.css\r uncommitted;
  grey-vs-amber update text one-liner; F11/Esc kiosk quirk.


﻿# liquiditycharts.xyz - where things stand, 2026-09-19 (21k.13: plates ON the dash tip, fold keyed at the real frame, future scroll verified unbounded)

Owner: labels "isnt on the utter left edge of the dashed line... looks glitched" + "the dextend
effect isnt 100% yet" + "it stops me at the last candle so i cant go into 2027... remove the
invisible border". LIVE on both hosts (app.js?v=20260919e, __REL cv, markers.js), pushed.
Earlier today: 21k.12 column handles (1c47f86), 21k.8-11 revert/splash/caption/gate/Bing.

# 21k.13 - markers/pan polish
- PLATES ON THE TIP (web/lib/markers.js): PLATE_NUDGE_X 12 -> 0. 21i's "a step to the right"
  read as a plate floating off the line's first pixel; now the plate's left edge IS the dash's
  left edge (wall, column, or riding tip). Visual: _mrk/r21m-plates.png (dVAH flush).
- FOLD KEYED AT THE REAL FRAME (markers.js + web/app.js): lastX went out as barsW + overshoot*bw
  (bars-space) but markers folded it against plotW (canvas-space) - off by exactly the CPL+CPR
  widths when columns are on: peel started a gutter late, live sat ~190px inside the "future"
  branch. Now app.js sends the candle's TRUE canvas x ((geomBase.left??0)+barsW+OVERSHOOT_BARS*bw)
  and markers.js keys on frameX = gutter + barsW. CHK20X PASS ("peeling, shorter than live" +
  "deep history: fully retracted at the frame").
- FUTURE SCROLL VERIFIED UNBOUNDED (no code change): OVERSCROLL=Infinity went live 13:21 today
  (21k.5); his wall was the stale in-app session - the wrapper keeps the old page until restart.
  Probe (tools/_chk21m-pan.mjs): zoomed to count 438, dragged 1400px, overshoot +466.7 bars past
  the last candle, held 10s, no snap-back, 0 errors. Tell owner: RESTART THE APP (or reload the
  page) and the border is gone.
- __vp duplicate fixed (app.js): a second globalThis.__vp definition shadowed the first and
  dropped `total`; now one definition carrying right/count/total (broke field probes).
- New tools: _chk21m-pan.mjs (future-pan wall probe + future-field shot), _shot21m-plates.mjs
  (plate-flush shot). Shots: _mrk/r21m-future.png, _mrk/r21m-plates.png.
- STAMPS: __REL cu->cv, app.js?v=20260919e. Both hosts curl-verified (chart.html stamp, markers
  SITS ON THE TIP, app.js GUTTER INCLUDED). Gates: node --check x2, CHK20X PASS.
- CARRY-OVERS: code-signing cert awaiting OWNER PURCHASE; aggBook BAND + panel.css\r uncommitted;
  F11/Esc kiosk quirk; grey-vs-amber update text one-liner if he wants it.


﻿# liquiditycharts.xyz - where things stand, 2026-09-19 (21k.12: CPR/CPL handles in pane-seam grammar + flush columns)

Owner: 'cpr and cpl should have handles on them to adjust size... not the same as i have on the
oi or cvd indicator? should be same' + 'glitched, not on the edge of the candles... its inside
of it not on the edge'. Commit 1c47f86, LIVE (app.js/chart.html x2 roots + cpr.js, stamps
verified on both public hosts), pushed. Earlier: 21k.8 revert/grips/logo, 21k.9 splash/settings,
21k.10 native caption + DESIGN LAW, 21k.11 amber update text + login gate + Bing fix.

# 21k.12 - column handles + flush (1c47f86)
- HANDLES = PANE-SEAM GRAMMAR ROTATED 90 DEGREES (web/app.js seam block): the OI/CVD panes
  resize over a permanent divider rule + a 7px band that lights under the hand; the CPR/CPL
  edges now do the same vertically - 2px PALETTE.line rule (inkDim hot) the full price-pane
  height at the column edge, 7px withAlpha(ink,.1) band full height on hover/carry, grip pill
  on the rule. Drag unchanged (probe green, 0 errors). This is the "same as oi/cvd" ask.
- FLUSH (web/lib/cpr.js): barSpan gutterW-2-labelW -> gutterW-labelW - bars now run all the way
  to the candle boundary on the CPR (the 2px holdback read as "inside, not on the edge").
- PERIOD CANDLE ON THE EDGE both columns: showOhlcCandle cx was flipSide-dependent (CPR's sat
  on the OUTER edge); now always gutterX + gutterW - 6 - six px in from the chart-facing edge,
  same side both columns, where the bars end.
- STAMPS: __REL ct->cu, app.js?v=20260919d. Both hosts verified via curl (chart.html stamp,
  app.js PANE-SEAM GRAMMAR marker, cpr.js FLUSH marker). Gates: node --check, _chkcols21k6,
  _chk20x PASS. Keep tool tools/_chipshot.ps1 (PrintWindow strip capture for the app frame).
- CARRY-OVERS: code-signing cert awaiting OWNER PURCHASE; aggBook BAND + panel.css\r uncommitted;
  F11/Esc kiosk quirk; if the amber update text should be grey, one-line change.

Owner: 'the restart update button isnt what i wanted - small grey clean native windows text
typography, update v1.4.14, just say update or in yellow orange ish, same place' + 'when i
restarted it opened bing' + 'build so the auth window like a login screen before it opens the
main app'. Commit affaa0d, v1.3.4 deployed, pushed. Earlier this day: 21k.8 revert/grips/logo,
21k.9 splash + settings fix, 21k.10 native caption + DESIGN LAW.

# 21k.11 - chip text, login gate, Bing fix (affaa0d)
- UPDATE NUDGE: teal chip retired; plain Segoe UI 9pt text "update vN" / "restart to update" in
  amber (255,185,0), hover (255,205,66), text-only, same spot left of caption buttons. Verified
  live by temporarily publishing version.txt 9.9.9, shooting, restoring to 1.3.4 within a minute
  (shot _mrk/r21k11-chip4.png). NOTE the running installed app may have briefly shown update
  v9.9.9 - harmless, the dl/ exe was always the real 1.3.4.
- LOGIN GATE (AuthGate class, runs before AppHost; closing it quits): create-PIN on first run
  (twice, >=4 chars), unlock on later runs, red error on wrong PIN, "Forgot PIN? Reset it"
  resets locally. PIN = salted SHA-256 in auth.dat (InstallDir / %TEMP% for dev) - a gate, not
  a vault. Native TextBox/Button/LinkLabel on the black; window drags by its face; Win11
  rounded corners. Shots _mrk/r21k11-auth-create.png / -auth-unlock.png / -auth-wrong.png.
- BING FIX: stale kiosk Edge owning the profile swallowed a new launch (start page appeared
  instead of the app). BeginLaunch now kills any msedge/chrome whose command line names OUR
  profile before starting (WMI Win32_Process; owner's own browsing never matches). Added
  /r:System.Management.dll to build.cmd.
- LOG ROBUSTNESS: lcsetup.log open was truncate+exclusive - the installed instance holding it
  crashed a second launch with an error box (hit live). Now append:true, and falls back to
  TextWriter.Null on any failure.
- v1.3.4, sha256 b4209cda54a31d68209870fd294d7a2d5cbe345093309feeddaae5786929e760, deployed
  (exe + version.txt + landing), live-tested full flow. No web code changes.
- ON THE OWNER'S NEXT APP RESTART: 1.3.3 -> auto-swap to 1.3.4, then he'll be asked to CREATE
  A PIN once, then unlock with it each launch. Tell him: forgot PIN = "Forgot PIN? Reset it".
- CARRY-OVERS: code-signing cert awaiting OWNER PURCHASE; aggBook BAND + panel.css\r uncommitted;
  F11/Esc kiosk quirk; update nudge is amber - if he wanted grey instead, one-line color change.

Owner: 'the close icon and stuff should be windows native like others, rn its some custom
reconstructed bs... write it as a rule that only windows native and clean design, no ai slop
like ur doing on the website and on the app'. Commit ff03d22, v1.3.3 deployed, pushed.
Prior this session: 21k.8 (84f5a59) automarkers reverted to 21i + grips unmissable + strip logo;
21k.9 (c09c682) splash screen + settings survive exit (graceful browser shutdown).

# 21k.10 - native caption + the rule (ff03d22)
- DESIGN LAW added to repo AGENTS.md (top, permanent): Windows app = native conventions only
  (MDL2 glyphs, native hovers, DPI-scaled metrics); web + app = the shipped flat/hairline/teal
  language; NO AI slop (gradients, glass, emoji UI, decorative bloat, generated-looking pages).
  Every future session reads this first - it is the owner's standing instruction.
- CAPTION BUTTONS REDONE NATIVELY (deploy/win-setup/Setup.cs AppHost): Segoe MDL2 Assets glyphs
  E921/E922/E923/E8BB via TextRenderer.DrawText, native light hover fill on min/max
  (alpha-31 white), native Win11 close hover #C42B1C + white glyph, TRUE maximize/restore button
  added (third button, toggles WindowState), 46px buttons + 38px strip DPI-scaled on Load
  (CreateGraphics().DpiX), Win11 rounded corners via DwmSetWindowAttribute(33, 2). All strip +
  splash text switched from GDI+ DrawString to TextRenderer (crisp, native). HOVER const removed,
  CLOSE_HOVER -> (196,43,28), CAPTION_HOVER added. Shot _mrk/r21k10-caption5-crop.png shows the
  native -/square/x rendering (PrintWindow capture - CopyFromScreen shows occluding windows).
- v1.3.3, sha256 164147b9f20b434176d93f024a8b997939ba493ff1dc0adece2437531b4eb393, landing
  version + hash updated, exe + version.txt + index.html deployed md5-verified, live-tested
  (launch, native glyphs, graceful close). No web code changes.
- GOTCHA: testing the app on the owner's live desktop - CopyFromScreen captures whatever is
  VISIBLE (his windows occlude ours); use PrintWindow(hwnd, hdc, 2) for the host window's own
  content, and SetForegroundWindow first for screen shots.
- CARRY-OVERS: code-signing cert awaiting OWNER PURCHASE; aggBook BAND + panel.css\r deletions
  uncommitted; F11/Esc kiosk quirk; owner to confirm the new caption looks right to him.

Owner round 21k.9: 'is this a web inside an app... exocharts has a loading screen first then
opens the software, can u do that' + 'it doesnt save my settings when i exit the app and restart
it'. Commit c09c682, v1.3.2 deployed (exe + version.txt + landing, md5-verified), pushed.
Prior this session: 21k.8 (84f5a59) - automarkers reverted to 21i, CPR/CPL grips unmissable,
v1.3.1 strip logo; white-strip scare = he was looking at an old 1.2.0 Edge window.

# 21k.9 - splash + graceful shutdown (c09c682)
- SPLASH: AppHost paints big 4x candle logo + "liquiditycharts" + animated "starting up..." +
  version while the browser boots; 400ms timer ticks dots until Adopt. KEY: the browser window is
  now HELD OFFSCREEN until the page renders - after FindBrowserWindow, poll GetWindowText until
  the page <title> ("liquidity...") shows, +1200ms paint beat, then SetParent. Chart appears
  fully formed; no black flash. Shot _mrk/r21k9-splash3-crop.png. DrawLogo(g, x, mid, scale).
- SETTINGS FIX: root cause of lost settings = OnFormClosed taskkill /T /F on Edge; localStorage
  is only guaranteed on disk after a CLEAN Chromium shutdown. Now: PostMessage WM_CLOSE to the
  browser, background WaitForExit(6000), taskkill only as backup. VERIFIED: WM_CLOSE to host ->
  dedicated-profile Edge exits by itself (msedge 12->5, remainder = owner's own browsing),
  LevelDB clean (LOG.old rotated). browser-profile in InstallDir was never deleted - the flush
  was the problem. NOTE: exit now takes up to ~6s worst case before the process fully goes away.
- APP MODEL (answered to owner): site in a borderless Edge/Chrome window + our frame - the
  Discord/Slack/Teams model; exocharts is native Java, splash is the native-feel fix.
- v1.3.2, sha256 03ca587f6b6bb10fba66c768d54da4d82226c731162e380f7e6db32a9a7f8b7a. Live-tested:
  splash shot, rendered adoption, graceful close x2, no stray processes. No web changes this round.
- CARRY-OVERS: code-signing cert still awaiting OWNER PURCHASE (then ~10 min wiring + copy fixes);
  aggBook BAND 0.05->0.03 + panel.css\r deletion uncommitted; F11/Esc kiosk quirk remains.

Owner round 21k.8: 'automarkers are fucked completely, revert to the old ones the ones that
worked' + 'u didnt fix cpr and cpl' + 'the strip is white, i said black, it should carry the
logo'. Commit 84f5a59, LIVE (deployed x8 to web/ + site/ + web/lib/ + site/dl/, md5-verified,
both public hosts serve the new stamps), pushed.

# 21k.8 - revert + unmissable grips + strip logo (84f5a59)
- AUTOMARKERS REVERTED: web/lib/markers.js checked out from 4b80cc4 (21i) - labelBox() back to
  PLATE_NUDGE_X = 12 (plate rests a step along the dash from the line start), 21k.5's
  centre-on-dash placement retired in full. verify-markers green on the reverted code. NOTE: the
  21i state is what "the old ones" meant here; if he still hates it, the next-older state is
  81e0b87 (21d/e, no peel at all).
- CPR/CPL THIRD ROUND - grab band + grip made unmissable (the drag was never broken): COL_SEAM_PX
  10 -> 12 (every report was a miss by a few px), at-rest grip alpha .30 -> .55, pill 5x28 ->
  7x34. _chkcols21k6 re-run: cpr 1464->1514->1354, cpl 90->170, 0 errors; fresh grip shots in
  _mrk/r21-grip-cpl.png / r21-grip-cpr.png show the pill clearly at rest. Width sliders ALSO
  already exist in the CPR/CPL settings dialogs (cprDisplay.width / cpl.width) - tell the owner.
- WHITE STRIP MYSTERY SOLVED: the owner was looking at an OLD 1.2.0 Edge app-window (white
  caption, favicon + min/max/close - exactly his description). The v1.3.x host strip is and was
  BLACK - live screenshot at 5:07 PM proved it (his app had auto-updated and relaunched at
  5:05:59 PM, log 'start 1.3.0 / browser embedded'). The two 'LiquidityCh' tiles he might click
  are just DESKTOP SHORTCUTS, not stale windows.
- STRIP LOGO (his ask 'where its liquiditycharts - logo'): Setup.cs DrawLogo() draws the
  3-candle favicon mark (TEAL + #ef5350, wicks 1.8px) left of the centred title; title block now
  centres logoW 26 + gap 9 + text as one group. APP_VERSION/assembly 1.3.0 -> 1.3.1, sha256
  b06075517d6661842918b96c18f544d15edb5f44409d29e5cda600a0444fe86c, version.txt = 1.3.1, landing
  hash + version line updated. Live-tested: launched repo exe, shot _mrk/r21k7-strip131-crop.png
  (logo + v1.3.1 on black), then taskkill /T. His installed copy auto-updates on next launch.
- STAMPS: window.__REL 20260907cs -> ct (markers.js), app.js?v=20260919b -> 20260919c.
- VS CODE SLOW (owner report, same box): Code.exe was burning >1 core (delta +5.5s/5s) - huge
  Cline session histories in this window; advised reload window / new task, not a chart bug.

Owner: 'remove the white frame... black custom frame, close and minimize icons there, top center
"liquiditycharts v1.0.0", and if theres an update it will say update > v1.0.1', plus CPR/CPL
'should be able to stretch and adjust it like the other indicators like cvd'. Commit 55a6756,
LIVE (web x2 to BOTH roots, landing + dl md5-verified), pushed.

# 21k.6 - the app window is OURS (deploy/win-setup/Setup.cs AppHost) + CPR/CPL grips (55a6756)
- CUSTOM FRAME: Main now runs `Application.Run(new AppHost(url, runningInstalled, log))`.
  AppHost = borderless WinForms window (FormBorderStyle.None, BAR_H=38 strip, bg #0d1117):
  - strip: "liquiditycharts  v" + APP_VERSION centred (Segoe UI Semibold 9.75), custom
    minimize (line) + close (cross) buttons at BTN_W=44 each, hover fill, close hover red.
  - DRAG/SNAP: MouseDown on strip (not on buttons) -> ReleaseCapture + WM_NCLBUTTONDOWN
    HTCAPTION on the form - native drag, Aero snap; double-click toggles maximize.
  - UPDATE CHIP: background thread SiteVersion() (HttpGet dl/version.txt, 1200ms, Version
    parse) on Load + every 30min; if remote > APP_VERSION: installed builds run the existing
    SwapInNewVersion() silently then the chip reads "restart to update"; not-yet-swapped shows
    "update > v<remote>"; chip click swaps then asks to restart into InstalledExe. Non-installed
    (dev) click opens DOWNLOAD_URL.
  - BROWSER EMBED: Edge (else Chrome) launched `--kiosk "<url>" --user-data-dir=<InstallDir or
    %TEMP%>/browser-profile --no-first-run --no-default-browser-check --edge-kiosk-type=fullscreen
    --window-size=<work-80> --window-position=-32000,-32000`. KIOSK IS REQUIRED: app mode draws
    Chromium's caption INSIDE the client - no style strip removes it (first attempt proved it,
    shot _mrk/r21-host1.png shows the double bar). Dedicated profile so the process WE started
    owns the window (otherwise a running browser hands off and exits). Poll 10s EnumWindows for
    class Chrome_WidgetWin_1 of that pid, strip WS_CAPTION|THICKFRAME|SYSMENU|MINMAX|POPUP, add
    WS_CHILD|WS_VISIBLE, SetParent, SetWindowPos below the strip (re-placed on Resize). Close
    = taskkill /pid <browser> /T /F. ANY failure -> Fallback(): open URL in default browser,
    close host.
  - Wizard Finish "Launch" now Process.Start(InstalledExe). SetProcessDPIAware() before Run.
  - APP_VERSION/assembly 1.2.0 -> 1.3.0. build.cmd: sha256 8ca28a15a3c990aed1cf70275236c2f37e
    732af733d90a610615e693c059f318. version.txt on site = 1.3.0.
  - LIVE TESTED on this box (shots _mrk/r21-host1.png app-mode double-bar WHY, r21-host2.png
    kiosk single-bar WIN): one black frame, centred version, custom -/x only, page fills it.
- CPR/CPL STRETCH - THIRD REPORT, AND THE DRAG ALWAYS WORKED: tools/_chkcols21k6.mjs (KEPT)
  proves edges move on prod (cpr 1464->1514->1354, cpl 90->170). What failed was the FINDING:
  the seam was invisible until hover. FIX (web/app.js seam block, end of frame): grip pill now
  ALWAYS drawn on every column edge - rgba(148,163,184,.30) at rest, .95 + hairline when hot
  (S.colSeamX within COL_SEAM_PX or being carried). Grip shots _mrk/r21-grip-cpl.png (clear)
  and r21-grip-cpr.png (subtle over the side profile). 0 page errors.
- STAMPS: app.js?v=20260919a -> 20260919b in chart.html (both web/ and site/ copies).
- DEPLOY GOTCHA (cost half an hour): chart.html/app.js must go to BOTH
  /opt/liquiditycharts/web/ (Node service serves /chart.html there - nginx only serves exact
  /, /manual.html, /dl/, /img/ from site/) AND /opt/liquiditycharts/site/ (plain-domain
  landing copy); exe + version.txt -> site/dl/. Verify BOTH public hosts serve the new stamp
  (app. and plain) before trusting an md5 of site/ alone.
- GATES: verify-viewport/-markers green, _chk20x PASS, verify-levels keeps only its 2
  documented stale fails. index.html: v1.3.0 + new hash + changelog x2 (custom frame, grips).


# 21k.5 - "still glitched" plates + unlimited future scroll (6d89d40)
- PLATES CENTRED ON THE DASH (web/lib/markers.js labelBox): 21i's PLATE_NUDGE_X = 12 retired.
  A left-end plate now takes the MIDDLE of the dash's visible run:
    dashStart = max(0, min(x0, x1 - bw)); dashLen = x1 - dashStart;
    bx = dashLen >= bw ? dashStart + (dashLen - bw)/2 : dashStart  (clamped >=0, <= x1-bw).
  Right-end plates and price tags untouched (x1 - bw).
- WHY THIS IS ALSO THE DE-EXTEND FIX: during the history peel the plate now rides the
  remaining dash run and leaves the frame WITH the line - before, it anchored at the tip and
  floated detached in front of the retracting stub ("deextend not at the right place").
  A dash too short for the plate keeps the plate at the tip (overflow right unavoidable).
- UNBOUNDED FUTURE (web/lib/viewport.js): OVERSCROLL 10 -> Infinity. range()/clamp() math
  stays safe (maxRight=Infinity; vp.right itself is always finite). Renderer draws only real
  bars; timeTicks labels only the on-screen blank; peel saturates at plotRight; Now/lock walk
  home. liqheat.js has its OWN OVERSCROLL=1 (NOT imported from viewport) - verify-liqheat
  stayed green, do not "fix" it to match.
- SETTINGS COPY: settings-exo.js labelSide description now says Left end = centred, rides the
  line when it retracts (stored value still 'Left end' - no migration).
- GATES: tools/verify-viewport.mjs 'capped at half a screen' -> 'a huge push lands exactly
  where it was sent' (OVERSCROLL import dropped); tools/verify-levels.mjs left-tag check ->
  centred (bx === 100 + (400 - bw)/2 on the 100..500 dash) + short-dash dock at 450. Green:
  verify-viewport/-markers/-mrktags/_chk20x; verify-levels keeps ONLY its 2 documented
  pre-existing stale fails.
- STAMPS: chart.html __REL 20260907cr->cs (markers.js rides opt()/__REL), app.js?v=
  20260917df->20260919a, app.js's viewport import ?v=20260905b->20260919a (app.js static
  import of settings-exo is covered by the app.js bump).
- PROOF (tools/_shot21m.mjs, KEPT): r21-m1 live plates astride dashes; m5 mid-peel plates
  riding the stubs; m4 deep future (candle parked far left, dated blank axis); m2-vs-m3 time
  axis strip BYTES differ past the old 10-screen mark = still panning where the wall used to
  clamp. 0 page errors.
- GOTCHAS: PS single-quoted GIT_SSH_COMMAND eats backslash paths - use forward slashes
  (ssh -i C:/Users/...); node -e with template literals dies in PS quoting - write commit
  messages to a file with the editor and git commit -F; probes' mkdirSync('_mrk') lands at
  the process CWD (repo root), not tools/.

# 21k.4 - "website still kinda ai default... a mix" + the Defender question (4a52386)
- LANDING "MIX" PASS: kept the clean structure, injected the product's DNA. (1) LIVE TAPE STRIP
  between hero and screenshot: EventSource to /api/tape?symbol=BTCUSD&venue=bybit (same endpoint
  the app uses, unbuffered, refcounted upstream) - shows "tape live | BTCUSD Perp <last> Bybit |
  since you opened this page <X> bought / <Y> sold | N prints" in mono; fails quiet (hides if it
  errors before the first batch). tools/_soaktick21k.mjs = 12s soak + text assert + shot k13.
  (2) Accent moved off default-blue to the app's teal #26a69a (primary button = teal with dark
  text), links follow. (3) mono "01..05" indexes on the h2s, --mono var. index.html only; md5
  local==VPS after deploy.
- REAL PRODUCTION BUG FOUND BY THE TICKER (owner's charts were freezing too): the inverse socket's
  subscription set contained '--help' (an argv flag that leaked into a symbol list sometime in the
  past; it survives reconnects in sock.symbols). Bybit refuses the WHOLE subscribe op when one
  topic is unknown -> after every reconnect and every quiet-topic resubscribe that carried the
  poison, NOTHING subscribed; the per-symbol watchdog then recycled the socket every ~5min and
  the cycle repeated. Symptom: inverse BTCUSD/ETHUSD journal stopped growing, /api/tape sent no
  bytes (SSE headers only flush on first write), /api/live only answered from its seed replay.
  Linear kept flowing, which masked it.
- FIX (src/live/bybitLive.ts): (1) connect()/seedSymbol() reject any symbol not matching
  /^[A-Z][A-Z0-9]{1,19}$/ - closes the entry point for good; (2) on a refused subscribe, EVICT the
  refused topic from entry.symbols and resubscribe the survivors (port of bybitOiLive's cure).
  CRITICAL REFINEMENT: evict ONLY on 'handler not found' - 'already subscribed' arrives with the
  same success:false + ret_msg shape (it is Bybit CONFIRMING a duplicate ask), and evicting on it
  once ate the entire inverse set symbol-by-symbol in production within minutes. Same
  handler-not-found-only restriction applied to bybitOiLive.ts (latent same flaw), and the
  malformed-symbol guard added to tapeFeed.ts connect() (dash allowed for Coinbase-style names).
- DEPLOY: scp bybitLive.ts/tapeFeed.ts/bybitOiLive.ts to /opt/liquiditycharts/src/live/ + systemctl
  restart liquiditycharts (tsx runs TS directly). tsc --noEmit on the VPS: 0 errors in the three
  files (repo has pre-existing liqmap/worker + server/index errors - not ours). Verified in prod:
  on the first boot the eviction fired for real (BTCPERP is ALSO dead on inverse - delisted - and
  was auto-evicted correctly: 'handler not found' -> evicted -> survivors resubscribed); all four
  remaining inverse symbols now grow their journals (BTCUSD inverse is just quiet on a Saturday:
  ~716B/12s is real flow); /api/tape streams; ticker shows live prints; probe 0 page errors.
- NOTE: tsc is NOT installed on the Windows side (no node_modules locally) - typecheck on the VPS
  with npx tsc --noEmit. Remote bash scripts written on Windows carry CRLF: strip with
  [IO.File]::WriteAllText($f, ($raw -replace "`r",'')) before scp, or bash chokes.
- DEFENDER/SMARTSCREEN (owner asked "way to remove it?"): unsigned exe = SmartScreen
  'Unknown publisher' + possible Defender heuristics on the download+swap updater pattern. Only
  real cures: (1) code-signing cert - OV ~$100-250/yr (warning fades as reputation builds) or EV
  ~$300-500/yr (fastest); since 2023 keys live on a token/cloud (Certum SimplySign, SSL.com
  eSigner, Sectigo). Once bought: signtool sign /fd SHA256 /tr timestamp into build.cmd, then drop
  the SmartScreen copy from landing + wizard notes. (2) Submit the exe at
  microsoft.com/wdsi/filesubmission as a developer to clear Defender detections specifically.
  (3) Time+download volume alone also burns down SmartScreen reputation. Owner must buy the cert
  (payment+identity); integration is ~10 min once it exists.

# 21k.3 - "it feels a bit AI and cheap in the setup and the website" -> make it anti-AI / native (0add9b9)
- WIZARD REBUILT NATIVE (the dark custom wizard was itself the "AI tell"): classic light Windows
  installer look, MSI/Inno-style - system colors, standard 75px buttons (< Back / Next > / Cancel,
  Cancel bottom-left), "Setup - Liquidity Charts" title, pages: Welcome ("close all other
  applications...") -> License Agreement with RADIO BUTTONS "I accept / I do not accept" (decline
  pre-checked, Next gated on accept radio) -> Choose Install Location (path box + "Space required:
  0.1 MB") -> Installing with a real ProgressBar + Consolas INSTALL LOG ("Extract: ...
  Shortcut: ... Registry: ... Done.") -> Finish + Launch checkbox. Version 1.2.0.
- LANDING ANTI-TEMPLATE: killed the 6-card grid + tags entirely. New structure: tight hero ->
  REAL SCREENSHOT of the live app (deploy/site/img/app.png, captured from prod via
  tools/_shotapp21k.mjs, 136KB) -> "The short version" SPEC SHEET (6 hairline rows, no cards) ->
  Download (v1.2.0 + SHA-256 76caaf6f...c6b) -> "What's new" CHANGELOG (5 dated mono entries, human
  voice - the most anti-AI element there is) -> manual/contact/footer. Served via NEW nginx
  `location /img/` alias (deploy/nginx-liquiditycharts updated + reloaded).
- SHIPPED: exe+version.txt v1.2.0 on VPS (md5 local==VPS), /dl/ 200, landing hash matches
  sha256sum, probe 0 errors, wiztest full pass (ARP 1.2.0, shortcuts, launch). Machine left clean.
- GOTCHAS: (1) _wiztest21k.ps1 matched the OLD exact window title 'Liquidity Charts Setup' - the
  native title is 'Setup - Liquidity Charts', so hwnd=0; now matches *Liquidity Charts* + visible.
  (2) After rebuilding, the /dl/ upload step is SEPARATE from build.cmd - first deploy attempt left
  1.1.0 on the VPS; always re-check md5 after upload. (3) _wipe21k.ps1 = clean-state helper
  (folder+ARP+shortcuts); use before _wiztest21k.ps1.

# 21k - split app.liquiditycharts.xyz (chart) from liquiditycharts.xyz (landing + manual + Setup.exe)

# 21k.1 - app. subdomain LIVE + Windows package done "like professional teams do it"
- DNS + TLS DONE: owner added the Namecheap A record (app -> 167.233.80.114), certbot --nginx issued
  + deployed the cert for app.liquiditycharts.xyz with --redirect (auto-renews). https://app. 200,
  http -> https. The domain split is fully live.
- WINDOWS PACKAGE, the professional pass (Setup.cs rewritten, still one ~19KB exe):
  1. VERSION 1.0.0: APP_VERSION const + [assembly: AssemblyTitle/Product/Version] attributes -
     exe Properties > Details shows real metadata; --version flag shows it too.
  2. ADD/REMOVE PROGRAMS: installs an HKCU Uninstall key (DisplayName/DisplayVersion/DisplayIcon/
     Publisher/UninstallString/NoModify/NoRepair/EstimatedSize) - the app shows in Windows
     Settings > Apps like real software; --uninstall removes the key.
  3. SELF-UPDATE: on launch (installed exe only) it fetches /dl/version.txt (1.2s timeout), and if
     the site is newer it Launch()s FIRST then downloads the new exe, checks the MZ header, and
     rename-swaps (running exe -> .old is legal; .old is swept on the next launch). All failures
     swallowed by design. build.cmd writes version.txt from APP_VERSION.
  4. BUILD SCRIPT deploy/win-setup/build.cmd replaces the csc one-liner: builds, writes version.txt,
     prints SHA-256 to paste into index.html. Release = bump version, build, upload exe+version.txt
     together, paste hash into the landing page.
  5. LANDING shows Version 1.0.0 + SHA-256 (hash has overflow-wrap:anywhere for phone) + "not
     code-signed yet"; card 3 + manual section 6 rewritten (self-update + Settings > Apps uninstall).
- GOTCHA (cost a debug cycle): built against 4.0 reference assemblies, HttpWebRequest defaults to
  TLS 1.0 -> the self-update silently never fired. Fix in Main:
  try { ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072; } catch {} // = Tls12
- VERIFIED END-TO-END: install (self-copy hash-identical, 3 shortcuts, ARP v1.0.0); self-update test
  with site version.txt=9.9.9 -> swap ran (.old created, new exe in place); version restored to 1.0.0
  -> relaunch no-op + .old swept; uninstall -> folder + shortcuts + ARP all gone. App-mode windows
  opened by tests closed via WM_CLOSE (tools/_closewin.ps1). md5 local==VPS x3 (index, manual, exe)
  + version.txt serves 200 as "1.0.0". Probe _shot21k2.mjs now also shoots the phone Download
  section (k5): hash wraps cleanly, 0 page errors. Smoke tools: _smoke21k.ps1 (full cycle; the
  uninstaller's Yes is clicked via UIA + PostMessage WM_COMMAND IDYES=6 - SendKeys proved
  unreliable), _uninst21k.ps1, _closewin.ps1. NOTE: never Invoke-Expression nested-quote ssh inside
  PS scripts - it hangs on stdin; run ssh directly.
- NOT DONE (deliberate): code signing (needs a purchased cert - SmartScreen note stays until then);
  NSIS/MSI wrapper (unnecessary for a 19KB self-copying exe with ARP entry + self-update).

# 21k.2 - the SETUP WIZARD (owner: "there should be a setup process like setup download first and then
# double click and finish accept terms and then it installs... like exocharts")
- CHECKED EXOCHARTS ON HIS PC: it is an MSI (MsiExec.exe /I{DD54EDD4-868F-48FE-9076-2427DD4D7C59},
  C:\Exocharts, v3.7.0, UAB Reaktyvines Idejos). A real MSI needs WiX/dotnet SDK - NOT installed on this
  box. Instead the SAME WIZARD EXPERIENCE was built directly into our Setup.exe with WinForms (still one
  ~30KB exe, still per-user with no admin prompt, keeps ARP + self-update): Welcome -> License terms
  (must tick "I accept", Next disabled until then) -> Ready/Install with marquee progress + step status ->
  Finish with "Launch Liquidity Charts" checkbox (default on). Cancel before install = nothing installed.
- VERSION BUMPED 1.0.0 -> 1.1.0 (landing + version.txt + assembly attrs). Existing 1.0.0 installs
  self-update on next launch (mechanism proven in 21k.1).
- WIZARD GOTCHAS (each cost a cycle): (1) right-aligned footer buttons anchored Right|Bottom compute
  from the DESIGN-TIME panel width (200px) and land OFF-PANEL - place them in foot.Resize instead;
  (2) Get-Process.MainWindowHandle returns 0 for this window - find the hwnd by title via EnumWindows;
  (3) WinForms controls surface to UIA only as ControlType.Pane and LegacyIAccessiblePattern is not
  loadable from PS 5.1 - drive the wizard by Name lookup + mouse_event click at BoundingRectangle center;
  (4) a fresh exe re-run while an install exists takes the "later run" path (launch, no wizard) - the
  wizard only shows when InstalledExe is absent; (5) TextBox needs \r\n, bare \n collapses; ReadOnly
  box select-all on focus needs GotFocus deselect; flat disabled buttons need hand-dimming.
- VERIFIED: full UIA click-through (welcome->license->accept->install->finish) on the built exe -
  installed, ARP 1.1.0, desktop shortcut, wizard exits, app launches. License/ready/finish screenshots
  in tools/_mrk/r21-k6..k9. Landing updated (v1.1.0 + new SHA-256 0f2532..., "Run it, accept the terms,
  click Install"). Deployed: exe+version.txt+index.html on VPS, md5 local==VPS, /dl/ 200, probe 0 errors.
  Machine left uninstalled/clean. Wizard smoke test: tools/_wiztest21k.ps1.

- THE SPLIT: plain domain now serves a landing/info site; the chart stays at app.liquiditycharts.xyz.
  Old bookmarks safe: /chart.html still proxies to Node. Facts: DNS is NAMECHEAP (NS registrar-servers.com,
  NOT Cloudflare), VPS 167.233.80.114, Node upstream 127.0.0.1:8081, certbot covered plain+www only.
- FILES (all in repo deploy/): site/index.html (hero, feature grid, Download section w/ SmartScreen note,
  manual + contact sections), site/manual.html (5-min manual, dark system matching app), win-setup/Setup.cs
  (~15KB installer built with Framework64 v4.0.30319 csc.exe /target:winexe /win32icon:app.ico; icon via
  make-icon.mjs SVG->PNG->ICO). Installer COPIES ITSELF to %LOCALAPPDATA%\LiquidityCharts\LiquidityCharts.exe,
  Desktop+Start shortcuts, --uninstall (detached cmd rmdir), launches Edge/Chrome --app mode; probes APP_HOST
  (const in Setup.cs, ONE line to edit on domain move) and falls back to plain-domain /chart.html.
  Download link is RELATIVE (dl/LiquidityCharts-Setup.exe) so the installer never bundles a domain.
- NGINX: deploy/nginx-liquiditycharts patched (location = /, = /manual.html, /dl/ alias -> /opt/liquiditycharts/site;
  SSE/app routes untouched); NEW deploy/nginx-liquiditycharts-app vhost for app. (HTTP until DNS+certbot).
  Both uploaded, app vhost symlinked into sites-enabled, nginx -t && reload OK.
- DOMAIN-SWAP RUNBOOK: deploy/DOMAIN-SWAP.md - domain lives in exactly 4 places (Namecheap DNS records,
  the 2 nginx server_name files via sed, certbot, Setup.cs consts). Rebuild installer = edit 3 consts + csc.
- DEPLOYED + VERIFIED: site files + exe scp'd to /opt/liquiditycharts/site (dl/ subdir); routes 200:
  /, /manual.html, /chart.html, /dl/LiquidityCharts-Setup.exe; app vhost answers 200 via Host-header probe.
  MD5 local==VPS x3 (index.html, manual.html, Setup.exe). PHONE FIXES landed after first probe: @media
  <=720px grid 1-col + hero 34px, <=600px nav nowrap + quiet links hidden (landing), nowrap (manual).
  Probe tools/_shot21k2.mjs (landing/manual x desktop/phone) + re-runnable installer smoke test
  tools/_smoke21k.ps1 (install: self-copy hash-identical + 3 shortcuts, no browser until MessageBox OK;
  uninstall: AppActivate dialog by PROCESS NAME 'LiquidityCharts' - title is 'Uninstall Liquidity Charts'
  with a space - then SendKeys Enter). Screenshots tools/_mrk/r21-k1..k4.
- BLOCKED ON OWNER: add DNS A record `app` -> 167.233.80.114 at Namecheap, then on VPS:
  certbot --nginx -d app.liquiditycharts.xyz -n --agree-tos --redirect (installer already probes APP_HOST,
  so it flips itself over when DNS lands; until then it falls back to /chart.html).
- NOT touched this round: src/live/aggBook.ts has an UNCOMMITTED BAND 0.05->0.03 edit (20r carry-over,
  kept out of the 21k commit on purpose); web/panel.css\r deletion also left unstaged.

# 21j - "make the settings menus more clean like the instruments menu ... trading panel more clean ... lower panel isnt as clean ... find hyperdisciplines interface and put into here"
- HD SOURCE FOUND ON THIS PC, not ssh/github: C:\\Users\\elias\\HyperDiscipline (full React app) and
  its TRADE_DESIGN_PUNCHLIST.md + DESIGN-REFERENCE.md are the owner's own design bible (HL/Aave
  verdicts: eyebrow caps banned, sentence-case sweep, one field primitive, hover lifts). LC's
  ticket.css is ALREADY the HD port (commit 0afc107); web/ticket-hd.css is an ORPHANED draft no page
  links - candidate for deletion. HD's design docs are the reference for any future clean pass.
- DE-EYEBROWED THE TRADE COLUMN (trade.css .tp-statlab, ticket.css .hdt-equity > span:first-child):
  sentence case, no tracking - the owner's own HD punchlist bans caps-eyebrow captions sitting ON a
  value. Table/column heads KEEP the micro-label caps (instruments menu uses them; a head over a
  LIST is a different role). 
- SENTENCE-CASE SWEEP: ticket.js rows ('Available to trade', 'Current position', 'Liquidation
  price', 'Order value', 'Margin required', 'Reduce only'); dock headers (accounts.js: 'Size (USD)',
  'Liq. price', 'TP/SL', 'TP trigger', 'SL trigger').
- SETTINGS RHYTHM (windows.css): .set-page .fld rows 30->34px min-height, gap 12->16, pad 4px.
- NOTE: the settings checkbox is NOT a browser default - theme-tv.css:378 themes
  input[type=checkbox].fld-input:checked to the TV blue accent on purpose. A 'fix' adding fld-input
  in settings-dialog.js was reverted (buildControl line ~236 already adds it to every control).
- Stamps: chart.html links windows.css?v=20260907ae, trade.css?v=20260917ab, ticket.css?v=20260917ab
  (trade/ticket had NO version before). app.js and __REL untouched (no opt-imported file changed;
  lib/*.js static graph has no per-file version - ships the way panel.js always has).
- Deployed: scp x7, md5-verified local==VPS all 7. Prod probe tools/_shot21j3.mjs: settings Cluster
  + Auto-Markers pages, trade panel - sentence case live, rhythm live, dock labels live, 0 page
  errors. verify:markers, verify:mrktags, verify:copy PASS. verify:css exit 1 is PRE-EXISTING
  (verified by stash test on HEAD: same wl-del-label/wp-foot/pick-* list).
- Commit 2211718 pushed via ssh.github.com:443 recipe. settings-dialog.js net-zero (reverted).


# 21i - "automarkers should sit more to the right on the right side of where its currently yk also the deextend effect isnt like the old one its not smooth"
- TWO PLATE/DASH TWEETS, both in markers.js. (1) PLATES A STEP RIGHT: a FULL move to the right
  end was tried and sent back long ago ("the label daily POC is on the right side now, it is not
  like it was before" - the comment still lives above settings-exo.js labelSide), so this is the
  smaller ask: labelBox() left-end plates rest PLATE_NUDGE_X = 12px along the dash from the line's
  start cap, clamped to x1 - bw so a plate can never run past the frame. Right-end plates and
  price tags are untouched (already flush at the axis). mrk.labelSide default UNCHANGED ('Left end').
  (2) THE SMOOTH DE-EXTENSION IS BACK - the 21c peel restored (x0 = min(plotRight, x0 + overshoot),
  the left end sliding right 1:1 with the sunken candle, zero length exactly at the frame), but
  WITHOUT the 21c plate fade: plates keep full ink and just ride the retracting tip (labelBox's
  clamp docks them at the frame when fully peeled). The fade is what read as "falling apart" in
  21c; the fold from 21d is what he then named as "not smooth". _chk20x re-aimed at the peel
  (history at W*1.15: min0 660->840 at +180 overshoot = exactly 1:1; deep = fully retracted), PASS.
  NOTE: at W*1.4 the tip's own plate covers the remaining dash so the recorder sees no segments -
  not a bug, the plate IS the tip's label; harness depth reduced accordingly.
- VERIFIED ON PROD (tools/_shot21l.mjs, KEPT): live shot shows dPOC plate 12px right of its line
  start; single right-drag shot shows dVAH/dPOC/dVAL dashes mid-peel, plates riding the tips;
  deeper drag = fully retracted, plates docked at the frame; 0 page errors throughout. GOTCHA for
  probes: dragging LEFT pans into the FUTURE gap (data end 11:00, candles sit at the left edge);
  HISTORY needs a RIGHT drag. verify:markers/mrktags green. Stamps: __REL cq->cr (markers.js is
  __REL-stamped; app.js stays df). Commit 4b80cc4.
- PUSH RECIPE UPDATE (local push works now): port 22 to github hangs/fails from this machine -
  push over ssh.github.com:443 with the deploy key: GIT_SSH_COMMAND='ssh -i <key> -o
  IdentitiesOnly=yes -o BatchMode=yes' + git -c 'url.ssh://git@ssh.github.com:443/.insteadOf=
  git@github.com/' push origin main. Local repo now = origin/main (4b80cc4) - the VPS-clone-only
  era ended; local main had diverged (21d-21h were committed from the VPS), reconciled by scratch
  clone + read-tree (core.protectNTFS=false, see below) + copy the 4 files + commit + push.
  REPO QUIRK: remote tree holds 'web/panel.css\r' (CR in the name, also 'web/panel.css?' was seen
  in one fetch error) - illegal on Windows, so checkout/reset need core.protectNTFS=false locally
  (set in .lc-repo config) and git add -A would stage its deletion - NEVER git add -A here; add
  paths explicitly.

# 21h - "i click trade on mobile it says pick an instrument ... i picked hl btc and the dom opened? no trade panel on mobile i couldnt trade"
- THE PHONE HUB'S TRADE CTA OPENED THE DOM (app.js openPhoneHub: `if (id === 'trade') return
  chromeApi.action('bookView')` - a 20p-era stand-in from when the trade column "could not run
  here"). It routed through the DOM's instrument picker (his "pick an instrument ... Bybit or
  Hyperliquid BTC") and landed on a ladder with no ticket. THE FIX: the CTA now does exactly
  what the desktop tradeBtn does - toggle trade.show, saveSettings, syncFeeds, paintChrome -
  and the trade column mounts. ON A PHONE IT IS ALREADY A FULL-SCREEN SHEET: trade.css
  @media (max-width 640px) has .tradepanel { position:absolute; inset:0; width:auto !important }
  (the 21b phone pass) - so the only missing piece was the route. panel.js maxW() also grows on
  PHONE (innerWidth - 12) so the JS width agrees with the sheet look.
- NO INSTRUMENT PICKER IN THE TRADE FLOW, and that is the answer to his "should it only show
  hyperliquid btc and hype stocks?": YES, only Hyperliquid is tradable (the only wired broker),
  and the panel ALREADY scopes itself - it trades the HL market of the chart's current asset
  via hlCoinFor (trade/symbol.js): a Bybit BTC chart trades HL BTC-PERP, an HL equity chart
  trades that equity, HIP-3 names pass through untouched. A picker filtered to HL would have
  been a second way to say the same thing.
- VERIFIED ON PROD (tools/_shot21k.mjs, KEPT; iPhone 13): Menu -> Trade CTA -> .tradepanel
  mounts full-screen (390px), header coin "BTC", PAPER mode + ticket + positions, DOM NOT
  opened, 0 page errors; second tap toggles it closed (same code path as the desktop toggle).
- Stamps: app.js?v=20260917df, __REL 20260907cq. md5 x3 local==VPS (app.js, chart.html,
  trade/panel.js). Commit 6c03a79. NOTE: trade/panel.js has no ?v of its own (imported bare
  from app.js) - it has always shipped that way.

# 21g - "ch click i do in the selector wheel no vibration ... take the one from the close icon and put it in"
- THE WHEEL TICKS ARE BACK - 20q REVERSED (he asked for the silent wheel then; he wants the
  ticks back now). web/lib/wheel-picker.js: (1) ANDROID: pulse(10) on every rung crossing in
  styleDrum's on-change block - navigator.vibrate replays mid-scroll, so a drag or flick ticks
  through every value it passes, drag included. (2) IPHONE: every rung is armed with the
  close-icon mechanism (armHapticClose from lib/haptics.js - hidden switch-checkbox + label
  for=), so a TAP on a rung fires the native UISelectionFeedbackGenerator tick exactly like
  the close buttons do. THE HONEST LIMIT, restated in the header: a DRAG still cannot tick on
  iOS - no web API fires mid-gesture; Apple gives pages vibration only for real taps on
  controls. That is why the close vibrates at all (a close IS a tap on the armed control).
- VERIFIED ON PROD (tools/_shot21j.mjs, KEPT; iPhone 13 device + stubbed navigator.vibrate):
  528 rungs all armed (label+for+.haptic-switch); 6-rung drag -> 3 pulses (3 crossings, 1:1);
  rung tap -> armed-switch pulse + glide notch pulses; 0 page errors. Stamps: wheel-picker
  ?v=20260918a (its OWN stamp in app.js:56, not __REL). md5 x2 local==VPS. Commit d15a4b4.

# 21f - "instead of 102 and 103 it shows the decimals as well like 103.53 - two decimals, same on eth and stocks and others"
- THE PRICE COLUMN WENT INTEGER WHENEVER THE AXIS STEP DID (web/app.js, the priceDp block under
  "grid + price axis"). priceDp was derived from the GRIDLINE STEP only, so zoomed out on a
  dime-grid instrument the step fell to 1/2/5 and the whole column - the axis, the last-price
  tag, the crosshair tag, the level tags and the automarker plates all read S.priceDp - printed
  whole numbers while the market traded in cents. THE FIX: the venue's own tick FLOORS the
  decimal count - priceDp = max(stepDp, tickDp), tickDp from S.exchangeTick (falling back to
  S.finestTick). exchangeTick is the venue's quoting increment and is the right precision:
  SOLUSD 0.01 -> 103.53 style (exactly his ask), ETHUSD 0.05 -> 2dp, BTCUSD 0.1 -> 78,090.1,
  a 0.001 market -> 3dp. chart.tickSize is deliberately NOT in the chain - it is the CLUSTER
  grid, raised by the readable-tick guard, and would floor a 0.01 market at whole numbers again.
  The floor can never reintroduce the collapse bug (two labels one string): the count is still
  at least the step's. ceil(x - 1e-9): -log10(0.01) is 2.000...004 in floats and a bare ceil
  answers 3 - checked the whole ladder 0.001..25 (dp 3/2/2/1/1/0/0/0/0/0).
- VERIFIED ON PROD: SOLUSD zoomed out over 5 days - axis 106.00...96.00 (2dp), level tags
  106.44/105.36/101.46/98.33, crosshair +101.37; BTCUSD axis 78,374.0/77,090.2 (1dp), last-price
  tag 78,073.5; 0 page errors both (tools/_shot21i.mjs KEPT - NOTE: chart.html only honours
  ?symbol=&venue= WITH ?panel=1; without it the saved tab wins and you shoot BTC twice).
- Stamps: app.js?v=20260917de, __REL 20260907cq. md5 x2 local==VPS. Commit 2e201aa (VPS recipe).

# 21d/e - "just use the og automarker one ... hold doesn't deploy the xy lines ... OI too much space between candles ... CVD blurry ... FPBS says 1 0 1"
- AUTOMARKER PEEL REVERTED TO THE OG FOLD (web/lib/markers.js). The 21c peel was read as the dash
  FALLING APART ("I do not like the automark deextend effect, just use the og one we had a
  functioning one"). History is `x0 = plotRight` again - furniture at full length until the
  candle sinks past the frame, then gone in one frame; back at live it reopens to the column.
  The whole 21c fade machinery (g.fade, faded-plate box/reserved/t.drawn exemption) is OUT.
  Future branch (tip rides the candle) is UNCHANGED - he liked that half. _chk20x.mjs updated
  back (history+deep = folded, count 0); CHK20X PASS.
- TOUCH HOLD-TO-READ (web/app.js). 20n had made the crosshair mouse-only (a touch cross PARKED
  on lift - "it's a glitch"), so holding a finger did NOTHING ("doesn't deploy at all"). New
  middle ground: a plain-chart touch press arms a 380ms hold (TOUCH_HOLD_MS); still finger ->
  cross deploys under it + hoverAt readout + 10ms vibrate; then the finger CARRIES the cross
  (drag = null, samples = [] - chart does not pan, no momentum); lift drops it (existing touch
  dropCursor - nothing parks, the 20n glitch stays dead). Travel > 12px (TOUCH_HOLD_SLOP) before
  the timer = it was a pan all along. Armed ONLY in the plain-pan fall-through branch (legend
  rows, pane buttons, levels, drawings, axes all consume earlier); cancelled on pinch (2nd
  finger) and in endDrag. `if (touchHold) return` in the contextmenu handler stops Android's
  long-press chart menu opening over the readout. Prod probe _shot21h.mjs (CDP touch events):
  tap-lift false, 650ms hold true, carried while moving true, lift false, pan false - ALL PASS.
- OI CANDLES FULL-SLOT (panes.js drawOi). Directional bodies dropped the one-device-px per-side
  inset -> the slot's full snapped width, neighbours touch (owner: "make oi candles wider so
  they don't have gaps in between them"). Carried bodies 1->2 device px tall, alpha 0.35->0.45
  (the carried ribbon was nearly invisible = the "space between candles" read). Wicks/centre
  unchanged. Harness-verified: body w == barW exactly, 0.7/0.45 alphas.
- CVD LINE ON DEVICE PIXELS (panes.js drawDBars CVD branch). Width was already whole device px;
  the VERTICES were not - a 3-device-px stroke centred between rows split 2/1 = the "blurry".
  Every vertex now dSnap'd to a device-pixel centre (round(t*pdpr)/pdpr + 0.5/pdpr). Staircase
  risk at this thickness is nil; round joins stay. Harness: every vertex frac(t*dpr)==0.5.
- FPBS FIGURES WIDTH FLOOR (panes.js drawFpbs). rowPrints now ALSO requires
  barW >= (cfg.minTextBarW ?? 14). The fit test only asked whether the STRING fits, so a row of
  single-digit counts (net shorts "1 0 1" on quiet 15m bars) printed at every zoom. Below ~14px
  a row is COLOUR ONLY; zoom in and the full figures arrive whole (the no-abbreviation ruling
  stands). Harness: 8px bars -> 0 figures; 60px -> full "80,000".
- VERIFIED: CHK21E PASS (new tools/_chk21e.mjs, recorder-canvas harness for all three pane
  fixes); CHK20X PASS; verify:markers/mrktags/viewport/timefmt/glide green; PROD BOOT 0 page
  errors. Stamps: app.js?v=20260917dd, __REL 20260907cq. md5 x4 local==VPS. Commit 81e0b87
  (pushed from the VPS /tmp/lc-repo recipe; git -c user.name=cline -c user.email=cline@liquiditycharts.xyz).
- PROBE NOTES: _shot21f.mjs DELETED (an editor append corrupted it beyond use); _shot21g.mjs
  (OI/CVD pane shots + __fpbsOn text-decision dump) and _shot21h.mjs (touch-hold prod probe)
  are the kept 21d/e probes. Seeding panes via orderflow.settings.v7 in a FRESH browser DOES
  NOT STICK - the app's own boot overwrites oi.show back to false (even nested, even pre-boot);
  pane-layout screenshots in a fresh browser are a dead end; use the node harness instead.
- PowerShell: (Get-Content -Raw) -replace | Set-Content added a UTF-8 BOM to chart.html
  (stripped immediately with .NET WriteAllBytes). Absolute paths + byte check after any PS
  rewrite of chart.html - this is the second near-miss.

# 21c - "it's stopping me from scrolling into the future ... at the last candle on the left side of my screen; and the automarkers de-extend instantly when I scroll back - they should shrink smoothly until they touch the right frame"
- FUTURE OVERSCROLL 1 -> 10 SCREENS (web/lib/viewport.js OVERSCROLL). The old allowance was exactly
  ONE screen of blank future, so panning right hit an invisible wall precisely as the newest candle
  reached the LEFT edge - his words, measured. 10 screens reads as unbounded while still bounded
  (Now button / live lock always walks home). range()/clamp()/limits()/zoom() all derive from the
  constant, so nothing else moved. GOTCHA for probes: the FIRST screenful feels identical to the
  old wall; assert by dragging ~2 screens and checking the last drag still moves at 100% rate.
- SMOOTH AUTOMARKER PEEL (web/lib/markers.js, the history branch). The 20x history answer was
  `x0 = plotRight` - FULL length to zero in ONE pan pixel the moment the newest candle sank past
  the frame ("de-extend instantly"). Now the dash PEELS: x0 = min(plotRight, home + overshoot) -
  the left end slides right 1:1 with the candle's sunken depth until the dash arrives at zero
  length exactly as its end touches the frame. Continuous at overshoot 0 (home) and at the frame
  (nothing). The name plate rides the retracting tip, and FADES over the last stretch
  (g.fade = clamp((remain - w - 12) / 48), left-side groups only; faded plates skip boxes/
  reserved/t.drawn so the axis chip takes over the price) - it can never land on the axis's own
  price chips. Right-end plates stay full-strength (they live at the frame by design).
- FUTURE TIME AXIS (viewport.js timeTicks(bars, maxLabels, futureBars, future) + app.js call).
  The axis used to stop dating at the last bar; now the blank is dated. future = {tfMs, baseIdx,
  spanMs}: tfMs = tfMinutes()*60_000 - the NOMINAL tf, because slots ARE tf-spaced and visible-bar
  deltas go silent in the kept-last-bar fallback view (first attempt used the median visible
  delta + a bars.length>1 guard: worked live, silently produced NO future labels in the fallback
  view - the prod probe caught it). baseIdx = max(0, view.to - view.from); spanMs = count*tfMs so
  a mostly-future view picks its step from what it's LOOKING at. Labels wholly past the frame are
  SKIPPED in the draw pass (new x - half > cplW + barsW - 2 continue) - the old edge-nudge would
  have dragged far-future labels back ONTO the frame.
- VERIFIED ON PROD (tools/_shot21f.mjs, KEPT): 2-screen drag -> 1.60 screens of future, last drag
  100% rate (old wall would have frozen at 1.0); r21-f1-future.png = candle at left edge, dashes
  stretched to the axis; r21-f4-axis-future.png = future dated 23:15 / 09-18 / 02:00.../12:00 with
  gridlines; peel shots r21-f3-peel-20/24 = plate riding the retracting tip, then faded and the
  dash fully retracted - no instant fold anywhere, 0 page errors. tools/_chk20x.mjs UPDATED: the
  history case now expects a PARTIAL peel (min0 between live and the frame, still reaching the
  frame) and a NEW deep case (lastX = 3*plotW) expects full retraction - CHK20X PASS.
- Gates green (local, no node_modules here so the eslint-based ones can't run): verify:markers,
  verify:mrktags, verify:viewport, verify:timefmt, verify:glide. verify:grid needs the local :8080
  static serve (env, not code - its layout-engine half passed). Syntax/shadowing proved by the prod
  boot itself: 0 page errors across every probe run (one real catch: my first future-tf constant
  shadowed the draw fn's own tfMs - PAGEERROR SyntaxError on prod, renamed futureTfMs).
- Stamps: chart.html app.js?v=20260917dc, __REL 20260907cp (markers.js). md5 x4 local==VPS.
- GOTCHA (bit twice this round): PowerShell .NET File APIs IGNORE the shell location - absolute
  paths only; and a Set-Content -Raw rewrite EMPTIED chart.html once (recovered by scp from the
  VPS, the deployed copy is always the authority - diff sizes matched byte for byte).

# 21b - "CPR gray line + adjustable width; top buttons glitchy; replay should spawn a movable toolset and replay CVD/OI/CPR; trade panel: No-open-positions is AI-ish, kill the scrollbars"
- CPR EDGE LINE OFF (the "gray line"): cprDisplay.showEdgeLine AND cpl.showEdgeLine defaulted TRUE
  (settings-exo.js) - a PALETTE.line hairline between each profile and the candles. Both defaults
  -> false + one-shot orderflow.migrated.edgeLineOff21b (app.js, beside domChartScale2) walks stored
  true -> false; re-enabling by hand sticks.
- CPR WIDTH DISCOVERABLE (third "it's not resizable" report; the 6px seam drag shipped in 19x was
  real but invisible): COL_SEAM_PX 6 -> 10; the pointermove hover block now stashes S.colSeamX and
  SCHEDULES a repaint on change (the affordance is canvas-drawn - without the schedule it arrived
  never on a quiet chart); the frame draws the hot seam LAST (just before the crosshair section, so
  side-profile/clusters can't bury it): slate hairline the full price-pane height + a 5x28 grip pill
  at its vertical middle (crispStroke-quantised). Verified by pixel-diff probe + 3x zoom shot.
- FLOATING REPLAY TRANSPORT (web/lib/replay-bar.js + replay.css): the bar gained a grip (gripVertical
  icon - there is no gripHorizontal in icons.js). Drag it and the strip lifts into a compact card
  (.rb.is-float: absolute in #replayBar, rounded, bordered, shadow, min-width 460) that follows the
  pointer clamped to the viewport; position persists (orderflow.replayFloat.v1); re-applied on sync
  when replay re-arms; double-click the grip docks again (clears storage). GOTCHA FIXED: #replayBar
  must be position:relative (replay.css, under :root:not([data-mobile]) body.replay-on) or the card's
  offsets resolve against the wrong ancestor and it lands offscreen. Phone: coarse-pointer guard +
  grip display:none - the thumb-bar layout keeps its own arithmetic.
- REPLAY DATA VERIFIED ON PROD (tools/_replayaudit.mjs, BASE env required): armed from a bar, driven
  to 885/2208 at 600x - Volume, Trade Count, OPEN INTEREST pane (482.31M, bars stop AT the cursor),
  NL/NS, FPBS Volume/Delta/CVD rows, VWAP Day, clusters, CPR/CPL, markers ALL render as-of the
  cursor, zero bars right of it, 0 page errors. OI reaches replay through /api/oi for the window.
- TRADE DOCK (web/lib/trade/accounts.js + accounts.css): the empty tab used the shared listState
  card (big dim CLOCK icon + caption, dead centre) - now one quiet .exacc-empty dim line where the
  first row would be ("No open positions." / "No resting orders."), listState import dropped.
  Scrollbars gone: .exacc-table and .exacc-list scrollbar-width:none + ::-webkit-scrollbar none
  (they still scroll). Ticket's paper note shortened to fit ("Practice account - the balance lives
  in this browser.") - it was clipped mid-sentence by the column foot.
- STAMPS: chart.html app.js?v=20260913da -> 20260917db. Everything else unversioned/no-cache.
- VERIFIED: verify:replay + verify:buttons green; float probed end-to-end on prod (drag -> is-float
  at (120,600), steps work while floated, reload restores, dblclick docks, storage cleared); trade
  dock + CPR shots reviewed; md5 x8 local==VPS; committed+pushed from the VPS recipe.
- RAIL PLATES (owner confirmed: the drawing-toolbar squares): the armed plate was a flat grey\r\n  square with no edge - now carries an inset hairline ring (rail.css .tool.on box-shadow inset\r\n  1px var(--line)), which reads as a key-cap; hover stays one step quieter. No geometry changed -\r\n  the measured 52/38/34 reference rhythm stands.
- New probes KEPT (untracked _*): tools/_shot21b.mjs (chart chrome/CPR/replay/trade shots),
  _shot21c.mjs (2x close-ups + trade panel), _shot21d.mjs (float probe: drag/step/reload/dock),
  _shot21e.mjs (seam pixel-diff).

# 21a - "menus and settings on mobile are substantially worse, look way more AI and bugs and flaws than pc"
- New sweep tools/_sweep21.mjs (KEPT, _* so untracked) shoots 7 phone surfaces: hub, indicators,
  alert, period, tick, more, symbol. FINDINGS: hub/indicators/alert sheets were already at standard
  (19x theme pass); the wheel family was the offender.
- FIXED (web/app.js cz -> da, web/mobile.css ff -> fh, chart.html __REL cn -> co):
  1. EMPTY PAIRS DRUM REPEATED ITS HINT x4 - values=['No saved pairs yet'] and the drum LOOPS
     (REPEAT=ceil(520/N)), so four floating copies of the sentence read as a render bug. Now
     ['No saved pairs yet','','','',''] - one dim rung, blank fillers (real rungs to the loop
     maths, no-ops to settle). open centred on the hint (value: 'No saved pairs yet' - with
     undefined, indexOf('') landed on a BLANK). onSync keeps the chip's rest drum wearing the
     CURRENT pair (live={key:'sym',value:S.symbol}) for hint/blank settles - it used to wear the
     sentence. Settles on hint/blank stay no-ops (rows.some guard).
  2. WHEEL RUNGS SANK INTO THE CHART - the .22 panel veil (owner's "twenty percent") put white
     type directly over live cluster cells and price labels (POC/dVAH collided with "15 minutes").
     Nudged per the CSS's own "nudge the alpha to taste": .wp-panel .22 -> .52, .wp-back .22 ->
     .32, plus a soft text cushion on .wp-item and the mini .wp-rest spans. No blur, no border,
     no boxes - the two-colour spec stands; chart still reads through, just not through the text.
  3. HUB TITLE 28px -> 22px (iOS sheet scale; 28 read as a shout).
  4. INDICATOR CHIP STRIP hard-clipped ("Lev" cut at the screen edge with nothing saying it
     scrolls) - .im-side now has an edge fade mask.
- VERIFIED: sweep21 on prod 0 page errors; symbol wheel = one hint centred; period/tick wheels
  legible over a busy cluster; verify-mobile 26 failing BEFORE and AFTER (all stale-gate
  carry-overs in Now-chip/replay/transport/view areas, untouched here). md5 x3 local==VPS
  (app.js 984a4ad2, mobile.css 69604f06, chart.html 85e6338c).
- NOT TOUCHED (by design): the rest drums stacking in the bottom bar while a wheel is open is the
  owner's 19t spec (lower tab tracks the big wheel rung-for-rung); translucent wheel veil concept
  is his too - only the alpha moved. Alert sheet help lines ("at the last close") are a live
  distance readout, not broken copy.


# SWEEP - full phone visual run (tools/_sweep20.mjs, KEPT): 9 screens shot and reviewed. FIXED: (1) news settings rows clipped - wide segmented controls ran past the panel edge (Price only entirely off-screen); nw-prow now wraps on phones, segmented controls take their own full-width line. (2) Menu Trade card wore a pink-purple-blue gradient ring - replaced with a single quiet accent ring (color-mix #3b82f6). CLEAN AS FOUND: view sheet, news feed, watchlist empty state, menu grid, wheel/chart. mobile.css stamp ee -> ff.

# 20z - Add to Home Screen turns the site into the app (owner asked what else can make it cleaner)
- chart.html gained the PWA set: manifest.webmanifest (name liquiditycharts, standalone,
  portrait, start_url /chart.html, theme #131722 / bg #0f0f11, icons apple-touch-icon.png 180
  + favicon.svg) and the apple-mobile-web-app-capable / status-bar black-translucent / title
  metas. Add to Home Screen now launches FULLSCREEN - no Safari chrome, own icon and switcher
  card, status bar over our own ground (viewport-fit=cover + the shell's safe-area padding
  already handle the notch). <title>chart</title> -> liquiditycharts.
- Deployed + curl-verified (manifest served, meta present). To install: share sheet -> Add to
  Home Screen -> open from the icon. Cached html may need one normal reload first.

# 20y - the phone reads USD + the OI ribbon is continuous + the iOS clean pass (owner: "on the order flow ticks ... showing me ... in BTC instead of USD ... open interest isn't even showing all the candles ... a bunch of gray underscores ... come to a solution and then just build it fully in one go ... newest ios type interface")

## On the "library" question (answered, no lib)
- No drop-in GitHub library gives iOS-26 feel to a bespoke canvas app; the look comes from
  tokens (type stack, hairlines, radii, press states) which this codebase already largely has
  (--ui already prefers -apple-system/SF on iPhone since an earlier round). So the pass is a
  token/behaviour overlay in our own mobile.css, not a dependency.

## 1. Sizes read USD everywhere (web/lib/dom-ladder.js, unversioned)
- sizeUnit(): the venue-native default put LINEAR and Hyperliquid books in Coin - "BTC instead
  of USD" on the tape. Default is now USD for every mode; an explicit menu pick of Coin or
  Venue still wins. ONE-SHOT MIGRATION in createLadder: stored 'Venue' (the old shipped
  default nobody chose) flips to USD once, guarded by orderflow.dom.unitDefault20y so a later
  deliberate Venue pick sticks. settings.js pick default still 'Venue' (menu honesty) - the
  migration handles existing profiles; a fresh profile migrates on first ladder mount too.
- Verified _probe21h.mjs (KEPT): seeded 'Venue', drove + -> sheet -> DOM -> picker (BTCUSDT
  Bybit linear) -> stored unit flipped to USD, migration flag set; screenshot: header
  "BID (USDT)/ASK (USDT)", tape prints 436k/265k/44k dollars. 0 errors.

## 2. OI ribbon continuous (web/lib/panes.js drawOi, stamp y -> z)
- Carried bars (OI publishes every few minutes; on 1m most bars carry) drew as 1px NEUTRAL-INK
  hairlines - the owner's "gray underscores". A carried stretch now INHERITS the direction
  colour of the last sampled candle, drawn at 35% under the 70% real bodies run, so the ribbon
  reads as one continuous blue/red line with fresh prints standing in front of it.
- Verified _probe21g.mjs pixel sample of the OI strip on prod (BTCUSDT 1m): blue 3270 +
  red 2295 vs grey 115 - the grey is the axis furniture, not debris. Screenshot attached to
  the run.

## 3. The iOS pass (web/mobile.css stamp bb -> ee, phone media query only)
- HAIRLINES NOT BORDERS: --line/--line-2 on the phone drop to color-mix(ink 10%/16%). THE
  GOTCHA THAT COST THE ROUND: applyChromeTheme writes --line/--line-2 as INLINE styles on
  <html>, and inline beats any selector - the override only works as a STYLESHEET !important
  (the inline write is not important). Also: a stray `}` from the append put the whole block
  inside a dead scope - brace-balance the file (node one-liner) if a rule "isn't there".
- EVERY PRESS ANSWERS: shared 120ms transition + :active scale(.97) on .ctl/.mtab/.msheet-row/
  .dock/.ctxmenu button/.iprow (rows dim without contracting).
- SOFT CORNERS: ctxmenu/nw-panel 14px, msheet 16px top, hairline edges, 44px menu rows,
  iOS grabber + 16px titles. NO GLASS anywhere - the owner removed the blur in an earlier
  round on purpose.
- Verified: computed --line on prod = color-mix(in srgb, #e6e6e8 10%, transparent).

## Deploy notes (paid for)
- mobile.css is stamped ?v= in chart.html (bb -> ee this round); the CDN/nginx served STALE
  bodies per query-URL for a while - a fresh ?v= on every css edit is mandatory, and probes
  must use a URL never fetched before (curl "verified fresh" minutes earlier still served the
  browser a stale body afterwards).
- panes.js is stamped in app.js's import (?v=y -> z), which rolls app.js, which rolls
  chart.html's app.js param. Chain this round: panes z, newtab aq (from 20x), app cy->cz,
  chart.html cz + mobile ee + __REL cn (from 20x).

# 20x - pill numbers match the symbol; source logos in settings; automarker dash follows the candle again (owner: "why arent the number same typography and size as the asset like BRENTOIL ... its smaller numbers? ... make it show logos in settings on the news sources ... automarkers ... when i scroll into the future they should stay on the left side and deextend and extend ... make the dash lines ... it got removed")

## 1. Pill numbers (web/news.css stamp d -> e)
- The calm-feed phone block forced .nw-pill-px/.nw-pill-pct to --t-sm while the pill itself sat
  at --t-lg - so BRENTOIL printed 14px and $98.52 11px, the exact "smaller numbers". Both now
  inherit the pill's size and carry the symbol's weight (w-medium): sym and px measured
  identical 500/14px on prod. Desktop base (line ~673/681) already matched at w-semi.

## 2. Source logos in settings (web/lib/news-view.js stamp t, newtab aq, app cy)
- One-line bug: the settings row built its mark URL from s.markId - a field the server has
  NEVER sent (it sends `mark: true` plus the source's own `id`) - so every image fetched
  /api/news/mark/undefined, 404'd, and every source wore its monogram. Now addressed by s.id.
- Verified on prod iPhone CDP: 33/33 source logos loaded, 0 broken, 0 monograms (warmMarks
  had the files on disk all along; only the URL was wrong).

## 3+4. Automarker dash (web/lib/markers.js - stamped via chart.html __REL cn, one-shot opt())
- 20o had replaced the candle-anchored dash with a STATIC column->axis span: correct at live,
  but frozen on pan - the owner's "glued onto my screen and not smooth". RESTORED the 37bea6c
  behaviour on top of it: pinned live the dash spans column -> axis (visible - the pre-20o
  zero-length-at-live flaw stays fixed); panning into the FUTURE the dash's left tip rides the
  newest candle (geom.lastX, still supplied by app.js) and the line stretches candle -> axis
  with the name plate riding the tip; panning into HISTORY it folds flat at the frame, name
  and price landing together. Blend is continuous at both ends - nothing jumps.
- Verified: tools/_chk20x.mjs (KEPT, node harness on markers.js with a recorder canvas):
  live min dash x0 = 719 (column 660 + 59px plate bite), future 419 (tip at the candle),
  history zero-length (folded); verify:markers + verify:mrktags both green on the new tree.
- NOTE: the owner's "deploy coordinates dashes like the x-y" on mobile reads as this same
  automarker dash (x -> y span); if he meant something else it will come back in retest.

## Verified together
- tools/_probe21e.mjs extended: logos 33/33, pill weights match, quote cadence still ~1s
  (gaps 986-1013ms, server ~100ms), 0 page errors.

# 20w - news prices tick once a second (owner: "can make the nukmbers uldate like faster ... isntant millisecond type like tradingview")

## Root causes + fixes (src/news/quotes.ts [VPS restart], web/lib/news-view.js stamp s, newtab ap, app cx)
- THREE layers of slowness stacked: client polled every 10s, the server held quotes in a 12s
  cache, and - the big one - each /api/news/quotes call AWAITED the HIP-3 refresh under a
  2500ms budget, and Hyperliquid rate-limits the VPS so the round burned the whole budget:
  a "10s" pill was really ~13s, then with a faster poll ~3s.
- quotes.ts: TTL 12s -> 2s (HIP-3 only); coins are NEVER cached (their source tickers() is the
  live websocket snapshot already in memory); quotes() RESTRUCTURED to answer from memory every
  time - tickers() snapshot + last xyzRows snapshot, HIP-3 refresh fired in the BACKGROUND when
  its TTL is up, landing for the next poll. Only a cold process (no xyzRows at all) waits once
  under the old BUDGET_MS. Warm poll: ~150ms server time.
- news-view.js: QUOTE_MS 10s -> 1s; refreshQuotes gained a refreshBusy re-entrancy guard AND a
  5s AbortSignal.timeout on both quotes fetches (a stalled response used to hold the busy flag
  forever and freeze pill updates - observed once under CDP).
- Verified tools/_probe21e.mjs (KEPT) on prod iPhone CDP: after warm-up, request gaps
  994/996/1011/996/991/1011/995/1005/992ms, server durations ~154ms, BTC pill walked
  76,897 -> 76,907.5 -> 76,919 -> 76,935 -> 76,968 -> 76,982 across runs, 0 page errors.
  GOTCHAS: bare 1s timer in the probe env ticks clean (6010ms/6) - if polls look 3s apart,
  suspect the server budget wait, not the browser; after `systemctl restart` the FIRST few
  quotes calls are slow (cold xyzRows) - warm the endpoint before measuring.

# 20v - changing the pill setting now applies LIVE (owner: "it doesnt auto add it when i click add price ins ettings i had to refresh the page")

## Root cause + fix (web/lib/news-view.js stamp p -> q, newtab.js am -> an, app.js cu -> cv, news.css b -> c)
- paintPills() judged a pill holder "intact" on count+syms alone. A pill built under
  Symbol-only has no price/% slots, so after the settings change paintPills re-filled the
  old sym-only pills and the new mode never showed until a full reload rebuilt the rows.
- Fix: the holder records the pillMode it was built under (holder.dataset.mode) and that is
  part of the intact test - a mode change rebuilds every pill through pillNode(), which
  builds exactly the slots the new mode wants. Quote fills continue as before.
- Ride-along: .nw-seg got flex-wrap:wrap - the 4-segment Market pills row clipped "Price
  only" at the right edge on a 390px phone; it now wraps to a second row inside the frame.

## Verified
- tools/_probe21d.mjs (KEPT, extended) on prod iPhone CDP: boots with pills seeded 'sym'
  (the owner's state), 0 .nw-pill-px as expected; gear (LAST .ctl.nw-tool) -> "Price and %"
  -> 69 px slots appear INSTANTLY, all filled, no reload. Segment rects confirm all four
  visible (Price only wraps, 76x40). 0 page errors. GOTCHA: .nw-panel starts hidden - wait
  ':not([hidden])'; the gear is the last .ctl.nw-tool (popBtn/dayBtn come first).

# 20u - news prices go plain (owner: "the news on numbers and price and percent pls update cause its bad rn... just make some simple word like default typography and shit and update live price effect just plain white no green or red update effect pls make it super simple and just so it works ok")

## Changed (web/lib/news-view.js stamp o -> p, web/news.css a -> b, web/lib/newtab.js stamp roll, chart.html news.css roll)
- The live prices under headlines lost EVERY effect: the odometer roll (setNumber/odometer.js
  import dropped - numbers are plain textContent), the 900ms tick-up/tick-down cell tint (JS +
  CSS removed), and the day-direction green/red tone on the % and the sym-bar price (tone()
  classes removed; both now plain). All pill numbers read var(--ink) - plain white - in the
  default type (the .od-c/.od-s/.od-l per-digit columns and their CSS are gone; .od keeps only
  inline-flex baseline alignment). news-view's odometer.js import is gone (file left in tree,
  now unreferenced).
- Verified tools/_probe21d.mjs (KEPT) on prod iPhone CDP: 60 pills all filled, ZERO .od-c
  columns, ZERO up/down tone classes, ZERO computed colors off neutral; sample "$83.08".
  0 page errors. GOTCHAS: phone default pill mode is 'sym' (no prices at all) - seed
  orderflow.news.pills.v1 = JSON.stringify('both') to see prices (read() JSON.parses; a bare
  both silently falls back). The phone picker for the DOM door is .ipp-root; its rows .iprow.

## Audit (owner: "hunt for any bugs... anything that could look like AI built the site... same as TradingView's UX")
- Byte-level sweep of 137 shipped files: no mojibake, no TODO/FIXME/debugger, no console noise
  on a full phone walk (chart/watchlist/hub/view-sheet/news) and desktop (newtab rows, DOM
  picker, ladder). Desktop chooser is grouped CHART/ORDER FLOW/WATCH rows; the desktop
  instrument picker has venue pills + category columns; watchlist empty state is clean.
- Suspected "Hypertliquid" pill typo: NOT real - source, VPS copy and live DOM all read
  "Hyperliquid" (small-size rendering artifact in the screenshot).
- One real cosmetic bug found and fixed this round was the HL coin=coin combined collapse (20t).

## Open
- Owner retests stack: 20u (news plain), 20t (USD ALL BOOKS), 20s (chooser), 20r (DOM reach),
  20q (wheels), 20p (/trade gone), 20o (automarker split), 20n (blank touch), 20m (drum feel),
  20l (replay).
- Stale gates: verify:mobile (28), verify:levels (2), verify:labels (1) - one cleanup round.
- Carry-overs: liqmap sweep-universe backend fix; optional phone alert-aim door (20n cost);
  HD door = link to the real app if it ever redeploys. odometer.js now unreferenced - delete
  when nothing else wants it.

# 20t - ALL BOOKS reads USD + the HL-coin combined fix (owner: "can u make the all books dom show in usd? is it spot book or can we make so the perps orderbook can see 80k+?")

## Answers
- It is PERPS, not spot: ALL BOOKS = Bybit BTCUSD inverse perp + Hyperliquid BTC perp. The
  80k+ resting orders are HL perp limits (Bybit's perp feed does not broadcast that far).

## Fixes (web/lib/dom-ladder.js only, unversioned/no-cache, md5 11eb45c9bedc629f8e0a372c5cd3a09c local==VPS)
1. sizeUnit(): a COMBINED book now defaults to USD (sizes arrive in base coin; conv multiplies
   by the row price). Venue-native defaults unchanged (inverse USD, linear coin); an explicit
   Size-unit menu pick still wins. conv() now resolves the unit through sizeUnit().
2. REAL BUG under it: baseName() matched the coin by requiring "USD" in the symbol - a
   Hyperliquid DOM tab's symbol is plain "BTC", so ALL BOOKS requested coin=coin: empty/odd
   frames, mid falling back to 0, ladder centred at price ZERO with follow gone. baseName now
   returns the symbol itself when no USD suffix (HL coins: BTC, ETH, SOL, ...).

## Verify
- tools/_probe20s.mjs extended (HL DOM -> pill -> combined, wait, follow shot + small pan):
  heads read BID (USD) / ASK (USD); the 80,000 ask prints 39.02M (=484 BTC x 80k), touch bid
  124.53M; whole 73.2k-82.4k book in frame in FOLLOW (no pan needed - Auto grouping fits the
  +-5% book). tools/_probe20r.mjs updated to answer the 20s picker (BTCUSD Bybit row) before
  the ladder. 0 page errors. Screenshots tools/_mrk/s45-20s-hl-usd-follow.png (+ -near,
  -combined), s44-20r-dom-*.

## Open
- Owner retests stack: 20t (USD ALL BOOKS), 20s (chooser), 20r (DOM reach), 20q (wheels), 20p
  (/trade gone), 20o (automarker split), 20n (blank touch), 20m (drum feel), 20l (replay).
- Single-venue reach stays the venue's cap by design (Bybit ~2% above the touch); ALL BOOKS
  is the far answer, agg band Â±5% (aggBook BAND; HL itself reaches Â±25%).
- Stale gates: verify:mobile (28), verify:levels (2), verify:labels (1) - one cleanup round.
- Carry-overs: liqmap sweep-universe backend fix; optional phone alert-aim door (20n cost);
  HD door = link to the real app if it ever redeploys.

# 20s - the DOM door asks instrument first (owner: "why isnt there an instruments menu before so i can choose either bybit or hl or other exchange to view the dom on a specific pair?")

## State
- Head `21a015c` + 20s commit. Changed: web/lib/newtab.js (al -> am stamp), web/app.js
  (chart.html app stamp ct -> cu), web/chart.html. Deployed, md5 x3 local==VPS.

## The bug
- The phone's + -> DOM door pushed a fresh tab and called openNewTabPage, whose
  `initial = pendingNewTabView ?? activeTab().view` was 'book' in BOTH cases - the explicit
  door AND the reload of a saved DOM tab. newtab.js served both with
  `stepBook(handlers, true)` = picked=true = skip the instrument ask, mount straight on the
  chart's pair. The app's own comment ("the picker ALWAYS asks which pair before the ladder
  mounts") was already a lie on the phone.

## Fix
- openNewTabPage: an explicit book door (pendingNewTabView === 'book') now spells the initial
  `bookPick`; the reload spelling stays `book`.
- newtab.js: `bookPick` -> stepBook(handlers) (picked=false -> hint + openInstrumentPicker),
  `book` -> stepBook(handlers, true) (restore, mounts straight). The picker IS the chooser the
  owner asked for: on the phone it is the `.ipp-root` sheet - search + category tabs + rows
  that NAME THE VENUE ("BTCUSD Inverse perpetual - Bybit perp", "BTC Perpetual - Hyperliquid");
  desktop gets the .ip-root variant with venue pill buttons. Cancel returns to the tiles.
- Desktop step1 DOM row was already ask-first (stepBook(handlers)) - unchanged.

## Verify
- tools/_probe20s.mjs (KEPT), iPhone 13 CDP on prod:
  1. + -> DOM row -> picker appears with rows naming BOTH venues (bybit rows + hyperliquid
     rows for BTC) - OK;
  2. pick the "BTC - Hyperliquid" row -> ladder mounts, head "BTC hyperliquid" - OK;
  3. reach pill flips combine on the HL ladder - OK;
  4. regression: a SAVED DOM tab (fresh:true + view/symbol/venue in tabs.v2) reloads straight
     into "BTCUSD bybit", no picker - OK. 0 page errors. Screenshots
     tools/_mrk/s45-20s-picker.png, s45-20s-hl-ladder.png, s45-20s-hl-combined.png.

## Gotchas
- The phone picker is .ipp-root (search .ipp-input, rows .IPROW, filter-sheet rows are
  .ips-row - different thing); desktop is .ip-root (.search, .ip-row).
- The list only fills once the catalogue lands; on a cold profile rows appear ~1-2s after the
  sheet - poll, don't read once.
- A saved DOM tab keeps fresh:true FOREVER (the picker writes the instrument without clearing
  it, app.js ~10238) - that flag is what makes the reload mount straight instead of re-asking.

## Open
- Owner retests stack: 20s (chooser), 20r (DOM reach), 20q (wheels), 20p (/trade gone), 20o
  (automarker split), 20n (blank touch), 20m (drum feel), 20l (replay).
- Single-venue reach stays the venue's cap by design (Bybit ~2% above the touch); ALL BOOKS
  is the far answer, agg band now Â±5%. If he wants wider still, aggBook BAND is the one
  constant (HL itself reaches Â±25%).
- Stale gates: verify:mobile (28), verify:levels (2), verify:labels (1) - one cleanup round.
- Carry-overs: liqmap sweep-universe backend fix; optional phone alert-aim door (20n cost);
  HD door = link to the real app if it ever redeploys.

# 20r - the DOM sees further up (owner: "also on DOM can u add so i can see firther like up cause i wanna see limits orders at 80k+ which its not letting me see rn")

## State
- Head `daa6aa0` + 20r commit. Changed: web/lib/dom-ladder.js (repo+VPS, md5 match
  01a5ac6b98090276518b88b8edddaab7), VPS src/live/aggBook.ts + service restart. No stamp roll
  (dom-ladder is imported unversioned under no-cache). tools/_probe20r.mjs,
  tools/_domreach20r.mjs kept.

## The diagnosis (measured, not guessed)
- The single-venue ladder is exactly as far as the venue publishes. Bybit inverse: socket 200
  levels at the touch + the REST seed (limit=1000, 30s) - together only +2.15% above the touch.
  Measured on prod: best ask 77,313, ask edge 78,977, ZERO asks >= 80,000 in the served book.
  80k is +3.5% out: past the edge of the world, not a UI clamp.
- The merged book (venue=combined&coin=BTC: bybit + hyperliquid 4-tier, HL reaches Â±25%) had
  the answer but (a) aggBook clipped it to BAND 0.03 - hi 79,300, still short - and (b) its
  only switch was the ladder context menu's "All exchanges combined" row, and a phone has no
  right-click. That is the "its not letting me see rn".

## Fixes
1. VPS src/live/aggBook.ts: `const BAND = 0.03` -> `0.05`, systemctl restart liquiditycharts.
   Combined book now spans Â±5% (step still 20): hi 81,000 with real resting asks
   80,000x420 and 81,000x118.
2. web/lib/dom-ladder.js: THE REACH PILL - a canvas-drawn button at the ladder header's right
   edge, label = the state ("THIS BOOK" / "ALL BOOKS", active = teal fill). Tap toggles
   domWin.combine, drops the held book state (st.book/st.agg/st.bookAt = null/0) and calls
   startStreams() - the same resets the menu row does. Hit region st.reachPill is stashed on
   every header paint; pointerdown returns before the pan gesture arms; pointermove gives it
   the pointer cursor. The spread/inside text moved left of it (ladderW-8-84) so nothing
   overlaps.

## Verify
- tools/_probe20r.mjs (KEPT) on prod, iPhone 13 CDP:
  1. combined stream sampled 6s: band 0.05, max hi 81,000, asks>=80k x2 - OK;
  2. + (.mtabs-add) -> DOM row (.msheet-row) -> ladder mounts straight on the chart's
     instrument (the phone skips the picker), header shows THIS BOOK pill - OK;
  3. tap at the header's right edge flips domWin.combine false -> true (settings.v7 is FLAT:
     s.domWin.combine) - OK;
  4. drag pans up through price: 88,800-98,000 rows, "inside 20.0" basis line, honest dashed
     "hyperliquid ends" marker at the coverage edge; "Back to price" re-arms follow - OK.
  0 page errors. verify:domstep green. Screenshots tools/_mrk/s44-20r-dom-this.png,
  s44-20r-dom-all-panned.png.

## Gotchas (paid for this round)
- The phone's DOM view mounts as .bookview (canvas .ladder-cv), NOT inside .newtab; the
  + / msheet / ladder flow never opens .ip-root on the phone.
- The tab strip (.mtabs-add) does not build on a plain fresh boot of chart.html - boot
  chart.html?view=book&symbol=...&venue=... (the app reads view/symbol/venue from the query,
  app.js ~12031) and the strip appears.
- The msheet slides in: read row rects only ~900ms after it appears, or you tap where the row
  WAS. The ladder here is FULL WIDTH (no tape pane split), so the pill lives at
  x = rightEdge - 8 - 76, not at 0.66*width.
- playwright page.screenshot died mid-run ("browser closed") twice; CDP
  Page.captureScreenshot + writeFileSync is the reliable shot.
- The DOM pill tap must be ON the canvas (elementFromPoint: CANVAS.ladder-cv) - sweep offsets
  from the right edge, not guessed fractions.

## Open
- Owner retests stack: 20r (DOM reach), 20q (wheels), 20p (/trade gone), 20o (automarker
  split), 20n (blank touch), 20m (drum feel), 20l (replay).
- Single-venue reach stays the venue's cap by design (Bybit ~2% above the touch); ALL BOOKS
  is the far answer, agg band now Â±5%. If he wants wider still, aggBook BAND is the one
  constant (HL itself reaches Â±25%).
- Stale gates: verify:mobile (28), verify:levels (2), verify:labels (1) - one cleanup round.
- Carry-overs: liqmap sweep-universe backend fix; optional phone alert-aim door (20n cost);
  HD door = link to the real app if it ever redeploys.

# 20q - the wheel chips (owner: "scroll on ticks and timeframe and pairs is still weird... i cant scroll it easily, its hard to engage it, i have to click it first to pop up menu and then can scroll - fix so its more easy to use and no vibrations and it moves left to right in the lower tab which i explicitly said not to make it do")

## State
- Stamps: app ct (`/app.js?v=20260913cs` -> ct same round), mobile.css bb, wheel-picker z,
  chart __REL cm. Head `daa6aa0`. md5 local==VPS x4 (app.js, chart.html, mobile.css,
  lib/wheel-picker.js).

## Three real defects under the complaint (all found by instrumentation, all fixed)
1. THE DETENTS ATE THE SCRUB (the "cant scroll it / hard to engage"). Since 20i the drum is an
   OS scroller with scroll-snap MANDATORY; Chrome re-snaps every small programmatic scrollTop
   write to the nearest rung. The 19q chip-door drives the drum with forwarded per-event
   writes of a thumb's few px - none ever crossed a detent: a slow drag moved NOTHING, only a
   hard flick did. PROOF: setter ran 6x, position identical. FIX: a forwarded (chip) drag
   suspends the detents (`view.style.scrollSnapType = 'none'`), the lift restores them and the
   rest's own healing write lands the nearest rung. Strip follows the finger 1:1. A real
   finger ON the drum keeps the native detents (OS owns that gesture).
2. THE BAR SLID LEFT-RIGHT (his 20b ban, still broken). pan-y on the chips does not bind
   ancestors - the touch bubbles and the ROW's own scroller claimed sideways drifts; the old
   door even elected direction and handed horizontals to the bar deliberately. FIX:
   touch-action NONE on #symBtn/#tfBtn/.mb-scroll .stepper (mobile.css 618) + the door claims
   ANY drag past 6px, whichever way it leans, and preventDefaults from there.
3. THE TICK TAP WAS DEAD. At rest the tick stepper permanently wears wp-rest-host (the mini
   rest drum), which makes #tickVal visibility:hidden - every tap's target was the stepper
   div, and the click guard ("target must be inside the value input") always bailed. FIX: a
   tap anywhere on the chip opens, EXCEPT the +/- buttons (.ctl.tiny inside clickNode).

## Plus: NO VIBRATIONS (owner asked them off outright)
- wheel-picker.js: pulse(), armHapticClose(), tickNative() hidden-switch factory, the armed
  rungs - ALL removed; the sync() crossing no longer pulses. The wheel is silent. haptics.js
  stays (other features still use it).

## Verify
- tools/_probe20q.mjs (KEPT) on prod, isolated seeded pages (favourites + catalogue seeded via
  orderflow.favourites.v1 / orderflow.catalogue.v1 - a fresh profile's pair drum is one "No
  saved pairs yet" rung, so seed or there is nothing to scrub):
  1. SIDEWAYS-LEANING drag on #tfBtn (dx>dy, the exact gesture 19q handed to the bar): wheel
     born mid-gesture, 15m -> 10m, .mb-scroll scrollLeft 0, vibes 0 - OK;
  2. vertical drag on #symBtn: BTCUSD -> LINKUSD, bar 0, vibes 0 - OK;
  3. tap on #tickVal: sticky wheel opens, tap outside closes, vibes 0 - OK; 0 page errors.
- DEBUG GEMS: a slow drag's writes were provably eaten by the snapper (setter-count vs frozen
  scrollTop); a 3-pair drum + a 144px drag lands back on the same value mod 3 (use >=8 pairs
  when probing); .wp-item textContent includes the logo mark's initials ("BT"+"BTCUSD").

## Open
- Owner retests stack: 20q (wheels), 20p (/trade gone), 20o (automarker split), 20n (blank
  touch), 20m (drum feel), 20l (replay).
- Stale gates: verify:mobile (28), verify:levels (2), verify:labels (1) - one cleanup round.
- Carry-overs: liqmap sweep-universe backend fix; optional phone alert-aim door (20n cost);
  HD door = link to the real app if it ever redeploys.

# 20p - /trade removed (owner: "thats not the exchange i wanted, i want the one we previously built on hyperdiscipline in here, not a reconstructed version - find it, or if you cant find access to it, skip it and remove /trade")

## State
- Stamps: app cq (`/app.js?v=20260913cq`), mobile.css ba, newtab al, chart __REL cm. Head `e7104f8`.
  md5 local==VPS x5 (app.js, chart.html, lib/newtab.js, lib/views.js, mobile.css).
  lib/trade-view.js DELETED repo + VPS.

## The verdict on "the real one"
- FOUND: C:/Users/elias/HyperDiscipline - full local copy (src React trade terminal, backend
  monorepo, docs, even a dist/ build). Access was never the problem.
- BUT the real terminal cannot run on liquiditycharts.xyz today:
  1. its API base `dev-api.hyperdiscipline.xyz` is DOWN (HTTP 522, Cloudflare origin unreachable);
  2. hyperdiscipline.xyz itself now serves only a WAITLIST LANDING: "The product is being rebuilt
     and is closed to new accounts";
  3. wallet auth is Privy, domain-locked to HD's own origin - it would not connect from here.
- A broken shell of the dist is not "the one we built", so per his explicit fallback the
  RECONSTRUCTION (20k's trade-view.js) was removed instead. If HD ever redeploys with a live API,
  the honest door is a link/redirect to the real app, not another port.

## What was cut
- lib/trade-view.js (18.7KB reconstruction) - deleted.
- lib/newtab.js: VIEW_MODULE.trade, VIEW_CLOSER.trade, stepTrade(), the initial==='trade' branch.
- lib/views.js: the Trade entry (every door - desktop "+", hub sheet, phone view bar - reads VIEWS).
- mobile.css: the whole .hdtv-* block (was lines 2487-2558, ran to EOF).
- app.js: hub gradient CTA `id==='trade'` goes back to the DOM (bookView) - its pre-20k target;
  the 'tradeView' name-check + view-map entries dropped.
- UNTOUCHED: the chart's OWN trade column (tradeBtn, lib/trade/panel.js, trade.css,
  ticket-hd.css) - that is lc-native order entry, not the HD reconstruction. If the owner also
  wants THAT gone, it is a separate, bigger cut.

## Verify
- _probe20p.mjs (KEPT, tools/) on prod: /lib/trade-view.js -> 404; VIEWS table = news, flows,
  liqmap, book, tpoflow, watchlist, wallet: (no trade); a SAVED tab with view:'trade' boots
  chart-ready with 0 errors (falls through to the default step); 0 page errors on both boots.
- GOTCHA (bites again): scp FLATTENS relative subdir args - `scp lib/newtab.js vps:...web/`
  lands web/newtab.js, NOT web/lib/; the md5 check caught it (remote kept the old lib copy and
  the stray sat at web root). Always scp into the file's own directory, or full-path the remote.
- PowerShell here-strings also mangle non-ASCII (the â€¦ in newtab.js was silently turned into
  '.') - write any matching script through the editor tool, not a PS here-string.

## Open
- Owner retests stack: 20p (/trade gone), 20o (automarker split), 20n (blank touch), 20m (drum),
  20l (replay).
- Stale gates: verify:mobile (28), verify:levels (2), verify:labels (1) - one cleanup round.
- Carry-overs: 20k slice 2 (wallet auth -> HD verdicts - MOOT while HD is down/closed), liqmap
  sweep-universe backend fix, optional phone alert-aim door (20n cost).

# 20o - the automarker split (owner: "automarkers are still merged - should be a dashed line, left end is the label text like DVAH, right side has the price label, not on the chart but on the right side panel")

## State
- Stamps: app co->cp (`/app.js?v=20260913cp`), chart __REL cl->cm (busts the dynamic-imported
  markers.js). Head: this commit. md5 local==VPS x3 (app.js, chart.html, markers.js).
- His question answered: the right-side panel he meant is the PRICE AXIS (the bottom one the
  time axis). The spec: dashed level line, NAME at its left end, PRICE alone on the axis.

## What was actually merged (two halves, both live on prod until now)
1. markers.js anchored the dash at the CURRENT CANDLE ("ONE RULE, EVERY MODE": x0 = lastX,
   x1 = plotRight). Pinned live, the candle IS the right frame -> the dash had zero length and
   every name plate landed on the axis's own price chips. The older "ONE COLUMN" answer
   (COLUMN_AT 0.55, lineStart/extendLeft) was still in the file but dead-clobbered.
2. The 19x migration mrkTagsRight had written LabelPos 'Right on' onto ALL 54 level slots
   (six groups x nine levels), so even with the line restored the plates still docked right,
   adjacent to the axis chips. verify via _probe19z showed exactly that mid-round.

## Fix
- markers.js: the candle-anchored override is DELETED; the line spans column -> axis again
  (extendLeft / lineStart 'Where each period began' / columnX all live once more). Lines are
  dashed by default (`${g}.dashed` ships true) - unchanged.
- app.js: new UNCONDITIONAL one-shot `orderflow.migrated.mrkNamesLeft` (after mrkTagsRight):
  every level's `LabelPos` -> 'Default' (follows mrk.labelSide = 'Left end'); `PricePos`
  untouched, so prices keep their axis docking. Spent-flag lesson honoured (total, not
  conditional); the Markers page grid still rules afterwards.

## Verify
- verify:markers + verify:mrktags: GREEN. verify:levels (2 fails) and verify:labels (1 fail:
  saved tab named "Trade") fail IDENTICALLY on the stashed clean tree - pre-existing, not this
  round (they join verify:mobile's 28 in the stale-gates cleanup backlog).
- _probe19z.mjs against prod (iPhone 13, markers seeded): 0 errors. s40-markers-rest.png:
  dOpen/pdVAH name plates at the dash's left tip mid-chart, dashes running to the axis,
  77,240/77,235 chips alone on the scale, dHigh plate + 77,354 chip likewise.
- NOTE: pdVAH and dOpen sit $5 apart on a flat tape -> their plates overlap by HIS RULE
  (straight plates, no row search - documented in markers.js). If he wants a nudge-apart,
  that is a new round.

## Open
- Owner retests now stack: 20o split (this), 20n blank touch, 20m drum feel, 20l replay.
- Stale gates: verify:mobile (28), verify:levels (2), verify:labels (1) - one cleanup round.
- Carry-overs: 20k slice 2 (wallet auth -> HD verdicts), liqmap sweep-universe backend fix,
  optional explicit alert-aim door for phone (20n cost).

# 20n - the touch chart is blank (owner: holding a finger to navigate "spawns the cursor")

## State
- Stamps: app cn->co (`/app.js?v=20260913co`), lib stamps untouched. Head `0654e1a`.
  md5 local==VPS (app.js + chart.html).
- What he was fighting: the 19v-20c touch-cross CONTROLLER. A 320ms hold deployed the readout
  crosshair mid-navigation (slow pans cross the hold threshold), the gesture then carried the
  cross instead of the chart, and on lift the cross PARKED permanently (re-armed on every
  dropCursor, retired only by a fast tap) - so dashes kept appearing on every navigation.
- REMOVED OUTRIGHT, per his ask ("remove it so it's blank"): the hold-deploy, the readout
  carrier (absolute + relative/pinned), the park, the tap-retire, the re-arm, crossGrab,
  cancelHold/HOLD_MS/HOLD_SLOP, __pinState. And the real pan-time spawn: pointermove set
  `S.cursor` unconditionally BEFORE the drag branch returned - now gated
  `if (e.pointerType !== 'touch')`, so a mouse keeps its hover crosshair, a finger never has one.
- UNCHANGED: pan, flick-glide, rubber-band, pinch zoom, time/price axis drags, long-press doors
  (the phone's alerts/Bar replay live in the more-sheet and never needed the cross), desktop
  crosshair + the + alert button on the price tag.

## Cost to flag to the owner
- The phone loses the hold-to-aim crosshair: no live price/time readout under the finger, and
  the more-sheet alert dialog prefills the last traded price rather than the finger's level
  (the hold was what recorded S.menuAt/S.menuBar). He chose blank; if he wants aiming back it
  should return as an EXPLICIT door, not a gesture side effect.

## Verified
- tools/_touch20n.mjs (replaces _probe20c.mjs): real CDP touch on prod - hold deploys nothing,
  pan deploys nothing early/mid, lift parks nothing, chart provably moved (canvas hash), bare
  hold-and-lift parks nothing, 0 page errors. Local static serve runs the same probe with the
  pan assertion degraded (no /api -> empty chart): remove `.boot-plot` AND `#boot` veils first,
  they eat the touches.
- verify:mobile fails 28 checks against prod - IDENTICALLY on the pre-round tree (baselined via
  stash): pre-existing since the 20j/20k phone-bar reshapes, not this round. A future round
  should either fix the gate or re-baseline it; today it proves nothing.

## Gotchas this round
- pointermove's `S.cursor = {x,y}` sits BEFORE the drag/pinch/timeDrag branches, which return
  AFTER it - reading the file top-down suggests the drag branch guards it; it does not.
- The boot skeleton on a data-less serve is TWO layers: `.boot-plot` and `#boot` - probes must
  remove both or touches silently vanish.



# 20m - the drum stops paying iOS's 3D tax (owner retest of 20i: "still not smooth, hard to scroll with a finger")

## State
- Stamps: app cm->cn (`/app.js?v=20260913cn`), wheel-picker w->x (app.js import `?v=20260913x`),
  mobile.css unchanged protocol (no-cache, no stamp). Head `331a199`. md5 local==VPS all four files.
- 20i made the strip a real OS scroller, but four taxes still sat on it:
  1. `perspective: 620px` sat ON `.wp-view` - the scroller itself was a 3D rendering context,
     re-projecting every rung per compositor frame, and iOS pays its native momentum for that.
     Perspective now rides EACH rung (`perspective(620px)` first in the rung's transform string):
     the scroller stays 2D, the cylinder looks identical (verified, _mrk/wheel-01-period.png).
  2. `will-change: transform, opacity` on EVERY `.wp-item` - the looped strip is ~520 rungs
     (REPEAT=ceil(520/N)), i.e. a 500-layer promotion and compositor cliff. Gone: the ~9 rungs
     styleDrum touches promote themselves via their 3D transforms. (The one will-change left in
     mobile.css is line 1906, the watchlist swipe row - correct, untouched.)
  3. `transition: font-size` on `.wp-item` - animating font-size RELAYOUTS TEXT, so every centre
     change mid-flick paid a reflow on two rungs. Removed; instant swap like the reference picker.
  4. `.wp-view` was the ONLY scroller in mobile.css without `-webkit-overflow-scrolling: touch`,
     inside the wp-pop scale-animated panel (a classic WebKit momentum-killer combo). Restored.

## Gotchas this round
- NEVER batch the md5 verify in the same run_commands batch as the scp: the batches run in
  PARALLEL, the check raced the transfer, read the old files, and looked like a failed deploy.
  Deploy, then verify, in separate turns.
- `verify:css` and `verify:refs` exit 1 on a CLEAN tree (checked via stash): refs' sole finding
  is settings.js calling zoom() unimported. They only matter when their output CHANGES.
- audit-mobile / _wheelshot run against a static serve of web/ on :8080 (root -> chart.html,
  no-cache headers); /api 404s locally are env noise, and data-dependent probe sections (symbol
  wheel rows/art, snap-gap timing) only complete against the real stack.
- PSReadLine garbles on huge here-strings (ArgumentOutOfRangeException echo noise) but the
  script still runs - check for the script's own output, not the console's.

## Verified
- Local static serve: wheel opens, spins, tap-applies; transient lifecycle true; 0 JS errors.
- Prod full pass: snap gap 0px; centred value applies; symbol wheel 520/520 rows + 390 art;
  tap-pick applies; empty-watchlist case clean; 0 page errors (tools/_wheelshot.mjs).



# 20l - orderflow replay audit + three future-leak fixes + the outage pill stands down in history

## State
- Live stamp `20260913cm` (chart.html app.js?v), head `2d6811a`, md5 local==live both files.
- The owner asked for a full check: replay works with all orderflow indicators, recording is
  complete, and the replay UI reads native. It does - and three leaks are now fixed.

## The audit, and what it found
- **Recording is complete and live** (checked on the VPS at 12:36 UTC, bybit inverse BTCUSD):
  journal 11,074 rows mtime 7s old (tape -> footprint/CVD source), OI 1,881 (~1min cadence),
  depth 4,536, rekt 11 (event-driven - a quiet morning, not a gap), bars+bigtrades+HL all
  present. `verify-depth` + `verify-hourvol` PASS on the VPS via `npx tsx` (they import
  src/live/*.ts - plain node fails ERR_MODULE_NOT_FOUND; on the VPS only, tsx resolves .js->.ts).
- **Replay is correct by construction and verified live**: seeded a 2026-09-12 tab, armed
  "Replay from here" via right-click, scrubbed to 885/2208, played at 600x - delta clusters,
  VWAP Day, CVD, Volume, Trade Count, OI 482M, NL/NS, FPBS (Volume/Delta/CVD rows), POC/VA,
  naked POC, day levels, CPL/CPR, markers, rekt/big-trade marks ALL render as-of the cursor,
  zero bars right of it, 0 page errors. Probe: tools/_replayaudit.mjs (committed to the repo this round, with the two leak patch scripts).
- **FOUR FIXES, three of them future leaks** (tools/_leak20l.mjs, one-shot patch script, root only):
  1. The tape SSE handler had NO replay gate - live prints streamed into the tape panel and
     the live-flow buffer DURING a historical run. Now `if (Replay.isOn()) return;` after
     parse (the anchor `if (!Array.isArray(batch)) return;` appears TWICE - disambiguate with
     the following inverse-contracts comment).
  2. The shell's day totals (statusFields) counted the whole day including bars past the
     cursor - now iterates Replay.visible(S.bars).
  3. chartLastPrice() handed the liq dock/map the REAL last close - now
     Replay.visible(S.bars).at(-1)?.close (identity when off).
  4. (tools/_stale20l.mjs) The live-outage pill ("Reconnecting..."/"NOT LIVE") sat on the
     screen through a whole replay: feeds keep running for the return-to-now, but their
     freshness ladder judged a chart that cannot be live. Stale guard now stands down when
     `Replay.isOn() || S.date !== todayUtc()`.
- **The transport itself verified native on prod** (post-round follow-up): an element shot with
  the pointer parked neutral - bare glyph verbs, the speed a verb with NO box (computed border
  AND background transparent on every .rb-btn), drawn scrubber, time-first readout; the speed
  menu rows carry the wall-clock captions (600x = 1.5s a bar on 15m, 5000x = 5.6 bars/s). The
  "boxed pick" in the round's screenshot was the tooltip plate sitting beside it, misread.
  Probe: tools/_rbshot20l.mjs (workspace scratch). All five web files md5-identical repo==VPS.
- **What is SHOWN belongs to the TAB** (the round's big rediscovery): visibility flags live on
  the tab record `t.shown` (TAB_SHOWN = INDICATORS+RAIL paths, chrome.js), and a tab with no
  `shown` gets SHOWN_DEFAULTS - so seeding orderflow.settings.v7 alone is INVISIBLE (and the
  app's saveSettings flattens the tree back over it). Seed `tabs.v2[0].shown` (or via
  addInitScript BEFORE boot). settings.js loadSettings itself is honest: raw tree keeps values,
  merge only accepts spec fields.

## Next
1. Owner retest of 20l replay: force-close Safari, reopen, right-click a bar on a past day ->
   Replay from here. Tape must stay silent mid-run; no "Reconnecting..." pill.
2. 20k slice 2 (wallet auth -> hdCheck live verdicts) and the liqmap sweep-universe fix stand
   unchanged from the previous round.
3. Replay could later REPLAY recorded prints in the tape panel from the journal (as-it-happened
   tape) - noted as a feature, not built.


# NEXT-SESSION (19u) â€” dOpen's tag docks at the price axis

## State
- Live stamp `20260907as`, service active, head `289385e` (19u) â€” owner must fully close+reopen the tab.
- 19u answers "markers daily open â€” the price label is mangled, not centered, sitting on the
  chart when it should be in the right side price axis":
  1. **The dOpen tag goes to the scale**: new unconditional migration
     (`orderflow.migrated.mrkDOpenRight`) sets `mrkDay.openLabelPos` +
     `mrkDay.openPricePos` = `'Right on'` â€” the daily open's name and price plates dock at the
     RIGHT end, hard against the price axis, centred ON the line. Unconditional because
     mrkTagsReset wrote `'Default'` literally onto every install (spent-flag lesson, third
     strike avoided). The Markers page position grid still rules afterwards.
  2. **The covered chip steps aside**: on the axis pass, a marker price chip whose row falls
     inside the live price tag's band (|y âˆ’ lastBandY| < axisTagH/2 â€” dOpen on a flat morning
     IS the live price) now draws stacked flush ABOVE the live tag instead of half-printed
     under it. Same column, own full row, centred; the dashed leader still points at the true
     height; returns when price moves away.
- Stamps: chart/app arâ†’as (markers.js untouched). Verified with tools/_mrkdbg.mjs (new):
  migration lands (Right on/Right on, flag=1, 0 errors) and a pan-back screenshot
  (_mrk/s35-dopen-pan.png) shows dOpen docked at the axis beside its chip, centred on its
  line. v20/v21/v25/v27/v28/v30 all green.

## Gotchas this round
- Marker settings persist in **`orderflow.settings.v7`** (NOT settings.v7 â€” a probe seeding
  the wrong key silently tests nothing).
- `window.__mrkDiag` is a DATA OBJECT (levels string `dopen=...,dhigh=...`), not a function.
- The axis chip pass lives in app.js under "Each marker's price on the axis"; the live price
  tag paints AFTER it and always wins its band â€” any chip-nudge logic belongs in the chip loop.
- The panel-veil false alarm from 19t stands worth re-reading before suspecting wheel CSS.

## Taste knobs still pending owner
- Hub cards/CTA route; wheel width; band fill; drum size; transient linger 350ms; whether the
  OTHER levels' tags should also dock at the scale like dOpen now does (they still ride the
  mid-chart column); Exocharts VA decision (coarse $5-row paired 60% matches Â±$1, tool
  tools/_exo_va.js on VPS).

## Carry-overs
- `_stamp_wheel.py` rewrite (stamp rolled manually again); catalogue latency; ws watchlist
  feed; liq sheet drag-collapse; wallet board phone styling; COPPER/NATGAS logos; dependabot.
# NEXT-SESSION (19t) â€” the wheel's two births + the drum that follows

## State
- Live stamp `20260907ar`, service active, head `c22bbe5..`+19t â€” owner must fully close+reopen the tab.
- 19t answers the owner's two wheel asks:
  1. **"hold my finger and scroll, and let go â€” the menu in the middle should disappear"** â€”
     a SCROLL-born wheel is now `transient`: on finger lift the drum finishes its fling,
     settles the value, lingers 350ms, closes itself (arm on every drum rest via the drum's
     onIdle, disarm on every new touch on the view). A TAP-born wheel keeps the clock model:
     stays up until a tap outside. Mechanics in wheel-picker.js (`transient`/`idleTimer`
     module state, cleared in closeWheelPicker; spec.transient); the door passes
     `open(true)` from the scroll election (both touch + pointer mouths); the three open
     functions take a transient arg and put `transient: !!transient` in their specs.
  2. **"it only shows the big menu in the center, but not the lower tab"** â€” rest drums no
     longer hide while the wheel is up. `restDrumsSync.live` (keyed 'tf'/'tick') carries the
     wheel's live centre value, painted from each spec's onSync â†’ the low-tab drum tracks the
     spin RUNG FOR RUNG (no 250ms poll lag). onClose sets live=null. Only view pages still
     clear the bar (19l rule).
- Stamps: chart/app aqâ†’ar, wheel-picker `?v` oâ†’p. Probes: v28 rewritten (12 checks, 0 errors):
  drums pre-shown in-tab; tap-open keeps drums up; hairlines-only band; panel spin settles,
  tap-born stays open, drum centre == chip; outside tap dismisses + drums return; scroll-born
  opens mid-gesture, drum follows, CLOSES ITSELF after the lift, value lands on the chip.
  v20/v25/v27/v30 green.
- NOT BROKEN, verified: the panel's 22%-black veil reads nearly invisible on the dark probe
  chart in screenshots â€” rungs at 22px logical look giant in a @3x PNG. It is the owner's own
  "twenty percent or twenty five" spec. Don't "fix" it.

## Probe gotchas
- While the wheel is up, the .wp-back BACKDROP owns the chip: a CDP drag on the chip coords
  is an outside tap and dismisses (correct grammar). The spin test must drive the panel's own
  `.wp-view` rect.
- Screenshot DPR: iPhone emulation shots are @3x â€” 22px rung ink is 66 device px; don't read
  it as broken CSS.

## Taste knobs still pending owner
- Hub title/cards/CTA route; wheel width; band fill (hairlines-only since 19s); drum size
  (REST_R/REST_THETA, .wp-rest span heights); transient linger 350ms (wheel-picker idleTimer);
  plate docking vs axis tags; Exocharts VA decision (coarse $5-row paired 60% matches Â±$1,
  tool tools/_exo_va.js on VPS).

## Carry-overs
- `_stamp_wheel.py` rewrite (stamp rolled manually again); catalogue latency; ws watchlist
  feed; liq sheet drag-collapse; wallet board phone styling; COPPER/NATGAS logos; dependabot.
# NEXT-SESSION (19s) â€” rest drums back in the tab + grey band fill gone

## State
- Live stamp `20260907aq`, service active, head `c22bbe5` (19s) â€” owner must fully close+reopen the tab.
- 19s fixes both of the owner's wheel complaints:
  1. **"scroll wheels arent showing by default in the lower tab like the old one"** â€” the
     always-on period/tick drum preview is BACK. The pre-19o preview's only sin was RISING
     ABOVE the tab (the "looks cheap" complaint); 19s restores the drums with the drum window
     = the chip's OWN rect, overflow-clipped, so nothing leaves the lower tab. Chip label
     stands down while the drum shows (`#tfBtn.wp-rest-host` transparent; stepper `.val`
     hidden; +/- stay live). Drum stands down while its wheel is open (instant
     `restDrumsSync()` in openPhonePeriod/openPhoneTickWheel + onClose; 250ms poll covers
     resize/view-page) and on any view page (19l rule kept). Code: app.js before
     `openPhoneSymbolWheel` (restDrumEnsure/Paint/Off/restDrumsSync + REST_THETA .32 /
     REST_R 47), CSS appended at mobile.css end under `:root[data-mobile] .wp-rest*`.
  2. **"grey bar in the middle of the scroll wheel"** â€” the `.wp-cursor` band's
     `background: rgba(255,255,255,.05)` fill dropped (it read as a big grey bar); hairlines
     stay at .12 opacity.
- Probes: v28 rewritten for 19s â€” 10 checks: 2 drums pre-shown AND inside bar bounds,
  band hairlines + no fill, instant step-down on open, stays open, drag settles a rung the
  chip wears, outside-tap dismiss + drums return inside tab, scroll-born chip drag still
  opens, 0 errors. v27 Â§1 inverted BACK to drums-present (it asserted 19o's removal).
  v20/v25/v30 regression-clean. Screenshots `_mrk/s33-rest.png`, `_mrk/s33-wheel.png`.

## Gotchas this round
- **Probe/poll race**: restoring only the onClose step-down fails "drums hide on open" â€”
  the 250ms poll is too late for an immediate assert; the instant call after
  `openWheelPicker({...})` is required (it was in the pre-19o code too).
- **VPS /tmp/x is flat**: scp multiple files lands flat; scripts expect `/tmp/x/tools/` +
  `/tmp/x/web/` â€” mkdir + mv before running. A stray file (not dir) at `/tmp/x` also blocks
  scp â€” `rm -f /tmp/x && mkdir -p /tmp/x`.
- **Fresh /tmp/lc-repo lost git identity** â€” `git config user.name bigwinner01` +
  `user.email bigwinner01@users.noreply.github.com` (local, matches history). Commit
  message via `cp /tmp/x/tools/_commitN.txt /tmp/commitmsgN.txt`.
- Windows-made .sh needs LF (`tr -d '\r'` locally into an `_lf.sh` copy before scp â€”
  remote `sed s/\r$//` gets mangled through the PowerShell/ssh quoting layers).

## Taste knobs still pending owner
- Hub title/cards/CTA route; wheel panel width/band (band is now hairlines-only â€” if he
  wants the iOS fill back, one line in `.wp-cursor`); drum size (REST_R/REST_THETA,
  `.wp-rest span` heights); plate docking overlap with axis tags (dOpen collided with
  price tag in his screenshot); newtab lib stamp rolls via chart.html `__REL`.

## Carry-overs
- Exocharts VA decision: coarse $5-row paired 60% VA matches Exo Â±$1 (tool
  `tools/_exo_va.js` on VPS) â€” implement on owner's "match Exocharts".
- `_stamp_wheel.py` rewrite (stamp rolled manually again); catalogue latency; ws watchlist
  feed; liq sheet drag-collapse; wallet board phone styling; COPPER/NATGAS logos; dependabot.
## 09-09 (latest) - 19r: AUTOMARKER LABELS - a migration that reaches every device (live stamp 20260907ap)

- OWNER: "labels on automarkers still glitched and doesnt show by default on default settings".
  First verified the engine is innocent: a FRESH-default boot draws plates (labels/bordered ship
  true; tools/_fresh_mrk.mjs + _mrk/s32-fresh-default.png). The break was stored state on
  devices whose 19m flag had SPENT - no older migration could touch them again.
- FIX: new unconditional one-shot mrkLabelsBack2 (app.js after mrkLabelsBack): all six groups
  labels:true + labelsBordered:true. PLUS mrkPrevDay gains high + low (both the migration and
  the shipped default in settings-exo.js - Exocharts shows the previous day's high and low, the
  defaults never carried them, so they read as "missing by default").
- VERIFY: NEW _verify31.mjs - seeds the exact stuck device (six groups bare text, pd high/low
  off, mrkLabelsBack SPENT), boots, asserts flag plants + all six groups labels/bordered true +
  pdHigh/pdLow true + 18 levels live + plates in _mrk/s31-labels-back.png. 28/29/30 green (v29's
  older gate still passes). STAMPS ao->ap (chart __REL + app.js?v; settings-exo.js is bare/
  no-cache). COMMIT adc8422.
## 09-09 (latest) - 19q: THE WHEEL IS SCROLL-BORN AGAIN (live stamp 20260907ao)

- OWNER: "now its not the scroll wheel? now i have to click to engage it? i should be scroll
  like old one but cleaner one i mean". 19o kept only the tap door; the scroll-born gesture and
  the second-surface forwarding went with it. BOTH ARE BACK, cleaned up:
- phoneWheelDoor (app.js ~10346): a VERTICAL scroll on the chip (6px, direction elected) opens
  the wheel MID-GESTURE and forwards the finger into the drum via wheelForward (restored in
  wheel-picker.js with activeView, lib ?v n->o) - the wheel arrives already spinning, hand never
  lifts. Tap still opens; press-while-open forwards from the press.
- THE 19o DELAY FIX STANDS: no blanket pan-x, no pointerdown preventDefault. The veto is the
  attachSwipe pattern - {passive:false} touchmove at pointerdown, preventDefault only AFTER the
  vertical election; horizontal hands the gesture back, bar scroll stays native-fast. Touch
  drives via the vetoed touchmove, mouse/pen via pointermove.
- The wheel itself unchanged: clock band, stays up (no transient), outside tap dismisses.
- STAMPS an->ao (chart __REL + app.js?v; lib bump rides the import).
- VERIFY: v28 + two checks (chip drag opens mid-gesture, forwarded spin lands 15m->1d, outside
  tap dismisses). 20/25/27/28/30 green, 0 errors. COMMIT a076532.
## 09-09 (latest) - 19p: THE OLD GRIP DRAG IS BACK on the phone watchlist (live stamp 20260907an)

- OWNER: "add back the old drag and drop system i had on watchlist it was like better and
  smoother than this new one". The old system = the six-dot grip drag removed at cd44fbf
  ("grip off"); the "new one" was 19h's 400ms-still-hold lift. Found the original diff with
  `git show cd44fbf -- web/lib/watchlist-view.js` and restored it adapted to today's rows.
- THE GRIP: .wlp-grip (lucide gripVertical 14, dim ink) at each row's right edge inside .wl-in.
  Press the dots -> the row lifts AT ONCE, follows the finger 1:1 (translateY), the rows
  between step aside one row-height; release settles 120ms then phoneReorder writes the
  favourites order (cells order -> localStorage + orderflow.favourites event + DOM re-insert).
- THE HOLD IS GONE: attachSwipe is swipe-to-delete only (holdTimer/dragVeto/dragFromPrev/
  pointerId all deleted, onOrder param dropped). Vertical drag on the row body scrolls the
  list again. The grip is the only drag surface, so scroll/tap/swipe never fight it.
  touch-action:none on the grip keeps Chrome's scroll machine off the gesture.
- STAMPS am->an; watchlist-view lib ai->aj (newtab.js import line changed, so newtab bumped).
- VERIFY: v25 Â§3 rewritten (grip drag the last row's dots; DOM order + favourites persist).
  20/25/27/28/30 green. GOTCHA: a 404 console error right after `systemctl restart` was a
  warmup blip - re-run on the warm service before chasing it. COMMIT e26e14c.
## 09-09 (latest) - 19o: THE WHEEL IS THE IPHONE CLOCK PICKER (live stamp 20260907am)

- OWNER: "the scroll wheel or spinning it doesnt look good because its outside the lower tab and
  it looks cheap and when i scroll left to right its delayed. do the apple scroll wheel like the
  one in my iphones clock APP". He asked whether public code exists - the real UIPickerView
  technique (a rotateX cylinder with UIScrollView momentum) is widely published AND was already
  what wheel-picker.js ran; what was wrong was the PRESENTATION around it, not the physics.
- REMOVED, THE CHEAP PART: the rest drums (.wp-rest) that floated above the period/tick chips
  and the chipMini lockstep drum while the wheel was up - chip, mini, forwarding, pan-x veto,
  preventDefault: all gone (app.js cut by tools/_wheel19o.py, CSS by _wheel19o_css.py).
- THE DELAY WAS THE VETO: chips carried touch-action:pan-x and the door preventDefault'ed the
  press; the bar's native horizontal scroll fought it. phoneWheelDoor is now a plain CLICK door
  - tap opens, bar scrolls natively.
- CLOCK MODEL: the wheel STAYS up once open (transient auto-fade + stray timers deleted from
  wheel-picker.js; fadeOutWheelPicker/wheelForward/activeView removed); tap outside dismisses;
  tap a row centres it. Physics untouched (coast decay 700ms, velocity-continuous settle).
- THE BAND: .wp-cursor now draws the iOS selection band (1px hairlines top/bottom rgba .16 +
  5% white fill); panel 320px wide (was 272), radius 16 (was 26).
- STAMPS al->am (chart __REL + app.js?v + mobile.css?v), wheel-picker lib m->n.
- VERIFY: v28 REWRITTEN as the clock-wheel lifecycle (tap opens, band drawn, stays open 1.5s,
  drag settles on a new rung the chip wears, outside tap dismisses). LESSON: assert the VALUE
  CHANGED, not which rung - a fling legally lands several rungs on (first run failed on 30m
  when the momentum took 4h). v27 drum section inverted (drums asserted GONE). 20/25/27/28/30
  green, 0 errors. COMMIT a62354e.
## 09-09 (latest) - 19n: PHONE MENU REBUILT AS THE ANALYSIS HUB (live stamp 20260907al)

- OWNER brought a prompt spec: clone TradingView's mobile "Analysis hub" bottom sheet 1:1 - the
  visual system, spacing and feel, with our order-flow content. The old hub (a row list borrowed
  from openListSheet) is gone: web/lib/hub.js is now its OWN surface (.ahub-*), phone-only.
- THE SHEET: true-black #0a0a0a, 16px top radius, grab bar, 28px bold "Menu" title, circular
  #2c2c2e X (haptic-armed). Content: 2-wide hero pair (Indicators / Price alert), the ONE
  gradient Trade CTA directly under it (magenta->blue 1.5px border via ::before inset trick,
  double chevron; routes to the DOM view), then uppercase groups CHART/TOOLS/VIEWS/INFO as
  3-wide grids of flat #1c1c1e cards (icon 24 over 12px label), hairline dividers, scrollable
  body. disabled:true renders a card at 45% opacity, never hidden (none disabled yet).
- INTERACTION: slide-up 320ms cubic-bezier(.32,.72,0,1); drag-to-dismiss on grab+header
  (follows finger 1:1, dismiss past 110px or on a fling, else springs); dim tap + Escape close;
  tiles pulse(10) then closeHub() then onPick. API unchanged: openHub(onPick), isHubOpen
  (now its own DOM check - no longer aliased to isSheetOpen), closeHub.
- APP.JS: one new route `if (id === 'trade') return chromeApi.action('bookView')`. Everything
  else is the same door table. STAMPS ak->al (chart __REL + app.js?v + mobile.css?v; hub.js is
  no-cache). CSS: .ahub-* block at the end of mobile.css.
- VERIFY: NEW _verify30.mjs - structure (black/radius/title 28px/1x2+4x3 grids/26 cards/CTA
  chevrons/X armed), Period tile closes hub and opens the phone wheel, X closes, 0 errors.
  20/25/27/28 green. BUG CAUGHT BY PROBE: hub.js el() helper dropped its text arg - every
  label rendered empty (node --check passes; the probe is the boot gate). COMMIT 1505b8c.
- NOTE: the CTA sits UNDER the hero pair, not above - spec order is grid, then CTA, then
  groups (first version had it on top; fixed after the screenshot read).
## 09-09 (later-4) - 19m: AUTOMARKER NAME PLATES RESTORED on stuck installs (live stamp 20260907ak)

- OWNER: "fix the labels for automarkers - they arent there on mobile, its just white text no
  label". His phone froze in the bare-text era (labels off / unbordered) and the CONDITIONAL
  one-shot migrations (mrkMatch, mrkBoxesBack) had already spent their flags there - nothing
  could reach the device again.
- FIX: new unconditional migration orderflow.migrated.mrkLabelsBack (app.js after mrkBoxesBack):
  all six marker groups -> labels:true + labelsBordered:true, no conditions; choices made after
  it runs stick as always. Group flags only - per-level position overrides untouched.
- VERIFY: _verify29.mjs (kept) - seeds the stuck state into settings.v7 + the old flags, boots,
  asserts migration ran, six groups true, __mrkDiag levels live, 0 errors; screenshot shows
  dVAH/dPOC bordered plates at the frame. 20/25/28 green. STAMPS aj->ak. COMMIT 3e9886c.
- LESSON: one-shot migrations with CONDITIONS strand installs that froze halfway - when the
  owner asks for a default back, move it unconditionally under a NEW flag.

## 09-09 (later-3) - 19l: REST DRUMS FOLLOW THE VIEW - no stray wheel on the watchlist (live stamp 20260907aj)

- OWNER: "the scroll wheel is kinda glitched and it appeared on watchlist for some reason". Both
  were the 19j rest drums: they float at body level z 44, the view sheet covers the chart bar but
  sits UNDER them (stray wheels over the watchlist), and on wheel-open they stood beside the
  spinning chipMini until the next chrome() (doubled drum = the glitch).
- FIX: restDrumsSync now hides on body.view-page AND while isWheelOpen(); the two wheel doors
  call restDrumsSync() right after openWheelPicker (instant step-down); a 250ms poll sweeps
  transitions chrome() is not around for. Back on the chart they return.
- STAMPS ai->aj (chart __REL + app.js?v only - partial rolls fine when the other files are
  byte-identical). VERIFY: NEW _verify28.mjs - the full drum lifecycle (chart on, hidden while
  the wheel spins, hidden on the watchlist, back on return). PROBE NOTES: the phone wheel opens
  by CHIP SCROLL - a plain #tfBtn.click() opens nothing; dismiss by dispatching pointerdown on
  .wp-back (its target===back handler); .wp-panel removal is synchronous on close.
  20/25/27 green, 0 errors. COMMIT b4a62ac.

## 09-09 (later still) - 19k: THE TRASH VIBRATES ON BOTH PHONES (live stamp 20260907ai)

- OWNER: vibration when tapping the trash after the slide. pulse() was Android-only - the plate
  is now armed with armHapticClose (iOS switch-checkbox tick + Android 18ms), and a swipe that
  SNAPS a plate open pulses(12) (the latch tick).
- THE TRAP: arming a <span> with the haptic switch is INERT - for only works on a real <label>,
  so the box never toggled: no haptic AND no delete (delete lives in the change handler now).
  Plate is el('label','wl-del') like mtab-x/msheet-close; label-in-button works despite invalid
  nesting - verified. Stamps went ag->ah (broken) ->ai (fixed); always run the delete probe
  before shipping an arming change. tools/_dbg_del.mjs kept (logs click/change through the
  label->checkbox chain; the box is clip 0x0 pe:none and can only be reached via the label).
- COMMIT a5569d3. VERIFY 20/25/26/27 green, 0 errors.

## 09-09 (later) - 19j: SQUARE CLOCK-APP DELETE + WHEEL PRE-SHOW AT REST + ALARM-CLOCK BADGE (live stamp 20260907ag)

- OWNER: delete should be SQUARE and feel iOS-clock-app smooth; the period/tick chips should
  PRE-SHOW the wheel's options without touching; the badge should be an ALARM clock (two bells
  on top), not a plain clock.
- DELETE: .wl-del IS the plate now - flat red slab 72px x full row height, radius 0, white bin
  centred. swipeTo rubber-bands past the edges (0.15 resistance); settle 300ms
  cubic-bezier(.32,.72,0,1); swiping shadow and held :active tint removed (both read as flicker).
- REST DRUMS: restDrumsSync (app.js after chipMini) - tf + tick chips carry an always-on 3-rung
  preview of the wheel's list (barrel maths THETA .32 / R 47), 56px box rising above the bar,
  body-level fixed, pointer-events:none. Stands down while the wheel is open (chipMini owns the
  chip) and for non-Time bar types on tf. Synced from chrome() + wheel onClose wrappers.
  .wp-rest CSS z 44; .wp-rest-host hides the chip label (color:transparent tfBtn; .stepper .val
  visibility:hidden - +/- stay live). TF_WHEEL wraps: the preview shows the wrap rung.
- BADGE: authored 'alarmClock' icon in icons.js AUTHORED section (24-grid stroke: bells, top bar,
  circle, one hand) - gen-icons.mjs DOES NOT EXIST in the workspace, hand edits are the path.
- BOOT BUG: restDrumPaint referenced `box` not `d.box` -> ReferenceError, chart never came up.
  node --check does not catch references - the probe boot gate does. tools/_bootcheck.mjs kept.
- VERIFY: _verify27.mjs (drums 10m/15m/30m + tick neighbours; badge 5 parts + circle; slab flat
  red radius 0 full height; 0 errors) + 26/25/20 green. GOTCHA: fresh-tab tick is the
  readable-tick default (10 for BTCUSD 15m), not the tab seed's tickMult - don't assert '1'.
- 19j.1 (71d8ae8, no stamp - icons.js is no-cache): badge glyph refined to his silhouette
  spec - three circles (body + two bell discs on the shoulders), hands/bar dropped;
  closeup _mrk/s27-badge-closeup.png.
- STAMPS af->ag. COMMIT aa84043. OPEN: owner reload for ag; taste knobs (drum height/opacity,
  rubber-band 0.15, slab 300ms); _stamp_wheel.py still manual; carry-overs stand.

## 09-09 (latest) - 19i: ALERT BADGE = ITS OWN WHITE CIRCLE OFF THE LOGO; SWIPE ON THE VETOED TOUCHMOVE (live stamp 20260907af)

- OWNER: "the watchlist slide is glitched and looks cheap"; "the alarm clock logo on btc - i
  cant see it cause the circle frame blocks the clock icon; it should be its own circle outside
  the btc logo circle, white background, black clock, top right corner of the logo".
- SLIDE: swipe was pointermove-only; Chrome claims the touch mid-gesture and stops pointermove
  (the 19h finding) -> pointercancel -> row sprang back with the finger down. Now the swipe runs
  on the vetoed touchmove attached at pointerdown (dragVeto takes over when the 400ms hold
  elects the drag); pointermove handles mouse/pen; touchend/touchcancel call finish() too.
  Release snap 220ms cubic-bezier(.22,1,.36,1); .swiping promotes its layer (will-change).
  preventDefault gated on ev.cancelable (else Chrome console-warns 4x per swipe).
- BADGE: .wlp-mark.art overflow:hidden sheared the badge off every logo with art - it was never
  a z-order problem. Art now rounds itself (.wlp-logo border-radius:50%); the badge is a 17px
  white disc, black 9px clock (stroke 2.75), top/right -3px so it hangs OFF the 40px avatar,
  2px --bg ring + soft shadow + z-index 2 = reads as its own circle. No badge = no alert.
- STAMPS ad->af (two rounds: ae badge/css, af cancelable-guard): chart __REL/app.js/mobile.css,
  app.js->newtab af, newtab->watchlist-view af. PS -replace on Raw + -NoNewline for the roll.
- VERIFY: NEW tools/_verify26.mjs - badge white+outside-circle, real-touch swipe samples the
  transform every step (TRACK 0,-28,-42,-56,-70,-72; first sample is the election step - don't
  assert xs[0]<0), settles swiped/-72/no .swiping, 0 errors. 20/25 green. GOTCHA: probe
  screenshots land in _mrk/ relative to CWD (liquiditycharts.xyz/_mrk), not tools/_mrk.
- COMMIT 3f760bf. OPEN: owner reload for af; taste knobs (badge size/overhang, snap 220ms);
  _stamp_wheel.py still manual; carry-overs stand (catalogue latency, ws watchlist feed, liq
  sheet drag-collapse, wallet board styling, COPPER/NATGAS logos).

## 09-08 (latest) - 19g+19h: MAP CARRIES ITS HEAT, DRAG BACK, PLATE ONLY ON SWIPE, MOJIBAKE (live stamp 20260907ad)

- STAMPS: chart.html __REL + app.js?v=ad, mobile.css?v=ad, windows.css?v=ad (had sat on m
  through changes), newtab.js?v=ad inside app.js, watchlist-view.js?v=ad inside newtab.js.
  liqmap.js / markers.js / haptics.js unversioned no-cache. _stamp_wheel.py NOT yet rewritten
  for the two-letter roll - do it before the next bump (ac->ad was manual replaces).
- 19g (9955dc4) MAP: + -> Liquidation map pushes the tab DRESSED - shown carries the previous
  chart's overlay choices with liq.show + liqmap.show forced on; syncLiqMode keeps liq.show on
  (it drives Liq.render / lib/heatmap.js /api/liquidity - the map's own data layer; it shipped
  stood down by the indicator sweep = "heatmap non working"). Reuse path dresses old map tabs
  once. WATCHLIST PLATE: .wl-in got position:relative (absolute plate painted ABOVE the static
  inner = red Delete visible on every row at rest), plate visibility:hidden unless
  .swiping/.swiped, 72px, bin icon only (no Delete word), SWIPE_W 72.
- 19h (e053db8) DRAG: phone watchlist reorder restored WITHOUT a grip - press + hold still
  ~400ms lifts the row (.dragging + pulse(18)), drop writes favourites order
  (persistPhoneOrder: DOM -> orderflow.favourites.v1 -> 'orderflow.favourites' event).
  KEY CHROME FACT: for touch pointers Chrome stops sending pointermove (scroll machine takes
  the gesture, no pointercancel under pan-y) - the reorder MUST run from a vetoed touchmove
  listener ({passive:false} + preventDefault, attached at engage). Horizontal still swipes,
  vertical-before-hold still scrolls, a hold never opens the pair (capture-once click swallow).
  attachSwipe(row, inner, onOrder) is the single phone gesture arbiter.
- 19h MAP CANDLES: bandOf (liqmap.js) now draws the ladder band back toward the mark until the
  candles own 28% of the axis (minShare 0.28) - fitAxis +/-12% had squeezed them into a 2%
  sliver ("can't see the candles").
- 19h MOJIBAKE: app.js carried 30 double-encoded UTF-8 runs - the canvas loading line drew
  garbage ("loading in weird characters"). tools/_fix_moji.py repairs any run whose
  cp1252/latin-1 re-encode round-trips to valid UTF-8; shell/tools/windows.css scanned clean.
  GOTCHA: PowerShell Get-Content SHOWS utf-8 files as mojibake - judge with python repr.
- VERIFY: _verify25.mjs (drag DOM+favs changed, rest-plate hidden, 0 errors) + 19/20/21/22/23
  all green. Taste knobs if he wants tuning: hold 400ms, disc 52px, candle share 0.28.
  Probe gotcha: after + -> New chart the PICKER is open - pick via .ipp-input + button.iprow
  before touching the dock. CDP trace tool: _trace25.mjs.
- OPEN: owner reload (close+reopen tab) for ad; catalogue latency; ws watchlist feed; liq sheet
  drag-collapse; wallet board phone styling; COPPER/NATGAS logos; dependabot flag.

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

## 09-06 - SHIPPED (commit 246a4a2, live stamp app.js?v=20260906i)

His four asks, all live and verified on pixels (`_mrk/oi2-*`, `oi3-*`, `tap-after.png`):

- **OI CANDLES SEE-THROUGH.** Bodies draw at 70% alpha (drawOi, panes.js ~714): the session
  field and grid read through the ribbon; the 1px wick keeps FULL ink ("the wick is plain
  100%"). Colors were already the blue/red pair (oiUp #3f7fd4 / oiDown #d8483c) - untouched.
  Carried-flat ribbon runs at the same 0.7. Histogram mode keeps its own 0.75.
- **FPBS QUIETER + OWNED BASELINE + LEGEND ON GLASS.** (1) Cell fills draw at 85% and the ramp
  deep end is deepen(high, 0.6) not 0.7 - the three rows stopped reading as loud slabs
  ("bulky and cheap"). (2) `ctx.textBaseline = 'alphabetic'` set once before the row loop:
  the strip never set one, so a stray 'middle' from any earlier painter seated every figure
  low in its cell - that was his "not centered in those boxes" (installs differ by which
  panes draw first). (3) The gutter label panel is clamped to the glass
  (`min(gutterXOf, fullW - wMax - 26)`) - "Ã— Volume" was clipped mid-word on a 390pt phone.
  Figures were ALWAYS drawn (proved via fillText hook, tools/_dbgfpbs.mjs) - they only
  vanish in downscaled screenshots.
- **PANE REORDER ARROWS BACK ON THE PHONE.** drawPaneChrome `icons = ['close','up','down']`
  unconditionally (was `COARSE ? ['close'] : ...`); paneChromeLeft reserves 3*26 on COARSE.
  â†“â†‘ at the right edge of every pane header - tap â†“/â†‘ to move a pane (OI bottom, CVD top).
- **TAP GLITCH FIXED.** A plain tap planted S.cursor at the touch and endDrag left it
  standing - the dashed vertical parked on the live candle ("it's a glitch", verbatim).
  endDrag now calls dropCursor() when `e.pointerType === 'touch'` (readout path already
  did). Desktop mouse keeps its cross.

## GATES / VERIFY

- verify:legend mrktags tools smoke exoparity menus indmenu all green in /tmp/lc-repo.
  verify:undef fails on missing eslint in the repo clone (pre-existing, not code).
- exoparity note now doubly true: chart.candleBodyOpacity 70-75 is HIS setting; our main
  chart is still solid - only the OI pane got the 70% bodies.
- New harness: tools/stripshot.mjs - phone shots with OI+FPBS dressed ON. LESSON: pane
  visibility lives on the TAB DRESS (`t.shown` in orderflow.tabs.v2), NOT the settings
  tree - boot re-applies SHOWN_DEFAULTS (TAB_SHOWN = INDICATORS + RAIL paths) over anything
  else. Dress the tab: `shown: {'oi.show': true, 'fpbs.show': true}`.
- Debug probes kept: tools/_dbgfpbs.mjs (fillText hook - proves what text is drawn, where),
  tools/_dbgtap.mjs (tap â†’ screenshot: crosshair must not remain), tools/_dbgsettings.mjs.

## STATE / BACKUPS

- Backups: /root/{panes.js,app.js,chart.html}.bak-oi (pre-patch).
- Stamps: chart.html â†’ app.js?v=20260906i; app.js now imports panes.js?v=20260906i
  (panes.js was imported UNVERSIONED before - future panes.js edits must keep the ?v in
  sync or phone clients keep the old painter).
- Patches applied by tools/_oifpbs_patch1.py + _oifpbs_patch2.py (unique-anchor assert),
  uploaded to /tmp on VPS. Mirrors re-synced to local repo after push.

---

# liquiditycharts.xyz - where things stand, 2026-08-29 (exocharts parity lane)

## 08-29 - THE PARITY PASS: bid-ask ladder, ladder profile voice, chained opens, and the audit that proved the tape

His asks, all shipped and live (commit 8e584d8):

- BID-ASK TEXT IS THE LADDER. Two UNSIGNED columns - sell right-aligned, buy left-aligned,
  zeros PRINT ("5k 0", never "-5k only") - digits a rung bigger (cap 13), columns spread off
  the gutter. The old hide-zero blanking is now an explicit opt-in (hideZeroCells === true).
- IMBALANCE PLATES ARE THE SIDE. Solid green/red across the half-cell in BOTH Bid-Ask and
  Imbalance modes (was a black plate in Imbalance only), digits on the plate dark (#0e1116)
  - the reference's black-figure-on-green-cell, in light and dark themes.
- THE CANDLE MOVED TO THE LEFT GUTTER at ladder widths: the split-slot layout threshold
  dropped 90px -> 52px, because his 15m/10-tick ladder runs ~60-80px slots and the reference
  still stands its candle at the left edge there. Below 52px the centred-slim fallback stands.
- DELTA LADDER PROFILE KEEPS ITS OWN VOICE: one SIGNED WHITE delta per row, centred, even
  when the text mode is Bid-Ask (ladderWhite in drawClusterText). Without that rule the two
  cluster modes rendered the same picture. Font budget counts the sign.
- MEASURE TOOL HONOURS ITS DIALOG. The wash/arrows/card hardcoded blue-up red-down and fixed
  alphas; they take d.color and d.opacity now (defaults only when none was set).
- ZOOM FLOOR 8 -> 2 bars (ZOOM.min), so he can zoom into a single ladder. 1 breaks the bar math.
- TIME-BAR OPENS ARE CHAINED (data.timeCandleOpensWithPrevClose default TRUE + one-time
  migration `orderflow.migrated.chainOpens`). Reason, measured: diffed every 15m bar of the
  day against Bybit's own klines - closes and volumes agreed TO THE CONTRACT on all 61 bars,
  and the only field that ever disagreed was the open, because the venue publishes each bar
  opening at the previous close and we printed the first trade. 14:30 close 77875.7 ==
  Bybit 14:45 open. A number the exchange itself would not print is not ours to print.
- TEXT MIGRATION `orderflow.migrated.exoText`: Delta/None text -> Bid-Ask, once.

## THE AUDIT TOOLS THIS BUILT (reusable)

- Raw-journal ladder audit: node script summing data/journal/bybit/BTCUSD/<day>.csv
  (ts,sSide,sizeUSD,price,id) into 15m x $1 rows - POC rows and deltas printed without the
  chart in the middle. Journal volume matched Bybit kline volume to the contract.
- 15m OHLC diff vs /v5/market/kline (inverse): the table that proved opens-chained.
- Playwright shot harness runs on the OWNER'S WINDOWS PC (chromium in %LOCALAPPDATA%);
  tunnel 8080 -> VPS 8081. AGENTS.md has the recipe.

## OPEN LANES

- POC ROW PICK: exo showed 28k where ours showed 32k at "the POC" - both are real $1 rows in
  the 14:00 bar three dollars apart (77664 sell 28.3k vs 77667 buy 32.3k). Row alignment and
  POC selection rule need a look at the REAL exocharts app on that bar. NOTE: the window
  titled "Exocharts" on his PC was a Chrome tab of OUR SITE - the real app was not running.
- DELTA LADDER BAR SCALING: his "big red bar on 21/20 at 1 tick" - probably the same
  row-pick/scale logic; fix together with the POC lane once the reference is captured.
- OI FORMING BAR: our recorder stamps exchange time and the data is exact; Exo still looks
  faster because its OI is a realtime push and ours lands on the 20s poll of a ~1/min feed.
  Wire the OI socket to the client stream if he wants instant.
- Merged-row numbers: at zoomed-out merges a printed delta is the SUM of the band, which will
  never agree with exo's per-row figures. His call whether merged rows should print the max
  row instead of the sum.

## INFRA FACTS LEARNED TODAY

- Deploy key for github lives at ~/.ssh/liquiditycharts_ed25519 on his PC AND
  /root/.ssh/gh_deploy on the VPS (ssh config Host github.com points at it). Push recipe in
  AGENTS.md. Commit 8e584d8 is the parity pass on main.
- verify:textgrid is GREEN again (liqmap-view + tpoflow-view now wrap their contexts in
  snapTextOn - the gate wants it on the getContext line itself).
- His localStorage keys: settings orderflow.settings.v7; drawings
  orderflow.drawings.<venue>:<symbol> (venue-prefixed! seeded as plain symbol = invisible).

# liquiditycharts.xyz - where things stand, 2026-08-28 (design pass lane)

## 08-28 - THE DESIGN PASS STARTS WHERE THE NOTES SAID: measured, not eyeballed

His ask, again: "cleaner design of everything, it looks too AI - I would like the design like
Hyperdash". This round took the four surfaces the 08-22 note named - new-tab menu, watchlist,
book panel, Add Widget drawer - and did the one thing that makes such a pass honest first:
VERIFY:POLISH NOW OPENS THEM. Four scenes were added (newtab / watchlist / book / drawer - the
drawer by posting the shell-action the File menu routes), and the audit now PINS ONE APPEARANCE
PER SCENE, because pages in a context share localStorage and the shell writes the attribute on
boot while a directly-opened chart page does not - so a run could count TV's rungs against
base's as if the product disagreed with itself. Budgets were recalibrated for what that pin
exposes and WHY each number moved is written next to it: radius 8 (the band corner is a
documented deliberate corner), fontFamily 3 (the base look's mono for digits - TV folds it away).

What the audit then caught, all on the drawer, all fixed:

- THE DRAWER STOPPED FLOATING. A 24px-blur shadow under a sheet anchored to the screen edge is
  the "card hovering over a page" read - the single most common generated-interface tell. The
  hairline holds it; windows float and keep their elevation.
- THE CARDS' 8px CORNER WAS A LITERAL. Now var(--r-surface), so an appearance that squares the
  product off squares the cards too, and one that softens it softens them - the exact lesson
  --r-sm was created to teach. The skeletons' 5px and 1px followed it home (r-sm / the control
  corner).
- THE CLOSE GLYPH STOOD AT ITS OWN RUNG. --t-xl for one x, when every window's close control
  is at the head rung; a drawer closing larger than its windows is a rung nobody asked for.
- THE TOOLTIP HAD A PRIVATE SHADOW RECIPE. var(--elev-pop) now - a tooltip floats the way a
  menu floats. Chrome carried six shadow recipes; it carries three.
- TWO STRAGGLERS FROM OTHER LANES, fixed to unblock gates they were failing at HEAD: the replay
  readout's literal 500 weight (--w-medium) and the period spinner's private 8px (--t-2xs).

Gates at close: verify:polish "every budget holds" over 9 scenes; verify:css, verify:type,
verify:undef, audit:layout ("every view fits at every width"), verify:watchlist all green.
NOTE ON A FLAKE: verify:watchlist's "24h line" failed 0/5 twice mid-session and passed 5/5 five
times around it with an unchanged tree - it is upstream-timing dependent (sparks fetch venue
data). Re-run before believing it; do not "fix" the watchlist for its sake.

## SHIPPED AND LIVE 08-23 (prod 6bfb09c + a242124)

- CURSOR SET IS THE POINTER (web/lib/cursors.js). Dot, Demonstration and Eraser were PAINTED into
  the canvas a frame behind a system crosshair that never went away, and Arrow did nothing at all -
  the canvas kept `cursor: crosshair` whatever was chosen. They are real CSS cursors now (PNG at 1x
  and 2x through image-set, because WebKit drops a whole declaration containing an SVG cursor);
  Arrow is `default`, Cross is the OS crosshair. `pointerCursor()` in app.js is the single source -
  every idle path ends there instead of hard-coding 'crosshair' - and the rail square wears the
  chosen face. Demonstration is the red translucent disc he asked for.
  Gate: `npm run verify:cursors` picks every row through the real flyout, reads the canvas's own
  computed cursor back, then draws a trend line and rubs it out with the eraser.
- WATCHLIST REBUILT (web/lib/watchlist-view.js). Its columns never lined up because the WEB
  DIRECTORY owns `.wl-row` too, later in panel.css - the directory is `wd-` now. In-place cell
  writes (it rebuilt itself every 5s), 420ms direction flash on the animation API, a 24-hour line
  per row (/api/spark -> src/server/sparks.ts), three-state column sort, drag reorder, filter,
  right-click menu, keyboard, a column menu, and a foot that says when the numbers are from.
  Gate: `npm run verify:watchlist` - it MEASURES the right edge of every heading against the cell
  under it, which is the fault that threw nothing and logged nothing.
- WALLET TRACKER (web/lib/wallet-view.js). It tracks a LIST now: localStorage
  `orderflow.trackedWallets.v1`, a board (view `wallet:` with no address, Data > Tracked
  wallets...), a star on the page, a Wallets switcher. Mark Price, Funding and TP / SL printed a
  dash on every row because nothing read them - /api/hl/marks, cumFunding.sinceOpen and
  reduce-only trigger orders (/api/hl/tpsl) fill all three. PnL is recomputed from marks every 5s
  between the 15s clearinghouse polls. Tables are written into, not rebuilt (a row-set signature
  decides). Gate: `npm run verify:wallet`.

## 08-23 LATER, same lane (all live)

- A POSITION'S COIN opens its chart: the picker arrives holding the coin (openInstrumentPicker
  takes `query` now). onOpenInstrument's block is openInstrumentRow() - two doors, one state.
- NAMED WATCHLISTS: orderflow.watchlists.v1 = { active, lists:[{name,rows}] }, the single-list key
  migrates once. The name IS the title and its menu switches/adds/renames/duplicates/deletes.
- EVERY MENU IN THIS LANE WAS DEAD. showMenuAt hands its callback `it.action` - the STRING - and
  all five menus here set `act:` and read `it.act` off it, so the first click threw. Fixed, and the
  gates now open every menu they own. If you write a menu: `{ label, action: 'x' }` and `(act) =>`.
- Tracked Wallets is an Add Widget card; the board folds its columns to the cell (ResizeObserver,
  not a media query - a panel's width is not the window's).
- A ROW WITH NO ARCHIVE now ASKS to fetch 30 days instead of drawing an empty chart, with the day
  count printed on the chart through S.err, and lands at the right edge of what arrived. The bars
  read is skipped in that case (it would 404) and chrome() is called by hand.
- Liquidation cell prints "% away" (red under 10%); the board sorts on its headings.
- Gates: verify:watchlist, verify:wallet, verify:cursors - all three also run against prod with
  URL=https://liquiditycharts.xyz/.

## THINGS THE NEXT SESSION SHOULD KNOW

- POLLED HYPERLIQUID READS NOW ANSWER 200 WITH `{ error, unavailable: true }` when the venue is
  merely busy (account, fills, orders, twaps, balances/transfers/orderhistory, marks, tpsl). Every
  caller already read `.error`, so behaviour did not change - but a 502 on a five-second poll put a
  red line in the console on every rate-limit burst, and the probes here are gated on that console.
  `/api/hl/candles` DELIBERATELY KEEPS ITS 502: the liquidation map's loader retries on a non-ok
  response, and a 200 would take that retry away. Do not "make it consistent".
- /api/tickers carries a venue's last good prices for two minutes when a round is refused, rather
  than blanking every row of that venue (tickers.ts, CARRY_MS). /api/hl/accounts does the same for
  three minutes, and the board dims a stale row instead of saying "not answering".
- A SECOND SERVER ON PORT 8090 is how this lane tested new routes without restarting the one the
  other sessions use: `PORT=8090 npx tsx src/server/index.ts`, then `URL=http://localhost:8090/
  node tools/verify-*.mjs`. Every probe here takes URL from the environment; shot-view.mjs does too
  now. NOTE it doubles this box's Hyperliquid load, so kill it when done.

## OPEN, THIS LANE

1. WALLET: a position's coin is already a door - `renderWalletView(opts.onCoin)` is wired and
   nothing passes it yet. newtab.js's stepWallet should hand it a handler that opens the
   instrument picker filtered to that coin (guessing venue/market for a Hyperliquid coin is the
   part that stopped it going in blind).
2. WATCHLIST: sections/groups, and "add the chart's current instrument" as one button.
3. SPARKS: Binance and Coinbase rows get no line - the archive is local-only for Binance and
   Coinbase publishes none. A row simply has no line rather than a wrong one.
4. The wallet page keeps the reference's HD palette on purpose (see the header of wallet-view.js).
   Do not fold it into the chart's tokens without his word.

# liquiditycharts.xyz - where things stand, 2026-08-22 (midday)

## 08-23 pm - IT MOVES LIKE A CHART, AND THE BARS ARE HIS BUILD'S

His report: "I still cannot move around like on the BTCUSD chart ... it will not even scroll to
the right", and "the candles from the right side are better but still not the best - it should be
like hyperdash - just copy hyperdiscipline", and "a yellow rectangle highlight when you hover".

### Navigation (this was the blocker)

- The pan and zoom BOTH RAN the whole time. The right edge was welded to the newest point
  (`if (nt1 > t1f) nt1 = t1f`), so there was nowhere to push price TO and the thing felt locked.
  `lib/liqheat.js` now owns the window arithmetic - `clampWindow` / `zoomWindow` / `panWindow`,
  `OVERSCROLL = 1`, the same constant the chart settled on in lib/viewport.js - so the two views
  and the keyboard cannot drift apart.
- Right edge goes a WHOLE SCREEN past the newest point; the left edge does not, because there is
  no data there. shift+wheel and trackpad deltaX pan. Arrows pan (shift = half screen), up/down
  zoom, Home / End, 0 resets - armed only while the pointer is over the map, since it can sit in
  a split beside the chart and two surfaces taking the arrows is worse than one. Two fingers pinch.
- DOUBLE-CLICK AN AXIS, not the plot. On the plot it could never fire: a click there opens the
  level drill-in, so the first click of the pair put a window under the second.
- A CANDLE'S WIDTH COMES FROM TIME (`candleWidth` / `candleStepMs`), not plotW/count. Bars that do
  not widen when you zoom are the clearest tell that a pane is not really a chart, and under
  overscroll the count included off-screen bars so they got THINNER as you scrolled into space.
- GATE: `tools/probe-liqnav.mjs [Map|Heatmap]` asserts the SHAPE of the window after each gesture.
  A probe that only checked "did the view change" would have passed all the way through the
  report. `verify:liqheat` covers the arithmetic headlessly.

### The bars

- Ported from his old build: `HyperDiscipline/src/components/trade/LiqOverlay.jsx` - flat fill at
  0.6, a one-pixel rim at 0.9, 2px radius on the TIP only. The gradient that was here has no edge,
  so a run of neighbouring levels blurred into one smear and the ladder could not be counted.
  Length alone carries size, which is what he asked for originally.
- HOVER = GOLD `#e8b14d` (his HD.warn), fill and rim, and the level whose drill-in is open stays
  lit so it is findable after the window is dragged aside.
- Off-range markers are back: "$613.94M long liqs below", plain coloured text - his own note in
  that file says a pill or an arrow glyph there reads as AI chrome.
- The crosshair also marks the hovered CANDLE, tags the time on the strip, and the OHLC legend
  follows the crosshair instead of always printing the last bar.

### Chrome

- ONE toolbar strip (`.lv-toprow.lv-strip`) holding tabs | timeframes-or-heat-controls | camera,
  sectioned by hairlines, chips with no panels of their own. It was three floating groups and, on
  the heatmap, two rows - which cost the field 20px of height as well as looking unfinished.
- LESSON: a COPY of this lane's control CSS was still in windows.css from an old slicing restore.
  liqmap.css loads later and won every property it declared - but it never declared `position`, so
  the stale `position: absolute` went on applying and the row kept floating out of the toolbar it
  had been moved into. Two copies of a rule set conflict in whatever NEITHER of them mentions.
  The copy is deleted and the live rule states its own position.

### Two flicker bugs that were most of "it has glitches"

- `loadMap` wrote null on ANY failure, and it refreshes every 20s: one refused tick emptied the
  panel and, with no mark, the axis fit stopped capping - the whole ladder from 40,000 to 140,000
  at once, candles as a hairline - then the next tick put it back. It keeps the last good map now;
  only a coin CHANGE clears it.
- `fitPriceRange` caps at a percentage OF THE MARK and that cap is guarded on the mark being
  finite, so EVERY FIRST PAINT before the map lands had no cap at all. Reproduced one run in three
  by a probe that simply opened the pane. The fit falls back to the last traded price; the mark
  LINE and its tag still say what the venue says, or say nothing.

## 08-23 - THE PICTURE CAN LEAVE THE SITE (share image)

LIVE. `web/lib/liqshot.js` + a camera button on the liq map's tab row, so Map / Heatmap / Stops
are all postable. This app had NO screenshot feature anywhere before this - checked.

- Takes the canvas at its own DEVICE pixels (a retina screen gives a retina image), crops the
  band the DOM controls float over (empty in an image - the controls are DOM, not canvas), and
  adds a footer: market, instrument, window, UTC stamp, host. A chart screenshot with no
  timestamp is worthless a day later; one with no source is worthless to us.
- Clipboard first, download second, never both, and the UI says WHICH happened. Both API guards
  are load-bearing: `navigator.clipboard` is absent outside a secure context, `ClipboardItem` is
  absent in browsers that have the clipboard API without the image half.
- Success is a pill drawn on the canvas (2.6s, `st.flash` + `drawFlash`), not a window. Failure
  still opens `notice()`, because that has to be read.
- GATE `npm run verify:liqshot` (in `npm run check`): stamp/file-name format, the crop comes off
  the SOURCE and scales with the device, an over-crop still leaves an image, the attribution is
  present and right-aligned. Every failure here is silent and only visible to somebody who is no
  longer looking at our site.
- LIFT IT: nothing in liqshot.js is liq-map specific. The main chart should get the same button.

## 08-23 midday - THE HEATMAP DRAWS WHAT ACTUALLY HAPPENED (the HITS layer)

LIVE. The field was a map of what COULD happen - open positions and where the venue closes
them. It could not say whether any of it ever burned, so a bright band looked the same whether
it had stood all week or price had walked into it an hour ago.

- We already recorded the other half and were not drawing it: every Hyperliquid liquidation this
  install sees, with the wallet attached, in `data/rekt/hyperliquid/<COIN>/<day>.ndjson`. Those
  are now plotted at the price and minute they printed. Hover names the size, the side, which way
  it hit the tape and the wallet; click opens the inspector on that account. `Hits` toggles it,
  remembered with the window / side / ramp / intensity.
- ONLY FORCED EXITS. The same recording carries chosen closes ("trader closed $9.32M long,
  realizing +$2.03M"); a mark for one of those on a liquidation map would be a lie in the only
  place it matters. Filtered on `kind !== 'close'`.
- A CASCADE IS ONE MARK. Twelve liquidations in a minute drew twelve overlapping circles and the
  twelfth covered the rest, so the blob's size said nothing. `liqheat.clusterHits` merges by
  PIXEL - two hits are one mark exactly when a reader could not have told them apart, which
  depends on the zoom. The mark carries the summed notional, the count, and its largest hit (so a
  click goes to the biggest wallet), and sits where the WEIGHT is. The two sides never merge.
  One list drives the picture, the readout and the click target, cached on the geometry.
- `/api/flows/history` takes `coin=` now (one directory, matched case-insensitively against what
  is on disk, higher row cap). It was built for the feed, which merges every symbol and pages
  backwards; the heatmap wants one market over a window in one go.

**Neither reference can put these two things on one surface.** CoinGlass infers levels from
volume and an assumed leverage and shows no realised events on the heatmap; Hyperdash has the
feed and no time-by-price field to put it on.

### Also fixed in this pass

- PHONE. The board is a fixed 290px column, so at phone width the whole instrument was a
  hundred-pixel sliver of colour beside a list. `fitBody` measures the ROOT (not the viewport -
  this view is a panel in a split grid) and stacks the board under the map below 720px; below
  460px the title takes its short spelling and holds its width while the chip rail squeezes.
- CANDLES. Hyperliquid's refusals are bursty and GLOBAL - one 429 anywhere puts hlFetch into a
  cooldown where every read yields null. `/api/hl/candles` is stale-while-revalidate now: a
  cached path goes out immediately however old, one in-flight refresh per key. And the view asks
  again on its ordinary 20s tick while the path is missing, because every deploy restarts with a
  cold cache and the first viewers were getting a field with no price on it.
- `window.__liqMarks` and `window.__liqDiag` are published for probes (what the field was built
  from, how many columns had no snapshot behind them). Nothing in the app reads them back.
  `__liqDiag` settled a half-empty field at phone width: a twelve-hour hole in this MACHINE'S
  archive, drawn correctly. Prod reads `gaps: 0`.
- CLOSED from the previous list: the Map tab's floating hi/lo tags are drawn, not typed (another
  lane), and `loadCandles` got the same one-shot retry the heatmap's loader has.

## 08-23 - THE LIQUIDATION HEATMAP REBUILT (his "looks AI generated ... could barely be useful")

LIVE on prod. The tab that says **Heatmap** is now the time-by-price field - what the whole
market means by the words - and the wall of current levels is **Map**. They read Heatmap /
History before, where "Heatmap" opened the wall and the field was filed under History, so
anyone looking for the heatmap found the other view and concluded we did not have one.
(An older note in this file argued the opposite naming. That was true of a build with two
tabs and no field worth looking at.)

- `web/lib/liqheat.js` is the ENGINE, on its own so it can be driven without a browser, and
  so the busiest shared files in the tree cannot swallow it. Four ramps as 256-entry LUTs;
  `fitHeatBand`; `usableSnaps`; `buildField`; `priceTicks` / `timeTicks`; `drawColorbar`.
- `web/liqmap.css` is this lane's OWN sheet, linked from chart.html and index.html. A block
  appended to windows.css was overwritten twice inside an hour by unrelated rewrites, and the
  loss is silent - the classes stop matching and the controls stack down the left edge.
- What was wrong, all of it invisible to every existing gate: one opaque rectangle per
  snapshot-bucket on a black canvas, blitted with smoothing off. A $500 bucket over a $25,000
  band is 18px tall, so the field read as masonry; a five-minute cadence over a 900px plot
  leaves black between columns, so it read as masonry with gaps; a two-stop ramp with a hard
  threshold has no midtones, so a level was invisible or shouting; and the axis stepped the
  band into six equal slices and printed 89,689 / 85,521 / 81,353.
- What it does now: the plot is FILLED with the ramp's floor colour, so the surface is
  continuous and a hole in it means something. Buckets splat with a raised-cosine kernel at
  the MEDIAN bucket step (per-snapshot steps wobble 200/500/1000 and printed a bright seam).
  Columns are sampled by TIME with a 45-minute hold - a level is a position, not a print.
  Raster is built ONE PIXEL PER DEVICE PIXEL; building it 1.2x wide and letting drawImage
  resample down put a faint seam at the resampler's phase. Round price and clock rungs. The
  chart's own candles on top. A colour bar naming what the bright end is worth.
- Controls, all remembered: window 24H/3D/7D/30D (candles at 5m/15m/1h/4h to match), side
  Both/Longs/Shorts, ramp swatches, intensity. `fitHeatRow` drops them by measuring the STAGE,
  not the viewport - this view is a panel in a split grid, so a media query sees nothing wrong
  while the row runs off the canvas.
- ONE set of gestures for both views. The heatmap panned and zoomed by snapshot INDEX in its
  own branch, so its wheel behaved differently, its drag needed a zoom first, and the field
  disagreed with the price path wherever the sweep skipped a beat. Both publish the same
  `st.geom` now and the shared handlers drive either.
- HALF-WARMED SWEEPS ARE LEFT OUT (`usableSnaps`). The poller rebuilds its whale set on every
  restart and for a few minutes holds a third of the accounts. Drawn as-is that is a column
  where the whole book thinned at once - indistinguishable from a cascade.

**Our edge over both references, and why it is not cosmetic.** CoinGlass and Hyperdash MODEL
their levels from volume and an assumed leverage. Every streak here is the real `liquidationPx`
of a real account the sweep read that minute. So: hovering prints "$129.10M between here and
77,284 / forced selling Â· 4 levels" - the cumulative forced flow between the mark and the
pointer, which is the question the instrument is opened to answer and which a sum over a guess
cannot honestly print. And a band can be CLICKED through to the accounts behind it.
Hyperdash has no time-by-price liquidation heatmap at all (checked: /liquidation-heatmap,
/liquidations, /heatmap are all 404 - their liquidation product is the cumulative Liquidations
Chart widget). This is a thing we have and they do not.

**Also corrected in the side panel:** nothing in it had been liquidated. It read "Total
Liquidations", "71 liquidations", "Top Long Liquidations" for what are OPEN positions and the
price at which the venue would close them - levels, not events - on a product whose feed lists
real liquidations. Now Liquidation levels / 71 positions / Largest longs / Largest shorts. The
two numbers on each side card were also measuring different populations: the coin amount summed
the top list (capped at 200 a side), the dollars summed every bucket. Both come off the buckets,
and `longCount` / `shortCount` are new on the map itself (a bucket's own `count` cannot answer
it - it counts positions in that price step whichever way round they are).

**Server:** `/api/liqmap/history?...&max=N` thins evenly and always keeps the newest snapshot.
Three days of BTC is 716 snapshots / 2.3MB; a month would be 8,500 of them. `/api/hl/candles`
serves a STALE cached path when Hyperliquid refuses, marked stale, rather than 502 - the map
was answering a refusal by throwing its price axis away and drawing a band from 25,000 to
125,000 under "price unavailable". The 502 is kept for a cold cache, where the client's one
deliberate retry is the only thing that helps.

**Gates and drivers**
- `npm run verify:liqheat` (in `npm run check`) - ramps monotonic in brightness with real
  midtones, floor is a colour not the page, round rungs, band survives a 163-billion
  liquidationPx and never crops the candles, half-warmed sweeps filtered, cadence does not
  print as gaps but a real outage does, intensity moves the top of the ramp only, a coarse
  snapshot does not print as a seam.
- `node tools/probe-liqheat.mjs` - drives every control in a browser and fails on any thrown
  handler. It tolerates Hyperliquid 502s deliberately: their budget is shared by every lane
  here and a probe that cries wolf is worse than no probe.
- `node tools/shot-liq.mjs out.png 1600 1000 Map|Heatmap|Stops [coin]`, `LC_ORIGIN=` to point
  it at prod.

**OPEN in this lane**
- The archive is only THREE DAYS deep (2026-08-20 onward), so 7D and 30D currently show what
  exists. It deepens on its own at one snapshot per five minutes per coin; nothing to do but
  wait, and `max=` is already in place for when it matters.
- Early archive days are patchy and the field is visibly striped on the left of a 7D window.
  That is the data, not the renderer; it ages out.
- The MAP tab is another lane's active work (the ink change, the gradient off the wall). Left
  alone deliberately. Its floating hi/lo tags still use the characters U+2310 and U+2514 as
  pointers, which is the decorative-glyph pattern this product rules out.
- `loadCandles` (the Map tab's) has no retry; `loadHeatCandles` has one. Worth matching.
- The heatmap sums the sides into one intensity when Both is selected. A two-tone field is
  possible now the side is threaded through `buildField`, but a diverging ramp muddies the
  heatmap idiom and it has not earned it yet.
- SWEEP RECORD: three of this lane's commits were swallowed by other sessions' commit messages
  (`af49cc9`, `52cea43`, `6bfb09c`). Nothing was lost - every file was verified in HEAD after
  each - but those messages name none of it. `git log -- web/lib/liqheat.js` is the real trail.

## 08-23 - THE CLUSTER GRID REBUILT (his "looks super AI generated, ugly and glitchy")

LIVE on prod. Six defects, one report. `npm run verify:clusters` fails if any comes back, and
`node tools/shot-clusters.mjs <dir>` photographs all eight modes at two zooms.

1. **The ramp starts at the GROUND, not at white.** The manual's "the lower the volume, the more
   the colour tends towards a white" is written for a WHITE chart; shipped as `#e8e8e8` on a
   blue-black one it painted every traded level a pale slab. `cluster.autoLowColor` (default ON)
   derives the low end from `PALETTE.bg`. Each theme states its own answer - Win32 and TradingView
   Light keep their stated near-whites, because their ground is paper. DO NOT put the constant back.
2. **Every cluster fill is OPAQUE.** Weight goes into the colour through `dimmed(color, weight)`,
   never `globalAlpha`. A pale fill at the value-area dim over a dark ground composites to GREY -
   half of every ladder was grey slabs - and two translucent rows blend twice along a shared edge.
3. **One integer lattice**, shared by the fill pass and the text pass: round BOTH edges, take the
   1px margin only at >= 4px. The old code subtracted a half-pixel margin AFTER rounding, so every
   row bottom in the product was antialiased.
4. **Profile LENGTH has its own basis.** `clusterBases()` returns `len` (bar's busiest level),
   `side` (largest single side) and `delta` (largest |delta|). Using the shade basis for length is
   what made every candle a two-pixel stub beside one loud print. `chart.barWidthMode` drives
   LENGTH (default now Current rotation); `cluster.shadeCalc` - new field - drives HEAT.
5. **The shade basis is the 90th PERCENTILE**, not the max. One cascade used to flatten the screen.
6. **No two modes may draw the same picture.** Volume Cluster is ONE hue (`cluster.volumeColor`),
   not delta-signed. Bid-Ask Profile scales both sides against the busiest level and the FULL slot;
   Delta Ladder Profile scales each side against the largest side and its half. Boxed Cluster's rim
   is mixed toward the CELL and every dark theme now sets a visible `boxBorderColor` - set to the
   chart colour it drew nothing and the mode was a copy of Delta Cluster.

Same lattice + opaque rule applied to `drawSideProfile` (right gutter) and `cpr.js` (CPL/CPR):
they stand either side of the footprint and had the older recipe. `dimmed()` takes an optional
ground for surfaces that paint their own panel.

Pan cost after: p50 6.9ms / p95 7.1ms / max 7.1ms over a 60-step drag, three modes, tick x5 and
x10 (`tools/_panperf.mjs`). Both per-cell caches key on an integer band, not a formatted float.

STILL PALE ON DARK, deliberately: the FPBS strip (`FPBS_LOW` in panes.js). It reads as a printed
table under the chart and he has not complained about it. Ask before changing it.

TOOLING NOTE: the SHELL does not pass `?set=` through to its panel iframe - drive `/chart.html`
directly. `?panel=pX&tick=N` is how to reach a tab-level value like the tick multiplier.

## 08-23 - MISSING CANDLES, SPLIT-SCREEN CONTROLS, AND THE DEFAULT

All live on prod.

### The archive stopped healing (this is the important one)

`git archive` APPLIES core.autocrlf, which is `true` on the Windows machine we deploy from. So
`deploy.sh` shipped **CRLF** shell scripts to a Linux box while every check here read LF and
passed - `git show HEAD:file` is LF, `git ls-files --eol` says i/lf, only the extracted archive is
wrong. bash rejects `set -euo pipefail\r`, so liquiditycharts-catchup.service exited 2 the instant
it started, EVERY NIGHT FROM 08-21. Catch-up is what repairs holes in the bar archive from Bybit's
published data, so three days of gaps became permanent. The user's report was "candles are
missing".

- `.gitattributes` pins `text eol=lf` for *.sh, *.service, *.timer, nginx.conf. An `eol` attribute
  is the only thing that overrides core.autocrlf inside git archive.
- `npm run verify:eol` (tools/verify-eol.mjs) reads bytes for 0x0d; deploy.sh runs it against the
  EXTRACTED ARCHIVE, beside the boot-check, because the tree is not what ships.
- DO NOT write that guard in shell. The first version was `grep -rlU $'\r'`, Git Bash mangled the
  CR out of the pattern, grep ran with an EMPTY pattern and aborted a correct deploy. It is in
  node, which the deploy already requires.
- Aug 20/21/22 re-fetched and now hold 96/96 bars each.

### The live recorder lost hours at a time

Three holes on 08-23 (60, 60, 90 min) with a HEALTHY socket through all of them: it reconnected in
two seconds and kept answering pings for the next hour while delivering no trades. The watchdog
fed its clock from every message INCLUDING PONGS, so a live connection with a dead subscription
was invisible to it. Venue traded 21.9M in one of those hours against our 2.3M.

Two clocks in bybitLive.ts now: `lastMsg` (45s, dead connection) and `lastTrade`, fed only by an
actual publicTrade payload - resubscribe at 90s, recycle the socket at 240s only if that did not
help. Reconnects also RESEED from REST, which they never did, so a reconnect no longer permanently
loses its own downtime. Integrity ratio went 0.107 -> 0.901 within the hour. Watch
`/api/live/status` `integrity[]`: 1.0 is truth, and it has been logging the disagreement hourly
into a journal nobody reads for days - worth wiring to hd-notify.

### A narrow PANEL is not a phone

mobile.css gated the ENTIRE phone chrome on `max-width: 640px`, and the width a panel frame
reports is the PANEL'S. A desktop split screen (feed left, chart right) handed the chart a 481px
frame and it became the phone app: #clusterBtn, #textBtn, .stepper (Tick) and #settingsBtn all
display:none - exactly the controls that decide whether cluster numbers can be drawn. Report was
"it won't let me zoom in to see the cluster, I can only see the colours". Both mobile.css blocks
and the mobilebar's JS switch now also require `pointer: coarse`, the way touch.css always did.
THE TWO MUST AGREE - a bar without the layout that makes room for it is worse than either.

NOTE: this gate was swept out of app.js once by another session's app.js commit while mobile.css
kept it. If the phone bar shows up on a desktop panel again, that is what happened.

### The chart opens on a footprint

Was `Void / None` - a site selling footprint clusters opening on a plain candle chart. Now
**Delta Cluster + Delta text** (single figure per cell stays legible at the width it opens at;
two-column Bid-Ask needs roughly twice the bar). Carried to EXISTING users by a one-shot migration
`orderflow.migrated.clusterDefault`, not a settings-key bump - a bump would have thrown away
everyone's colours, theme and layout. Choosing Void again sticks.

TESTING NOTE: do not test settings by poking localStorage. The live page re-saves its in-memory
tree seconds after load and clobbers the edit, so the test lies in both directions. Drive the real
control (`#clusterBtn` -> menu item) or use `?set=` on chart.html.

OPEN: the auto-fitter lands on ~6 bars on a wide-range BTC day at tick x100, because it keeps the
largest bar count whose rows still clear 12px. Legible, but thin as a first impression. Untouched
- it was tuned against his own past complaint about coarse ticks, so it is his call.

## 08-23 - THE CLUSTER NUMBERS THEMSELVES WERE WRONG (his Exocharts comparison)

He sent two screenshots of the same ladder and asked why ours does not match Exocharts. It was not
the drawing. Some of our cells were not the venue's numbers.

### Measured against Bybit's own published archive

Our journal held cells at EXACTLY 2.0x the venue's figure, in contiguous multi-minute blocks:
124,004 against 62,002; 107,952 against 53,976; 25,134 against 12,567. Aug 20: 442 of 2,005 cells
(22%). Aug 22: 498 of 21,761 (2.3%). A duplicated print is doubled volume that looks exactly like
real volume - there is no way to see it on the chart, which is why it ran for days.

### Cause: the seed's floor was wrong in both directions

The exec-id dedupe lives in MEMORY, so it cannot see what a previous process wrote. The REST seed
guarded that with a single floor - the timestamp on the last line of the file - and the journal is
NOT time-ordered (a seed appends the downtime window after newer socket tape). So:

- LEAKY: "the last line" is not the newest print, so the next seed floored against a stale value
  and re-wrote tape the file already held. One seed block is ~1000 duplicated prints.
- OVER-STRICT: it also dropped everything at or before the floor - the downtime tape a seed exists
  to recover. Every reconnect was permanently losing its own gap.

### Fix

`journalCounts()` reads a bounded tail of the day file as a MULTISET of the lines it holds;
`heldAlready()` consumes it, so a print is skipped only when the file already holds that many
copies. Three identical prints against two on disk writes exactly one.

DO NOT "simplify" this to a Set. The venue's OWN tape carries 1.70% of prints identical in time,
side, size and price with DIFFERENT exec ids - one taker sweeping several makers at one price.
Collapsing those deletes real trades. Multiplicity is the entire point; verify:journal covers it.

Proof it works, from the box: `[live] seeded BTCUSD: 1000 fetched, 1000 already recorded, 0 new`
and `seeded BTCPERP: 1000 fetched, 988 already recorded, 12 new` - nothing duplicated, and twelve
genuinely-missing prints recovered that the old floor would have dropped. Integrity ratio went
0.107 -> 1.000. Zero far-apart repeats since (the seed signature); the ones that remain are
adjacent, which is the venue's own sweep shape.

### Two new checks

- `verify:journal` - the four things the guard must get right, including the one that matters: a
  genuine repeated fill must be PRESERVED. Dropping it silently deletes a trade; keeping both
  silently doubles a level; neither is visible.
- `verify:cells` - re-aggregates the journal independently of the import path and asserts
  CONTAINMENT, not equality. The warehouse is fed from our tape while a day is live and from the
  venue archive once it lands, so "archive holds more" is the system working and "journal holds
  more" cannot be innocent. An equality check fires on every repaired day and gets ignored.

### Also: a control that lied

`chart.scaleClusterByLowerBound` - a setting about where a price ROW sits - was wired into the
renderer as `deltaShadeByDelta`, which changes SHADING. It changed something it does not name and
nothing it does, and shading already has an honest control in Cluster > Calculation mode. Now
shown disabled and reading ON, which is the truth: the accumulator buckets on
`floor(price / tick) * tick`, live and in every stored day.

### STILL OPEN - needs Exocharts CLOSED

Whether Exo buckets rows on the tick's lower bound (as we do) or CENTRED. A half-tick phase
difference moves prints across row boundaries: same totals, different rows - and buy aggressors sit
at the offer while sell aggressors sit at the bid, so one side can move while the other does not,
which is exactly the shape of his two screenshots. His settings live in
`C:\Exocharts\dao\exo_one.mv.db`; it is FULLY byte-locked while Exocharts runs (a chunked read
recovered zero bytes), so this needs the app closed. Work on a COPY, never the original - see
reference/EXO-SETTINGS-ACTUAL.md for how the last extraction was done.

TODAY'S DATA still carries the pre-fix duplication; the nightly catch-up overwrites 08-23 with the
venue's archive at 06:10 and it heals itself. Everything from 13:17 UTC onward is clean.

## SHARED-TREE RULES (08-22 evening - three sessions in one tree now)

- A THIRD session works in this tree (commits "The DOM becomes a real book", "Resting limit
  orders...", the dbook/booklines work). Neither chrome nor liquidations lane wrote those. Any
  `git status` can show three people's hunks.
- THE PASSENGER SCAN ENDS THE COMMAND. Scan app.js (or any shared file) for foreign hunks,
  read the result, THEN stage in a separate command. A `&&` chain from scan into `git add`
  is how the sweep happened twice today.
- UNTRACKED IMPORTS: before committing anything that imports, `git status --porcelain |
  grep '^??'` and check whether the commit depends on an untracked file. Both HEAD breaks
  today were untracked NEW FILES a committed import needed - invisible to every tree gate.
- PRE-COMMIT BOOT-CHECK OF THE INDEX: `git archive $(git write-tree) | tar -x -C tmp && node
  tools/boot-check.mjs` there. Seconds. It answers "would main boot if I stopped here" -
  the only check that looks at what you are about to ship rather than at the tree.
- MID-WRITE SNAPSHOTS: a gate failure in the OTHER session's file may be a python rewrite
  caught between read and write. Re-check before reporting (settings.js:992 was this).
- CRLF + autocrlf makes `git apply --cached` slicing unreliable here. To slice a shared file:
  copy the working file aside, `git show HEAD:file > file`, re-apply ONLY your replacements
  with a script, `git add`, copy the working file back.
- Whoever commits first names the passenger hunk in the message; the other verifies HEAD.

## 08-22 evening ships (all live on prod)

- Rail at the reference's proportions: 30px inset squares, gapped side strip with its own
  label, two-part slots everywhere, plugin column gone (its entries are toolbar chips via the
  same favourites), search door, reference-geometry glyphs (gen-icons CUSTOM), no scrolling.
- Cursor set real: Cross/Dot/Arrow/Demonstration/Eraser (Magic removed at his word).
- Reference drawing taxonomy: Ray/Info/Extended/Trend angle/Crossline, 4 channels, 4
  pitchforks, Long+Short positions, Path, Zoom-in tool; shared 8-name dash vocabulary
  (Tools.DASH_PATTERNS) + caps; dashPreview in makePick.
- Selected-drawing bar = the reference's: pencil/bucket/T colour buttons with underline,
  palette grid pop + custom + drawn opacity slider (stays open), width/dash sample menus.
  Shapes carry fill/fillOpacity; labels carry labelColor.
- FPBS ROW SLOTS (his 9 Exo screenshots): fpbs.rowSpec (kind 'json') = ordered records;
  web/lib/fpbs-dialog.js = the window (nav: FPBS Settings / Global Override / one entry per
  slot, drag-reorder, dimmed when off; per-row pages; Insert/Clone/Delete); drawFpbs paints
  per slot (type+source, colours, grade, text options, cluster filter); names in the gutter
  column aligned with CVD/OI values. Old `fpbs.rows` names migrate once.
- Replay proper: from-here at the clicked bar, one transport surface, drawn scrubber, Space.
- Shell: drag = move (lone tab takes its panel), no per-cell strips, per-panel tab storage,
  last tab closes the panel, layout-request handshake.
- Corner: nav cluster bare glyphs in the axis dead zone; UTC stamp gone; time strip is panel
  grey; feedback/build-stamp left of the spacer. Volume pane chromeless. OI bodies >=3px.
- VIEWS IN CELLS + ADD WIDGET DRAWER - LIVE: a cell whose src carries `view` boots a chart
  frame on `?panel=pX&view=flows|liqmap|wallet:0x..&bare=1` (one instance per cell, so the
  liquidations lane's singleton caveat does not apply across cells); the shell gives view
  cells a corner close and keeps their identity across title reports; File menu > Add
  widget... opens the drawer (cards with skeletons, Added marks, categories, search) and
  places beside the focused panel; the layout record is the save.
- ICON SET AUTHORED (gen-icons CUSTOM): every chrome glyph drawn to the reference's geometry.
  Add a name to CUSTOM (path strings / {c:[cx,cy,r]} / {r:[x,y,w,h,rx]} on the 24-grid) and
  re-run; CUSTOM wins over MAP for the same name.
- Passenger record: the cells commit carried the third session's newtab-mgroup/bookview CSS
  in panel.css (self-contained).

## 08-23 16:xx - FRVP: PLAIN DEFAULT, RAILED HANDLES - LIVE ON PROD

His words: users still say it reads AI; "you added lines to it and colors that wasn't"; "we need
just a default color for it. They're like gray and blue"; "have a default profile first for all
users when they add it, NOT to my settings".

- A DEFAULT IS NOT A PREFERENCE. The warm amber/terracotta pair shipped last round was HIS
  Exocharts palette, taken from his own screenshot. Wrong as a product default. It is grey
  (outside the VA) and blue (inside, two shades for up/down) now. Nothing else.
- THE LEVEL LINES ARE OFF BY DEFAULT - showVah / showVal / showPoc all false, so no lines
  across the range and no axis tags either. The busiest row is the longest bar. Each is one
  switch away. If he asks where the POC line went, that is the switch.
- THE LABEL IS MONOCHROME AND ONE TYPE SIZE. Five of ten values used to be tinted; in a panel
  that size that is decoration, and decoration is most of what "looks AI" means.
- BEHINDPRICE DEFAULT FLIPPED TO FALSE. This chart ships clusterMode 'Delta Cluster' (settings.js
  ~251) and cluster boxes are OPAQUE - a profile behind them is not quiet, it is gone, and a new
  user concludes the tool is broken. Behind was only necessary because the old palette muddied
  every bar it crossed; the grey/blue one does not. Bench-compared side by side before flipping.
- HANDLES RIDE THE CHART + A CONNECTOR LINE, from his screenshot of the reference and his own
  description ("like a railroad onto the chart"). `applyFrvpRail` in tools.js pins each handle's
  y to the middle of the candle at that anchor's time, applied at ALL THREE places that turn
  stored points into screen points - hitTest, paintOne, boundsOf - or the grab, the paint and the
  selection toolbar disagree. The connector draws only while hovered or selected.

## 08-23 14:xx - FRVP DESIGN PASS (his "it still reads AI, users say so too") - LIVE ON PROD

Deployed and verified on liquiditycharts.xyz. The whole pass was about how it READS, not what
it computes; the maths was already right.

THE SIX THINGS THAT ACTUALLY CHANGED THE READ, in order of how much they mattered:

1. THE HISTOGRAM DRAWS UNDER THE CANDLES. Both references do; painted on top it muddies the
   bars it is meant to sit behind, and no colour work fixes a layering mistake. Tools.render
   takes a layer ('under' | 'over' | undefined); the profile splits itself - shape below,
   readings above. app.js calls it twice. BUT: on a FOOTPRINT chart the cluster boxes are
   opaque, so behind them the profile is gone - which is what his own chart showed. Hence
   `behindPrice` on the Style tab, default on. If he says "I can't see it", that is the switch.
2. THE AXIS CARRIES VAH / POC / VAL as price tags, in the chart's own tag furniture, queued
   through the same collision placer the marker levels use. `Tools.axisLevels()` reads what
   frvp.js recorded during the UNDER pass - recording it in the over-pass meant the chart read
   the map at the point the under-pass had just cleared it, so tags were a frame stale and
   absent on the first frame. That is why lastLevels is set before either pass gates itself.
3. THE PALETTE IS A HIERARCHY. Tails NEUTRAL (they are context; in the candle colours they put
   a teal-and-red object behind a teal-and-red chart), value area WARM - amber up, terracotta
   down, which is his own Exocharts pair and a hue nothing else on the chart uses. POC is that
   family lifted bright; VAH/VAL neutral and DASHED. Delta alone keeps its hue outside the VA,
   because there the sign IS the reading. Chosen by contact sheet, not by argument -
   tools/frvp-sheet.mjs puts palettes side by side and it is the only way colour can be judged.
4. THE INFO LABEL IS A TABLE. Measured columns, right-aligned numbers in the tabular face, a
   hairline border with a real radius, flips below the profile when there is no room above, and
   has a WIDTH BUDGET (60% of the plot) it meets by dropping the weekday then folding two
   columns into one. Ten fields at every width - the gate checks the count as well as the width.
5. ROW VALUES IN ONE COLUMN past the widest bar, not scattered at each bar's own tip.
6. HOVER: the row under the cursor wears a hairline and prints its own number. Costs nothing
   when the pointer is elsewhere, which is why it is on by default.

ALSO: the profile is built ONCE per frame, not once per pass (3.36ms -> 1.65ms over 1200 bars);
`profileBuilds()` is exported so the gate can hold it. Light grounds work - four of the eleven
that ship are light, and the panel/values now come from the palette's furniture while the POC
and tails have light-ground defaults. The POC ROW is washed toward the POC colour because the
POC price is a row's LOW EDGE, so the line sits on the boundary below the busiest row.

TOOLS BUILT (keep them, they are the reason this went fast):
- `node tools/frvp-lab.mjs out.png [preset] [scale] [sel] [light] [W] [H]` - renders the painter
  over real cached bars in ~1s, both passes, and writes an auto-cropped `-loupe.png` from the
  painter's own diagnostic. A browser loop cannot do detailed design work.
- `node tools/frvp-sheet.mjs out.png` - palette contact sheet.
- `FRVP_ORIGIN=https://liquiditycharts.xyz node tools/shot-frvp.mjs out.png` - drives PROD, not
  just localhost. He does not look at localhost.

verify:frvp now covers: colour legibility over four real grounds, the label's budget at four
plot widths, the axis-tag contract, the pass partition (nothing may paint in both, on either
side of the behindPrice switch), one-build-per-frame, and the hover costing nothing when the
cursor is away. Its canvas stub was missing arcTo - it failed 46 cases the moment the label grew
a corner radius, which is the stub reporting on itself rather than on the thing it guards.

SWEEPS: four more this session (9ef1d44, 1bcb79d, 79d3c3e, and the DOM lane's). Two were named
honestly by the other session - "Commit the two modules the axisLevels call needs" and "Commit
the frvp half that the tools.js import already on HEAD needs" - which is the right instinct: they
saw a HEAD that could not boot and fixed it. DO NOT SLICE SHARED FILES IN PLACE; staging is not
atomic here, and doing it twice cost three other lanes their uncommitted work (restored both
times, byte-checked). Commit whole files and name the passenger.

## 08-23 02:xx - FRVP: THE REFERENCE'S LABEL AND THE REFERENCE'S DIALOG

His two asks, from the two screenshots he sent: the info label should carry the fields his
Exocharts measure tool carries, and the settings should be TradingView's FRVP dialog with
every control actually working. Both done; 41 settings, all live, all gated.

- INFO LABEL = the measure tool's ten fields in its two columns (manual 7393 documents them
  one by one): From / To / Vol / CVD / dOI down the left, H / L / dRng (value + %) /
  LRekt / SRekt down the right. Long liquidations print NEGATIVE - a long being liquidated
  is a forced sell. With no OI or rekt series loaded it prints a dash, never a zero.
  dOI and the rekt rows need `S.oi` / `S.rekt`, which only load when the OI or REKT
  indicator is on - so they read "-" on a bare chart. That is correct, not a bug; do not
  add a fetch for them (the venue budget note above).
- "Show Info, Background" is the reference's row: two checkboxes and a colour, one decision.
- DIALOG = TradingView's, tab for tab. Inputs: Rows Layout / Row Size / Volume / Value Area
  Volume / Extend Right. Style: Volume profile with Values, Width (% of the box), Placement
  and the four volume colours indented under it, then VAH / VAL / POC / Developing POC /
  Developing VA each as checkbox + colour + dash pick, then Histogram Box; the Info label
  and Exocharts groups sit under those. COORDINATES IS IN BAR INDEX, not price - the tool
  ignores its anchors' prices on purpose, so a price field there would edit nothing.
  `Tools.barClock()` / `barIndexOfTime()` / `timeOfBarIndex()` are new, kept from the last
  frame's geometry in render().
- VOLUME SPLITS FOUR WAYS. Up/Down (by the direction of the bar that traded the level -
  TradingView's, and the only one a tool without a footprint can do), Total, Delta, and
  Bid-Ask (by aggressor - ours). The gate proves the two splits are DIFFERENT numbers and
  that each pair sums back to the row, because a split that is secretly the other split
  renamed is the easiest lie to ship here.
- DEVELOPING POC / VA: where the level stood at each bar as the range built. Cached against
  the exact question (`developingSeries(bars, step, vaPct, key)`) or a still frame recomputes
  a thousand value areas.
- Old keys migrate on read (`RENAMED` / `LEGACY_VALUES` in frvp.js): frvpBarType -> volume,
  frvpRows/frvpTicksPerRow -> rowSize, frvpShowStats -> showInfo, frvpVaLine -> showVah+showVal,
  and the sentence-case row layouts. Gated.
- `toolGeom.oiSeries` / `.rekt` are new in app.js - by reference, read-only, index-parallel
  to allBars.

## SWEEP #2, 08-23 02:xx - AND A COMMIT THAT SHIPPED WITHOUT ITS OWN HALF

- `1bcb79d "A narrow PANEL is not a phone"` swept the whole FRVP rebuild above - frvp.js,
  drawing-dialog.js, tools.js, app.js, windows.css, verify-frvp.mjs, shot-frvp.mjs. Second
  sweep of this lane's work in one session (the first was 9ef1d44), fourth in two days.
- WORSE: that commit's OWN app.js hunk is missing from it. My slice had reduced app.js to
  my hunk only; the sweep committed the sliced file, so mobile.css shipped gated on COARSE
  while app.js still showed the mobile bar on width alone. Restored to the working tree here
  and verified - the mobile lane needs to COMMIT web/app.js to finish its own change.
- Also restored after the slice: the clusters lane's POC-rectangle hunk (drawPoc at every
  zoom, no cellH/cw thresholds) and the wallet lane's `.wv-liq` block in windows.css. The
  watchlist lane had already re-added its own hook by then.
- THE LESSON, again and more sharply: DO NOT SLICE A SHARED FILE IN THIS TREE. Staging is not
  atomic here - another session's `git add -A` or `git commit` will take whatever is in the
  index, and a sliced working file is a loaded gun pointed at their uncommitted work. If your
  hunks must be separated, do it in a scratch clone, not in place.

## 08-23 01:xx - FIXED RANGE PROFILE REBUILT (his "not so AI ... same quality as the DOM")

SUPERSEDES the stats-card note below. The tool is now an engine plus a painter in its own
module, the way the ladder is, rather than a case in the drawing switch.

- `web/lib/frvp.js` is the whole instrument: row grid, value area, three bar types, the
  gradients, the statistics. `tools.js` case 'frvp' is nine lines that hand it two anchors.
- THE ROW GRID WAS THE BUG. It was one row per seven pixels of range, so the same data drew a
  different profile at every zoom and a tall range came out as 232 buckets over 45 bars - a
  sawtooth with a value area drawn on it, which is what read as generated. Rows are whole
  multiples of the CHART'S TICK now (the reference's own rule), coarsened only far enough that
  no row is under 4px. Two layouts, both real: Number of rows (default 24, TradingView's) and
  Ticks per row (Exocharts'). `toolGeom.tickSize` / `.priceDecimals` are new in app.js.
- The bordered statistics CARD is gone - a dashboard panel pasted on a chart was the loudest
  thing about it. Same numbers, in the chart's own legend grammar: dim label, bright value,
  pairs on a line, wrapping at the range's width, never above the legend's top band, seated on
  the side the profile is drawn from.
- Reference vocabulary, all wired: profile bar type (Volume default / Delta / Bid-Ask), value
  area %, placement, width %, gradient + rotate + TIP, show POC / POC border / full span / raw
  POC, show VA, VA line, statistics, range candle. Outside the VA gets its OWN colour, not the
  same colour dimmed. Each side of a Bid-Ask row ramps over its own length, or the buy half
  reads dark and the sell half bright on every row regardless of what traded.
- IT HAD NO SETTINGS WINDOW AT ALL - eight stored options, zero doors. `openFrvpDialog` in
  drawing-dialog.js (Inputs / Style / Visibility), and `.dd-page .fld-pick` in windows.css,
  because an undressed `.fld-pick` renders as the browser's white chip.
- The histogram body is grabbable now, not just the two boundary lines.
- GATE: `npm run verify:frvp` (in `npm run check`) - every setting has a control and the
  painter reads it, the grid is a whole tick multiple and only ever coarsens, every mode draws.
  Shots: `tools/shot-frvp.mjs` (chart + the dialog), `tools/shot-frvp-modes.mjs` (every face).

## SWEEP + HEAD BREAK, 08-23 01:2x - READ BEFORE BLAMING A GATE

- Commit `9ef1d44 "The tab pill fits the strip that holds it"` is NOT the tab pill. It swept the
  entire FRVP rebuild above - frvp.js, verify-frvp.mjs, both shot drivers, the dialog, the
  tools.js and app.js hunks. The message names none of it. This is the third sweep in two days;
  the scan-then-stage-in-a-separate-command rule exists for exactly this.
- Slicing my hunks out of the shared files dropped three other sessions' UNCOMMITTED work from
  the working tree (the clusters lane's shadeCalc/barWidthMode hunks in app.js, the icon lane's
  prange/drange/dprange glyph names in tools.js, the liquidation lane's `.lv-heatrow` block in
  windows.css). All three were restored byte-exact from a `.slice/` copy and verified with diff.
  If you slice a shared file, KEEP THE COPY until you have diffed the restore.
- HEAD'S `npm run check` IS BROKEN and it is not the FRVP gate. package.json at HEAD calls
  `verify:icons`, and `tools/verify-icons.mjs` needs the icon lane's still-uncommitted
  `web/lib/icons.js` / `tools/gen-icons.mjs`. Verified by archiving HEAD to a temp tree: the
  icons gate throws there, `verify:frvp` passes there. The icon lane owns the fix - land the
  three files together. Nothing was changed to work around it.

## 08-23 00:xx - FRVP STATS CARD (his "as close to Exocharts as possible, with the stats")

- The fixed-range profile carries the reference's statistics card above the range: Vol, Delta
  (+share, tinted), Buy / Sell split, Trades, POC, VA bounds, Bars. Up/Down split rows, VA
  bright, POC brightest. Standing direction from him: the chart and its stats should read like
  EXOCHARTS (that is what he knows); the drawing tools like TradingView.

## HYPERLIQUID API BUDGET (08-22, from the liquidations lane - applies to every lane)

- Hyperliquid's per-IP weight budget (~1200/min) is shared by EVERYTHING on the box: liqmap
  sweep, wallet lookups, feed, the third session's DOM/book. Lookups are capped at 40/min and
  429s are not retried. Any NEW polling HL call must fit inside that budget or it silently
  starves the feed (31% refusals before the cap, 0% after).
- New gates from that lane: verify:dashes, verify:flows, verify:hlliq. `npm run check` green
  end to end at 22:3x.

## 08-22 LATER (prod e0ba3c0)

## 21k.23 (2026-09-19) — PRICE DECIMALS: Exo-match auto + user pick (4eb1248, web LIVE)
Owner: "my exocharts doesn't show btcusd decimals it's just 80955, ours has
80955.53? pls fix also should that be added in settings maybe on last price
section a setting for the user."
- **Auto now Exo-matches the majors**: five-figure instruments read whole —
  BTCUSD 80,955 not 80,955.5. Rule in the axis-draw priceDp block (app.js
  ~4710): `if (tickDp <= 1 && lastClose >= 10000) priceDp = 0`. Lower-priced
  symbols keep the venue tick's decimals exactly as the 21k-era tick floor
  built (SOL 103.53, ETH 3,123.45, stocks 2dp) — the 10k threshold keeps his
  old ETH/SOL ask intact while fixing BTC on any venue (Binance tick 0.01
  would otherwise pin 2dp).
- **New setting `mrk.lastPriceDecimals`** (pick Auto/0/1/2/3/4/5/6/8, default
  Auto) in settings-exo.js — field in the mrk group after
  lastPriceAxisLabelBordered, row in the **Last price** section (mrkLast,
  ungated: it rules the axis even with the line off). Explicit number
  overrides the auto rule; `let priceDp` + override before `S.priceDp =` so it
  flows EVERYWHERE (axis labels, last-price tag via mcfg, crosshair, level
  tags, automarker plates — all priceDp readers).
- Stamps: app.js v=20260919h. settings-exo.js imported unversioned (etag) —
  no bump needed. Verified live: probe shot r21q-decimals.png — axis
  81,200/81,150/81,100 whole, last-price tag 81,191, crosshair +81,070,
  OHLC header keeps .0 (untouched, correct), 0 page errors.
- Git: push needs `GIT_SSH_COMMAND` with deploy key this session (first push
  failed bare); stderr-wrapped exit-1 with refmap `3a93d26..4eb1248` in body =

## 21k.24 (2026-09-19) — KIOSK KEYBOARD FIX v1.4.4 (488b54e, shipped + LIVE-VERIFIED)
Owner: "won't let me type in the software - im trying to type in numbers into
the tick size and settings search wont let me?"
- **Root cause is the SHELL, not the web.** Playwright probe (tools/
  _probe21r-typing.mjs) proved the page types fine (tick 25->30 guard-clamp,
  search takes "auto mark", 0 errors). The killer: AppHost.Adopt() makes
  Chromium a CROSS-PROCESS WS_CHILD via SetParent - Windows never gives OS
  keyboard focus to such a child, so clicks (routed by position) worked while
  every keystroke landed in the form and died. Both reported fields, one pipe.
- **Fix (Setup.cs, two layers):** Adopt() now AttachThreadInput(formThread,
  browserThread) + SetFocus(child) so the chart can HOLD focus; and a
  WndProc override forwards any WM_KEYDOWN/KEYUP/SYS pair that still lands on
  the form into the child via PostMessage (no WM_CHAR - browser translates
  its own, forwarding both would double-type; Alt+F4 exempted so the frame
  still closes). New P/Invokes: AttachThreadInput, GetCurrentThreadId,
  SetFocus. C#5 compiler: NO `out _` discards (build caught it).
- **Live proof on this machine** (tools/_key21r.ps1 + _key21r2.ps1): swapped
  the installed exe to 1.4.4, launched, clicked the tick field, sent REAL
  SendKeys (^a, "40", Enter) while the form held focus -> field shows 40,
  ladder refits to $4 rows, status bar "Tick 40 - $4 - 15m". Screenshots
  _mrk/r21r-launch.png + r21r-typed.png. App left RUNNING the fixed build;
  old exe kept at LiquidityCharts.exe.143.bak.
- Shipped: build.cmd v1.4.4, sha256 2a0b9b77...cf55, 757,248 bytes. scp'd
  Setup.exe + version.txt + versioned name to /site/dl/, index.html 3 links
  bumped, curl-verified (version.txt 1.4.4, exe bytes match). Committed
  488b54e - NOTE first push attempt inside a 300s-timeout command got
  swallowed; "ahead 1" after fetch -> re-push, read the refmap.
- If the owner reports more dead keys: the forwarding is unconditional once
  adopted, so suspect the browser's own DOM focus (nothing focused) rather

## 21k.25 (2026-09-19) — WATERMARK IN THE RIGHT-CLICK SHOW MENU (2906f84, web LIVE)
Owner: "add so when i right click on chart and click show that inside there it
says watermark so i can remove the watermark BTCUSD bYBIT easier thanks."
- One-line feature: `{ label: 'Watermark', path: 'chart.showWatermark' }` at
  the TOP of SHOW_MENU in menu.js (before 'Show main chart') - the menu's
  generic path-toggle flips, saves, applies. The setting already existed
  (settings.js:410, default true, shipped-on migration 21k-era) but lived
  only in the settings dialog; the owner wanted it where his hand is.
- **Probe gotchas:** (1) the page shows a BOOT OVERLAY (div#bootSym.boot-sym)
  for the first few seconds - right-clicks during it land on the overlay, not
  CANVAS#chart, and no menu opens; wait for #chart + ~5s. (2) settings
  storage key is orderflow.settings.**v7**, not v1. (3) persistence needs a
  SAME-CONTEXT reload (fresh launch = clean storage, proves nothing).
- Verified end-to-end: right-click 900,430 -> Show -> Watermark first row;
  flag true->false; **survives reload (still false)**; ghost gone in
  _mrk/r21s-after.png + r21s-reload.png; 0 page errors. Web-only change (no
  stamp bump - menu.js imported unversioned, etag) -> kiosk picks it up on
  next app start; no reinstall.



## ===== SESSION WRAP 2026-09-19 (21k.23-25) — READ THIS FIRST NEXT TIME =====

Owner left for the day; new chat will start with "work on liquiditycharts". State:

- **Everything in this wrap is COMMITTED, PUSHED (GitHub main @ 9943fac) and LIVE**
  (site liquiditycharts.xyz + app.liquiditycharts.xyz; installed app on the owner's
  PC is already v1.4.4 with the typing fix, running).
- Shipped today, newest last:
  1. **21k.23** price decimals — five-figure symbols read whole (BTC 80,955), user pick
     in Settings → Last price ("Price label decimals", Auto/0-8).
  2. **21k.24 v1.4.4** — kiosk typing fix (tick size + settings search dead = WS_CHILD
     focus loss; AttachThreadInput + SetFocus + WndProc key forwarding). Site serves
     LiquidityCharts-Setup-1.4.4.exe; version.txt bumped → other installs self-update
     via the chip.
  3. **21k.25** — right-click → Show → **Watermark** (first row) toggles the
     BTCUSD/Bybit ghost; persists.
- Wait — one detail if continuing any of these: stamps currently app.js?v=20260919h;
  menu.js and settings-exo.js are imported UNVERSIONED (etag) — no stamp needed for
  lib-only edits; bump chart.html only when app.js/chart.html change.

### Owner's open items (his words/asks, do NOT start unprompted except where noted)
1. **Code-signing cert** — owner must buy (Azure Trusted Signing ~$9.99/mo advised).
   Then: uncomment signtool line in build.cmd (sign BEFORE sha256), rebuild, upload.
2. **Exocharts 1:1 chart pass** — blocked on owner saving an Exo screenshot to disk
   and giving the path (chat paste needs a vision model his Z.ai Lite plan lacks).
3. **"Sexier" landing page pass** — after he explicitly blesses the current
   competitor-style structure. Do not redesign unbidden.
4. **Candle colour call** — teal (current) vs kit `#00C752`/`#FF6C52`. ASK, don't pick.
5. **Indicator-settings row/field pass** (21k.14 carry-over) — tighten the settings
   rows; owner hinted, never green-lit details.
6. **PIN** — currently OFF (`REQUIRE_PIN = false`, AuthGate intact). Re-enable only
   when he asks.
7. **MS Defender/SmartScreen false positive** — owner deferred the filesubmission;
   remind once when he's back, then drop.
8. Icon-cache note: if his taskbar/desktop icon ever looks stale after an update:
   unpin/re-pin or restart Explorer.

### New-session pickup protocol
- Say "work on liquiditycharts" → read repo `AGENTS.md` (design law + session
  protocol) → tail of this file (three 21k.23/24/25 entries above + this wrap) →
  workspace MEMORY.md top entry (2026-09-19). Then ask what's first from the list.
- Repo noise still present, DO NOT commit blindly: `src/live/aggBook.ts` modified,
  `web/panel.css\r` deleted, stray `tmp-commitmsg.txt`, `deploy/win-setup/_mkico.ps1`,
  `tools/_chipshot.ps1`, `tools/_chk21e.mjs`, old `LiquidityCharts-Setup-1.4.3.exe`.
- Deploy recipe + PS/git gotchas: see the 21k.23/24 entries above and AGENTS.md.


  than the pipe.


  success (read the refmap, as ever).



- ICON SET = ICONOIR (MIT, npm devDependency `iconoir`, 24-grid stroke 1.5px). gen-icons MAP2
  maps our names to iconoir file names and WINS over CUSTOM and MAP; CUSTOM keeps the
  charting-only glyphs (fib, channels, forks, rays, brush, highlighter, keyboard, measure,
  the rail faces). To add an icon: MAP2 first, CUSTOM only if the set has nothing true.
  His verdicts so far: tabler "ugly", authored "not gonna cut it", Iconoir shipped on his
  "download some pack" - watch for his reaction.
- The position tool and the FRVP wear the reference's form (outlined profit/risk zones with
  centred Target/Stop/Risk-Reward labels; Up/Down split rows, VA bright, POC brightest).
- ONE GREY FRAME: toolbar + price-axis column + time strip + rail + tabs + status bar are all
  --panel; only the plot is --bg. The corner cluster stands on the strip grey so time labels
  never print through it.

## 08-22 CLOSE-OUT (prod 98780d8, certified: chart-ready in 2s, 2184 bars, zero errors)

- LESSON: `:root[data-appearance="tv"] .rail button { margin: 0 4px }` in a later sheet TIES a
  `.rail .slot button.tool` selector and wins; any inset/slot rule that must hold under the
  appearance themes needs `:root` in front. audit:layout's child-escapes-parent check caught
  the 12px strip overflow this caused.
- audit:layout "Flows: could not open" = its own stale locator (the third session renamed the
  new-tab row to "Liquidations"); every view fits at every width otherwise.
- Probe note: waiting on `iframe.contentDocument` for chart-ready is flaky against prod;
  use `page.frames()` and evaluate in the chart frame (the 60s "not ready" was the probe).
- `npm run check` red at close only on the third session's in-flight `wv-single` class.

## PROBE DISCIPLINE (08-22, both lanes agreed)

- Wait on `body.chart-ready` - the app's own canvas-reveal gate - NEVER on the boot skeleton
  (it stays in the DOM forever and keeps a measured size; parent hides it with `visibility`).
- Attach pageerror + console-error listeners on EVERY page a probe drives, and fail on them.
  A silent screenshot sails past thrown handlers (that is exactly how the keyboard-layer
  outage stayed invisible).
- Tabs PERSIST: a probe that inherits a prior pass's context can reload onto a view page
  (map/feed) that has no chart toolbar and misread every control as missing. Fresh context
  per pass, or click the first chart tab before asserting.
- After forcing open an overflow/phone menu to reach a folded control, press Escape before
  the next assertion - the menu you opened covers the next target.
- audit:layout since b849c5d does all of the above itself and reports deliberately folded
  controls as "n/a", not FAIL.

## 08-22 afternoon: ANCHORED VWAP dialog (his direct ask, shipped + live)

- Double-click the aVWAP (anywhere ALONG THE CURVE now - hit-test samples the memoized series;
  before, only the anchor's flat y answered) -> "Anchored VWAP" window, the reference's three
  tabs: Inputs (Source pick: Open/High/Low/Close/(H+L)/2/(H+L+C)/3/(O+H+L+C)/4/(H+L+C+C)/4),
  Style (VWAP colour+width, Lower/Upper sigma bands #1-#3 each with checkbox + REAL colour
  picker, Background #1 fill, Price label), Visibility (Ticks/Sec/Min/Hr/Day/Wk/Mo/Ranges with
  ranges).
- Engine: avwapSeries(source-aware, running stdev, memoized - paint+hitTest share); bands drawn
  +/- n*sd; Tools.patch(id, changes, {silent}) = preview without undo-mark/persist (colour drags).
- VISIBILITY IS ON EVERY DRAWING: shared page in the generic dialog (Style/Text/Coordinates/
  Visibility), gate in paintOne + hitTest (drawingVisible); d.vis absent = everywhere (old
  drawings unaffected). Buckets: Time tf -> sec/min/hr/day/wk/mo (span month/session mapped),
  Tick+TickImbalance -> Ticks, every other non-time bar -> Ranges.
- aVWAP label clamps inside the plot (was sliding under the price axis at the live edge).

## 08-22 morning batch (all deployed, prod verified)

- CRITICAL FIX: the shapes pack's keyless TOOLS specs crashed onKey's `t.key.toLowerCase()`
  find on EVERY bare letter - the whole keyboard-shortcut layer was dead since the pack landed.
  Guarded (`t.key && ...`), regression case in verify-tools ("an unbound letter is declined,
  not thrown"). Lesson: a spec-list consumer dies on the first optional field it dereferences.
- Shortcut card is now the truth: P opens Templates (was unbound), dead linreg/dynprofile rows
  dropped, TV chords added as real rows (Alt+T trend, Alt+F fib, A arrow, Alt+B highlighter,
  M/B relabelled) - labels say "(alternate)", never the competitor's name.
- Pane gutters: intermediate readings at nice steps (1/2/2.5/5 ladder) between hi/lo for
  CVD-line, OI, big-trades Range and Cumulative - gutterRungs() in panes.js; >=10px clear of
  the extreme prints, panes under 72px stay hi/lo-only.
- surface-smoke follows the newtab redesign (.newtab-mrow; exits via first chart tab because
  view pages hide the toolbar) - 13/13 green again.
- Swept 1280/1024/light-theme by eye: whole-word toolbar cuts, tabs-top healthy, theme panel
  clean. audit:settings 0 dead fields. Replay bar verified non-native (makePick).

# Previous - where things stood, 2026-08-21 (night)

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

# 21z.26 - automarker dashes stop short of the newest candle (owner: they are "covering the last candle")
- OWNER: the automarkers sit "a bit too far to the left... make the dashed lines shorter so
  its not right in or covering the last candle". A marker dash ran tip -> plotRight, so at
  live it CROSSED the newest candle and trailed past it into the axis margin (r21z21-full.png:
  the pdVAL dots ran over the candle to the axis chip).
- FIX (web/lib/markers.js, one block after `s.x1 = plotRight`): the right end pulls back to
  `geom.lastX - 12` WHENEVER the candle would actually be crossed (`stop >= s.x0`). The guard
  keeps the 20x states honest: future pan (tip rides the candle, stop < tip) keeps its stretch
  to the axis; history peel releases within a gutter's width (stop > plotRight) so the dash
  still docks flat at the frame; both joins continuous - at overshoot zero the end sits at
  lastX-12, exactly where live leaves it. PLATES untouched: they ride the tip (the line's LEFT
  end, 21z.3), which never moved.
- HARNESS SPEC CHANGE: _chk20x's live expectation was the OLD contract (dash reaches the
  frame) - updated to `|max1 - (W-12)| <= 2`; future/history/deep assertions unchanged and
  still green. CHK20X PASS + verify:markers/-mrktags/-dashes/-mrkseries all green.
- VERIFIED on prod: tools/_shot21z26-gap.mjs (kept) hooks the canvas prototype (setLineDash/
  moveTo/lineTo) and dumps long horizontal dashed runs by pattern + full-pane screenshot.
  AFTER (r21z26-gap-after.png): dVAH/dPOC lines stop at the candle's left edge (~12px gap);
  plates still at the column (0.55 * plot); grid lines [1,2] legitimately still full-width.
  GOTCHA: the run dump aggregates across frames - the chart auto-fits after boot, so early
  frames carry stale geometry (x1 from the pre-fit pan); judge the SCREENSHOT, or clear
  window.__runs before sampling one frame.
- STAMPS: __REL + app.js?v -> 20260926k (chart.html); app.js imports alert-dialog.js?v=
  20260926k. markers.js has no stamp of its own - it loads through app.js opt() =
  `?v=${__REL}`, so the __REL bump re-fetches it. md5 local==served==VPS for markers.js +
  app.js; served chart.html says 20260926k. Deploy f4619bd browser-only, no restart, public

# 21z.27 - REVERT of 21z.26 + the plates dock at the RIGHT end (owner: the short dashes read
glitched - "i just meant move them more to the right cause its blocking the last candle")
- 21z.26 misread him: he never wanted shorter dashes, he wanted the PLATES (name+price
  labels) moved off the chart's middle. REVERTED the dash cap - `s.x1 = plotRight` is
  unconditional again and _chk20x is back on its original contract (live dash reaches the
  frame; future/history/deep untouched; CHK20X PASS).
- THE ACTUAL FIX (web/lib/markers.js): the tip-side plate's anchor is now the line's RIGHT
  END, a 12px stand-off short of the axis - labelBox call passes `tipX: x1In - 12` (was
  `Math.min(x0In, x1In)`, the dash's left tip out at the 55% column), and claimed() rightRef
  uses the same `x1In - 12` so the reserved strip matches the plate. Verified on prod
  (r21z26-gap-right-docked.png): dOpen/dVAH/dPOC plates stack at the right edge next to their
  axis price chips, dashes full width, nothing on the last candle, 0 page errors.
- WHY THE RIGHT END IS SAFE (the 21z.3 detach story): 21z.3 moved the plate to the dash's
  left tip because anchoring to the candle detached on scroll. The right end cannot detach at
  all - x1 is plotRight in every pan state, so plate and line share a constant.
- HARNESS NOTE: _diag21z3's closing print ("expected plate right edge = lastX") is stale
  21z.3-era text, diagnostic only, not a gate. Gate set green: CHK20X + verify:markers/
  -mrktags/-mrkseries/-labels.
- STAMPS: __REL + app.js?v -> 20260926l (chart.html); app.js imports alert-dialog.js?v=
  20260926l. markers.js re-fetched via opt()'s ?v=${__REL}. md5 local==served==VPS for
  markers.js; served chart.html says 20260926l. Deploy fc5202f browser-only, no restart,

# 21z.28 - marker lines span the FULL pane + the alert dialog de-cheaped (owner: the dashed
line "isnt going from left to right fully its like half of it"; alerts "feel cheap")
- THE HALF LINE: the 55% column start (20o) was the plate's home; once 21z.27 docked the
  plates at the axis the column start read as a line cut in half - a bare end floating
  mid-chart. The lines now start at the LEFT EDGE (markers.js: the 'same point' default is
  x0 = 0, was columnX; dead COLUMN_AT/columnX removed). Live and future-pan both span the
  pane; the 21i history PEEL is kept (left end slides right 1:1 with the sunk candle, zero
  length at the frame); 'Where each period began' stays a pick away on the Markers page;
  extendLeft per level still forces the edge. NOTE THE ROUND TRIP: full width was tried long
  ago and sent back ("goes through my whole left side") - but that was when plates rode the
  left end; with plates right-docked the objection's subject is gone.
- _chk20x re-specified a THIRD time: live/future = full pane (min0 < 40, max1 >= W-2),
  history = peel (40 < min0 < W-4), deep = retracted. CHK20X PASS; verify:markers/-mrktags/
  -mrkseries/-labels/-dashes green. verify:dialogs fails 1/93 ("hub sheet: THREW
  document.querySelector") - PRE-EXISTING harness flake, identical with the changes stashed.
- ALERTS (the cheap tells, from a fresh _shot21z25-alerts.mjs run): (1) the channel
  checkboxes were NATIVE browser chrome - now drawn in windows.css: appearance:none, 15px,
  hairline var(--c-line) box, radius 3; checked = the ink inversion the primary button wears
  (var(--ink) ground, var(--bg) tick via clip-path); hover/focus-visible states match the
  field role. (2) the printed "Email, webhook and phone push... not built yet." line is the
  Notifications label's tooltip now (row() gained a tip param; the old printed help param was
  already dead). (3) dialog 420x470 -> 420x444. windows.css .al-help/.al-nobuilt rules
  removed with their JS. List + pick menu left alone (measured fine).
- GOTCHA x2: PowerShell git commit -m with INNER DOUBLE QUOTES gets split into pathspecs -
  the commit silently failed and the deploy shipped the previous commit (build 488138a =
  no-op); use -F a message file or quotes-free -m. Set-Content -Encoding utf8 adds a BOM that
  lands in the commit message - amend with -m.
- STAMPS: __REL + app.js?v -> 20260926m (chart.html); windows.css?v -> 20260926m BOTH pages;
  app.js imports alert-dialog.js?v=20260926m. md5 local==served==VPS for markers.js,
  alert-dialog.js, windows.css; served __REL 20260926m. Deploy f1529fa browser-only, no
  restart, public 200. Prod verified: marker dashes x 0..1498 (was 855..1482), dialog

# 21z.29 - the toolbar flattened (owner: top, left and lower panels are "a bit ai looking...
# maybe the details or icons... not simplified clean")
- AUDIT FIRST (tools/_shot21z29-chrome.mjs, kept): top bar / left rail / bottom strip at 2x.
  VERDICT: the rail and the bottom navbtns are already measured reference systems (rail.css
  documents its own geometry; .navbtn is ink-dim transparent) - LEFT ALONE. The tell was the
  TOP BAR's three filled pills: sym-group / tf-group / stepper each carried a var(--panel-2)
  ground (the answer that replaced the older outlines), and three chips floating on the band
  is its own kind of busy.
- FIX (controls.css): the bar groups are TRANSPARENT at rest - text on the band like every
  verb beside them; the pill returns under the pointer (hover -> panel-2) to name the cell.
  The div rules carry the grouping. chart.html: the Tick cap lost its odd x suffix
  ("Tick &times;" read as a close glyph). theme-tv needed nothing (its group rules set
  heights/paddings, not grounds).
- GATE FIX: verify:buttons failed 2/2 since the ?v= stamping (22d) - its regex demanded
  literal href="/controls.css"; now tolerates a query. PASS.
- STAMPS: controls.css?v -> 20260926n BOTH pages; __REL + app.js?v -> 20260926n (chart.html).
  md5 local==served==VPS controls.css. Deploy 618954d browser-only, no restart, public 200.
  After shot r21z29-top-after.png: one flat strip, no pills, 0 page errors.
- NEXT CANDIDATES if he wants more: the mode trio (cluster/candles icons + the "123" glyph -
  documented reference marks), pane headers (gear + name), statusbar density.

  inventory h=444, drawn checkboxes on the shot, 0 page errors.


# 21z.31 - the picked answer: the tip plate steps 18px along its dashed line
- Owner PICKED from concrete options (after 21z.26/27/28 all missed): "a small step right of
  where it was", lines unchanged (mid-chart to axis). markers.js: PLATE_STEP_X = 18 (module
  const); the tip plate's left edge = dash tip + the step, so the plate rides ON its line -
  the dash runs in under it and out the other side; claimed() rightRef matches
  (min(x1In, x0In + 18)). Lines NOT touched (the 21z.30 revert stands).
- RESTORE GOTCHA: the first "revert" checked out 488138a - which is the 21z.27 NOTES commit,
  i.e. AFTER the axis-docking code. Always restore from the commit that PRECEDES the change
  (ea35eb7 here), then grep the anchor lines (tipX:/rightRef =) to prove the era.
- Gates: CHK20X PASS, markers/mrktags/mrkseries/labels green. Stamps 20260926p. Deploy
  cda0123; prod shot r21z29-full-after31.png (plates a step along their lines, 0 errors);
  md5 local==served==VPS.

# 21z.32 - a dragged tab can be dropped back on any tab strip (owner: dragging "only can make
# a half window with it... doesnt go back into its place")
- ROOT CAUSE, two layers: (1) the strip is INSIDE the panel iframe, and during a drag the
  frames give the pointer to the shell (.tabdrag) - so no drop could ever land on a strip; the
  shell only offered cell edges/centres = splits. (2) WORSE: the strip band IS the grid's top
  28px, and edgeAt() won every contest there - the top-edge SPLIT swallowed every near-top
  drop. That is the "only half window" he kept getting.
- FIX (shell.js): the strip band wins FIRST in dragover - a point within the panel-reported
  strip height of a cell's top is a 'strip' zone (whole-panel drags keep the old top split).
  Hint draws the band. Drop: OWN strip -> postMessage tab-return {index, x}; ANOTHER panel's
  strip -> the existing take-tab handoff aimed at that strip (move, or removePane for single).
  The own-strip dropEffect is 'copy' so the source panel's dragend (release only on 'move')
  keeps the tab - no cross-document ordering race; the panel-side handler then only REORDERS.
- FIX (app.js): tabDragOut reports the strip's measured offsetHeight; 'tab-return' splices the
  tab to the slot under the pointer by the onReorder index rules (active follows the moved tab
  when it is running, shifts otherwise). Probe: tools/_shot21z32-tabs.mjs (kept) synthesizes
  the panel dragstart + the shell dragover/drop and reads the strip order - PASS
  (before [A] +added B, drag A to the strip's right end -> [B, A], count kept, 0 errors).
- GOTCHAS: index.html at liquiditycharts.xyz/ is the LANDING - the shell lives at
  app.liquiditycharts.xyz/ (probe URL). Cross-origin iframes: never touch contentDocument
  from the page context - use Playwright's frame handles. STAMPS: __REL + app.js?v ->
  20260926q (chart.html); shell.js?v -> 20260926q (index.html - it WAS stamped, stale at d).
  md5 local==served==VPS shell.js + app.js. Deploys cda0123 (21z.31) + d293ddb + a2b3351
  (21z.32 + the edge-swallow fix), no restarts, public 200.

  public 200.

  200.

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

## Open (updated 20:2x UTC)

0. FLYOUTS: DONE - and per his TV screenshot, PLAIN CLICK on a multi-tool group now opens the
   set (arming = choosing a row); uppercase header + --sel row highlight. Single-tool groups
   still arm directly. Pins persist (orderflow.railToolPins.v1).
0b. TIP SYSTEM: lib/tip.js owns every [title] in BOTH documents (moved to data-tip at hover
   time; 420ms cold/70ms warm). His rule: NEVER native OS hover. Keep setting title= as
   normal - the system takes it over. The rail keeps its own richer card.
0c. LIQ MAP = HD 1:1 FULL VIEW: liqmap-view.js rewritten - newtab-stage view (like Flows),
   HD LiqHeatmapChart canvas ported line-for-line (flat lines, 96%-notional Y fit, price
   line/candles, mark tag, tf row 5m-1d, wheel time-zoom + price stretch + pan + Reset,
   hover card), side wallet board, click-level drill-in kept. /api/hl/candles proxy (25s
   cache). Data-menu door opens a fresh tab standing on the map. Fresh tabs take the view's
   name (Liq Map / Flows) and give it back on Back; the view PERSISTS with the tab (t.view),
   so reload restores the map/feed itself - composes with elias-1c's venues() not-applicable
   chip fix (a symbol-less view tab is not a dead feed).
0d. PERIOD FAMILIES: all 18 verified end-to-end on prod through the real picker (headless).
   "Range 40 broken" was the POC/empty-cluster fresh-state bug (canvas lane fixed, live).
   (Checked: weekly bars already cut MONDAY - alignOffsetMs 4d handles the Thursday epoch.)

## Open (older)

0c. FINE-TICK PRICE FORMAT DEBT: web/lib/tools.js hardcodes .toFixed(1) in ~8 pill/label
   sites (hline pill, measure, position target/stop/entry, fib levels, aVWAP). Right on BTC,
   wrong on sub-0.1-tick symbols ("0.0"). Centralise on one decimals source (drawing-dialog's
   setPriceDecimals already learns it from S.finestTick) in a dedicated pass with render tests.

1. SSE STREAM BROKER - DONE 08-21 late: lib/live-streams.js, acquireStream(url, handler) ->
   release(); refcounted per exact url. Chart DOM column + tape panel + DOM & Tape window all
   go through it. /api/live deliberately NOT brokered (carries reconnect-grace onerror logic).
   Any new EventSource consumer of dom/tape-shaped endpoints should use the broker.
1b. CACHE LESSON (elias-1c 50c0e48): js/css were stale-while-revalidate 1h - HIS BROWSER RAN
   OLD CODE UP TO AN HOUR after every deploy; that was most "still broken" reports tonight.
   Now no-cache + 304s. Before re-debugging a "fix didn't work": check the corner build stamp.
   Headless probes have empty caches and CANNOT reproduce stale-asset bugs by construction.
   Long-term: content-hashed asset names, then caching can return.
2. Email for alerts - needs a mail-service/product decision from Gustav; dialog says "not built".
2a. PROD JOURNAL WOUNDS - CLOSED 08-22 ~12:40 UTC: the nightly catch-up imported Bybit's
   official 08-21 archive; verified all 24 hours ratio 1.000 vs kline (incl. the wounded
   00,02,13-15). Gustav's swap one-liner is MOOT - never run it. Leftover scratch on the box
   (data/journal/bybit/BTCUSD/2026-08-21.csv.new/.bak) can be deleted whenever; harmless.
2b. Delta-vs-Exo: ROOT CAUSED 08-21 late - today's journal bars were inflated 2-4x by
   restart re-seeds (in-memory dedupe dies with the process). Fixed: journalFloorMs seed
   floor + tools/heal-journal.mjs ran on both boxes; archived days always matched Bybit's
   kline exactly. Remaining Exo delta gaps, if any, are display/units (canvas lane).
3. Wallet inspector nice-to-haves: click a position's coin -> switch chart; fills/history tabs
   (hyperdash /address has tabs we could mirror using userFillsByTime - see
   reference_hl_fills_history memory).
4. Gap-under-time-axis screenshot (his old red circle) - never reproduced; needs his state.
5. Hyperdash reference shots live in the scratchpad if styling questions come back.

## 23:0x-00:3x UTC additions (the tool-menu night)

ALL DEPLOYED + probed live. Sectioned flyouts (BRUSHES/ARROWS/SHAPES, FORECASTING/VOLUME-BASED,
MEASURERS); Highlighter (brush variant, 12px 35% round caps) + Arrow (head in screen space);
vline/linreg CUT from TOOLS (paint cases remain for old objects); shapes pack #1: circle,
ellipse, triangle (faint fill + edge-only hits), amarkUp/amarkDown stamps (buy/sell), prange
standing measurer (band + arrow + pill). Line TEXT: Add textâ€¦ on hline/hray/trend/arrow via
drawing-bar > askText; labelPos above/on/below (knockout on 'on'). Rail foot cluster: magnet
weak/strong (right-click fly; strong=always-snap), keep-drawing pencil-lock, EYE (Tools.setHidden
- invisible AND untouchable, one engine flag), trash = counting menu (drawings/indicators/both +
always-remove-locked toggle, REMOVE_LOCKED_KEY). clearAll(opts) spares locked by default. CPL/CPR
seams DRAG-RESIZE (4px splitter, S.colEdges + window.__colEdges diag, arbiter owns ew-resize).
Hover singleton: hover-guard.js claims via window.top - one card ever. FRVP: pixel-led rows
(~7px), 0.15/0.35 alphas, POC row lit. OI: blue/red RESTORED (counter-migration oiPalette2),
candles<->line auto at barW<4, flats fuse full-slot. Liqmap view = hyperdash wall bars. textBlocked
hint = 6s whisper. Single tab closes to the view page.

DONE IN THE SAME NIGHT since that list: date range + date&price measurers; GLOBAL PADLOCK
(Tools.setAllLocked - visible, ungrabbable, new drawings still work); and the HD ARCHIVE
HEATMAP ITSELF - Liq Map gained Wall | Heatmap, rendering /api/liqmap/history as time x price
(offscreen snapshot-x-bucket grid, p95 normalisation, blue->amber ramp, mark path, hover
readout; lv-moderow CSS). Archive deepens daily on its own.

DONE since: arc/curve/double-curve/rotated-rect/polyline (variable-point mode: clicks add,
dblclick/Enter/click-last commits, Escape cancels; sampled hit-tests); heatmap wheel-zoom +
drag-pan + Reset (source-slice blit).

STILL QUEUED (next session): long/short
position split (needs REAL behavioural difference or it is a dead distinction); hide flyout
variants (indicators/positions - needs a master gate at the pane/overlay choke); drawings-sync
layout/global; zoom-in rail tool; TV line dialog tabs (Style/Text/Coordinates/Visibility);
heatmap pan/zoom + band trim option. DOM 1000-level REST merge = elias-1c. Their flows rebuild
WIP trips verify:css (fl-coins/fl-day/fl-fbtn*) until their CSS lands - not ours.

## 22:0x UTC additions

- COIN-CLICK -> CHART: LIVE. Every coin cell in the wallet inspector's four tabs opens its
  Hyperliquid chart (core = coin verbatim, HIP-3 = dex:TICKER, spot pairs stay text). Opener
  walks S.pairs' NESTED venues[] (flat find matches nothing). Over a view tab it claims the
  tab like the picker; over a chart it switches in place. Class = .wt-open (NOT .wt-link,
  which is the header's off-site blue links).
- PROD OUTAGE ~10min (~21:51): c7f865e swept my in-flight app.js hunks while wallet-window's
  export was uncommitted -> HEAD's module graph could not load -> blank page. Fixed by
  committing the pair; ROOT-FIXED by deploy.sh RULE 5: extract git archive HEAD and run
  tools/boot-check.mjs INSIDE it before scp - an inconsistent HEAD aborts the deploy.

## Deploy discipline (NEW 08-21 late)

PUSH BEFORE DEPLOY, not after: deploy.sh ships `git archive HEAD` from the LOCAL tree, so an
unpushed commit puts code on the box that origin has never seen (happened with 1f1fc0c).
FREEZE WHILE HE IS LIVE: when Gustav is actively using the site, ship NOTHING non-critical -
queue commits, one batched deploy in a quiet window; coordinate cross-session before touching
deploy.sh. Every restart is a real "disconnected" for him (grace cannot save a page still
fetching when the service drops). Since 1f1fc0c, HTML stamps the build onto every script/css
URL - the stale-cached-app.js class is dead for good after one ordinary refresh.

BATCH DEPLOYS DURING MARKET HOURS. 246 restarts in one day each cut a hole in today's live
tape. The seed+floor heals any gap up to 1000 trades (Bybit's recent-trade cap), so a quick
restart on inverse BTCUSD is near-free - but heavy linear symbols print 100+/s and ANY restart
can overrun the seed. Holes self-heal when the venue archive lands T+1. Watch /api/live/status
integrity[] (journal vs venue kline, 15-min cadence, warns past 5%).

## 08-22 evening - the DOM / widgets lane (third session)

Shipped and pushed:
- **DOM as a real book**: `web/lib/dom-ladder.js` is the one engine; `dom-panel.js` docks it
  right of the chart with a draggable left edge, `dom-window.js` floats it, `book-view.js`
  gives it a whole cell. Grouping runs to x10000 plus **Auto** (nice-number step so the WHOLE
  loaded book fits the column). Wheel scrolls price, ctrl/shift stretches rows, drag pans,
  double-click recentres, hover prints distance-from-mid and cumulative depth, levels flash on
  add and wash on pull. Settings: `domWin.*` (dock/grouping/rowHeight/width/cumulative/flash).
- **Book reach, the actual answer to "show me the orders at 80k"**: Bybit REST caps at 1000
  levels a side - inverse BTCUSD -3.0/+3.4%, linear BTCUSDT only -0.30/+0.28%. **Hyperliquid
  goes to +/-25%**: 20 levels a side but nSigFigs sets the bucket, so `src/live/hlBook.ts`
  subscribes to four tiers and merges outward (fine tier owns its prices, coarse only extends).
  `src/live/hlTape.ts` gives that venue a tape so the panel has no dead column.
- **Server book fix**: the REST seed is held APART from the socket book now. A seeded level gets
  no deltas, so a bid seeded above the current best ask survived and the ladder printed a
  spread of -9.2 with nothing upstream wrong.
- **Order book on chart** (`dbook.*`, `web/lib/booklines.js`): rebuilt 2026-08-24 as an axis
  depth histogram - a solid bar per resting level, bar LENGTH is the size, asks above and bids
  below, matching the owner's Exocharts reference photos. `dbook.source` picks the live venue
  book or the COMPLETE Coinbase spot ladder (`src/live/coinbaseBook.ts`, 30s poll, every level
  to the bottom of the book - the 50k walls exist only there; sizes converted to USD notional).
- **Widgets**: grouped new-tab menu; Order book + Watchlist as cells and as Add Widget cards
  (`/api/tickers`, keyed venue:market:symbol - Bybit lists BTCUSD on BOTH inverse and spot and
  the unqualified key gave spot's $21k turnover next to ETH's $4.33B).
- **The whole HL account, seven rooms**: positions / balances / open orders / TWAP / fills /
  history / transfers, each also placeable as its own cell (`wallet:<addr>:<room>`). New reads
  `/api/hl/balances|transfers|orderhistory`. Watch the three data traps recorded in that
  commit: USDC is ONE balance reported twice, order history is a status LOG not a list, and a
  transfer's direction is only implied.
- Navigation cluster: real icons, scroll left/right added, reset no longer refetches the day.
  New-tab button is the drawn square-plus.

PASSENGER RECORD: commit 8d91804 ("One grey frame...") carries this lane's Hyperliquid book,
HL tape, index.ts routing and dom-ladder both-sides/size-format work. The staged index was
swept; nothing is lost, the message simply does not mention it.

OPEN in this lane:
- **DESIGN PASS** (his words, 08-22 late): "cleaner design of everything, it looks too AI - I
  would like the design like Hyperdash". Surfaces to take first: the new-tab widget menu, the
  watchlist, the book panel chrome, Add Widget cards. Real DNA is already captured in
  `wallet-view.js` (HD_GREEN/HD_RED/HD_TEXT/HD_MUTED/HD_BORDER/HD_SEG_TRACK) - port that, do
  not invent.
- Binance has no book here: `fapi` depth is 1000 levels / +/-0.18%, and doing it properly means
  the diff-stream + snapshot sequencing the Bybit module already has.
- Copytrade is deliberately NOT built: Hyperdash's own product, not a venue feed.

## Standing

Gustav's rule (in auto-memory too): KEEP GOING - his asks, then this list, then quality gaps.
Bar: expensive/smooth/clean, no AI tells, geometry identical across themes, PORT real DNA.
# polish pass, 2026-09-06 (evening)

Directive: whole app to TradingView-grade polish. Delivered as a token layer,
not a repaint.

## What landed (commit d36266a, live, no stamp bump needed on CSS? - polish.css
is new so both HTML pages changed; hard refresh picks it up)

1. style.css :root: three token groups added -
   - --r-ctl: 8px (touch-layer control corner; mobile.css now spells it via token)
   - --hairline: ink @ 10% (divider standard)
   - --sp-1..5 = 4/8/12/16/24 (spacing grid; law for new work, legacy converges)
2. Radius sweep (tools/_radius_sweep.py): 91 literals in 20 sheets -> token
   rungs --r-sm(4)/--r(7)/--r-ctl(8 mobile only)/--r-surface(12). Deliberately
   NOT tokenized: pills (999px), sheet tops (18-20px), and 1-2px window
   furniture (crisp corner is the point). Re-run the script after adding
   sheets; it is idempotent and prints a mixed-declaration check.
3. web/polish.css (loads LAST, both pages): four laws -
   - motion budget: paint properties transition on --t-tap/--ease for every
     interactive element (union list lives there; component sheets keep their
     own narrower lists, this one wins by order)
   - press: :active scale(.98) dip on pressables (drum rows exempt - their
     transform is positioning)
   - tabular-nums on updating digit fields (.stepper .val .tfq .ps-tf
     .pp-item .wp-item .tp-pospnl)
   - prefers-reduced-motion answers for both.
   New interactive component? Add its class to all three lists in polish.css.

## Verification

- deskshot desktop: intact. phoneshot/_wheelshot: wheel gates green
  (snap 0px, tap-pick, outside-dismiss), 0 page errors.
- drawshot green WITH press transform (anchor drags unaffected).
- LEGEND GATE FAILS - bisected: fails identically with 0fc4937 CSS restored
  to the live box, so pre-existing/data-dependent, NOT this pass. Leave a
  future session to root-cause legshot's avwap-anchor subtest.

## Gotchas for next time

- tools/_radius_sweep.py rewrites files with LF and no BOM - fine for the
  sheets, but do NOT point it at CRLF files you byte-compare.
- bash scripts scp'd from Windows need `tr -d '\r'` before bash (again).
- /root/bak-polish/ backup attempt failed (PowerShell ate the loop); rollback
  = git checkout 0fc4937 -- web/ in /tmp/lc-repo && cp, which was proven to
  work during the bisect.
- Dependabot flag on the repo (1 moderate) surfaced on push - pre-existing,
  unlooked-at.
# wheel 1:1 restyle + third wheel, 2026-09-06 (night)

Owner brought reference screenshots (TradingView mobile). All three phone
wheels now match it 1:1. Commit c6ea419, stamps app.js?v=20260906m.

## Changes
- wheel-picker.js: header/close GONE (spec.title is now the panel's
  aria-label only); spec.label(value) for display text; spec.decorate(el, v)
  for row furniture (coin dot, suffix); tap-on-row uses closest('.wp-item')
  so decorated children hit right; steeper fade (op 1-d*.32 floor .07,
  scale cap .34); cursor element KEPT but invisible (probe measures it).
- mobile.css .wp-*: 280px glass, radius 20, blur 28, dim .22 (was .45),
  view 308px = 7 rows, mask 30/70, item 18px / .on 22px semi with
  font-size transition, wp-coin + wp-sub classes new.
- app.js: tfWord() maps rungs to words ("15 minutes") - drum rows only,
  values stay tokens; symbol wheel decorates rows with coinDot (first
  letter, hue = string hash of base); TICK CHIP IS NOW THE THIRD WHEEL
  (was openListSheet): rungs = tickMults() U current (sorted), label xN,
  sub = absolute price, onSettle = setTickMult + rememberTickMult.

## The bug worth remembering
chrome() refuses to repaint $('tickVal') while it HAS FOCUS (anti-fight with
typing), and a readOnly input keeps focus after the tap that opened the
wheel -> chip froze on the old value through every settle. Fix: blur the
input in the open handler. Any future wheel over a readOnly door needs the
same blur.

## Gates
wheelshot: snap gap 0px, flick 15m->2h applied, tap-pick BTCPERP, outside
dismiss. NEW tools/_tickwheel.mjs: opens centred x80 (truth), flick -> x200,
chip follows. deskshot clean. 0 page errors everywhere. NOTE probe centre()
now prints decorated text ("BBTCUSD" = coin letter + symbol) - cosmetic.

# 21y - ladder-private colours + automarker plates glued to the last candle
(383fbaa + 7a74ede, LIVE, prod-verified)

Owner: "when i change colors in dom to teal black it changes on the vol
indicator as well?" + "the labels like dpoc arent staying when i scroll left
to right they should stay glued to the last candel positions so they dont
move with me".

## Ladder colours are ladder-private now (dom-ladder.js)
- CAUSE: the ladder right-click menu's colour presets called
  api.setColors -> setMarketColors (app.js) -> colors.buy/sell +
  applyPalette -> PALETTE.buy/sell - the SHARED market colours the volume
  pane (panes.js histPane), delta pane and everything else read. The old
  comment said "Nothing here is ladder-private" - it was deliberate; the
  owner has now overruled it.
- FIX: presets write domWin.bidColor/askColor (new settings.js fields,
  defaults #22c55e/#ef4444 = the chart's pair; wells added to the DOM &
  Tape dialog). dom-ladder paints SIDE-coloured surfaces from
  ladderColors(): row bars, held hairlines, traded columns + split bar,
  footer imbalance %, tape prints. Custom hi-steps = lift() toward white;
  unset pair falls back to PALETTE exactly (fresh installs pixel-identical).
  Direction/status accents stay palette: last-price band, combined pill,
  stale + venues-cross warnings.
- app.js one-shot ladderColors21y copies the CURRENT chart pair into the
  two new fields, so an upgrade moves nothing on screen (his teal ladder
  stays teal; the chart keeps whatever it has). setMarketColors kept for
  the api surface, comment updated (nothing calls it now).

## Automarker plates glue to the LAST CANDLE (markers.js)
- CAUSE: 'Left end' plates anchored to the dash's left tip x0 - the COLUMN
  (COLUMN_AT 0.55 of the plot), "a place on the SCREEN", which rides the
  tip on future-pan and peels on history-pan, so plates slid along the
  chart relative to the newest bar.
- FIX: new mrk.labelSide answer 'Last candle' (first option, ships as the
  default). resolvePos maps it to a new side 'tip'; drawMarkers hoists the
  loop-invariant frameX and computes tipX = min(geom.lastX, frameX); the
  plate's RIGHT edge glues to tipX - it pans WITH the newest bar and docks
  at the frame when the candle sinks under the axis (history). claimed()
  anchors the tip plate's reserved strip there too. Lines still span
  column -> axis; per-level 'Left above'/'Right on' overrides unchanged;
  priceSide pick gains the option too (works - same tip plumbing).
- app.js one-shot mrkLabelTip21y: stored 'Left end' (the old shipped
  default) -> 'Last candle'; deliberate Left/Right picks keep their value.
- **21y.1 FIX (7a74ede): the old mrkTagsReset migration (line ~1853)
  unconditionally wrote 'Left end' and runs AFTER the 21y migration on any
  install whose mrkTagsReset flag was absent - fresh installs could never
  boot into the new default (found by the prod probe's store dumps + the
  [SET] localStorage spy). Reset target now = the shipped answer. The
  owner's install was never hit (his flag was planted weeks ago).**
  LESSON: a new "migrate the old default" one-shot must be ordered AFTER
  every older migration that writes the same key - or better, make older
  resets target "the shipped answer" symbolically.

## Gates + prod verification
- node --check x7; verify-markers, verify-mrktags, verify-exo-parity green;
  verify-levels = 3 fails, byte-identical to the HEAD baseline (documented
  stale set: 'a left-hand tag is centred on its dash' asserts the reverted
  21k.5 centring; 'believed rather than doubted'; 'nine levels'). The two
  left-end default assertions were moved to the new shipped answer + two
  new 'Last candle' checks added (glue + past-frame dock).
- tools/_mark21y.mjs (KEPT) drives prod: chart page + book page in ONE
  browser context; right-clicks the ladder, picks 'Teal / red'; pixel-scans
  both. Result: stored domWin.bidColor=#26a69a, ladder canvas 671 teal
  samples, chart canvas 3 noise samples (screenshot: zero teal, vol pane
  still green/red), plates shot AT the last candle. 0 page errors.
- GOTCHA (cost an hour): writing orderflow.settings.v7 behind the app's
  back LOSES - the tab dress (commitView <- tabToState) re-applies the
  tab's snapshot over the tree at boot and the shell's applyPatches can
  re-save stale trees. Probes must change settings through the UI or
  api.set, not localStorage. Second gotcha: the localStorage [SET] stack
  spy (addInitScript wrapping Storage.prototype.setItem) is the fastest
  way to find who writes a store.
- Deployed: app.js ebdd9856 (7a74ede), lib x5 from 383fbaa; md5 local=VPS
  x6; served bytes curl-verified (Cache-Control: no-cache, so no stamps
  needed). Whale sweep re-check (21x's open item): /api/liqmap/coins = 43
  coins, BTC total $2.19M; /api/liqmap?coin=BTC mark 84953, whaleCount 3,
  sane far buckets, updatedAt fresh. Sweep healthy.
- Deliberately NOT committed (still): aggBook.ts BAND 0.03 (21k.14),
  web/panel.css<CR> deletion, untracked tools/_shot*/deploy exes.


## 21z.3 (2026-09-23) - automarker plates on the dash's left tip (8233695, LIVE)
- Owner: labels detach from the dashlines' left ends on scroll-left. The 20x column-home rule and the 21y candle-glue disagreed: the plate rode the candle while the dash stood at the column.
- FIX (web/lib/markers.js ONLY): cfg.tipX passed to labelBox is now the line's own left end (x0In, min over the group); claimed() rightRef = min(x1In, x0In); the module-level tipX (min(lastX, frameX)) is gone. drawLastPrice passes no tipX -> its right-end answer is unchanged.
- Behaviour: live/home-zone = plates at the column (ON the line's left end); candle past the column = plate+tip ride together; history peel = plate rides the retracting tip; full fold = plate docks at the frame.
- GOTCHAS: web/markers.js = stale mirror (the first scp of the round pushed it to prod - caught fast, fixed by re-shipping HEAD's lib); probe hygiene: clear both hook buffers per phase, exclude dash pattern '3+3' (last-price line) and 0-starts (week/month lines from 'Where each period began').
- VERIFY: _tips21z3.mjs on prod 5/5 + 7/7 attached, 0 errors; _diag21z3.mjs harness; verify-markers/-mrktags green; md5 local==VPS==served.
- git: squawk race #2 - 7 commits (e152b0d..3b18e4f), zero file overlap; rebase refused (dirty shared tree) -> temp-index plumbing (read-tree origin/main + update-index + commit-tree -p) -> 8233695 pushed clean.

# 21z.22 - the instrument picker goes iOS-clean (owner: blue selector should be black/white/grey, max 2-3 colors, simplified)
- ROOT: theme-tv.css --accent was #2962ff TV blue (the shipped default appearance is the TV
  preset), so every accent consumer - picker tab underline, settings tabs, checkboxes, focus
  outlines, watchlist/alert tab underlines, the trade ticket primary button, grips - was blue.
- FIX: --accent #2962ff -> #6d6d75 and --accent-hover #1e53e5 -> #7a7a82 (the same neutrals the
  default appearance uses). The chrome is now ink + greys in every appearance; colour on the
  chart is data only (teal/red), marks are identity. Picker tab underline specifically ->
  var(--ink) (windows.css .ip-tab.on), white, not accent.
- CONSIDERED, left alone: venue pill borders (the house chip grammar shared with news/settings
  - de-bordering one surface reintroduces the two-shapes-for-one-job split), gold favourite
  stars (one small semantic, consistent with the watchlist), coin logos (identity = data).
- VERIFIED: tools/_shot21z22-picker.mjs before/after (r21z22-ip-*.png) - blue gone, underline
  white, layout untouched; 0 page errors; public 200. Deploy f-stamp app.js?v=20260926g /
  __REL 20260926g.

# 21z.23 - the settings dialog goes iOS-clean (owner: simplify the settings menu/buttons/pills/details, same brief as the picker)
- ROOT: 21z.22 neutralized --accent but left theme-tv's OTHER two colour tokens TV blue:
  --focus #2962ff (every focus ring in the appearance, the settings search focus, news hit
  highlight, replay scrub ring, period/hex field focus) and --primary #2962ff/#1e53e5/#fff
  (the OK button via the tv .btn.primary accent-fill override, cp-apply, pp-apply, the trade
  ticket confirm). In the dialog this read as: a blue search ring, active-tab text+line in mid
  grey (read as disabled), a DEAD accent border-left on the nav pill (painted onto a zero-width
  border), a 2px accent edge on the data-source box, the Changed filter chip wearing the TAB's
  top-only rounding (read as a seventh tab), and an OK button filled mid grey with white text.
- FIX (theme-tv.css): --focus and the --primary family DELETED from the token block - the base
  sheet already answers both in the product's neutral grammar (#9aa0a6 ring; primary = the ink
  inversion #e8e8ec/#ffffff over #101013). tv .btn.primary accent-fill override deleted.
  .set-tab.on accent restatement deleted (base carries it). .set-navitem.on lost the dead accent
  border-left. .set-tab.set-filter gets a 999px capsule. windows.css: .set-source lost its 2px
  accent edge; .set-tab.on border-bottom accent -> ink. EFFECT beyond settings (intended): one
  grey focus ring and one primary grammar everywhere in the tv appearance.
- CAUGHT in verify: the tab underline painted TWICE - my tv ink box-shadow sat over the base
  border still in accent (a grey hairline under a white line). Fixed in base (.set-tab.on -> ink)
  and the tv restatement deleted rather than layered again.
- VERIFIED: tools/_shot21z23-settings.mjs (kept; args tag [base]; LOCALCSS=1 fulfils css from the
  working copy over the LIVE app so a pass is judged before deploy). GOTCHAS: a glob css route in
  Playwright matches the query string too (windows.css?v=...) - use a pathname predicate; a JS
  comment containing glob chars terminates the comment. Inventory before/after: .set-search focus
  #2962ff -> #9aa0a6; .btn.primary #6d6d75 fill/white text -> #e8e8ec fill/#101013 text;
  .set-tab.on grey -> ink text+line single-paint; .set-filter radius 4/4/0/0 -> 999px; 0 page
  errors; deploy ea4230a browser-only; public 200.
- STAMPS: chart.html windows.css?v=20260925b -> 20260926h; theme-tv.css was UNVERSIONED on BOTH
  pages -> ?v=20260926h (index.html windows.css too); __REL + app.js?v= 20260926g -> 20260926h.
- GOTCHA re-hit: bash.exe resolves to the WSL stub on this box - Start-Process needs the explicit
  Git bash path ('C:\Program Files\Git\bin\bash.exe') for _deploy21z6.sh.

# 21z.24 - the two bottom strips (owner: the bottom panel/strip on the software and the website feels cheap)
- SURFACES: the software IS app.liquiditycharts.xyz (Setup.cs embeds it) - its bottom strip is the
  shell statusbar (web/index.html footer.statusbar). The website bottom is deploy/site/index.html
  footer. Diagnosed with tools/_shot21z24-bottoms.mjs (kept): computed inventory + alignment
  measurement + shots.
- STATUSBAR TELLS: all content died at x~906 of 1680 (spacer sat AFTER feedback+build, so the
  right 733px was empty ground - a bar whose right end is simply empty is the cheapest tell a
  chrome has); Send feedback + the raw build id sat mid-bar among the readouts; .sb.dim was
  #39424e, an off-palette blue-slate (and at that darkness a feed message printed into sbSource
  was effectively invisible).
- FIX: index.html - spacer moved BEFORE the feedback/build cluster so the bar answers left
  (facts+controls) and right (meta verbs anchored at the corner); style.css - .sb.dim #39424e ->
  var(--ink-faint) with the why-comment. Readouts/toggles/clock untouched (their grammar is
  already the house one: quiet text, hover lift, underline-on for toggles).
- SITE FOOTER TELLS: three left-stacked lines (logo, nav, legal) under a rule the last FAQ row
  had already drawn - double hairline + a column dying two-thirds across. FIX: footer recomposed
  as .frow (brand left, links right, flex-wrap) + .flegal below in faint ink; #faq
  details:last-of-type border-bottom:0 kills the double rule; mobile stacks the row. manual.html
  footer left alone (one legal line, already composed).
- VERIFIED: prod after-shots r21z24-{sb,site}-after.png - feedback+build anchored right (x~1618
  of 1680), footer 169->145px brand-left/links-right single-rule; 0 page errors; app 200;
  site frow live. Deploy 8110636 browser-only + scp deploy/site/index.html ->
  /opt/liquiditycharts/site/ (site ships OUTSIDE deploy.sh - nginx root confirmed there).
- STAMPS: style.css changed -> chart.html style.css?v=20260919q -> 20260926i + __REL/app.js
  20260926h -> 20260926i; index.html style.css was UNVERSIONED -> ?v=20260926i (shell page had
  the stale-CSS hole). windows/theme-tv stay 20260926h.

# 21z.25 - the alerts de-bulked (owner: alerts feel cheap/bulky/AI-made, their menus poop)
- AUDIT: tools/_shot21z25-alerts.mjs (kept) drives the live UI through every surface - list
  (empty/rows/hover), create dialog, pick menu open, edit dialog - and prints a computed
  inventory. Seeding GOTCHAS: the store key is orderflow.alerts.<VENUE>:<SYMBOL> (app.js
  loadFor) - do NOT guess it from #symBtn text; seed through the app's own module instance
  instead (fetch /app.js, regex its alerts.js?v= version, import THAT URL = same instance,
  A.add x2 then flip items()[1].firedAt/armed). LOCALCSS now routes /lib/ + /app.js from the
  working copy too (by PATH so versioned URLs resolve) - MUST set the right MIME per extension:
  JS served as text/css is refused and chart-ready never fires.
- VERDICT: the LIST is fine (quiet rows, fired chip, corner verbs). The DIALOG was the bulk:
  440x585 with a printed grey help line under nearly every row (condition note + dist, expiry
  fate, per-channel captions), TWO fields for one sentence (Alert name + self-writing Message),
  native accent-tinted checkboxes (the one OS surface in a dialog that is otherwise all ours).
- FIX (alert-dialog.js): condition note + expiry fate + channel captions -> title tooltips;
  dist folded into the condition cell; Alert name row DELETED (draft.name preserved for old
  records; the list shows note first); channel boxes take input.fld-input; window 440x585 ->
  420x470. windows.css: .al-root 14/16+9 -> 12/14+7, .al-sep 5 -> 4, accent-color rule gone.
- PICK MENU measured fine (31px rows, shared ctxmenu) - left alone; the poop was the prose.
- VERIFIED: before/after shots r21z25-*.png (dialog 585 -> 470, prose gone, product ticks);
  node --check alert-dialog + app.js; 0 page errors; deploy ea35eb7 browser-only; served
  alert-dialog.js?v=20260926j carries the change; public 200.
- STAMPS: app.js imports alert-dialog.js?v=20260926j (was 20260905a); app.js?v + __REL ->
  20260926j; windows.css?v -> 20260926j (both pages).

# 21z.30 - REVERT of the automarker experiments (owner: plates too far right at the axis, full-pane lines read as just a horizontal dashed line - doing it wrong every single time)
- markers.js + _chk20x restored WHOLESALE from 488138a (the pre-21z.26 state): plates ride the dash tip at the column, dashes column -> axis, future tip-ride + history peel as designed. CHK20X PASS, markers/mrktags/mrkseries green. Toolbar flatten (21z.29) + alert dialog work (21z.28) STAY.
- STAMPS: __REL + app.js?v -> 20260926o. Deploy 603847b, no restart, public 200.
- OPEN: where the plates should finally sit - asked with options (no move / small step right / at a shortened lines end by the candle). DO NOT iterate blind again - get the spot pinned first.

# 21z.33 + 21z.34 - toolbar grounds restored + icons at reference weight; alert MARKER mode rebuilt (owner: "alerts still looks bulky and feel shitty should be able to change so alerts are only a arrow on the right side liek an automarker label type without horizontal line yk in settings some build it pls")
- 21z.33 (deploy 50fa782, stamps 20260926r): controls.css grounds RESTORED (panel-2 rest / panel-3 hover on sym-group / tf-group / stepper - the owner LIKED the grey boxes; 21z.29's flatten had eaten them too). The "cheap icon set" was glyph WEIGHT: toolbar icon default 18 -> 15 (matches the reference's air); tabs.js squarePlus -> bare plus @13. Tick-x removal stays. VERIFIED: after-shots r21z33-after-{tabs,left,mid}.png (pills back, plus bare, icons lighter) + md5 local==served==VPS on controls.css + app.js.
- 21z.34: the 'Marker only' alert style rebuilt to the owner's sentence. WAS: triangle at the axis, price chip only on HOVER (read as bulky + label-less). NOW: the arrow stays at the right edge and the price plate is ALWAYS on when labels are on, drawn in the automarker-label grammar (outlined 1px plate, alert-colour border + bell + ink over the ground fill) sitting 14px clear of the arrow; NO horizontal line - the line returns only for the hovered alert (unchanged owner spec). Line mode keeps its solid last-price-tag chip. settings.js alerts.mode description rewritten to match.
- GOTCHA (verify:fields): "4 field(s) outside the role" FAILS ON CLEAN HEAD TOO - pre-existing, not from 34; park it beside verify:css / verify:dialogs-flake in the known-fail list.
- STAMPS: alerts.js?v 20260907m -> s (static import in app.js); __REL + app.js?v -> 20260926s in chart.html (index.html never loads app.js - only controls.css, unchanged this round). settings.js is UNSTAMPED (no-cache) - no bump.
- PROBE: tools/_shot21z34-marker.mjs - seeds two alerts via the app's own alerts module, then writes alerts.mode='Marker only' STRAIGHT into localStorage orderflow.settings.v7 and reloads: loadSettings() is NOT a singleton, a module-import setV never reaches the running app. Clips the right edge full height so both arrows land in frame.

# 21z.35 - sport never speaks (owner: "it said ronaldo football news yesterday and i had it on high settings")
- "it SAID" = the squawk voice. The speak gate is squawk.ts handle(): cats filter -> lane -> IMPACT FLOOR `impactOf(item.title)` (high/mid/low by keyword) -> noVoice -> speakable. The owner's minImpact=high asks for HIGH-only, and impactOf knew WORDS only - sport wears the desk's words: wires prefix celebrity sport BREAKING/URGENT, a cup tie is "halted", a transfer saga a "takeover", match reports "strike"/"miss". The IMPACT TIERS comment (sources.ts ~706) ALWAYS said sport is LOW "never spoken, whatever lane; the ticker can carry it" - the code just never knew what sport was.
- FIX: SPORT domain regex in sources.ts (const SPORT, ~line 734) + `if (SPORT.test(title)) return 'low';` in impactOf BEFORE the tier words. Domain words: football/soccer/leagues/cups/positions/cards/official terms + nba/nfl/nhl/mlb/fifa/uefa/tennis/golf/boxing/olympics + ronaldo|messi|mbappe|neymar|haaland. Market spellings deliberately kept: NO bare "striker" (labour word first), "penalty" alone is a tariff word (only penalty kick/shootout/spot are sport), so "PORT STRIKE ON WEST COAST" stays HIGH and "TARIFF PENALTY RATES" stays high.
- GATES: verify:news +7 fixtures (Ronaldo/champions-league/nba/penalty-kick -> low; port strike/tariff penalty -> high) = 32 fixtures all consistent; verify:odds/same/x + verify:server graph green. NOTE: odds.ts (prediction markets) already drops sport via the tagger - it was never the leak; the single speak gate is squawk.ts.
- KNOWN-FAIL +1: `npm run typecheck` fails at HEAD (src/server/index.ts x3: instrumentTicks null / venueId / arity) - PRE-EXISTING, verified on stashed-clean HEAD, runs fine under tsx (no typecheck at runtime). Park beside verify:fields.
- DEPLOY d2e8858 RESTARTED the box (server-graph change; tsx on the box, new PID 13:56 Oct 1, public 200). impactOf runs at SPEAK time on the live title, so no backlog re-scoring needed. Server-side only - no web stamps.

# 21z.35b - the news lands in seconds (owner: "delayed on some news by 30 sec to a min sometimes, i need instant no delay pls think outside the box hwo to get instant")
- ROOT CAUSE = the registry's cadence, not the fan-out (browsers get rows pushed the moment the server has them). The Telegram squawk lanes polled every 30s (avg 15s late, worst 30s - exactly the complaint) and the news majors every 45-180s. Conditional GETs (ETag/If-Modified-Since per source) already made re-asks cheap; the intervals were just conservative.
- INTERVALS (48 tightened via one-shot tools/_reinterval35.mjs, deleted after): all 8 active tg lanes 30->10s (watcherguru walterbloomberg financialjuice osint mideastspectator alibk3 alfaqaar iraninarabic; kobeissi/wublockchain when enabled 30/45); news majors 45-180 -> 30 (bloomberg bloomberg-econ cnbc reuters ap), wsj/axios/prnewswire/forexlive/benzinga/coindesk/theblock/zerohedge -> 30-45, mid press -> 45-120; slow features (hpcwire/servethehome/morethanmoore/semianalysis/citrini 300-600), odds (300), econcal (600), exchange (60) unchanged. X `every` untouched - the session chain is budget-paced by X's 50-reads/15min, not by this field.
- THE BURST (the outside-the-box bit): poller.ts State.lastNew set when add() returns fresh rows; the finally drops a source that produced a row to BURST_MS=8s for BURST_WINDOW_MS=4min, then relaxes by itself. First headline still waits for the registry tick; every follow-up lands in seconds. kind 'x' excluded (quota chain). RSS_CONCURRENCY 4 -> 8 so the tighter cadence never queues behind slow feeds.
- GATE: verify:news floor rule gains the tg exemption - `every < 30` still bad except edgar/polygon/tg, and tg has its own 10s floor. Registry edit was codemod-driven (per-id regex with quote-anchored ids so 'bloomberg' != 'bloomberg-econ').
- CEILING on the whole design: the first headline of a break waits one registry tick (10s tg / 30s majors). TRUE push for RSS basically doesn't exist (WebSub/RSSCloud are dead); the real instant wire is X-with-a-session (2.5s chain) - still blocked on the owner's x.com cookies (auth_token + ct0), which would also turn First Squawk ON (it's `off` without one).
- TYPECHECK census while here: 10 pre-existing errors at HEAD across src/liqmap/worker.ts (5), src/news/squawk.ts (1), src/server/index.ts (4) - none in poller/sources; earlier "3 errors" note was a tail artifact.
- DEPLOY 5788ca5 RESTARTED the box (tsx new PID 14:05 Oct 1, public 200); verified on the box: 8x `every: 10` + BURST_MS in the deployed tree.

# 21z.35c - iOS comes back live + the OI pane says who is entering (owner: iPhone "oi and cvd doesnt update live... i have to refresh... the line and candles disappear if i dont refresh... theyre hard to read on mobile i wanna see if logns or shorts entering")
- THE iOS BUG IS TWO Safari behaviours stacked: backgrounding the tab (or locking the phone) (1) KILLS the EventSource quietly and (2) evicts the canvas surface under memory pressure - so the chart returns BLANK, nothing triggers a repaint (a dead stream delivers no data), and the owner refreshes manually. The live feed is ONE EventSource (/api/live) carrying bars + OI + CVD; CVD is recomputed from the tape in its handler.
- FIX (app.js, after startLive): wakeLive() - on visibilitychange/pageshow(bfcache)/online, if the stream is CLOSED/null, startLive() again (the server SEEDS a fresh room on connect, which backfills the missed minutes - see the live-merge volume rule) and draw() UNCONDITIONALLY (an evicted canvas repaints from nothing). Plus a 20s watchdog: OPEN but feedAt.trades silent >90s while visible -> startLive() (the half-dead socket Safari never reports). feedAt.trades already existed as a freshness stamp; only the freshness LADDER read it.
- OI VERDICT CHIP (panes.js drawOi, after paneFrame's headerEnd): LONGS IN (green) / SHORTS IN (red) / SHORTS OUT / LONGS OUT (grey) - OI direction x price direction over the last sampled stretch (carry-forwards excluded so one flat print cannot flip the word). This is the quadrant read (OI up + price up = longs entering; OI up + price down = shorts entering; OI down + price up = shorts covering; both down = longs leaving) said in a word instead of a squint.
- MOBILE WEIGHT: CVD line default width 3 on coarse pointers (PHONE const, read-once matchMedia, same rule as PANE_FONT which already went 10->12 for the same reason).
- STAMPS: panes.js?v 20260907z -> 20261001a; __REL + app.js?v -> 20261001a (chart.html). settings.js zoom()-ref verify:refs failure is PRE-EXISTING (settings.js was clean-HEAD when it reproduced).
- PROBE: tools/_shot36-mobile.mjs - iPhone viewport (390x844 dpr3 touch), wake path exercised by dispatching real visibilitychange, and a DIRECT HARNESS: fresh phone profiles ship panes OFF (a phone-clean migration rewrites the store at boot - seeding localStorage orderflow.settings.v7 gets overwritten; the layers menu needs a real workspace), so the probe imports the stamped panes.js and calls drawOi/drawDBars on an offscreen canvas with synthetic data (OI rising into rising price -> chip must read LONGS IN). Shot r21z35c-phone-panes.png: "Open Interest 510.00M [LONGS IN]" + fat CVD line, 0 errors.
- DEPLOY 2d5f6d5 browser-only (no restart, every stream kept), md5 local==served==VPS on app.js + panes.js, public 200.

# 21z.36 - the volume profile goes 1:1 with his TradingView (owner: "trying to make the vol profile 1 to 1 to tradingviews... trying to add a settings so we can add row size up cause on tradingview i run row size 500 ticks and i also have lines at vah and val and poc that like stick out to their right side so i can see vah and val for standard deviation easier cause rn no lines horizontal lines on vah and val and the vol profile rn feels cheap")
- THE TOOL ALREADY HAD EVERY SETTING HE NAMED - frvp.js is TradingView's Fixed Range Volume Profile, Inputs tab name for name: Rows Layout (Automatic / Number Of Rows / Ticks Per Row), Row Size (1-2000, read as ticks under Ticks Per Row = TV's "Row Size 500 ticks"), Extend Right, and VAH/VAL/POC level rows on the Style tab. What was wrong was the SHIPPED PICTURE: showVah false, showVal false, extendRight false - so his profiles drew as a shape with a POC and no lines, which is exactly what he reported.
- DEFAULTS FLIPPED (frvp.js): showVah true, showVal true, extendRight true (POC already true). The old "THE LEVEL LINES ARE OFF" argument is replaced, not deleted: on THIS chart it was never true - the profile draws behindPrice and the footprint's cluster boxes are opaque, so a value-area edge they cross is simply not visible; the line is the only carrier the level has. extendRight's comment now records his ask verbatim.
- LEVEL NAME LABELS (frvp.js level()): the line gains a small 9px name (VAH / VAL / POC) at its RIGHT end, right-aligned at lineEnd-4, in the line's own colour, ctx.save/restore-wrapped so text state cannot leak into the developing pair drawn after. With Extend Right the name sits in the empty future space where nothing collides. POC-border mode (Exocharts box) stays label-free.
- MIGRATION (tools.js loadFor): stored profiles drawn before the flip keep their stored keys (optOf reads stored first), so flipping DEFAULTS alone would have fixed only NEW profiles and he'd have reported "still no lines". Every stored frvp item without the `frvpLvlUp` sentinel gets showVah/showVal/extendRight forced true + sentinel + persist(). One-time; his later toggles (including turning a level off) are then its own.
- DIALOG TEACHES THE PATH (drawing-dialog.js): under Automatic the disabled Row Size note now ends "For TradingView's "Row Size" (500 ticks and up), switch Rows Layout to Ticks Per Row." - the setting existed; the owner couldn't find it, so the dead-looking field now says where the number lives.
- PROBE tools/_shot37-frvp.mjs: seeds TWO profiles into orderflow.drawings.bybit:BTCUSD (one bare = pre-sentinel, one with frvpLvlUp=1 = reads DEFAULTS), reloads, asserts the stored upgrade + screenshots. GOTCHA LEARNT: ranges must sit inside the VISIBLE window - a range that scrolled off returns before drawing (vx1-vx0 < 2) and the shot shows nothing. Shot r21z36-frvp.png: both profiles with three right-running lines, VAH/POC/VAL names at the right ends, axis tags; stored probeOld = {up:1,vah:true,val:true,ext:true}; 0 pageerrors.
- STAMPS: chart.html __REL + app.js?v 20261001a -> 20261001b; app.js imports drawing-dialog.js / frvp.js ?v=20260905c -> 20261001b (server serves lib/* cache-control: no-cache, so plain intra-lib imports revalidate anyway - the stamps are hygiene).
- DEPLOY browser-only (five files, no restart), md5 chain green, probe 0 errors. COMMIT f2eaa6d, published pub22 -> f2eaa6d8 = origin/main.
- PUBLISH TRAP HIT: `sed 's/21/22/g'` on pub21.sh corrupted the bundle name - "lc21z21" became "lc22z22" because the BUILD SERIES is also 21; it only worked for pub19->20->21 because 's/20/21/g' matches nothing in "lc21z". Anchor the whole name: `sed 's/lc21z21/lc21z22/g'`. /tmp/pub22.sh on the box is the corrected one; next publish is pub23 from it (same trap next time NN rolls: anchor or rewrite the publish script to take the bundle name as an argument).

# 21z.37 - labels back to the upper-left, the volume pane keeps its colour promises, alert grabs become scrolls (owner: "the labels like daily POC... don't sit on the upper left edge of the dashed line... glitched again"; "the volume indicator at the bottom is black and white when I didn't change the color in settings of it"; "volume indicator settings... no good settings... change candle color and size"; "when I scroll on the right side I accidentally click the alerts"; alerts "too bulky... tradingview super clean iOS feel"; scroll into the future to 2028)
- MARKER LABEL DEFAULTS (settings-exo.js): labelSide 'Last candle' -> 'LEFT END', labelAlign 'On the line' -> 'ABOVE THE LINE' - the upper-left edge of each dashed level, which is what he asked for word for word. This setting has been round the houses on his asks alone (21m left end, 21y last candle, 21z.3 re-anchor, now back); the comment records all four turns. His store only carries these keys if he ever picked one - the shipped default was 'Last candle', so the flip moves him.
- VOLUME PANE (the B/W bug): drawVol/histPane painted PALETTE.buy/sell and NEVER read colors.volUp/volDown - the settings tree advertised a "Volume colour up, down" row the pane ignored, so his pane wore whatever buy/sell were doing while the real control sat dead. histPane now reads cfg.upColor/downColor -> PALETTE.volUp/volDown -> buy/sell, and the vol settings block gains its OWN Up colour / Down colour / Bar width (20-100% of the slot, centred) fields; app.js passes them. Trade Count shares histPane and inherits the same fallbacks (visually identical defaults).
- ALERT GRABS BECOME SCROLLS (app.js + alerts.js cancelDrag): marker-mode hitLine makes the right NINETY PIXELS of the plot a target (tol 8px) for every alert, so a pan starting there seized the line - and a still release opened the dialog. That is his "accidentally click the alerts" AND very likely his "it stops me at the last candle" (the future lies right where the grab zone is). Now pointerdown records x0+price0; the FIRST move that is horizontal-first (|dx|>5 and |dx|>2|dy|) restores the alert to price0, cancelDrag()s (no snap/re-arm), re-seeds the plain chart drag, and the gesture pans from that pixel. Vertical-first stays a line drag; a still release still opens the dialog.
- ALERT PLATES SLIMMED (alerts.js render): 17px -> 15px tall, padding tw+26 -> tw+20, bell 10 -> 8.5, radius 7 (pill) - a tag, not a badge. Dialog redesign NOT attempted this round - needs his eye.
- FUTURE SCROLL: ALREADY UNBOUNDED - viewport.js OVERSCROLL = Infinity shipped in 21k.5 and the VPS has it; probe-verified live (drag left pans into blank dated future, __vpTrace why='drag'). His felt stop was almost certainly the alert grab zone above. Probe tools/_shot38-ux.mjs seeds a $5 alert ladder (guarantees a grab), drags horizontally from x>plotW-90: alert price untouched, dialogs 0, trace why='drag'. LESSON: the time axis is CANVAS-drawn - "did it pan" must be read from __vpTrace or pixels, not DOM text.
- DRIFT FOUND + CLOSED: local vs VPS md5 scan showed web/mobile.css, panel.css, newtab.js, views.js, watchlist-view.js, wheel-picker.js differing (earlier sessions committed locally but tar-deployed only touched files). All six shipped with this deploy - full web/ tree now matches local==VPS.
- STAMPS: chart.html __REL/app.js -> 20261001c; app.js imports settings.js?v=20260905b->20261001c, panes.js?v=20261001a->20261001c, alerts.js?v=20260907s->20261001c.
- DEPLOY browser-only, md5 chain green on all five files, probe 0 pageerrors. NOT DONE (said so to the owner): CPL "looks cheap" and measure-tool polish - both need one concrete sentence each about WHAT looks wrong; the measure tool already has the info label he asked for.

# 21z.58 - the CPR and CPL draw one layer ABOVE the candles (owner: "when I run the CPR into the candles by scrolling left, the candles like it mixes, it's on the same layer... move the CPR a level above the candles. Same with the CPL")
- ORDER BUG, NOT OPACITY: both columns were drawn in the under-candle section of draw() (between the side profile and the cluster pass), so the candle pass painted THROUGH them - candles running under a column read as mixed into it. MOVED BOTH BLOCKS (CPL left column + CPR right column, seam clips and all) down the frame to AFTER the candle passes, just before the candle-statistics section - a candle scrolling under a column now passes UNDER it, like a level under a drawing. Everything drawn later (stats, liquidations, big trades, TPO-over-price, drawings, crosshair) still stacks above the columns.
- No behavior change inside the columns: same buildCprConfig/cprProfile/cplProfile/drawCpr calls, same seam clips, same Live-DOM fallback. CPR zone / colEdges hit-testing is pointer-side, unaffected by paint order.
- verify:render 118/119 - the one failure (tpo 2 marks at ceiling) reproduces on the PRE-PATCH file: pre-existing (21z.55/57 era), not this change.
- PROBE tools/_shot58-cpr.mjs on prod: zoom so the last candles sit inside the CPR column, then scroll candles under both columns - _mrk/r21z58-cpr-zoom.png + r21z58-cpr-scrolled.png show the rows clean with no candle bleed, 0 page errors.
- DEPLOY: scp'd app.js, md5 2b031ad5 local==VPS, served bytes carry the "ONE LAYER ABOVE THE CANDLES" marker. Commit 8bc0ff9 fast-forwards the other session's 21z.57e. Local GitHub push hit the deploy-key "Repository not found" flake -> relay /tmp/lc-relay2 ff'd it; their 21z.57f landed on top and carried 8bc0ff9 to origin/main (merge-base --is-ancestor verified on the relay).

# 21z.59 - watermark stacks: symbol centred on top, venue centred under it (rode inside 879b111, LIVE)
- OWNER: Bybit should sit under and more centered, not on the right side of it; it should sit in the middle center and then the other one in the middle center under it. The short form is two centred lines now: S.symbol at full size, the venue at 60% of it close under (gap = size * 0.16), the pair centred in the pane on one axis - textAlign center at barsW/2 for both, cap-height baselines, the same device-pixel snapping as before. Deliberately RETIRES the 21u arrangement (venue hanging off the symbol right edge, the Exo mark): his words outrank the reference. Long form (period + tick) and the venue-less symbol stay one line.
- RACE NOTE: the edit was absorbed into the other session commit 879b111 (21z.57g) in the shared tree before a commit could land - git called app.js clean while the marker string was present; probe tool _shot59-wm.mjs was absorbed the same way. Pushed via the relay race, ancestor-verified on the relay fetch.
- PROD: the watermark bytes were deployed directly (md5 ee45e4f2 local==VPS, served marker present) BEFORE their 57g app edits landed in the tree, so the tree has drifted since (md5 9d7d4f50) - prod runs the watermark version; their 57g app.js deploy is theirs to make. Watermark paints behind the footprint rows by design, so the probe shot shows it as a ghost; layout is deterministic code.
- GOTCHA (self-inflicted, fixed inside a minute): a comment edit orphaned the old comment continuation (lost its opener) and that broken intermediate got scp'd before node --check ran - the VPS copy now passes check and served bytes are good. RULE: node --check BEFORE scp, never only after.

# 21z.60 - the liquidation feed reads like a tape: stamps on every row, side-coloured hover, white-to-colour ground (d63de31, LIVE)
- OWNER, three asks: (1) timestamps on ALL rows - the chat-log same-minute suppression (stamp hidden at opacity 0 when the minute matched the row above, 0.55 back on hover) hid them; removed the classing, state.lastStamp and both CSS rules (panel.css + the mobile 45% dim). Probe asserts 44/44 rows carry HH:MM, 0 same-min. (2) the hover was the dead grey --sel plate - now the wash is fourteen per cent of the row OWN side (sell 14% / buy 14% via the same box-shadow overlay, leading-edge bar kept), so the cursor lifts the print in the direction it points. (3) white-to-red ramp: the ground was SQUARED and capped at 16% (the old candy-stripe insurance), which pinned everything from the 50K floor to a quarter million inside one light red-ish wash - now LINEAR against the log ramp at 58%: 50K at four per cent (near-white), 100K at nine, 250K at seventeen, 500K at twenty-seven, the million at fifty-eight - a dark saturated band. Whale white ink already flips at 250K (weightOf), the million backdrop effect untouched, tone classes unchanged.
- DEPLOY x3 md5-verified local==VPS (panel.css 721be40c, mobile.css bf85d984, flows-view.js 393f6343); css is nginx no-cache so no stamps moved. PROBE tools/_shot60-flows.mjs on prod: clock 44/44, ramp shot shows the gradation (698K dark, 101-147K light, xyz:CL long red), hover shot shows the side lift, 0 page errors. GOTCHA: the feed has a hidden column-header row carrying .fl-row too (.fl-row.fl-colhead) - any row probe must exclude it or the locator parks on a hidden element and times out. Gates: verify:flows + verify:flowsfilters PASS; verify:css list is the known pre-existing orphans.

# 21z.61 - the liq-map picker names only Hyperliquid, and collapse is the title bar (26a9bb8, LIVE)
- OWNER: new tab -> Liquidation map -> select instrument listed Bybit / Bybit Spot / Binance USDT-M / Binance COIN-M / Coinbase Spot beside Hyperliquid - and only Hyperliquid works there (the ladder is built from the HL map). FIX: openInstrumentPicker gained a handlers.venues allow-list honoured by the venue pills, the default venue and the dead-end suggester; the liqMode path (newtab stepLiqmap -> app.js onInstrument) passes [hyperliquid]. CHART PICKS KEEP EVERY SERVED VENUE - Bybit charts work and he uses one; this narrows only the map. Widening = add the venue to the call.
- THE COLLAPSE BLANK: clicking the picker minimize left a head over an empty void - read as a blank shell, click again restored. Root: the handler sets inline height 30px, but the window carried SAVED geometry (880x160) whose content paints past its box, and the collapsed height did not survive against it. FIX (windows.css): .win.collapsed { height: auto !important; min-height: 0 !important } - the class is the truth; restore drops the class and the inline height returns. Probe cycle: 31px strip -> 520px full picker.
- GOTCHAS: (1) the house tooltip system (tip sweep) MOVES button title attributes to data-tip - a collapsed win-btn has NEITHER title=Collapse nor title=Restore; probe buttons by position (.win-head .win-btn first), not by title. (2) openWindow dedupes by id (replaces body) - no stacking. (3) PSReadLine threw a console-buffer exception on a very long one-liner in the shared terminal - split deploys into small commands. DEPLOY x3 md5-verified (app.js, windows.css, lib/instrument-picker.js), VPS node --check pass, probe 0 page errors.
