/* Decide, before the first paint, whether this is a phone.
 *
 * Two jobs, both of which have to happen before anything is laid out:
 *
 * 1. SEND A PHONE STRAIGHT TO THE CHART. The shell owns a menu bar and a status bar, and each
 *    panel inside it is a full chart document in an iframe carrying its OWN tab strip, toolbar,
 *    info row and status bar. On a desktop that is the point - several independent charts under
 *    one set of menus. On a 400pt screen it is two complete sets of window furniture wrapped
 *    around a chart with no room left, and the shell's half of it commands a panel you cannot see
 *    enough of to command. A phone shows one chart, so it should load one chart.
 *
 * 2. STAMP data-mobile so the stylesheet can act on it. A media query alone cannot express "and
 *    not inside the desktop shell's iframe", and that distinction matters: a narrow PANEL in a
 *    four-up desktop grid is not a phone and must keep its desktop furniture.
 *
 * A plain blocking script for the same reason theme-boot.js is one: a module script is deferred
 * until after parsing, and a layout that rearranges itself after the first paint is a flash.
 */
(function bootMobile() {
  try {
    var root = document.documentElement;

    // an explicit choice always wins, in both directions, and survives a reload
    var forced = null;
    try {
      forced = localStorage.getItem('orderflow.viewMode');
      var q = location.search;
      if (q.indexOf('desktop=1') >= 0) { forced = 'desktop'; localStorage.setItem('orderflow.viewMode', 'desktop'); }
      if (q.indexOf('mobile=1') >= 0) { forced = 'mobile'; localStorage.setItem('orderflow.viewMode', 'mobile'); }
    } catch (e) { /* private mode */ }

    var inFrame = false;
    try { inFrame = window.self !== window.top; } catch (e) { inFrame = true; }

    /* Width AND a coarse pointer. Width alone catches a narrow desktop window, where every
       desktop affordance still works and taking them away would be a downgrade.
     *
     * THE SCREEN'S SHORTER SIDE, not its width. `screen.width` ROTATES on Android and on iPadOS,
     * so a phone turned landscape reports 844 - past the 820 threshold - and the whole phone
     * build switched itself off mid-session: the view bar, the tick stepper, the sheets, all of
     * it replaced by the desktop toolbar on a 390-point-tall screen. Turning a phone sideways is
     * a normal thing to do with a chart, and it is the one gesture that made this the wrong app.
     *
     * The shorter side does not rotate, so it answers the question actually being asked - how big
     * is this device - rather than which way up it is being held. innerWidth stays in the test,
     * because a narrow window on a big touchscreen is still a window. */
    var scr = window.screen || {};
    var shortSide = Math.min(scr.width || 9999, scr.height || 9999);
    var narrow = Math.min(window.innerWidth, shortSide) <= 820;
    var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    /* AND NOT INSIDE THE DESKTOP SHELL. The header of this file has always said the test is
       width AND coarse AND not-framed, and the code only used the first two - so a narrow PANEL
       in a desktop split, on a machine with a touchscreen, was stamped as a phone and lost the
       cluster and tick controls on the one pane where a footprint was being read. On a real
       phone the shell is never reached: this script redirects away from it before any frame
       exists. */
    var isPhone = forced === 'mobile' || (forced !== 'desktop' && narrow && coarse && !inFrame);

    if (!isPhone) return;
    root.setAttribute('data-mobile', '1');

    /* The shell hands over to the chart. Not when framed - that IS the shell's panel, and it must
       stay a panel. replace() rather than assign(), so Back leaves the site instead of bouncing
       between the two documents forever. */
    if (!inFrame && /(^\/$|index\.html$)/.test(location.pathname)) {
      var keep = location.search ? location.search + '&' : '?';
      location.replace('/chart.html' + keep + 'from=shell');
    }
  } catch (e) {
    /* Anything unexpected leaves the desktop layout in place, which works everywhere - it is
       merely cramped. A blank page would not be. */
  }
}());
