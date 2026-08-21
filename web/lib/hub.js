/* The hub sheet: everything the chart can do, as one grid of labelled tiles.
 *
 * The pattern is the one every good phone chart converges on, and it is worth saying WHY rather
 * than just copying it. A desktop has a menu bar because a mouse can hit a 20px target and hover
 * to reveal a submenu; a phone has neither, so the same twenty commands have to arrive as one
 * flat, thumb-sized, labelled surface that you summon and dismiss. Sections give it structure
 * without nesting, because a submenu on a phone is a second screen you have to navigate back out
 * of, and there is no hover to preview what is inside it.
 *
 * Labelled tiles rather than an icon row, for the same reason the object tree stopped saying
 * "shown" and "free": an icon alone is a guess. Twenty guesses is a menu nobody learns.
 *
 * WHAT THIS IS NOT: a copy of anyone's icon set or their exact spacing. The arrangement - a
 * summoned sheet, sections, a grid of labelled tiles - is how the problem is solved on this form
 * factor. The drawing inside each tile is ours.
 */

import { lucide } from './icons.js';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* Sections, in the order they are reached for. Chart first because changing what you are looking
 * at beats changing how it looks; tools second; the rest after. */
const SECTIONS = [
  {
    head: 'Chart',
    tiles: [
      { id: 'period', icon: 'clock', label: 'Period', hint: 'Timeframe and bar type' },
      { id: 'symbol', icon: 'search', label: 'Symbol', hint: 'Instrument and venue' },
      { id: 'clusterMode', icon: 'layers', label: 'Cluster type', hint: 'How each bar is drawn' },
      { id: 'settings', icon: 'settings', label: 'Settings', hint: 'Everything, searchable' },
    ],
  },
  {
    head: 'Tools',
    tiles: [
      { id: 'indicators', icon: 'trend', label: 'Indicators', hint: 'Search and toggle' },
      { id: 'objects', icon: 'layers', label: 'Object tree', hint: 'Everything you have drawn' },
      { id: 'alerts', icon: 'bell', label: 'Alerts', hint: 'Price levels that tell you' },
      { id: 'replay', icon: 'rewind', label: 'Bar replay', hint: 'Watch it happen again' },
      { id: 'templates', icon: 'grid', label: 'Templates', hint: 'Saved setups' },
      { id: 'frvp', icon: 'frvp', label: 'Fixed range', hint: 'Profile over a range you pick' },
      /* Routes through the panel's own action - the map opens as a full tab, same as desktop. */
      { id: 'liqmapView', icon: 'vwap', label: 'Liq Map', hint: 'Hyperliquid liquidation heatmap' },
    ],
  },
  {
    head: 'View',
    tiles: [
      { id: 'theme', icon: 'sun', label: 'Theme', hint: 'Light, dark, and the rest' },
      { id: 'resetScale', icon: 'maximize', label: 'Reset scale', hint: 'Fit the price axis' },
      { id: 'shortcuts', icon: 'keyboard', label: 'Shortcuts', hint: 'Every key and gesture' },
      { id: 'feedback', icon: 'send', label: 'Send feedback', hint: 'Tell us what broke' },
    ],
  },
];

let sheet = null;
let backdrop = null;

export const isHubOpen = () => !!sheet;

export function closeHub() {
  if (backdrop) { backdrop.remove(); backdrop = null; }
  if (sheet) { sheet.remove(); sheet = null; }
}

/**
 * @param {(id: string) => void} onPick  what to do with a tile
 */
export function openHub(onPick) {
  if (sheet) { closeHub(); return; }

  /* A backdrop, because a sheet without one is a panel that happens to be on top: there is no
     obvious way to dismiss it and no signal that the thing underneath is out of reach. */
  backdrop = el('div', 'hub-back');
  backdrop.addEventListener('click', closeHub);

  sheet = el('div', 'hub');

  /* The grab handle. It does not drag - it says "this is a sheet and it goes away", which is the
     whole job of that shape on this platform. */
  sheet.appendChild(el('div', 'hub-grip'));

  const head = el('div', 'hub-head');
  head.appendChild(el('h2', 'hub-title', 'Chart tools'));
  const close = el('button', 'hub-close');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  close.appendChild(lucide('x', 16));
  close.addEventListener('click', closeHub);
  head.appendChild(close);
  sheet.appendChild(head);

  const body = el('div', 'hub-body');
  for (const section of SECTIONS) {
    body.appendChild(el('div', 'hub-section', section.head.toUpperCase()));
    const grid = el('div', 'hub-grid');
    for (const t of section.tiles) {
      const tile = el('button', 'hub-tile');
      tile.type = 'button';
      tile.appendChild(lucide(t.icon, 20));
      tile.appendChild(el('span', 'hub-label', t.label));
      /* The hint is what makes a grid of twenty tiles learnable rather than twenty guesses. It
         costs a line of type and saves opening the wrong thing to find out. */
      if (t.hint) tile.appendChild(el('span', 'hub-hint', t.hint));
      tile.addEventListener('click', () => {
        closeHub();
        onPick(t.id);
      });
      grid.appendChild(tile);
    }
    body.appendChild(grid);
  }
  sheet.appendChild(body);

  document.body.append(backdrop, sheet);

  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    closeHub();
    document.removeEventListener('keydown', onKey);
  };
  document.addEventListener('keydown', onKey);
}
