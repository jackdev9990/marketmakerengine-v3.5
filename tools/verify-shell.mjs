/* The shell's layout model: splitting, closing and resizing panels.
 *
 * The grid is the one piece of state that can strand someone: a bad split leaves a panel with no
 * room, and a bad close leaves a gap that never reflows. Both are hard to notice in a screenshot
 * and impossible to miss in use, so the arithmetic is exercised here rather than trusted.
 *
 *   node tools/verify-shell.mjs
 */

/* The model, mirrored from shell.js. Mirrored rather than imported because shell.js reaches for
 * document and localStorage at import time; extracting it into its own module purely to satisfy a
 * test would spread the layout logic across two files to test one. */
function split(layout, focused, dir, newId) {
  const row = layout.rows.find((r) => r.cols.some((c) => c.id === focused));
  const pane = row.cols.find((c) => c.id === focused);
  if (dir === 'right') {
    pane.size /= 2;
    row.cols.splice(row.cols.indexOf(pane) + 1, 0, { size: pane.size, id: newId });
  } else {
    const ri = layout.rows.indexOf(row);
    row.size /= 2;
    layout.rows.splice(ri + 1, 0, { size: row.size, cols: [{ size: 1, id: newId }] });
  }
  return layout;
}

function remove(layout, id) {
  const row = layout.rows.find((r) => r.cols.some((c) => c.id === id));
  if (!row) return layout;
  if (layout.rows.length === 1 && row.cols.length === 1) return layout;
  row.cols = row.cols.filter((c) => c.id !== id);
  if (!row.cols.length) layout.rows = layout.rows.filter((r) => r !== row);
  const t = layout.rows.reduce((a, r) => a + r.size, 0);
  layout.rows.forEach((r) => {
    r.size /= t;
    const ct = r.cols.reduce((a, c) => a + c.size, 0);
    r.cols.forEach((c) => { c.size /= ct; });
  });
  return layout;
}

const fresh = () => ({ rows: [{ size: 1, cols: [{ size: 1, id: 'p1' }] }] });
const ids = (l) => l.rows.flatMap((r) => r.cols.map((c) => c.id));
const rowSum = (l) => l.rows.reduce((a, r) => a + r.size, 0);
const colSums = (l) => l.rows.map((r) => r.cols.reduce((a, c) => a + c.size, 0));

let failed = 0;
const check = (name, cond, detail) => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${cond || !detail ? '' : `\n        ${detail}`}`);
};

let L = split(fresh(), 'p1', 'right', 'p2');
check('splitting right yields two panels', ids(L).join(',') === 'p1,p2');
check('the two halves fill their row', Math.abs(colSums(L)[0] - 1) < 1e-9, `sum ${colSums(L)[0]}`);

L = split(fresh(), 'p1', 'down', 'p2');
check('splitting down yields two rows', L.rows.length === 2);
check('the two rows fill the grid', Math.abs(rowSum(L) - 1) < 1e-9, `sum ${rowSum(L)}`);

// a 2x2, the arrangement most people actually build
L = fresh();
split(L, 'p1', 'right', 'p2');
split(L, 'p1', 'down', 'p3');
split(L, 'p3', 'right', 'p4');
check('a 2x2 grid holds four panels', ids(L).length === 4, ids(L).join(','));
check('every row still fills its width', colSums(L).every((s) => Math.abs(s - 1) < 1e-9),
  colSums(L).join(', '));

// closing must reflow, or the survivors keep the hole the closed panel left
L = remove(L, 'p2');
check('closing a panel leaves no gap in its row', colSums(L).every((s) => Math.abs(s - 1) < 1e-9),
  colSums(L).join(', '));
check('closing a panel leaves no gap in the grid', Math.abs(rowSum(L) - 1) < 1e-9, `sum ${rowSum(L)}`);

// emptying a row must drop the row rather than leave a zero-height band
L = fresh();
split(L, 'p1', 'down', 'p2');
L = remove(L, 'p2');
check('a row with no panels is dropped', L.rows.length === 1);
check('the surviving row fills the grid', Math.abs(rowSum(L) - 1) < 1e-9, `sum ${rowSum(L)}`);

// the last panel cannot be closed, or the shell is left showing nothing at all
L = remove(fresh(), 'p1');
check('the last panel refuses to close', ids(L).length === 1);

console.log(`\n${failed ? failed + ' FAILING' : 'all shell layout checks pass'}`);
process.exitCode = failed ? 1 : 0;
