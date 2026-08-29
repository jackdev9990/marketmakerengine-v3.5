/* WHAT KIND OF DEVICE THIS IS, decided once.
 *
 * Four modules had grown their own copy of these two lines and they did not all say the same
 * thing - one tested the width, one tested the pointer, one tested the attribute - which is how a
 * phone ends up with the phone stylesheet and the desktop behaviour at the same time.
 *
 * PHONE is the attribute mobile-boot.js stamps on <html> before the first paint. That test is
 * width AND a coarse pointer AND not inside the desktop shell's iframe, which is the only
 * combination that separates a phone from a narrow PANEL in a desktop split - and the distinction
 * matters, because a 480-point pane in a four-up grid must keep every desktop affordance.
 *
 * COARSE is the pointer alone, which is the right question for hit zones: a touchscreen laptop
 * driving the desktop layout still has a finger on it.
 */

export const COARSE = typeof matchMedia !== 'undefined'
  && matchMedia('(pointer: coarse)').matches;

export const PHONE = typeof document !== 'undefined'
  && !!document.documentElement?.hasAttribute?.('data-mobile');

/**
 * Focus a text field - unless this is a phone.
 *
 * Focusing a search box on open is right on a desktop: it costs nothing and saves a click. On a
 * phone it raises the on-screen keyboard, which takes half the screen, and this application's
 * viewport is declared `interactive-widget=resizes-content` - so the layout SHRINKS, the chart
 * refits to the new height, and every list the dialog exists to show scrolls out from under the
 * keyboard. The window opens showing four rows of thirty-four and an answer to a question nobody
 * has asked yet.
 *
 * Buttons are not affected and should not use this: focusing one raises nothing.
 *
 * @param {HTMLElement|null|undefined} node
 * @param {boolean} [select]  select the existing text too, for a field opened on a value
 */
export function softFocus(node, select) {
  if (PHONE || !node || typeof node.focus !== 'function') return;
  node.focus();
  if (select && typeof node.select === 'function') node.select();
}
