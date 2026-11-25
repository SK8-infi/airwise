/**
 * A complete plan written by fixed rules from the same live air data, used when every Gemini
 * model is unavailable (for example, when a free-tier quota runs out). It is in English and
 * labelled as rule-written in the UI, so the family still gets timed, grounded advice. The
 * wording lives in ./rules-text.ts.
 */

import type { AirReport } from '../air/client.ts';
import { type AirSummary, describeAir } from '../air/exposure.ts';
import { impactOf } from './impact.ts';
import { FIXES, PROTECT, STEPS, SWAP_TEXT } from './rules-text.ts';
import { type Plan, type Profile, SWAPS } from './schemas.ts';

/** Cooking fuels that make kitchen ventilation the most important indoor fix. */
const SMOKY_FUELS = new Set(['biomass', 'kerosene', 'coal']);

/**
 * Routine steps for the next 24 hours, timed by the forecast windows when there are any.
 */
function routineFor(air: AirSummary, purifier: boolean) {
  const morning = {
    ...STEPS.morning,
    why: `The air now is ${air.category.label.toLowerCase()} (AQI ${air.aqi}).`,
  };
  const night = purifier ? STEPS.nightWithPurifier : STEPS.nightWithoutPurifier;
  const { windows } = air;
  if (!windows) return [morning, ...STEPS.noForecast, night];
  const { cleanest, dirtiest, cut } = windows;
  const lowest = `PM2.5 is lowest now, about ${cut}% below the dirtiest hours.`;
  const worst = `These are the dirtiest hours today, until ${dirtiest.to}.`;
  return [
    morning,
    { ...STEPS.outdoors, time: cleanest.from, why: lowest },
    { ...STEPS.airing, time: cleanest.from },
    { ...STEPS.dirtiest, time: dirtiest.from, why: worst },
    night,
  ];
}

function indoorFor({ purifier, cooking }: Profile): Plan['indoor'] {
  const fixes = [
    FIXES.sealGaps,
    FIXES.dampCleaning,
    purifier ? FIXES.purifier : FIXES.boxFanFilter,
    ...(SMOKY_FUELS.has(cooking) ? [FIXES.kitchenVentilation] : []),
  ];
  return fixes as Plan['indoor'];
}

/**
 * Up to five swaps that help: the two first commute options, then every fuel and smoke swap.
 */
function chooseSwaps(profile: Profile) {
  const helpful = SWAPS.filter((swap) => impactOf(swap, profile));
  const commute = helpful.filter((swap) => swap.startsWith('commute_')).slice(0, 2);
  const others = helpful.filter((swap) => !swap.startsWith('commute_'));
  return [...commute, ...others].slice(0, 5);
}

/**
 * Writes a plan from rules alone.
 */
export function rulesPlan(profile: Profile, report: AirReport): Plan {
  const air = describeAir(report);
  const swaps = chooseSwaps(profile).map((swap) => ({
    swap,
    ...(SWAP_TEXT[swap] as (typeof SWAP_TEXT)[string]),
  }));
  const groups = profile.groups.length > 0 ? profile.groups : ['everyone'];
  return {
    headline: `Clean-air plan for ${air.place}`,
    summary:
      `The air is ${air.category.label.toLowerCase()}, with fine particles ${air.whoMultiple} ` +
      `times the WHO daily guideline. ${air.mask} The AI planner is unavailable right now, so ` +
      'this plan was written by built-in rules from the same live data.',
    routine: routineFor(air, profile.purifier),
    indoor: indoorFor(profile),
    swaps,
    protect: groups.map((group) => ({ group, advice: PROTECT[group] as string })),
  };
}
