/** Zod schemas for requests and AI answers, the single source of every shape. */

import { z } from 'zod';

/** Languages a plan can be written in, keyed by BCP 47 tag. */

export const LANGUAGES: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  pt: 'Portuguese',
};

/** Who a plan is for: one household, or a community group planning together. */
export const AUDIENCES = ['household', 'neighbourhood', 'school', 'workplace', 'community_centre'];
/** The most people a single household plan supports; community groups can be far larger. */
export const MAX_HOUSEHOLD = 30;
/** How the main commuter in the household (or a typical member of a group) travels. */
export const COMMUTES = [
  'car_petrol',
  'car_diesel',
  'car_cng',
  'two_wheeler',
  'auto_rickshaw',
  'bus',
  'metro',
  'cycle_walk',
  'none',
];
/** Main cooking fuel at home. */
export const COOKING_FUELS = ['lpg', 'piped_gas', 'electric', 'biomass', 'kerosene', 'coal'];
/** Main way the home is heated in winter. */
export const HEATING = ['none', 'electric', 'gas', 'wood_coal', 'kerosene'];
/** People at home who need extra protection from polluted air. */
export const GROUPS = [
  'children',
  'elderly',
  'pregnant',
  'respiratory',
  'heart',
  'outdoor_workers',
];
/** Sustainable swaps Gemini may suggest; src/plan/impact.ts computes the effect of each. */
export const SWAPS = [
  'commute_metro',
  'commute_bus',
  'commute_carpool',
  'commute_cycle_walk',
  'commute_electric_two_wheeler',
  'commute_remote_day',
  'cooking_lpg',
  'cooking_electric',
  'heating_electric',
  'no_waste_burning',
  'no_incense_or_coils',
];
/** How much a fix costs. */
export const COSTS = ['free', 'low', 'medium', 'high'];
/** How much work a fix takes. */
export const EFFORTS = ['easy', 'moderate', 'hard'];

// Control characters other than tab, line feed and carriage return never belong in form input,
// nor do bidirectional overrides, which can make text display differently from what it says.
const CONTROL_CHAR = /(?![\t\n\r])\p{Cc}|[\u202A-\u202E\u2066-\u2069]/u;

const userText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer.`)
    .refine((value) => !CONTROL_CHAR.test(value), 'Remove unsupported control characters.');

/** What a household or community group tells AirWise about itself. */
export const ProfileSchema = z
  .strictObject({
    location: userText(100).min(2, 'Enter your city or town.'),
    audience: z.enum(AUDIENCES).default('household'),
    people: z
      .int('Enter a whole number of people.')
      .min(1, 'Enter at least one person.')
      .max(50_000, 'Plans support groups of up to 50,000 people.'),
    groups: z
      .array(z.enum(GROUPS))
      .max(GROUPS.length)
      .refine((list) => new Set(list).size === list.length, 'Choose each group once.')
      .default([]),
    commute: z.enum(COMMUTES),
    commuteKm: z
      .number('Enter the one-way distance as a number.')
      .min(0, 'The distance cannot be negative.')
      .max(200, 'Enter a one-way distance of 200 km or less.')
      .default(0),
    commuteDays: z
      .int('Enter a whole number of days.')
      .min(0, 'Enter 0 to 7 days.')
      .max(7, 'Enter 0 to 7 days.')
      .default(0),
    cooking: z.enum(COOKING_FUELS),
    heating: z.enum(HEATING),
    purifier: z.boolean().default(false),
    notes: userText(500).default(''),
    language: z.enum(Object.keys(LANGUAGES)).default('en'),
  })
  .refine((profile) => profile.audience !== 'household' || profile.people <= MAX_HOUSEHOLD, {
    message: `A household plan supports up to ${MAX_HOUSEHOLD} people. For more, choose a group.`,
    path: ['people'],
  });

/**
 * @param description guidance Gemini sees in the JSON Schema
 */
const aiText = (max: number, description: string) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !CONTROL_CHAR.test(value)) // AI text is screened like user text.
    .describe(description);

/**
 * The plan Gemini must return. It also validates plans that clients send back for refinement;
 * unknown keys (such as computed impact and air data) are stripped.
 */
export const PlanSchema = z.object({
  headline: aiText(100, 'Short, encouraging title for today’s clean-air plan'),
  summary: aiText(
    700,
    'Two or three sentences: what today’s air means for this household and the one most ' +
      'important thing to do',
  ),
  routine: z
    .array(
      z.object({
        time: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
          .describe('Local time of day, 24-hour HH:MM'),
        activity: aiText(160, 'What to do at this time'),
        why: aiText(220, 'How this lowers exposure or emissions'),
      }),
    )
    .min(4)
    .max(10),
  indoor: z
    .array(
      z.object({
        title: aiText(80, 'Short name of the indoor air fix'),
        how: aiText(240, 'How to do it in this home'),
        cost: z.enum(COSTS),
        effort: z.enum(EFFORTS),
        why: aiText(220, 'The direct effect on the air the family breathes indoors'),
      }),
    )
    .min(3)
    .max(6),
  swaps: z
    .array(
      z.object({
        swap: z.enum(SWAPS),
        title: aiText(80, 'Short name of the sustainable swap'),
        how: aiText(240, 'How this household can make the swap'),
        why: aiText(240, 'The direct effect on the family’s exposure and on the city’s air'),
      }),
    )
    .min(2)
    .max(5),
  protect: z
    .array(
      z.object({
        group: z.enum([...GROUPS, 'everyone']),
        advice: aiText(240, 'Practical protection advice for this group (not a diagnosis)'),
      }),
    )
    .min(1)
    .max(7),
});

/** Body of `POST /api/plan`: a new plan, or a refinement of an existing one. */
export const PlanRequestSchema = z.strictObject({
  profile: ProfileSchema,
  refine: z
    .strictObject({
      plan: PlanSchema,
      feedback: userText(400).min(3, 'Describe what you would like to change.'),
    })
    .optional(),
});

/**
 * JSON Schema for Gemini structured output, generated from PlanSchema so the two never drift.
 * Numeric bounds and patterns are dropped because they only add decoding complexity (which
 * Gemini may reject); Zod still enforces every constraint when the response is parsed.
 */
export const PLAN_JSON_SCHEMA = z.toJSONSchema(PlanSchema, {
  override: ({ jsonSchema }) => {
    delete jsonSchema.minimum;
    delete jsonSchema.maximum;
    delete jsonSchema.pattern;
  },
});
delete PLAN_JSON_SCHEMA.$schema;

/** A validated household or community profile. */
export type Profile = z.infer<typeof ProfileSchema>;
/** A plan as Gemini writes it, before computed facts are added. */
export type Plan = z.infer<typeof PlanSchema>;
/** A validated plan request: a profile, and a plan to refine with feedback. */
export type PlanRequest = z.infer<typeof PlanRequestSchema>;
