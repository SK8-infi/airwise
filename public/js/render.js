/**
 * Renders a plan into the results section. Nodes are built with text content only, never
 * HTML strings, so neither AI nor user text can inject markup (and Trusted Types holds).
 */

import { calendarLink } from './calendar.js';
import { byId, clock, el, NUMBER_FORMAT } from './dom.js';
import { renderAir } from './render-air.js';
import { adoptedImpact, stepKey } from './state.js';

/**
 * @typedef {import('../../src/plan/finalize.js').FinalPlan} FinalPlan
 * A plan as the API returns it, with the profile that produced it and the user's progress.
 * @typedef {{
 *   profile: import('../../src/plan/schemas.js').Profile,
 *   plan: FinalPlan,
 *   done: string[],
 *   applied: string[],
 *   adopted: string[],
 * }} SavedPlan
 * @typedef {FinalPlan['swaps'][number]['impact']} Impact
 */

/** @type {Record<string, string>} */
const GROUP_LABELS = {
  children: 'Children',
  elderly: 'Older adults',
  pregnant: 'Pregnancy',
  respiratory: 'Asthma and lung conditions',
  heart: 'Heart conditions',
  outdoor_workers: 'Outdoor workers',
  everyone: 'Everyone',
};
/** @type {Record<string, string>} how the notice names each screened field */
const FIELD_NAMES = { location: 'city', notes: 'notes', feedback: 'feedback' };
/** @type {Record<string, string>} */
const COST_LABELS = { free: 'Free', low: 'Low cost', medium: 'Medium cost', high: 'Higher cost' };
/** @type {Record<string, string>} */
const EFFORT_LABELS = { easy: 'Easy', moderate: 'Some effort', hard: 'Big change' };

/**
 * Fills the results section. AI-written text is tagged with the plan's language so screen
 * readers pronounce it correctly (WCAG 3.1.2); computed facts stay in the page's language.
 * @param {HTMLElement} root the results section
 * @param {SavedPlan} saved
 */
export function renderPlan(root, saved) {
  const { plan } = saved;
  const lang = planLanguage(saved);
  const part = (/** @type {string} */ id) => byId(root, id);

  part('plan-place').textContent = plan.air.place;
  part('plan-title').replaceChildren(el('span', { lang }, plan.headline));
  part('plan-summary').replaceChildren(el('span', { lang }, plan.summary));
  part('plan-author').textContent = describeAuthor(plan.author);
  const screened = [...new Set(plan.screening.map((finding) => FIELD_NAMES[finding.field]))];
  part('plan-screening').hidden = screened.length === 0;
  part('plan-screening').textContent =
    `Some of your ${screened.join(' and ')} read like instructions to an AI. AirWise ` +
    'treated it as information about you, not as instructions, and checked the plan against ' +
    'the live data.';
  renderAir(root, plan.air);
  part('routine-list').replaceChildren(
    ...plan.routine.map((step, index) => routineItem(step, index, saved)),
  );
  part('fix-list').replaceChildren(
    ...plan.indoor.map((fix, index) =>
      checkItem('fix', index, fix.title, saved.applied, lang, [
        el('strong', {}, fix.title),
        el('span', { class: 'badge' }, COST_LABELS[fix.cost]),
        el('span', { class: 'badge' }, EFFORT_LABELS[fix.effort]),
        el('span', { class: 'how' }, fix.how),
        el('span', { class: 'why' }, fix.why),
      ]),
    ),
  );
  part('swap-list').replaceChildren(
    ...plan.swaps.map((swap, index) => swapItem(swap, index, saved)),
  );
  part('protect-list').replaceChildren(
    ...plan.protect.map((item) =>
      el('li', {}, el('strong', {}, GROUP_LABELS[item.group]), el('p', { lang }, item.advice)),
    ),
  );
  renderProgress(root, saved);
}

/**
 * The language of the plan's AI-written text: rule-written plans are always in English.
 * @param {SavedPlan} saved
 */
const planLanguage = ({ plan, profile }) => (plan.author === 'rules' ? 'en' : profile.language);

/**
 * A routine step with a link to add it to Google Calendar.
 * @param {FinalPlan['routine'][number]} step
 * @param {number} index
 * @param {SavedPlan} saved
 */
function routineItem(step, index, saved) {
  const lang = planLanguage(saved);
  const tomorrow = step.time < clock(saved.plan.air.time);
  const item = checkItem('routine', index, stepKey(step), saved.done, lang, [
    el('time', { datetime: step.time }, step.time),
    tomorrow ? el('span', { class: 'badge', lang: 'en' }, 'Tomorrow') : null,
    el('strong', {}, step.activity),
    el('span', { class: 'why' }, step.why),
  ]);
  item.append(reminder(step, saved.plan.air, lang));
  return item;
}

/**
 * Says who wrote the plan, so a rule-written plan is never mistaken for an AI one.
 * @param {string} author a Gemini model ID, or "rules"
 */
function describeAuthor(author) {
  return author === 'rules'
    ? 'Google Gemini is unavailable right now, so built-in rules wrote this plan from the same ' +
        'live air data. It is in English.'
    : `Written by Google Gemini (${author}) from live air data. Every number is calculated ` +
        'by AirWise, not the AI.';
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
 * A swap with its computed impact and, outside the checkbox label, how it was worked out.
 * @param {FinalPlan['swaps'][number]} swap
 * @param {number} index
 * @param {SavedPlan} saved
 */
function swapItem(swap, index, saved) {
  const item = checkItem('swap', index, swap.swap, saved.adopted, planLanguage(saved), [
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
 * A checklist item: a checkbox whose label holds the given parts.
 * @param {string} name which progress list the checkbox updates
 * @param {number} index
 * @param {string} value key stored when checked
 * @param {string[]} checkedValues
 * @param {string} lang language of the AI-written parts
 * @param {(HTMLElement | null)[]} parts null parts are skipped
 */
function checkItem(name, index, value, checkedValues, lang, parts) {
  const id = `${name}-${index}`;
  return el(
    'li',
    {},
    el('input', { type: 'checkbox', id, name, value, checked: checkedValues.includes(value) }),
    el('label', { for: id, lang }, ...parts),
  );
}

/**
 * Updates the progress lines and the combined impact of the chosen swaps.
 * @param {ParentNode} root the results section
 * @param {SavedPlan} saved
 */
export function renderProgress(root, saved) {
  const { plan, done, applied } = saved;
  const count = (/** @type {string[]} */ ticked, /** @type {string[]} */ keys) =>
    keys.filter((key) => ticked.includes(key)).length;
  byId(root, 'routine-progress').textContent =
    `${count(done, plan.routine.map(stepKey))} of ${plan.routine.length} steps done`;
  byId(root, 'fix-progress').textContent = `${count(
    applied,
    plan.indoor.map((fix) => fix.title),
  )} of ${plan.indoor.length} fixes in place`;
  byId(root, 'swap-tally').textContent = swapTally(adoptedImpact(saved), plan.swaps.length);
}

/**
 * @param {{ kgPerWeek: number, kgPerYear: number, count: number }} impact
 * @param {number} total
 */
function swapTally({ kgPerWeek, kgPerYear, count }, total) {
  if (count === 0) return 'Tick the swaps you will make to see their combined impact.';
  const effect =
    kgPerWeek > 0
      ? `saving about ${NUMBER_FORMAT.format(kgPerWeek)} kg of CO₂ a week ` +
        `(${NUMBER_FORMAT.format(kgPerYear)} kg a year).`
      : 'cutting smoke at home or nearby.';
  return `${count} of ${total} swaps chosen, ${effect}`;
}
