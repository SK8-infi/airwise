/**
 * Runtime shape checks for data the browser did not create: API responses and saved plans.
 * The server validates everything with Zod; these guards stop a misbehaving proxy, an older
 * version or a tampered browser storage entry from feeding the UI data it cannot render.
 */

import type { FinalPlan } from '../src/plan/finalize.ts';
import type { SavedPlan } from './state.ts';

/** An object whose fields have not been checked yet. */
type Fields = Record<string, unknown>;

const isText = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number => Number.isFinite(value);
const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null;

/** Whether a value is a list of objects that each pass `check`. */
const isListOf = (value: unknown, check: (item: Fields) => boolean): boolean =>
  Array.isArray(value) && value.every((item) => isObject(item) && check(item));

const isTextList = (list: unknown): boolean => Array.isArray(list) && list.every(isText);

const isAir = (air: unknown): boolean =>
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

/** Whether parsed JSON of unknown shape is a plan the UI can render. */
export function isPlan(value: unknown): value is FinalPlan {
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

/** Whether parsed JSON of unknown shape is a saved plan this version can show. */
export function isSavedPlan(value: unknown): value is SavedPlan {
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
