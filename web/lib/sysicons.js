/* Icons from the operating system's own icon font.
 *
 * Every drawn icon set we have shipped has read as generated, and the last attempt - Lucide, a
 * genuinely human-designed pack - still read that way, because a 2px rounded-cap web icon inside a
 * Win32 application is wrong whoever drew it. The way out is not another pack: it is to stop
 * shipping icons at all and draw the ones the platform already has. These are the glyphs File
 * Explorer, Settings and every built-in Windows application use.
 *
 * Every codepoint below was rendered and LOOKED AT before it was written down, because an icon
 * font is a set of numbers and a wrong number is a scissors where a gear should be.
 *
 * Where the font is absent - a Mac, a Linux box, an older Windows without it - `available` is
 * false and callers fall back to what they drew before. The set is deliberately small: only the
 * places where a wrong-feeling icon was actually noticed.
 */

export const MDL2 = {
  gear:       '',   // Setting
  close:      '',   // Cancel
  chevronUp:  '',
  chevronDown:'',
  refresh:    '',
  trash:      '',   // Delete
  save:       '',
  sun:        '',   // Brightness
  moon:       '',   // Night
  more:       '',
  pencil:     '',   // Edit
  zoomIn:     '',
  zoomOut:    '',
  chart:      '',
  stockUp:    '',
  scissors:   '',   // Cut
  search:     '',
  check:      '',
  updown:     '',
  pin:        '',
};

export const SYS_FONT = '"Segoe Fluent Icons", "Segoe MDL2 Assets"';

let cached = null;

/** Is the system icon font actually installed? Checked once, then remembered. */
export function sysIconsAvailable() {
  if (cached !== null) return cached;
  try {
    cached = document.fonts
      ? document.fonts.check('16px "Segoe MDL2 Assets"') || document.fonts.check('16px "Segoe Fluent Icons"')
      : false;
  } catch {
    cached = false;
  }
  return cached;
}

/** Put a system glyph into a DOM element, or leave the element's own fallback text alone. */
export function setSysIcon(el, name) {
  if (!el || !sysIconsAvailable() || !MDL2[name]) return false;
  el.textContent = MDL2[name];
  el.style.fontFamily = SYS_FONT;
  return true;
}

/**
 * Draw a system glyph on a canvas, centred on (cx, cy).
 * Returns false when the font is missing so the caller can draw its own geometry instead.
 */
export function drawSysIcon(ctx, name, cx, cy, size, color) {
  if (!sysIconsAvailable() || !MDL2[name]) return false;
  ctx.save();
  ctx.font = `${size}px ${SYS_FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(MDL2[name], cx, cy);
  ctx.restore();
  return true;
}
