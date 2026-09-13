/* THE VIEWS, in one table.
 *
 * A view is a tab that is not a chart: the wire, the liquidation feed, the map, the book, the
 * watchlist, the wallet board. Three surfaces offer them - the desktop tab strip's "+", the hub
 * sheet, and the phone's view bar - and until now each carried its own copy of the names, the
 * icons and the action ids. Three copies is how the phone ended up calling the same feed
 * "Liquidations" in one place and "Flows" in another.
 *
 * `action` is the id chromeApi.action() answers to; `view` is what lands on the tab record, and
 * it is what the tab is NAMED as well - a door marked Liquidations that opens a tab called Flows
 * is the same bug as two names for one thing, committed one step later.
 */

export const VIEWS = [
  { action: 'newsView', view: 'news', icon: 'newspaper', label: 'News',
    hint: 'Wires and the markets they move' },
  /* "Liquidations feed", which is what the view-choice page calls it, what the view page reports
     as its tab name, and therefore the only spelling app.js's onView chain recognises. A door
     labelled one thing that opens a tab called another is the bug views.js exists to stop. */
  { action: 'flowsView', view: 'flows', icon: 'zap', label: 'Liquidations feed',
    hint: 'Forced exits, live' },
  /* ALSO NOT A VIEW ANY MORE, for the same reason TPO Flow below is not: the map is a CHART
     dressed for liquidations - same toolbar, same rail, same axis, the ladder on the price pane -
     so `view` is only the step a tab stops on while it is still asking which instrument. */
  { action: 'liqmapView', view: 'liqmap', icon: 'vwap', label: 'Liquidation map',
    hint: 'Where the Hyperliquid ladder sits, on the chart' },
  /* THE EXCHANGE DOOR. HyperDiscipline's /trade face ported in: live Hyperliquid data, the
     discipline ticket, and the guarded handoff to HD's own app for anything that routes. */
  { action: 'tradeView', view: 'trade', icon: 'zap', label: 'Trade',
    hint: 'The Hyperliquid ticket with HD guardrails' },
  { action: 'bookView', view: 'book', icon: 'dom', label: 'DOM',
    hint: 'The resting ladder and the tape, any pair you pick' },
  /* THE ONE ROW HERE THAT IS NOT A VIEW. TPO Flow opens a CHART wearing the reference's TPO
     chart type - same toolbar, same rail, same axis, profiles instead of candles - so `view` is
     only the step a tab stops on while it is still asking which instrument. The moment one is
     chosen the record is a chart tab carrying tpoMode and this table stops being consulted. */
  { action: 'tpoflowView', view: 'tpoflow', icon: 'tpoCol', label: 'TPO Flow',
    hint: 'Market profile, session by session, on the chart' },
  { action: 'watchlistView', view: 'watchlist', icon: 'star', label: 'Watchlist',
    hint: 'Prices for what you follow' },
  { action: 'trackedWallets', view: 'wallet:', icon: 'search', label: 'Wallets',
    hint: 'Accounts you follow' },
];

/* A tab records `news:crypto` and `wallet:0x…:positions` as well as the bare names, so the icon
   is resolved off the part before the first colon rather than by an exact match. */
/* And the NAME, for the same reason the icon comes from here. Four doors offer these views and
   two of them were writing their own labels: the phone's menu and the hub said "Liq Map" and
   "Wallets" - which is also what the tab is called - while the desktop's new-tab page said
   "Liquidation map" and "Wallet". A door marked one thing that opens a tab called another is the
   bug this table exists to stop, and it had been committed by the one door that kept its own copy.

   The map is spelled out, because the abbreviation was the half that lost. It sat directly under
   "Liquidations feed" in a nine-row menu, and a pair of doors to the same subject where one is
   contracted and the other is not reads as two products written by two people. Anything that
   still says "Liq Map" is a saved workspace, and the restore path below answers to both. */
export function viewLabel(view, fallback) {
  if (!view) return fallback;
  const base = String(view).split(':')[0];
  const hit = VIEWS.find((v) => v.view.replace(/:$/, '') === base);
  return hit ? hit.label : fallback;
}

export function viewIcon(view) {
  if (!view) return 'candles';
  const base = String(view).split(':')[0];
  const hit = VIEWS.find((v) => v.view.replace(/:$/, '') === base);
  return hit ? hit.icon : 'grid';
}
