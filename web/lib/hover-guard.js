/* One hover surface at a time, product-wide.
 *
 * The tip card, the rail's richer card and every hover-opened flyout are separate systems in
 * separate documents - shell and panel are different realms - and nothing stopped two of them
 * standing at once. The owner met exactly that: "when I hover over one icon and the other,
 * they both open at the same time." The rule is a single claim slot on the top window, which
 * every hover surface takes before it shows: claiming closes whoever held it.
 */
export function claimHover(hide) {
  try {
    const top = window.top;
    if (top.__hoverOwner && top.__hoverOwner !== hide) top.__hoverOwner();
    top.__hoverOwner = hide;
  } catch { /* cross-origin top cannot happen here; if it ever does, local behaviour stands */ }
}

export function releaseHover(hide) {
  try {
    if (window.top.__hoverOwner === hide) window.top.__hoverOwner = null;
  } catch { /* as above */ }
}
