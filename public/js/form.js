/**
 * Form helpers: inline validation, error and status messages, and reading or filling values.
 * Errors are tied to fields with aria-describedby, so screen readers announce them on focus.
 */

/**
 * @typedef {import('../../src/plan/schemas.js').Profile} Profile
 * @typedef {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement} Field
 */

/**
 * @param {HTMLFormElement} form
 * @param {string} name
 * @returns {Field | RadioNodeList | null} the named control (a RadioNodeList for radio groups)
 */
export const field = (form, name) =>
  /** @type {Field | RadioNodeList | null} */ (form.elements.namedItem(name));

/**
 * Validates with the browser's constraint API and shows its (localised) messages inline,
 * focusing the first invalid field.
 * @param {HTMLFormElement} form
 * @returns {boolean} whether the form is valid
 */
export function validate(form) {
  const fields = /** @type {Field[]} */ ([...form.elements]).filter((item) => item.willValidate);
  for (const item of fields) {
    showFieldError(
      item,
      item.validity.valid ? '' : item.validationMessage || 'Please check this field.',
    );
  }
  const firstInvalid = fields.find((item) => !item.validity.valid);
  firstInvalid?.focus();
  return !firstInvalid;
}

/**
 * Shows server-side validation messages next to the matching fields and focuses the first.
 * @param {HTMLFormElement} form
 * @param {Record<string, string>} [fields]
 * @returns {string[]} messages for fields this form cannot show, to report in its alert
 */
export function showFieldErrors(form, fields = {}) {
  const elsewhere = [];
  let first;
  for (const [name, message] of Object.entries(fields)) {
    const shown = showFieldError(field(form, name), message);
    if (shown) first ??= shown;
    else elsewhere.push(message);
  }
  first?.focus();
  return elsewhere;
}

/**
 * Shows, or clears with an empty message, a field's inline error. The error element is
 * already referenced by the field's aria-describedby, so screen readers read it on focus.
 * @param {Field | RadioNodeList | null} control
 * @param {string} message
 * @returns {Field | null} the field, when an error is shown
 */
export function showFieldError(control, message) {
  const item = control && 'id' in control ? control : null; // Radio groups have no error slot.
  const slot = item && document.getElementById(`${item.id}-error`);
  if (!item || !slot) return null;
  slot.textContent = message;
  if (message) item.setAttribute('aria-invalid', 'true');
  else item.removeAttribute('aria-invalid');
  return message ? item : null;
}

/**
 * @param {HTMLFormElement} form
 * @param {{ message?: string, error?: string, busy?: boolean }} status
 */
export function setStatus(form, { message = '', error = '', busy = false }) {
  const part = (/** @type {string} */ selector) =>
    /** @type {HTMLElement} */ (form.querySelector(selector));
  form.setAttribute('aria-busy', String(busy));
  part('[type="submit"]').setAttribute('aria-disabled', String(busy));
  part('[role="status"]').textContent = message;
  part('[role="alert"]').textContent = error;
}

/**
 * Reads the household form. The server validates every value, so the shape is only asserted.
 * Empty commute fields count as zero.
 * @param {HTMLFormElement} form
 * @returns {Profile}
 */
export function readProfile(form) {
  const data = new FormData(form);
  const text = (/** @type {string} */ name) => String(data.get(name));
  return /** @type {Profile} */ ({
    location: text('location'),
    audience: text('audience'),
    people: Number(text('people')),
    groups: data.getAll('groups').map(String),
    commute: text('commute'),
    commuteKm: Number(text('commuteKm')),
    commuteDays: Number(text('commuteDays')),
    cooking: text('cooking'),
    heating: text('heating'),
    purifier: text('purifier') === 'yes',
    notes: text('notes'),
    language: text('language'),
  });
}

/**
 * Restores a saved household into the form, including checkboxes and radio buttons.
 * @param {HTMLFormElement} form
 * @param {Profile} profile
 */
export function fillProfile(form, profile) {
  for (const box of form.querySelectorAll('input[name="groups"]')) {
    const input = /** @type {HTMLInputElement} */ (box);
    input.checked = profile.groups.includes(input.value);
  }
  const values = {
    location: profile.location,
    audience: profile.audience,
    people: String(profile.people),
    commute: profile.commute,
    commuteKm: profile.commuteKm ? String(profile.commuteKm) : '',
    commuteDays: profile.commuteDays ? String(profile.commuteDays) : '',
    cooking: profile.cooking,
    heating: profile.heating,
    purifier: profile.purifier ? 'yes' : 'no',
    notes: profile.notes,
    language: profile.language,
  };
  for (const [name, value] of Object.entries(values)) {
    const control = /** @type {Field | RadioNodeList} */ (field(form, name));
    control.value = value;
  }
}
