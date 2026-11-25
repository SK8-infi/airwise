/**
 * Planner state and its transitions. Each transition is a pure function that returns a new
 * state, so the rules (what undo restores, which progress survives a refinement) are testable
 * without a browser, and the UI only saves and renders the result.
 */

import type { FinalPlan } from '../src/plan/finalize.ts';
import type { Profile } from '../src/plan/schemas.ts';

/** A plan as the API returns it, with the profile that produced it and the user's progress. */
export interface SavedPlan {
  profile: Profile;
  plan: FinalPlan;
  /** Routine steps done (see stepKey). */
  done: string[];
  /** Titles of indoor fixes in place. */
  applied: string[];
  /** Swaps the user will make. */
  adopted: string[];
}

/** The plan on screen, and the one it replaced (for undo). */
export interface PlanState {
  current: SavedPlan | null;
  previous: SavedPlan | null;
}

/** The progress lists a checkbox can update. */
export type ProgressList = 'done' | 'applied' | 'adopted';

/** No plan yet. */
export const EMPTY: PlanState = Object.freeze({ current: null, previous: null });

/**
 * Identifies a routine step across refinements.
 */
export const stepKey = ({ time, activity }: { time: string; activity: string }) =>
  `${time} ${activity}`;

/**
 * Shows a new plan and remembers the replaced one for undo. When refining, progress carries
 * over for routine steps, fixes and swaps that are still in the new plan.
 */
export function replacePlan(
  state: PlanState,
  { profile, plan }: Pick<SavedPlan, 'profile' | 'plan'>,
  { keepProgress }: { keepProgress: boolean },
): PlanState {
  const from =
    keepProgress && state.current ? state.current : { done: [], applied: [], adopted: [] };
  const still = (kept: string[], present: string[]) => kept.filter((key) => present.includes(key));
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
 */
export const undo = (state: PlanState): PlanState => ({ current: state.previous, previous: null });

/**
 * Marks a routine step done, a fix applied or a swap adopted, or clears the mark.
 * @param mark which list, the step,
 *   fix or swap key, and whether it is now ticked
 */
export function setProgress(
  saved: SavedPlan,
  { list, value, checked }: { list: ProgressList; value: string; checked: boolean },
): SavedPlan {
  const others = saved[list].filter((item) => item !== value);
  return { ...saved, [list]: checked ? [...others, value] : others };
}

/**
 * Carbon dioxide saved by the adopted swaps, and how many swaps are adopted.
 */
export function adoptedImpact({ plan, adopted }: SavedPlan): {
  kgPerWeek: number;
  kgPerYear: number;
  count: number;
} {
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
