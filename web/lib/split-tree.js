/* THE LAYOUT AS A TREE OF SPLITS - the arithmetic, with no DOM in it.
 *
 * The shell used to hold this inline and rows of columns was all it could say: a stack, a
 * side-by-side, a 2x2. "The liquidation feed small on the left, the news under it, and the chart
 * tall down the whole right side" is an L, and rows-of-columns cannot express an L - a top or
 * bottom split there had to become a FULL-WIDTH row, which is exactly why the thing on top always
 * ran the whole width and the chart could never be the tall one.
 *
 * A node is either a PANE - { size, id, src } - or a SPLIT - { size, axis, kids }, where axis 'x'
 * lays its kids side by side and 'y' stacks them. `size` is a node's share of its parent; shares
 * are relative and every edit renormalises them, so a layout never accumulates drift.
 *
 * It lives in its own module so the shell keeps the DOM and this keeps the maths - and so
 * tools/verify-shell.mjs can exercise the REAL functions. It used to test a copy of them pasted
 * into the test file, which passes forever no matter what the shell does.
 */

export const isPane = (n) => !!n && !n.kids;

/** Every pane in the tree, left to right and top to bottom. */
export function panes(node, out = []) {
  if (!node) return out;
  if (isPane(node)) out.push(node);
  else for (const k of node.kids) panes(k, out);
  return out;
}

/** A pane, its parent split and its place in it - what every structural edit needs to know. */
export function findPane(node, id, parent = null) {
  if (!node) return null;
  if (isPane(node)) {
    return node.id === id ? { pane: node, parent, index: parent ? parent.kids.indexOf(node) : -1 } : null;
  }
  for (const k of node.kids) {
    const hit = findPane(k, id, node);
    if (hit) return hit;
  }
  return null;
}

/* A split with one kid left is not a split, and a split nested in a split of the SAME axis is
 * that split written twice - two shapes only the editing operations produce, and leaving either
 * in means a divider that moves two panes at once and a tree that grows a level per drag.
 *
 * Run after every edit, and by MUTATION rather than by rebuilding: a pane object that survives
 * the tidy is the same object, which is what lets the shell keep that pane's cell - and therefore
 * the loaded chart inside it - untouched.
 */
export function tidy(node) {
  if (!node || isPane(node)) return node;
  node.kids = node.kids.map(tidy);
  const flat = [];
  for (const k of node.kids) {
    if (!isPane(k) && k.axis === node.axis) {
      const t = k.kids.reduce((a, c) => a + c.size, 0) || 1;
      for (const g of k.kids) {
        g.size = k.size * (g.size / t);
        flat.push(g);
      }
    } else flat.push(k);
  }
  node.kids = flat;
  if (node.kids.length === 1) {
    const only = node.kids[0];
    only.size = node.size;
    return only;
  }
  const total = node.kids.reduce((a, k) => a + k.size, 0) || 1;
  for (const k of node.kids) k.size /= total;
  return node;
}

const axisOf = (dir) => ((dir === 'left' || dir === 'right') ? 'x' : 'y');
const isBefore = (dir) => dir === 'left' || dir === 'top';

/**
 * Split AT a pane, in any of four directions, and return the new root.
 *
 * Left and right want an x-split, top and bottom a y-split. If the pane's parent already runs on
 * that axis the newcomer is spliced in beside it; if it does not, the pane is REPLACED by a split
 * holding the two of them. The pane object survives either way - it is moved down a level, never
 * rebuilt - which is what lets the shell leave its cell exactly where it is.
 */
export function splitAt(root, paneId, dir, fresh) {
  const found = findPane(root, paneId);
  if (!found) return root;
  const { pane, parent } = found;
  const axis = axisOf(dir);
  const before = isBefore(dir);

  if (parent && parent.axis === axis) {
    pane.size /= 2;
    fresh.size = pane.size;
    parent.kids.splice(parent.kids.indexOf(pane) + (before ? 0 : 1), 0, fresh);
    return tidy(root);
  }
  const holder = { size: pane.size, axis, kids: [] };
  pane.size = 0.5;
  fresh.size = 0.5;
  holder.kids = before ? [fresh, pane] : [pane, fresh];
  if (parent) parent.kids[found.index] = holder;
  else root = holder;
  return tidy(root);
}

/**
 * Split the WHOLE grid: everything already on screen keeps its arrangement on one side, and the
 * newcomer takes the other, edge to edge. This is the only operation that can hand a pane a
 * full-height side of a grid that already has rows in it - splitting a CELL can only ever divide
 * that cell, so with a feed across the top there was no gesture at all that produced one.
 */
export function splitRoot(root, dir, fresh) {
  const axis = axisOf(dir);
  root.size = 0.5;
  fresh.size = 0.5;
  return tidy({ size: 1, axis, kids: isBefore(dir) ? [fresh, root] : [root, fresh] });
}

/**
 * MOVE a pane that is already open to a new place in the grid.
 *
 * The difference from splitting is the whole point: nothing is created and nothing is destroyed,
 * so the shell can leave that pane's cell exactly where it is in the DOM and the chart inside it
 * never notices. Take it out, let the hole close, then put the same node back in beside the
 * target - which is why splitAt takes a node rather than building one.
 */
export function movePane(root, id, targetId, dir) {
  if (id === targetId) return root;
  const src = findPane(root, id);
  if (!src || !src.parent) return root;          // a lone pane has nowhere to go
  if (!findPane(root, targetId)) return root;
  src.parent.kids.splice(src.parent.kids.indexOf(src.pane), 1);
  root = tidy(root);
  return splitAt(root, targetId, dir, src.pane);
}

/** The same move, onto the grid's outer edge: the pane takes that whole side. */
export function moveToEdge(root, id, dir) {
  const src = findPane(root, id);
  if (!src || !src.parent) return root;
  src.parent.kids.splice(src.parent.kids.indexOf(src.pane), 1);
  root = tidy(root);
  return splitRoot(root, dir, src.pane);
}

/** Drop a pane. The shell never leaves an empty grid, so the last one refuses to go. */
export function removePane(root, id) {
  const found = findPane(root, id);
  if (!found || !found.parent) return root;      // the root pane is the last one
  if (panes(root).length === 1) return root;
  found.parent.kids.splice(found.parent.kids.indexOf(found.pane), 1);
  return tidy(root);                             // tidy renormalises, so the survivors close the gap
}

/**
 * Every pane's rectangle, and every boundary between them, as fractions of the grid.
 *
 * A divider carries the extent of the PAIR it divides as well as its own position, because the
 * pair is all it may touch: dragging one divider must never move a pane on the far side of the
 * split it sits in.
 */
export function geometry(root) {
  const cells = [];
  const divs = [];
  (function walk(node, x, y, w, h) {
    if (isPane(node)) { cells.push({ pane: node, x, y, w, h }); return; }
    const total = node.kids.reduce((a, k) => a + k.size, 0) || 1;
    const horiz = node.axis === 'x';
    let at = 0;
    node.kids.forEach((k, i) => {
      const f = k.size / total;
      if (horiz) walk(k, x + w * at, y, w * f, h);
      else walk(k, x, y + h * at, w, h * f);
      at += f;
      if (i === node.kids.length - 1) return;
      divs.push({
        split: node,
        i,
        axis: node.axis,
        pos: horiz ? x + w * at : y + h * at,
        start: horiz ? x + w * (at - f) : y + h * (at - f),
        span: (horiz ? w : h) * ((k.size + node.kids[i + 1].size) / total),
        crossStart: horiz ? y : x,
        crossSpan: horiz ? h : w,
      });
    });
  })(root, 0, 0, 1, 1);
  return { cells, divs };
}

/** Move one divider. `frac` is where the boundary lands within its pair, 0 to 1. */
export function setDivider(div, frac) {
  const a = div.split.kids[div.i];
  const b = div.split.kids[div.i + 1];
  /* A pair with no room to divide - a window dragged to nothing, a pane at zero - produces a
     fraction of NaN, and NaN sizes are SAVED. The layout that comes back has no geometry at all:
     every pane is placed at NaN and the window is blank, with no way back but clearing storage. */
  if (!a || !b || !Number.isFinite(frac)) return;
  const total = a.size + b.size;
  a.size = total * frac;
  b.size = total * (1 - frac);
}

const goodSize = (v) => (Number.isFinite(v) && v > 0 ? v : 1);

/**
 * A LAYOUT READ OFF DISK IS NOT NECESSARILY ONE THIS CODE WROTE.
 *
 * It can be from an older shape, from a hand-edited file, from a workspace exported by a build
 * that stored something else - or from this build after a bad write. Every one of those ends the
 * same way if it is trusted: a split with no panes renders an empty window, and a NaN size renders
 * a window full of nothing, neither with a way back that a person could find.
 *
 * So the tree is rebuilt from what is actually there: panes need an id, splits need kids, sizes
 * that are not positive numbers become 1, and an id cannot appear twice - two panes sharing one
 * would share one cell and leave a hole where the second should be. Nothing recoverable is thrown
 * away; anything that is not is dropped, and `null` means "there was no layout here", which the
 * caller answers with the default.
 */
export function sanitize(node, seen = new Set()) {
  if (!node || typeof node !== 'object') return null;
  if (!node.kids) {
    if (typeof node.id !== 'string' || !node.id || seen.has(node.id)) return null;
    seen.add(node.id);
    return {
      size: goodSize(node.size),
      id: node.id,
      src: (node.src && typeof node.src === 'object') ? node.src : {},
    };
  }
  if (!Array.isArray(node.kids)) return null;
  const kids = node.kids.map((k) => sanitize(k, seen)).filter(Boolean);
  if (!kids.length) return null;
  return tidy({ size: goodSize(node.size), axis: node.axis === 'y' ? 'y' : 'x', kids });
}

/**
 * The rows-of-columns layouts everybody already has on disk. A row of one pane IS that pane, a row
 * of several is an x-split, and the file itself is a y-split of its rows - so a shape someone left
 * open reopens as the same shape, now editable in ways it was not.
 */
export function fromRows(v) {
  const rows = v.rows.map((r) => (r.cols.length === 1
    ? { size: r.size || 1, id: r.cols[0].id, src: r.cols[0].src || {} }
    : {
      size: r.size || 1,
      axis: 'x',
      kids: r.cols.map((c) => ({ size: c.size || 1, id: c.id, src: c.src || {} })),
    }));
  if (rows.length === 1) {
    rows[0].size = 1;
    return tidy(rows[0]);
  }
  return tidy({ size: 1, axis: 'y', kids: rows });
}
