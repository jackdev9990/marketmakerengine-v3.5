/* NUMBERS THAT ROLL, the way a price board rolls them.
 *
 * The feed already knew when a price moved and lit the cell for half a second. The owner's word
 * for that was "instant update, and a green flash" - which is exactly what it is: the old number
 * is replaced by the new one between two frames, and the colour is the only thing that moves. A
 * board does not do that. The digits themselves travel, and the ones that did not change stay
 * perfectly still while the ones that did roll past the values in between.
 *
 * HOW, and why this shape rather than the obvious one.
 *
 * The obvious odometer holds a fixed strip of 0-9 in every column and slides it to the digit it
 * wants. It is less code and it is wrong twice a minute: a price going UP from 78,839 to 78,841
 * rolls its last digit 9 -> 1, and a fixed strip can only get there by sliding backwards through
 * 8, 7, 6, 5, 4, 3, 2 - the number rises and the digit visibly falls. Handling that means wrap
 * logic, a duplicated zero and a snap-back on transitionend, all to animate one column.
 *
 * So each column builds the sequence it is actually going to show - 9, 0, 1 - and travels it in
 * one move. The direction is then a property of the strip's contents rather than something the
 * transform has to be talked into, every roll goes the way the price went, and the reader sees
 * the intermediate digits, which is the part that reads as a board rather than a fade.
 *
 * COST. This runs on every visible pill of a live feed, so: transforms only, never a width or a
 * top; only the columns whose digit actually changed are touched, which for a price is usually
 * one or two of six; a column that is mid-roll is left alone rather than restarted; and the
 * strips are collapsed back to a single character when the roll ends, so a scrolled feed is not
 * carrying ten spare digits per pill. Nothing here reads layout, so no roll can force a reflow.
 */

/** One roll. Long enough to be seen as motion, short enough that a fast tape never queues. */
const DUR = 420;
/* Out fast, settle slow - a mechanism coming to rest, not an ease-in-out slide. */
const EASE = 'cubic-bezier(.16,.84,.44,1)';

const reduced = () => typeof matchMedia !== 'undefined'
  && matchMedia('(prefers-reduced-motion: reduce)').matches;

const isDigit = (c) => c >= '0' && c <= '9';

/** The digits a column passes through going from `a` to `b`, in the direction of travel. */
function run(a, b, up) {
  const out = [a];
  let d = a;
  /* Bounded by ten: the loop cannot run away even if it is handed something that is not a digit,
     and ten is every value a decimal column can take. */
  for (let i = 0; i < 10 && d !== b; i++) {
    d = String((Number(d) + (up ? 1 : 9)) % 10);
    out.push(d);
  }
  return out;
}

function digitColumn(ch) {
  const col = document.createElement('span');
  col.className = 'od-c';
  const strip = document.createElement('span');
  strip.className = 'od-s';
  const cell = document.createElement('i');
  cell.textContent = ch;
  strip.appendChild(cell);
  col.appendChild(strip);
  return col;
}

function literal(ch) {
  const s = document.createElement('span');
  s.className = 'od-l';
  s.textContent = ch;
  return s;
}

/** Lay the host out as one node per character. Called only when the number changes SHAPE. */
function build(host, text) {
  host.textContent = '';
  const cols = [];
  for (const ch of text) {
    const node = isDigit(ch) ? digitColumn(ch) : literal(ch);
    host.appendChild(node);
    cols.push({ node, ch });
  }
  host.__od = { text, cols };
}

function roll(entry, to, up) {
  const strip = entry.node.firstChild;
  const seq = run(entry.ch, to, up);
  /* Top to bottom. Going up the strip travels upward and each next digit arrives from below;
     going down the sequence is laid out reversed and the strip travels back down to rest. */
  const cells = up ? seq : [...seq].reverse();
  strip.textContent = '';
  for (const d of cells) {
    const cell = document.createElement('i');
    cell.textContent = d;
    strip.appendChild(cell);
  }
  const last = cells.length - 1;
  strip.style.transition = 'none';
  strip.style.transform = `translateY(calc(var(--od-step) * ${up ? 0 : -last}))`;
  /* Committing the start position before arming the transition is what makes this a move rather
     than a jump: without it both styles land in the same frame and the browser has nothing to
     animate between. `getComputedStyle` is the read that forces it, and it is the ONLY layout read
     in this module - on a node whose geometry nothing else depends on. */
  void getComputedStyle(strip).transform;
  strip.style.transition = `transform ${DUR}ms ${EASE}`;
  strip.style.transform = `translateY(calc(var(--od-step) * ${up ? -last : 0}))`;
  entry.ch = to;
  entry.rolling = true;

  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    entry.rolling = false;
    /* Rest as a single character again. A pill that has stopped moving should be one digit in the
       DOM, not a spent filmstrip parked at its last frame. */
    strip.style.transition = 'none';
    strip.style.transform = 'translateY(0)';
    strip.textContent = '';
    const cell = document.createElement('i');
    cell.textContent = entry.ch;
    strip.appendChild(cell);
  }, DUR + 30);
}

/**
 * Show `text` in `host`, rolling whatever changed.
 *
 * @param {HTMLElement} host  a node this module owns the contents of
 * @param {string} text  the number as it should now read, punctuation and all
 * @param {'up'|'down'|null} [dir]  which way the value moved; no roll without it
 */
export function setNumber(host, text, dir) {
  const state = host.__od;
  if (!state || state.text.length !== text.length) {
    /* First paint, or the number changed width - 9,998 to 10,004. There is no column-to-column
       correspondence across a shape change, so rolling it would be theatre. */
    build(host, text);
    return;
  }
  if (state.text === text) return;

  if (!dir || reduced()) {
    for (let i = 0; i < text.length; i++) {
      const entry = state.cols[i];
      if (entry.ch === text[i]) continue;
      entry.ch = text[i];
      clearTimeout(entry.timer);
      entry.rolling = false;
      const target = entry.node.classList.contains('od-c') ? entry.node.firstChild : entry.node;
      target.style.transition = 'none';
      target.style.transform = 'translateY(0)';
      target.textContent = '';
      if (entry.node.classList.contains('od-c')) {
        const cell = document.createElement('i');
        cell.textContent = text[i];
        target.appendChild(cell);
      } else {
        target.textContent = text[i];
      }
    }
    state.text = text;
    return;
  }

  const up = dir === 'up';
  for (let i = 0; i < text.length; i++) {
    const entry = state.cols[i];
    const ch = text[i];
    if (entry.ch === ch) continue;
    /* A separator moving - the comma in 9,998 becoming a digit - means the shape changed after
       all, and a column cannot roll into a comma. */
    if (!entry.node.classList.contains('od-c') || !isDigit(ch)) {
      build(host, text);
      return;
    }
    roll(entry, ch, up);
  }
  state.text = text;
}

/** Drop any timers a host is holding, for a view being torn down mid-roll. */
export function stopNumber(host) {
  for (const entry of host?.__od?.cols ?? []) clearTimeout(entry.timer);
}
