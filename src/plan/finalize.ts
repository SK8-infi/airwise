/** Combines the validated AI plan with computed air facts and swap impacts. */

import type { AirReport } from '../air/client.ts';
import { type AirSummary, describeAir } from '../air/exposure.ts';
import { type Impact, impactOf } from './impact.ts';
import type { Plan, Profile } from './schemas.ts';
import type { Finding } from './screen.ts';

/** What the plan is for, where its facts come from and who wrote it. */
export interface PlanContext {
  profile: Profile;
  report: AirReport;
  /** The Gemini model that wrote the plan, or "rules". */
  author: string;
  /** User text that read like instructions to an AI. */
  screening?: Finding[];
}

/** The plan as the API returns it: the AI plan plus computed air facts and swap impacts. */
export type FinalPlan = Omit<Plan, 'swaps'> & {
  swaps: (Plan['swaps'][number] & { impact: Impact })[];
  air: AirSummary;
  author: string;
  screening: Finding[];
};

/**
 * Turns a validated AI plan into the response the UI renders: the routine in time order, live
 * air facts, and each swap with its computed impact. Swaps that would not help this household
 * (or repeat an earlier one) are dropped, so every number on screen comes from code.
 */
export function finalizePlan(
  plan: Plan,
  { profile, report, author, screening = [] }: PlanContext,
): FinalPlan {
  const now = report.current.time.slice(11, 16);
  const seen = new Set<string>();
  const swaps = plan.swaps.flatMap((swap) => {
    const impact = impactOf(swap.swap, profile);
    if (!impact || seen.has(swap.swap)) return [];
    seen.add(swap.swap);
    return [{ ...swap, impact }];
  });
  return {
    ...plan,
    routine: plan.routine.toSorted((a, b) => fromNow(a.time, now) - fromNow(b.time, now)),
    swaps,
    air: describeAir(report),
    author,
    screening,
  };
}

/**
 * Minutes from now until a time of day: times earlier than now are tomorrow, so the routine
 * reads in the order it will happen over the next 24 hours.
 * @param time HH:MM
 * @param now HH:MM
 */
function fromNow(time: string, now: string): number {
  const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
  return (minutes(time) - minutes(now) + 24 * 60) % (24 * 60);
}
