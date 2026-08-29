/* The shell's layout model: splitting, closing and resizing panels.
 *
 * The grid is the one piece of state that can strand someone: a bad split leaves a panel with no
 * room, and a bad close leaves a gap that never reflows. Both are hard to notice in a screenshot
 * and impossible to miss in use, so the arithmetic is exercised here rather than trusted.
 *
 * THE REAL FUNCTIONS, imported. This file used to hold a COPY of the model pasted out of
 * shell.js, on the reasoning that shell.js touches document and localStorage at import time. A
 * copy passes forever no matter what the shell does - and it did: the copy was still rows of
 * columns after the shell had become a tree, so every check below went green against code that no
 * longer existed. The maths now lives in web/lib/split-tree.js, which has no DOM in it, and both
 * sides import the same thing.
 *
 *   node tools/verify-shell.mjs
 */
import {
  panes, findPane, splitAt, splitRoot, removePane, geometry, setDivider, movePane, moveToEdge,
  sanitize,
} from '../web/lib/split-tree.js';

const fresh = () => ({ size: 1, id: 'p1', src: {} });
const pane = (id) => ({ size: 0.5, id, src: {} });
const ids = (root) => panes(root).map((p) => p.id);
/* Sizes are shares of the parent, so every split's kids must sum to 1 - the failure this catches
   is a close or a split that renormalises one level and leaves another holding a gap. */
function sums(node, out = []) {
  if (!node || !node.kids) return out;
  out.push(node.kids.reduce((a, k) => a + k.size, 0));
  for (const k of node.kids) sums(k, out);
  return out;
}
const rect = (root, id) => geometry(root).cells.find((c) => c.pane.id === id);
const near = (a, b) => Math.abs(a - b) < 1e-6;

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};
const filled = (root) => sums(root).every((s) => near(s, 1));

let L = splitAt(fresh(), 'p1', 'right', pane('p2'));
check('splitting right yields two panels', ids(L).join(',') === 'p1,p2');
check('the two halves fill the grid', filled(L), sums(L).join(', '));
check('the newcomer is on the RIGHT', near(rect(L, 'p2').x, 0.5) && near(rect(L, 'p2').h, 1));

L = splitAt(fresh(), 'p1', 'left', pane('p2'));
check('splitting left puts the newcomer first', ids(L).join(',') === 'p2,p1');

L = splitAt(fresh(), 'p1', 'bottom', pane('p2'));
check('splitting down yields a stack', L.axis === 'y' && ids(L).join(',') === 'p1,p2');
check('the stack fills the grid', filled(L), sums(L).join(', '));

/* THE L - the shape rows-of-columns could not say, and the reason the model is a tree. A column
   of two on the left, one pane the full height of the grid on the right. */
L = splitAt(fresh(), 'p1', 'right', pane('p2'));
L = splitAt(L, 'p1', 'bottom', pane('p3'));
check('the L holds three panes', ids(L).length === 3, ids(L).join(','));
check('splitting the left pane down leaves the right one FULL HEIGHT',
  near(rect(L, 'p2').h, 1) && near(rect(L, 'p2').x, 0.5),
  `p2 is ${JSON.stringify(rect(L, 'p2'))}`);
check('the column above and below share the left half',
  near(rect(L, 'p1').h, 0.5) && near(rect(L, 'p3').y, 0.5) && near(rect(L, 'p3').w, 0.5));
check('every split still fills its parent', filled(L), sums(L).join(', '));

/* A DIVIDER MOVES ITS OWN PAIR AND NOTHING ELSE. Three panes in a row, drag the first boundary:
   the third must not move at all. */
{
  let R = splitAt(fresh(), 'p1', 'right', pane('p2'));
  R = splitAt(R, 'p2', 'right', pane('p3'));
  const before = rect(R, 'p3');
  const d = geometry(R).divs[0];
  setDivider(d, 0.25);
  const after = rect(R, 'p3');
  check('a divider leaves the pane beyond its pair alone',
    near(before.x, after.x) && near(before.w, after.w),
    `p3 was ${before.x.toFixed(3)}+${before.w.toFixed(3)}, now ${after.x.toFixed(3)}+${after.w.toFixed(3)}`);
  check('a divider still fills the grid', filled(R), sums(R).join(', '));
}

// a 2x2, the arrangement most people actually build
L = splitAt(fresh(), 'p1', 'right', pane('p2'));
L = splitAt(L, 'p1', 'bottom', pane('p3'));
L = splitAt(L, 'p2', 'bottom', pane('p4'));
check('a 2x2 grid holds four panels', ids(L).length === 4, ids(L).join(','));
check('every split fills its parent', filled(L), sums(L).join(', '));

// closing must reflow, or the survivors keep the hole the closed panel left
L = removePane(L, 'p2');
check('closing a panel leaves no gap', filled(L), sums(L).join(', '));
check('the pane below takes the whole column', near(rect(L, 'p4').h, 1),
  `p4 is ${JSON.stringify(rect(L, 'p4'))}`);

// a split with one pane left is not a split, or a divider hangs where nothing divides
L = splitAt(fresh(), 'p1', 'bottom', pane('p2'));
L = removePane(L, 'p2');
check('a split with one pane left collapses', !L.kids && L.id === 'p1');
check('the survivor fills the grid', near(rect(L, 'p1').w, 1) && near(rect(L, 'p1').h, 1));
check('no divider is left behind', geometry(L).divs.length === 0);

/* SPLITTING THE WHOLE GRID - the drop on the window's outer edge. Everything already open keeps
   its arrangement on one side; the newcomer takes the other, edge to edge. This is the operation
   that answers "I want the chart tall down the right side" on a grid that has rows in it. */
L = splitAt(fresh(), 'p1', 'bottom', pane('p2'));
L = splitRoot(L, 'right', pane('p9'));
check('an edge drop keeps the panes already open', ids(L).includes('p1') && ids(L).includes('p2'));
check('an edge drop takes the FULL height of its side',
  near(rect(L, 'p9').h, 1) && near(rect(L, 'p9').x, 0.5) && near(rect(L, 'p9').w, 0.5),
  `p9 is ${JSON.stringify(rect(L, 'p9'))}`);
check('the stack that was there keeps its shape', near(rect(L, 'p1').h, 0.5) && near(rect(L, 'p1').w, 0.5));
check('an edge drop fills the grid', filled(L), sums(L).join(', '));

/* MOVING a pane that is already open, which is what dragging a view's grip or a lone tab does.
   Nothing is created and nothing is destroyed - the shell leans on exactly that to leave the
   moved pane's frame alone, so a pane that comes back rebuilt would be a reloaded chart. */
{
  let R = splitAt(fresh(), 'p1', 'right', pane('p2'));
  R = splitAt(R, 'p1', 'bottom', pane('p3'));       // the L again: p1 over p3, p2 tall on the right
  const before = findPane(R, 'p3').pane;
  R = movePane(R, 'p3', 'p2', 'bottom');            // take the bottom left pane under the tall one
  check('a move keeps every pane', ids(R).sort().join(',') === 'p1,p2,p3', ids(R).join(','));
  check('a move carries the SAME node, not a copy', findPane(R, 'p3').pane === before);
  check('the pane it left closes up', near(rect(R, 'p1').h, 1) && near(rect(R, 'p1').w, 0.5),
    `p1 is ${JSON.stringify(rect(R, 'p1'))}`);
  check('the pane it joined made room', near(rect(R, 'p2').h, 0.5) && near(rect(R, 'p3').y, 0.5));
  check('a move fills the grid', filled(R), sums(R).join(', '));
  check('a pane cannot be moved onto itself', movePane(R, 'p3', 'p3', 'left') === R);
}
{
  let R = splitAt(fresh(), 'p1', 'bottom', pane('p2'));
  R = splitAt(R, 'p1', 'right', pane('p3'));
  R = moveToEdge(R, 'p3', 'right');
  check('a move to the edge takes the full height',
    near(rect(R, 'p3').h, 1) && near(rect(R, 'p3').x, 0.5), `p3 is ${JSON.stringify(rect(R, 'p3'))}`);
  check('a move to the edge keeps the rest', ids(R).sort().join(',') === 'p1,p2,p3', ids(R).join(','));
  check('a move to the edge fills the grid', filled(R), sums(R).join(', '));
}
check('the only pane in the grid cannot be moved anywhere', movePane(fresh(), 'p1', 'p1', 'right').id === 'p1');

// the last panel cannot be closed, or the shell is left showing nothing at all
L = removePane(fresh(), 'p1');
check('the last panel refuses to close', ids(L).length === 1);

// findPane is what every edit steers by: it must report the parent, not just the pane
{
  const R = splitAt(splitAt(fresh(), 'p1', 'right', pane('p2')), 'p1', 'bottom', pane('p3'));
  const hit = findPane(R, 'p3');
  check('a pane knows the split it sits in', !!hit && hit.parent.axis === 'y' && hit.index === 1);
  check('a pane that is not there is not invented', findPane(R, 'p99') === null);
}

/* WHAT COMES OFF DISK IS NOT NECESSARILY WHAT THIS CODE WROTE - an older shape, a hand-edited
   file, a workspace from another build, or this build after a bad write. Every one of them ends in
   a window with nothing in it if it is trusted, and a person cannot find the way back from that. */
{
  check('a split with no panes is not a layout', sanitize({ size: 1, axis: 'x', kids: [] }) === null);
  check('a pane with no id is not a layout', sanitize({ size: 1, src: {} }) === null);
  check('nothing at all is not a layout', sanitize(null) === null && sanitize('x') === null);
  check('kids that are not a list are not a layout', sanitize({ size: 1, axis: 'x', kids: 'p1' }) === null);
  const bad = sanitize({ size: 1, axis: 'x', kids: [{ size: NaN, id: 'p1' }, { size: 0, id: 'p2' }] });
  check('a size that is not a positive number becomes one',
    !!bad && near(rect(bad, 'p1').w, 0.5) && near(rect(bad, 'p2').w, 0.5), JSON.stringify(bad));
  const twice = sanitize({ size: 1, axis: 'x', kids: [{ size: 1, id: 'p1' }, { size: 1, id: 'p1' }] });
  check('one id cannot appear twice - the second would share the first pane cell',
    !!twice && ids(twice).join(',') === 'p1', JSON.stringify(twice && ids(twice)));
  const good = sanitize({ size: 1, axis: 'y', kids: [{ size: 2, id: 'p1' }, { size: 2, id: 'p2' }] });
  check('a layout that is fine comes back whole',
    !!good && ids(good).join(',') === 'p1,p2' && filled(good));
}

/* A pair with no room to divide gives a fraction of NaN, and a NaN size is SAVED - the layout that
   comes back then has no geometry at all. */
{
  const R = splitAt(fresh(), 'p1', 'right', pane('p2'));
  setDivider(geometry(R).divs[0], NaN);
  check('a divider refuses a fraction that is not a number',
    filled(R) && near(rect(R, 'p1').w, 0.5), JSON.stringify(sums(R)));
}

console.log(`\n${failed ? failed + ' FAILING' : 'all shell layout checks pass'}`);
process.exitCode = failed ? 1 : 0;
