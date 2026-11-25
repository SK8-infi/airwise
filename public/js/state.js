/**
 * Planner state and its transitions. Each transition is a pure function that returns a new
 * state, so the rules (what undo restores, which progress survives a refinement) are testable
 * without a browser, and the UI only saves and renders the result.
 */

/**
 * @typedef {import('./render.js').SavedPlan} SavedPlan
 * @typedef {{ current: SavedPlan | null, previous: SavedPlan | null }} PlanState the shown plan
 *   and the one it replaced, which undo restores
 * @typedef {'done' | 'applied' | 'adopted'} ProgressList routine steps done, indoor fixes
 *   applied, or swaps adopted
 */

/** @type {PlanState} */
export const EMPTY = Object.freeze({ current: null, previous: null });

/**
 * Identifies a routine step across refinements.
 * @param {{ time: string, activity: string }} step
 */
export const stepKey = ({ time, activity }) => `${time} ${activity}`;

/**
 * Shows a new plan and remembers the replaced one for undo. When refining, progress carries
 * over for routine steps, fixes and swaps that are still in the new plan.
 * @param {PlanState} state
 * @param {Pick<SavedPlan, 'profile' | 'plan'>} next
 * @param {{ keepProgress: boolean }} options
 * @returns {PlanState}
 */
export function replacePlan(state, { profile, plan }, { keepProgress }) {
  const from =
    keepProgress && state.current ? state.current : { done: [], applied: [], adopted: [] };
  /**
   * @param {string[]} kept
   * @param {string[]} present
   */
  const still = (kept, present) => kept.filter((key) => present.includes(key));
  return {
    current: {
      profile,
      plan,
      done: still(from.done, plan.routine.map(stepKey)),
      applied: still(
        from.applied,
        plan.indoor.map((fix) => fix.title),
      ),
      adopted: still(
        from.adopted,
        plan.swaps.map((swap) => swap.swap),
      ),
    },
    previous: state.current,
  };
}

/**
 * Restores the plan that the last request replaced. Undo is one step deep.
 * @param {PlanState} state
 * @returns {PlanState}
 */
export const undo = (state) => ({ current: state.previous, previous: null });

/**
 * Marks a routine step done, a fix applied or a swap adopted, or clears the mark.
 * @param {SavedPlan} saved
 * @param {{ list: ProgressList, value: string, checked: boolean }} mark which list, the step,
 *   fix or swap key, and whether it is now ticked
 * @returns {SavedPlan}
 */
export function setProgress(saved, { list, value, checked }) {
  const others = saved[list].filter((item) => item !== value);
  return { ...saved, [list]: checked ? [...others, value] : others };
}

/**
 * Carbon dioxide saved by the adopted swaps, and how many swaps are adopted.
 * @param {SavedPlan} saved
 * @returns {{ kgPerWeek: number, kgPerYear: number, count: number }}
 */
export function adoptedImpact({ plan, adopted }) {
  const chosen = plan.swaps.filter((swap) => adopted.includes(swap.swap));
  let kgPerWeek = 0;
  let kgPerYear = 0;
  for (const { impact } of chosen) {
    if (impact.kind !== 'co2') continue;
    kgPerWeek += impact.kgPerWeek;
    kgPerYear += impact.kgPerYear;
  }
  return { kgPerWeek: Math.round(kgPerWeek * 10) / 10, kgPerYear, count: chosen.length };
}
