/* HOW FAR THE BOOK COLUMN REACHES - the values, and nothing else.
 *
 * These live apart from the ladder that uses them because the SETTINGS TREE needs them, and the
 * settings tree is imported by the Node-side audits. The moment the ladder grew a right-click
 * menu it also grew a path to window.js, which calls addEventListener at module scope - so
 * importing the ladder to read two arrays took the whole audit down with a ReferenceError in a
 * file nothing had touched.
 *
 * A module that exists to be read by both a browser and a build tool must not drag a document
 * behind it. Constants have no dependencies; that is most of what makes them constants.
 */

/* The reach is expressed in per cent because that is the unit the question is asked in - see the
 * note in dom-ladder.js on why a tick multiple was the wrong control. */
export const RANGES = [0.1, 0.25, 0.5, 1, 2, 3, 5, 10, 25];

/* `Chart tick` sits at the fine end so one ladder row is one footprint row and the book can be
 * read against the chart beside it; `Fit` sits past the widest rung because "everything the venue
 * publishes" is where that direction ends. */
export const RANGE_OPTIONS = ['Chart tick', 'Fit', ...RANGES.map((r) => `${r}%`)];
