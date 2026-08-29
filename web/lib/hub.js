/* The hub: everything the chart can do, as one summoned sheet.
 *
 * The pattern is the one every good phone chart converges on, and it is worth saying WHY rather
 * than just copying it. A desktop has a menu bar because a mouse can hit a 20px target and hover
 * to reveal a submenu; a phone has neither, so the same twenty commands have to arrive as one
 * flat, thumb-sized, labelled surface that you summon and dismiss. Sections give it structure
 * without nesting, because a submenu on a phone is a second screen you have to navigate back out
 * of, and there is no hover to preview what is inside it.
 *
 * IT WAS A GRID OF TILES AND IS NOW A LIST OF ROWS, which is the single change that answers "it
 * is hard to navigate". Twenty tiles, each an icon over a name over a sentence, is about 135
 * points a tile and 1,400 points of sheet: three full screens of scrolling to reach Theme, which
 * is the sixteenth of them - and that is exactly the report, "they can't change the theme or
 * they don't know where". A two-column grid is also the one layout where looking for a word you
 * already know means reading in a zig-zag, alternately left and right, twenty times.
 *
 * A row is 52 points. The same twenty fit in one screen and a bit, they scan straight down, and
 * the hint is gone from all but the rows whose name genuinely does not say it - a sentence under
 * every entry in a menu is a menu that has given up on its own names.
 *
 * The list, its sheet and its material are the phone's shared grammar - see mobile-chrome.js -
 * so this is a table of what belongs here plus one call, rather than a fourth surface with its
 * own idea of what a sheet looks like.
 *
 * It is called "Menu" rather than "Chart tools" because it is reached from the view bar as well
 * as from the chart's own action bar - and on the news feed a sheet titled Chart tools, holding
 * the theme and the feedback form, is a sheet naming something that is not on screen.
 *
 * WHAT THIS IS NOT: a copy of anyone's icon set or their exact spacing. The arrangement - a
 * summoned sheet, sections, labelled rows - is how the problem is solved on this form factor.
 * The drawing inside each row is ours.
 */

import { openListSheet, closeSheet, isSheetOpen } from './mobile-chrome.js';
import { VIEWS } from './views.js';

/* Sections, in the order they are reached for. Chart first because changing what you are looking
 * at beats changing how it looks; the views second, because switching what is on screen is the
 * thing a phone does most; tools after; display last, since it is set once. */
const SECTIONS = () => [
  {
    head: 'Chart',
    items: [
      { id: 'period', icon: 'clock', label: 'Period' },
      { id: 'symbol', icon: 'search', label: 'Symbol' },
      { id: 'clusterMode', icon: 'layers', label: 'Cluster type' },
      { id: 'textMode', icon: 'grid', label: 'Cluster text' },
      { id: 'candleMode', icon: 'candles', label: 'Candle type' },
      { id: 'settings', icon: 'settings', label: 'Chart settings' },
    ],
  },
  /* THE VIEWS, from the one table every door reads - see views.js. A phone could not reach any
   * of them at all before the hub existed: on a desktop they live behind the tab strip's "+",
   * and the phone has no strip. They are also on the view bar's "+" now, which is where somebody
   * switching between a chart and the feed will actually reach for them; here for completeness,
   * because a menu that is missing a third of the app is a menu you stop trusting. */
  { head: 'Views', items: VIEWS.map((v) => ({ id: v.action, icon: v.icon, label: v.label })) },
  {
    head: 'Tools',
    items: [
      { id: 'indicators', icon: 'studies', label: 'Indicators' },
      { id: 'frvp', icon: 'frvp', label: 'Fixed range profile' },
      { id: 'alerts', icon: 'bell', label: 'Price alert' },
      { id: 'objects', icon: 'layers', label: 'Object tree' },
      { id: 'replay', icon: 'rewind', label: 'Bar replay' },
      { id: 'templates', icon: 'grid', label: 'Templates' },
    ],
  },
  {
    head: 'Display',
    items: [
      { id: 'theme', icon: 'sun', label: 'Theme' },
      /* The viewport verbs. On a desktop these are six 13px buttons at the end of the tab strip;
         that strip is not drawn on a phone and they were unreachable with it. Reset and auto are
         the two that matter without a mouse - zoom is a pinch and scroll is a drag. */
      { id: 'resetScale', icon: 'resetView', label: 'Reset price scale' },
      { id: 'autoScale', icon: 'fitHeight', label: 'Auto scale' },
      { id: 'now', icon: 'toEnd', label: 'Jump to now' },
      { id: 'snapshot', icon: 'camera', label: 'Save an image' },
      { id: 'shortcuts', icon: 'keyboard', label: 'Gestures' },
      { id: 'feedback', icon: 'send', label: 'Send feedback' },
    ],
  },
];

export const isHubOpen = isSheetOpen;
export const closeHub = closeSheet;

/**
 * @param {(id: string) => void} onPick  what to do with a row
 */
export function openHub(onPick) {
  if (isSheetOpen()) { closeSheet(); return; }
  openListSheet({ title: 'Menu', groups: SECTIONS(), onPick });
}
