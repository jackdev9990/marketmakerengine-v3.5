/* Apply the saved theme BEFORE the first paint.
 *
 * The stylesheet's own :root is dark, and every light theme is applied by JavaScript writing
 * custom properties onto documentElement. That work lives in app.js, which imports forty modules -
 * so on every refresh the page painted the dark stylesheet, held it for as long as the module
 * graph took to load and evaluate, and then flipped to the saved theme. A dark flash on a light
 * chart, once per refresh.
 *
 * This is a plain blocking script in <head>, deliberately: a module script is deferred until after
 * the document is parsed, which is already too late to avoid the flash. It has to run before the
 * body exists, and it has to be synchronous.
 *
 * It carries NO theme table. appearance.js records the properties it resolved at the moment it
 * applied them, and this replays that recording. A copy of the palettes here would be a second
 * source of truth that drifts the first time a colour is touched - and the failure mode of that
 * drift is the same flash, in a different colour, which is worse than the bug.
 */
(function bootTheme() {
  try {
    var root = document.documentElement;

    /* Name what is loading, before the module graph arrives. app.js fills the same element, but
       on a slow link the whole point of the boot screen is the seconds when app.js is not here
       yet - and "Loading chart" over a blank ground is anyone's product. Same store the chart
       will restore from, so the two can never disagree. */
    try {
      var tabs = JSON.parse(localStorage.getItem('orderflow.tabs.v2') || 'null');
      var t = tabs && tabs.tabs && tabs.tabs[tabs.active];
      /* A VIEW TAB IS NOT A CHART, and the boot screen said it was: reopening on the news feed
         put "1h BTCUSD" over the loading ground - a market the reader was not looking at, at a
         timeframe they had left behind, because a view record can still carry the chart fields it
         was opened from. Name what is actually coming back. */
      var VIEWS = {
        news: 'News', flows: 'Liquidations', watchlist: 'Watchlist', wallet: 'Wallets',
        book: 'Order book', liqmap: 'Liquidation map', tpoflow: 'TPO Flow',
      };
      if (t && !t.fresh && t.view) {
        var vlabel = VIEWS[t.view] || '';
        if (vlabel) {
          var vfill = function () {
            var vn = document.getElementById('bootSym');
            if (!vn) return false;
            if (!vn.textContent) vn.textContent = vlabel;
            return true;
          };
          if (!vfill()) {
            var viv = setInterval(function () { if (vfill()) clearInterval(viv); }, 50);
            setTimeout(function () { clearInterval(viv); }, 10000);
          }
        }
      } else if (t && !t.fresh && t.symbol) {
        /* NOT DOMContentLoaded: module scripts defer it, so it fires exactly when app.js
           arrives - the moment this fallback stops mattering. Poll for the element instead;
           it exists as soon as the parser passes the boot div, long before the module graph. */
        var label = ((t.timeframe || '') + ' ' + t.symbol).replace(/^\s+/, '');
        var fill = function () {
          var n = document.getElementById('bootSym');
          if (!n) return false;
          if (!n.textContent) n.textContent = label;
          return true;
        };
        if (!fill()) {
          var iv = setInterval(function () { if (fill()) clearInterval(iv); }, 50);
          setTimeout(function () { clearInterval(iv); }, 10000);
        }
      }
    } catch (e2) { /* a fresh profile has no tabs and no name to show */ }

    var appearance = localStorage.getItem('orderflow.appearance.attr');
    if (appearance) root.dataset.appearance = appearance;
    /* chromeNative is retired: a theme changes colour only. An entry left by an older build is
       actively cleared so it cannot resurrect the square-cornered Win32 geometry. */
    localStorage.removeItem('orderflow.chromeNative');
    if (localStorage.getItem('orderflow.chromeLight') === '1') root.dataset.chromeLight = '1';

    /* Diagnostics are opt-in, and SESSION-only (21z.64b, owner: "fix the FPS flag on the
       chart"). `?debug` on the URL used to PLANT orderflow.debug=1 in localStorage - forever -
       so one stray ?debug in a pasted or launcher URL turned the status bar's FPS/BARS/LAT
       chips on for good, and a status bar reading "FPS 2" reads as broken, which is why these
       chips are hidden in the first place. Now the flag lives in sessionStorage: it lasts the
       tab, not the install, and a flag an older build already planted is retired on this boot
       - ask again with ?debug when you actually want the readouts. */
    if (location.search.indexOf('debug') >= 0) sessionStorage.setItem('orderflow.debug', '1');
    if (localStorage.getItem('orderflow.debug') === '1') localStorage.removeItem('orderflow.debug');
    if (sessionStorage.getItem('orderflow.debug') === '1') root.dataset.debug = '1';

    /* The interface scale and face, replayed before first paint alongside the palette. Without
       this the chrome renders one frame at the default size and then jumps, which is worse than
       the colour flash this script was written to stop. */
    var uiRaw = localStorage.getItem('orderflow.uiVars');
    if (uiRaw) {
      var uiVars = JSON.parse(uiRaw);
      for (var uk in uiVars) {
        if (Object.prototype.hasOwnProperty.call(uiVars, uk)) root.style.setProperty(uk, uiVars[uk]);
      }
    }

    var raw = localStorage.getItem('orderflow.chromeVars');
    if (!raw) return;
    var vars = JSON.parse(raw);
    for (var k in vars) {
      if (Object.prototype.hasOwnProperty.call(vars, k)) root.style.setProperty(k, vars[k]);
    }
  } catch (e) {
    /* Private mode, a corrupt entry, or storage that is simply not there. The page then paints the
       stylesheet's own theme, which is the correct fallback: a wrong theme for a moment is what
       this exists to prevent, and no theme at all is exactly what a fresh install should get. */
  }
}());
