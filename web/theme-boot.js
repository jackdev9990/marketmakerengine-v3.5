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

    var appearance = localStorage.getItem('orderflow.appearance.attr');
    if (appearance) root.dataset.appearance = appearance;
    /* chromeNative is retired: a theme changes colour only. An entry left by an older build is
       actively cleared so it cannot resurrect the square-cornered Win32 geometry. */
    localStorage.removeItem('orderflow.chromeNative');
    if (localStorage.getItem('orderflow.chromeLight') === '1') root.dataset.chromeLight = '1';

    /* Diagnostics are opt-in. `?debug` on the URL turns them on for this document and remembers
       it, so the chart panels - which are separate documents on their own URLs and never see the
       shell's query string - come up with them too. */
    if (location.search.indexOf('debug') >= 0) localStorage.setItem('orderflow.debug', '1');
    if (localStorage.getItem('orderflow.debug') === '1') root.dataset.debug = '1';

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
