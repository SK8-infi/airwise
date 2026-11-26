/** Shared fixtures for the test suite. */

import type { GenerateContentConfig, GenerateContentResponse } from '@google/genai';
import type { AirClient, AirReport } from '../src/air/client.ts';
import type { GenAi } from '../src/plan/gemini.ts';
import type { Plan, Profile } from '../src/plan/schemas.ts';

/**
 * A valid household profile, with optional overrides. Overrides may be invalid on purpose (to
 * test validation), so they are not type-checked against Profile.
 */
export const validProfile = (overrides: Record<string, unknown> = {}): Profile =>
  ({
    location: 'New Delhi',
    audience: 'household',
    people: 4,
    groups: ['children', 'elderly'],
    commute: 'car_petrol',
    commuteKm: 12,
    commuteDays: 5,
    cooking: 'lpg',
    heating: 'kerosene',
    purifier: false,
    notes: 'Kids walk to school at 7:30',
    language: 'en',
    ...overrides,
  }) as Profile;

/**
 * PM2.5 through a typical winter-smog day: dirty mornings and evenings, a clean afternoon.
 * The cleanest waking 3-hour window starts at 13:00 (38, 36, 40) and the dirtiest at 19:00.
 */
const DAY_PM25 = [
  90, 88, 86, 84, 82, 85, 95, 100, 96, 80, 65, 52, 44, 38, 36, 40, 55, 72, 88, 98, 100, 96, 94, 92,
];

/**
 * A live air report as src/air/client.ts returns it: 48 hourly readings from midnight, read at
 * 08:00.
 */
export const airReport = (overrides: Partial<AirReport> = {}): AirReport => ({
  place: 'New Delhi, National Capital Territory of Delhi, India',
  timezone: 'Asia/Kolkata',
  current: { time: '2026-11-24T08:00', aqi: 172, pm25: 61.5, pm10: 80.2 },
  hourly: [...DAY_PM25, ...DAY_PM25].map((pm25, i) => ({
    time: `2026-11-${24 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`,
    pm25,
    aqi: Math.round(pm25 * 1.6 + 30),
  })),
  ...overrides,
});

/** A plan as Gemini returns it, before air facts and impacts are added. */
export const aiPlan = (): Plan => ({
  headline: 'A safer smog day for your family',
  summary: 'The air is unhealthy this morning and cleaner after lunch. Keep windows shut early on.',
  routine: [
    { time: '13:00', activity: 'Open windows for 20 minutes', why: 'The air is cleanest now.' },
    { time: '07:30', activity: 'Masks on for the school walk', why: 'Morning smog is heavy.' },
    { time: '19:00', activity: 'Close windows and doors', why: 'Evening smog builds up.' },
    { time: '16:00', activity: 'Play outside for a short while', why: 'Still a cleaner hour.' },
  ],
  indoor: [
    {
      title: 'Seal window gaps',
      how: 'Use tape or a rolled towel.',
      cost: 'free',
      effort: 'easy',
      why: 'Keeps smoggy air out.',
    },
    {
      title: 'Wet-mop floors',
      how: 'Mop daily instead of sweeping.',
      cost: 'free',
      effort: 'easy',
      why: 'Traps settled dust.',
    },
    {
      title: 'Box-fan filter',
      how: 'Strap a filter to a fan.',
      cost: 'low',
      effort: 'moderate',
      why: 'Cleans the air in one room.',
    },
  ],
  swaps: [
    {
      swap: 'commute_metro',
      title: 'Take the metro',
      how: 'Ride the metro to work.',
      why: 'Fewer exhaust fumes.',
    },
    {
      swap: 'heating_electric',
      title: 'Switch to an electric heater',
      how: 'Retire the kerosene heater.',
      why: 'No more indoor fumes.',
    },
    {
      swap: 'cooking_lpg',
      title: 'Keep cooking on gas',
      how: 'Already done.',
      why: 'Not needed.',
    },
  ],
  protect: [
    { group: 'children', advice: 'Keep outdoor play short and wear masks outside.' },
    { group: 'elderly', advice: 'Stay indoors in the morning and evening.' },
  ],
});

/** One request the planner sent to Gemini. */
export interface AiCall {
  model: string;
  contents: string;
  config: GenerateContentConfig;
}

/** The fields of a Gemini response the planner reads; tests build them by hand. */
export interface FakeResponse {
  text?: string;
  candidates?: { finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

/**
 * Test double for the Google Gen AI client that records every request.
 * @param respond returns (or throws) the SDK response
 */
export function fakeAi(
  respond: (call: AiCall) => FakeResponse = () => ({ text: JSON.stringify(aiPlan()) }),
): GenAi & { calls: AiCall[] } {
  const calls: AiCall[] = [];
  return {
    calls,
    models: {
      generateContent: async (params) => {
        const call = params as AiCall;
        calls.push(call);
        return respond(call) as unknown as GenerateContentResponse;
      },
    },
  };
}

/** One lookup the planner asked the air client for. */
export interface AirCall {
  location: string;
  options?: { signal?: AbortSignal };
}

/**
 * Test double for the air-quality client.
 * @param respond returns (or throws) the report
 */
export function fakeAir(
  respond: () => AirReport = () => airReport(),
): AirClient & { calls: AirCall[] } {
  const calls: AirCall[] = [];
  return {
    calls,
    report: async (location, options) => {
      calls.push({ location, options });
      return respond();
    },
  };
}
