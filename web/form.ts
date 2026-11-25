/**
 * Form helpers: inline validation, error and status messages, and reading or filling values.
 * Errors are tied to fields with aria-describedby, so screen readers announce them on focus.
 */

import type { Profile } from '../src/plan/schemas.ts';

/** A form control that holds a single value. */
export type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** A named control: a single field, a radio group, or nothing by that name. */
export type Control = Field | RadioNodeList | null;

/** The named control (a RadioNodeList for radio groups). */
export const field = (form: HTMLFormElement, name: string): Control =>
  form.elements.namedItem(name) as Control;

/**
 * Validates with the browser's constraint API and shows its (localised) messages inline,
 * focusing the first invalid field.
 * @returns whether the form is valid
 */
export function validate(form: HTMLFormElement): boolean {
  const fields = ([...form.elements] as Field[]).filter((item) => item.willValidate);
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
 * @returns messages for fields this form cannot show, to report in its alert
 */
export function showFieldErrors(
  form: HTMLFormElement,
  fields: Record<string, string> = {},
): string[] {
  const elsewhere: string[] = [];
  let first: Field | undefined;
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
 * @returns the field, when an error is shown
 */
export function showFieldError(control: Control, message: string): Field | null {
  const item = control && 'id' in control ? control : null; // Radio groups have no error slot.
  const slot = item && document.getElementById(`${item.id}-error`);
  if (!item || !slot) return null;
  slot.textContent = message;
  if (message) item.setAttribute('aria-invalid', 'true');
  else item.removeAttribute('aria-invalid');
  return message ? item : null;
}

/**
 * Shows progress or an error in a form's live regions, and marks the form busy while a request
 * runs so it cannot be sent twice.
 */
export function setStatus(
  form: HTMLFormElement,
  { message = '', error = '', busy = false }: { message?: string; error?: string; busy?: boolean },
) {
  const part = (selector: string) => form.querySelector(selector) as HTMLElement;
  form.setAttribute('aria-busy', String(busy));
  part('[type="submit"]').setAttribute('aria-disabled', String(busy));
  part('[role="status"]').textContent = message;
  part('[role="alert"]').textContent = error;
}

/**
 * Reads the household form. The server validates every value, so the shape is only asserted.
 * Empty commute fields count as zero.
 */
export function readProfile(form: HTMLFormElement): Profile {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name));
  return {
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
  } as Profile;
}

/**
 * Restores a saved household into the form, including checkboxes and radio buttons.
 */
export function fillProfile(form: HTMLFormElement, profile: Profile) {
  for (const box of form.querySelectorAll('input[name="groups"]')) {
    const input = box as HTMLInputElement;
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
    const control = field(form, name) as Field | RadioNodeList;
    control.value = value;
  }
}
