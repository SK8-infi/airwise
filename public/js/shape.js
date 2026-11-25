/**
 * Runtime shape checks for data the browser did not create: API responses and saved plans.
 * The server validates everything with Zod; these guards stop a misbehaving proxy, an older
 * version or a tampered browser storage entry from feeding the UI data it cannot render.
 */

/**
 * @typedef {import('./render.js').FinalPlan} FinalPlan
 * @typedef {import('./render.js').SavedPlan} SavedPlan
 */

/** @param {unknown} value */
const isText = (value) => typeof value === 'string';
/** @param {unknown} value */
const isNumber = (value) => Number.isFinite(value);
/**
 * @param {unknown} value
 * @returns {boolean} not a type guard, so values typed any stay any
 */
const isObject = (value) => typeof value === 'object' && value !== null;

/**
 * @param {unknown} value
 * @param {(item: Record<string, any>) => boolean} check applied to every item
 */
const isListOf = (value, check) =>
  Array.isArray(value) && value.every((item) => isObject(item) && check(item));

/** @param {unknown} list */
const isTextList = (list) => Array.isArray(list) && list.every(isText);

/** @param {any} air */
const isAir = (air) =>
  isObject(air) &&
  isText(air.place) &&
  isText(air.timezone) &&
  isText(air.time) &&
  isNumber(air.aqi) &&
  isNumber(air.pm25) &&
  isNumber(air.whoMultiple) &&
  isObject(air.category) &&
  isText(air.category.key) &&
  isText(air.mask) &&
  isListOf(air.hours, (hour) => isText(hour.time) && isNumber(hour.pm25) && isNumber(hour.aqi));

/**
 * @param {any} value parsed JSON of unknown shape
 * @returns {value is FinalPlan}
 */
export function isPlan(value) {
  return (
    isObject(value) &&
    isText(value.headline) &&
    isText(value.summary) &&
    isText(value.author) &&
    isListOf(value.screening, (finding) => isText(finding.field)) &&
    isListOf(value.routine, (step) => isText(step.time) && isText(step.activity)) &&
    isListOf(value.indoor, (fix) => isText(fix.title) && isText(fix.how)) &&
    isListOf(
      value.swaps,
      (swap) => isText(swap.swap) && isText(swap.title) && isObject(swap.impact),
    ) &&
    isListOf(value.protect, (item) => isText(item.group) && isText(item.advice)) &&
    isAir(value.air)
  );
}

/**
 * @param {any} value parsed JSON of unknown shape
 * @returns {value is SavedPlan}
 */
export function isSavedPlan(value) {
  return (
    isObject(value) &&
    isPlan(value.plan) &&
    isObject(value.profile) &&
    isText(value.profile.location) &&
    isTextList(value.done) &&
    isTextList(value.applied) &&
    isTextList(value.adopted)
  );
}
