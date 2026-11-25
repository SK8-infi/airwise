/**
 * Builds the checklist items of a plan: routine steps with calendar links, indoor fixes with
 * cost and effort, and swaps with their computed impact and working. Text only, never HTML.
 */

import { calendarLink } from './calendar.js';
import { clock, el, NUMBER_FORMAT } from './dom.js';
import { stepKey } from './state.js';

/**
 * @typedef {import('./render.js').SavedPlan} SavedPlan
 * @typedef {import('./render.js').FinalPlan} FinalPlan
 * @typedef {FinalPlan['swaps'][number]['impact']} Impact
 */

/** @type {Record<string, string>} */
const COST_LABELS = { free: 'Free', low: 'Low cost', medium: 'Medium cost', high: 'Higher cost' };
/** @type {Record<string, string>} */
const EFFORT_LABELS = { easy: 'Easy', moderate: 'Some effort', hard: 'Big change' };

/**
 * The language of the plan's AI-written text: rule-written plans are always in English.
 * @param {SavedPlan} saved
 */
export const planLanguage = ({ plan, profile }) =>
  plan.author === 'rules' ? 'en' : profile.language;

/**
 * A routine step with a link to add it to Google Calendar.
 * @param {FinalPlan['routine'][number]} step
 * @param {number} index
 * @param {SavedPlan} saved
 */
export function routineItem(step, index, saved) {
  const lang = planLanguage(saved);
  const tomorrow = step.time < clock(saved.plan.air.time);
  const value = stepKey(step);
  const checked = saved.done.includes(value);
  const item = checkItem({ name: 'routine', index, value, checked, lang }, [
    el('time', { datetime: step.time }, step.time),
    tomorrow ? el('span', { class: 'badge', lang: 'en' }, 'Tomorrow') : null,
    el('strong', {}, step.activity),
    el('span', { class: 'why' }, step.why),
  ]);
  item.append(reminder(step, saved.plan.air, lang));
  return item;
}

/**
 * An indoor fix with its cost and effort.
 * @param {FinalPlan['indoor'][number]} fix
 * @param {number} index
 * @param {SavedPlan} saved
 */
export function fixItem(fix, index, saved) {
  const checked = saved.applied.includes(fix.title);
  const lang = planLanguage(saved);
  return checkItem({ name: 'fix', index, value: fix.title, checked, lang }, [
    el('strong', {}, fix.title),
    el('span', { class: 'badge' }, COST_LABELS[fix.cost]),
    el('span', { class: 'badge' }, EFFORT_LABELS[fix.effort]),
    el('span', { class: 'how' }, fix.how),
    el('span', { class: 'why' }, fix.why),
  ]);
}

/**
 * A swap with its computed impact and, outside the checkbox label, how it was worked out.
 * @param {FinalPlan['swaps'][number]} swap
 * @param {number} index
 * @param {SavedPlan} saved
 */
export function swapItem(swap, index, saved) {
  const checked = saved.adopted.includes(swap.swap);
  const lang = planLanguage(saved);
  const item = checkItem({ name: 'swap', index, value: swap.swap, checked, lang }, [
    el('strong', {}, swap.title),
    el('span', { class: 'impact', lang: 'en' }, describeImpact(swap.impact)),
    el('span', { class: 'how' }, swap.how),
    el('span', { class: 'why' }, swap.why),
  ]);
  const { impact } = swap;
  if (impact.kind === 'source') return item;
  item.append(
    el(
      'details',
      { class: 'working' },
      el('summary', {}, 'How this was worked out'),
      impact.kind === 'co2' ? el('p', {}, impact.formula) : null,
      el('ul', {}, ...impact.sources.map((source) => el('li', {}, source))),
    ),
  );
  return item;
}

/**
 * The computed effect of a swap, in plain words.
 * @param {Impact} impact
 */
export function describeImpact(impact) {
  if (impact.kind === 'co2') {
    const scope =
      impact.people > 1 ? ` if all ${NUMBER_FORMAT.format(impact.people)} people switch` : '';
    return (
      `Saves about ${NUMBER_FORMAT.format(impact.kgPerWeek)} kg of CO₂ a week ` +
      `(${NUMBER_FORMAT.format(impact.kgPerYear)} kg a year)${scope}.`
    );
  }
  if (impact.kind === 'smoke') return `Indoor smoke: ${impact.from} → ${impact.to}.`;
  return impact.effect;
}

/**
 * A link that adds a routine step to Google Calendar.
 * @param {FinalPlan['routine'][number]} step
 * @param {FinalPlan['air']} air
 * @param {string} lang
 */
function reminder(step, air, lang) {
  return el(
    'a',
    { class: 'reminder', href: calendarLink(step, air), target: '_blank', rel: 'noopener' },
    'Add to Google Calendar',
    el('span', { class: 'visually-hidden' }, ': ', el('span', { lang }, step.activity)),
    el('span', { class: 'visually-hidden' }, ' (opens in a new tab)'),
  );
}

/**
 * A checklist item: a checkbox whose label holds the given parts.
 * @param {{ name: string, index: number, value: string, checked: boolean, lang: string }} item
 *   the progress list it updates, its position, the key stored when ticked, whether it is
 *   ticked, and the language of its AI-written parts
 * @param {(HTMLElement | null)[]} parts null parts are skipped
 */
function checkItem({ name, index, value, checked, lang }, parts) {
  const id = `${name}-${index}`;
  return el(
    'li',
    {},
    el('input', { type: 'checkbox', id, name, value, checked }),
    el('label', { for: id, lang }, ...parts),
  );
}
