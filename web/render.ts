/**
 * Renders a plan into the results section: its heading, the air card, the checklists and the
 * progress lines. Nodes are built with text content only, never HTML strings, so neither AI nor
 * user text can inject markup (and Trusted Types holds).
 */

import { byId, el, NUMBER_FORMAT } from './dom.ts';
import { renderAir } from './render-air.ts';
import { fixItem, planLanguage, routineItem, swapItem } from './render-items.ts';
import { adoptedImpact, type SavedPlan, stepKey } from './state.ts';

const GROUP_LABELS: Record<string, string> = {
  children: 'Children',
  elderly: 'Older adults',
  pregnant: 'Pregnancy',
  respiratory: 'Asthma and lung conditions',
  heart: 'Heart conditions',
  outdoor_workers: 'Outdoor workers',
  everyone: 'Everyone',
};
/** how the notice names each screened field */
const FIELD_NAMES: Record<string, string> = {
  location: 'city',
  notes: 'notes',
  feedback: 'feedback',
};

/**
 * Fills the results section. AI-written text is tagged with the plan's language so screen
 * readers pronounce it correctly (WCAG 3.1.2); computed facts stay in the page's language.
 * @param root the results section
 */
export function renderPlan(root: HTMLElement, saved: SavedPlan) {
  const { plan } = saved;
  const lang = planLanguage(saved);
  const fill = (id: string, items: Node[]) => byId(root, id).replaceChildren(...items);
  renderHead(root, saved);
  renderAir(root, plan.air);
  fill(
    'routine-list',
    plan.routine.map((step, index) => routineItem(step, index, saved)),
  );
  fill(
    'fix-list',
    plan.indoor.map((fix, index) => fixItem(fix, index, saved)),
  );
  fill(
    'swap-list',
    plan.swaps.map((swap, index) => swapItem(swap, index, saved)),
  );
  fill(
    'protect-list',
    plan.protect.map((item) =>
      el('li', {}, el('strong', {}, GROUP_LABELS[item.group]), el('p', { lang }, item.advice)),
    ),
  );
  renderProgress(root, saved);
}

/**
 * The plan's heading: place, title, summary, who wrote it, and a note when the user's own text
 * read like instructions to an AI.
 */
function renderHead(root: HTMLElement, saved: SavedPlan) {
  const { plan } = saved;
  const lang = planLanguage(saved);
  const part = (id: string) => byId(root, id);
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
}

/**
 * Says who wrote the plan, so a rule-written plan is never mistaken for an AI one.
 * @param author a Gemini model ID, or "rules"
 */
function describeAuthor(author: string) {
  return author === 'rules'
    ? 'Google Gemini is unavailable right now, so built-in rules wrote this plan from the same ' +
        'live air data. It is in English.'
    : `Written by Google Gemini (${author}) from live air data. Every number is calculated ` +
        'by AirWise, not the AI.';
}

/**
 * Updates the progress lines and the combined impact of the chosen swaps.
 * @param root the results section
 */
export function renderProgress(root: ParentNode, saved: SavedPlan) {
  const { plan, done, applied } = saved;
  const count = (ticked: string[], keys: string[]) =>
    keys.filter((key) => ticked.includes(key)).length;
  byId(root, 'routine-progress').textContent =
    `${count(done, plan.routine.map(stepKey))} of ${plan.routine.length} steps done`;
  byId(root, 'fix-progress').textContent = `${count(
    applied,
    plan.indoor.map((fix) => fix.title),
  )} of ${plan.indoor.length} fixes in place`;
  byId(root, 'swap-tally').textContent = swapTally(adoptedImpact(saved), plan.swaps.length);
}

function swapTally(
  { kgPerWeek, kgPerYear, count }: { kgPerWeek: number; kgPerYear: number; count: number },
  total: number,
) {
  if (count === 0) return 'Tick the swaps you will make to see their combined impact.';
  const effect =
    kgPerWeek > 0
      ? `saving about ${NUMBER_FORMAT.format(kgPerWeek)} kg of CO₂ a week ` +
        `(${NUMBER_FORMAT.format(kgPerYear)} kg a year).`
      : 'cutting smoke at home or nearby.';
  return `${count} of ${total} swaps chosen, ${effect}`;
}
