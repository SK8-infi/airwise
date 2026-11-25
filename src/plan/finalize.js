/** Combines the validated AI plan with computed air facts and swap impacts. */

import { describeAir } from '../air/exposure.js';
import { impactOf } from './impact.js';

/**
 * Turns a validated AI plan into the response the UI renders: the routine in time order, live
 * air facts, and each swap with its computed impact. Swaps that would not help this household
 * (or repeat an earlier one) are dropped, so every number on screen comes from code.
 * @param {import('./schemas.js').Plan} plan
 * @param {object} context
 * @param {import('./schemas.js').Profile} context.profile
 * @param {import('../air/client.js').AirReport} context.report
 * @param {string} context.author the Gemini model that wrote the plan, or "rules"
 * @param {import('./screen.js').Finding[]} [context.screening] user text that read like AI
 *   instructions
 */
export function finalizePlan(plan, { profile, report, author, screening = [] }) {
  const now = report.current.time.slice(11, 16);
  const seen = new Set();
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
 * @param {string} time HH:MM
 * @param {string} now HH:MM
 */
function fromNow(time, now) {
  const minutes = (/** @type {string} */ hhmm) =>
    Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
  return (minutes(time) - minutes(now) + 24 * 60) % (24 * 60);
}

/** @typedef {ReturnType<typeof finalizePlan>} FinalPlan the plan as the API returns it */
