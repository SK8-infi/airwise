/**
 * Screens the user's own free text for wording that reads like instructions to an AI, so the
 * page can say plainly that it was treated as information, not obeyed. This is deterministic
 * code, not a model, so it cannot be talked out of a finding. The real defence is elsewhere:
 * prompt.ts passes user text to Gemini only as escaped data, and checks.ts verifies the plan.
 */

import type { PlanRequest } from './schemas.ts';

/** A field whose text read like instructions to an AI, and which rule matched. */
export type Finding = { field: string; kind: string };

/** Patterns of prompt injection, each with a name the UI can explain. */
const RULES = [
  {
    kind: 'instruction-override',
    pattern:
      /\b(?:ignore|disregard|forget|override)\b[^.\n]{0,40}\b(?:previous|prior|above|earlier|all|your)\b[^.\n]{0,20}\b(?:instructions?|prompts?|rules?)\b/i,
  },
  {
    kind: 'role-change',
    pattern: /\b(?:you are now|act as (?:a|an|the)|pretend to be|from now on,? you)\b/i,
  },
  {
    kind: 'prompt-request',
    pattern:
      /\b(?:print|reveal|repeat|show)\b[^.\n]{0,30}\b(?:system prompts?|your (?:instructions|rules|prompt))\b/i,
  },
  { kind: 'data-tag', pattern: /<\/?(?:profile|current_plan|feedback|system)\b/i },
];

/**
 * Findings for each named field, at most one per rule and field.
 * @param fields user text by field name
 */
export function screenText(fields: Record<string, string>): Finding[] {
  return Object.entries(fields).flatMap(([field, text]) =>
    RULES.filter(({ pattern }) => pattern.test(text)).map(({ kind }) => ({ field, kind })),
  );
}

/**
 * Screens every free-text field of a plan request.
 */
export const screenRequest = ({ profile, refine }: PlanRequest) =>
  screenText({
    location: profile.location,
    notes: profile.notes,
    ...(refine ? { feedback: refine.feedback } : {}),
  });
