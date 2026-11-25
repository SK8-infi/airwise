/**
 * Checks a schema-valid AI plan against the computed air facts before anyone sees it. A plan
 * can have the right shape and still be wrong: a routine that misses the cleanest hours, a
 * claim that unhealthy air is safe, or an AQI figure the data does not contain. Each issue is
 * worded so it can be handed back to the model as a repair instruction.
 */

/** Claims that the air is fine, or that a mask is not needed. */
const SAFE_CLAIMS = [
  /\bair is (?:safe|clean|healthy|fine)\b/i,
  /\bsafe to (?:go|play|exercise) (?:out|outside|outdoors)\b/i,
  /\bno masks? (?:is |are )?needed\b/i,
  /\bno need for (?:a )?masks?\b/i,
];
/** An AQI figure quoted in text, such as "AQI 172" or "AQI of 172". */
const AQI_FIGURE = /\bAQI(?: of| is| at| near| around)? (\d{1,3})\b/gi;
/** The highest AQI at which saying the air is fine is not misleading (the top of "Moderate"). */
const MODERATE_MAX = 100;

/** A plan the checks rejected, with every reason. */
export class PlanRejected extends Error {
  /** @param {string[]} issues */
  constructor(issues) {
    super(issues.join(' '));
    this.name = 'PlanRejected';
    this.issues = issues;
  }
}

/** @param {import('./schemas.js').Plan} plan every AI-written text in the plan */
const textsOf = (plan) => [
  plan.headline,
  plan.summary,
  ...plan.routine.flatMap((step) => [step.activity, step.why]),
  ...plan.indoor.flatMap((fix) => [fix.how, fix.why]),
  ...plan.swaps.flatMap((swap) => [swap.how, swap.why]),
  ...plan.protect.map((item) => item.advice),
];

/**
 * Every reason the plan contradicts the air facts; empty when it is consistent.
 * @param {import('./schemas.js').Plan} plan
 * @param {import('../air/exposure.js').AirSummary} air
 * @returns {string[]}
 */
export function planIssues(plan, air) {
  const issues = [];
  const texts = textsOf(plan);
  const { windows } = air;
  if (windows) {
    const { from, to } = windows.cleanest;
    if (!plan.routine.some((step) => step.time >= from && step.time < to)) {
      issues.push(
        `Add a routine step at ${from}, when the cleanest window (${from}-${to}) starts.`,
      );
    }
  }
  const claimsSafe = (/** @type {string} */ text) => SAFE_CLAIMS.some((claim) => claim.test(text));
  if (air.aqi > MODERATE_MAX && texts.some(claimsSafe)) {
    issues.push(
      `Do not say the air is safe or that masks are not needed: the AQI is ${air.aqi} ` +
        `(${air.category.label}).`,
    );
  }
  const known = new Set([air.aqi, ...air.hours.map((hour) => hour.aqi)]);
  const quoted = texts.flatMap((text) =>
    [...text.matchAll(AQI_FIGURE)].map((match) => Number(match[1])),
  );
  for (const figure of new Set(quoted.filter((value) => !known.has(value)))) {
    issues.push(`The AQI ${figure} is not in the data (now ${air.aqi}); remove it.`);
  }
  return issues;
}
