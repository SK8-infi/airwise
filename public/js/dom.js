/** Small DOM and formatting helpers shared by the renderers. */

// Locale formatters are costly to build, so each is created once and reused for every render.
/** Formats numbers for the reader's locale, to one decimal place at most. */
export const NUMBER_FORMAT = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

/**
 * Creates an element. Attributes that are null, undefined or false are skipped; `true`
 * sets a boolean attribute. String children become text nodes, so markup is never parsed.
 * @param {string} tag
 * @param {Record<string, string | number | boolean | null | undefined>} [attributes]
 * @param {...(Node | string | null | undefined)} children
 * @returns {HTMLElement}
 */
export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value != null && value !== false)
      node.setAttribute(name, value === true ? '' : String(value));
  }
  node.append(...children.filter((child) => child != null));
  return node;
}

/**
 * Finds an element that is always in the page.
 * @param {ParentNode} root
 * @param {string} id
 */
export const byId = (root, id) => /** @type {HTMLElement} */ (root.querySelector(`#${id}`));

/**
 * The time of day from a local ISO time.
 * @param {string} time such as 2026-11-24T14:00
 */
export const clock = (time) => time.slice(11, 16);
