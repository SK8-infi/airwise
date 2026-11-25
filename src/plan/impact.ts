/**
 * The direct impact of each sustainable swap, computed from the household's or group's own
 * inputs. Every factor says where it comes from: a published figure or a stated assumption.
 * Indoor smoke levels follow WHO guidance on household air pollution, which ranks solid fuels
 * and kerosene as the most polluting.
 */

import type { Profile } from './schemas.ts';

/** Kilograms of CO2-equivalent per person per kilometre, and where the figure comes from. */
export interface Factor {
  kg: number;
  label: string;
  source: string;
}

/** How much smoke a fuel puts into the home. */
type SmokeLevel = 'none' | 'low' | 'high';

/** The computed effect of a swap: CO2 saved, a change in indoor smoke, or a source removed. */
export type Impact =
  | {
      kind: 'co2';
      kgPerWeek: number;
      kgPerYear: number;
      people: number;
      formula: string;
      sources: string[];
    }
  | { kind: 'smoke'; from: SmokeLevel; to: SmokeLevel; sources: string[] }
  | { kind: 'source'; effect: string };

/** A per-person CO2 saving, with its working and where each factor comes from. */
interface Saving {
  perPersonWeek: number;
  working: string;
  sources: string[];
}

const DEFRA = 'Published: UK DEFRA 2024 greenhouse gas conversion factors, rounded';

/** Emission factor for each way of getting around, keyed like COMMUTES. */
export const COMMUTE_FACTORS: Record<string, Factor> = {
  car_petrol: { kg: 0.16, label: 'petrol car', source: DEFRA },
  car_diesel: { kg: 0.17, label: 'diesel car', source: DEFRA },
  car_cng: { kg: 0.13, label: 'CNG car', source: 'Assumption: about 20% below a petrol car' },
  two_wheeler: {
    kg: 0.08,
    label: 'scooter or motorbike',
    source: 'Assumption: a typical 100–125 cc two-wheeler',
  },
  auto_rickshaw: {
    kg: 0.07,
    label: 'auto-rickshaw',
    source: 'Assumption: a CNG auto-rickshaw shared by two or three passengers',
  },
  bus: { kg: 0.08, label: 'bus', source: 'Assumption: a city bus with typical Indian occupancy' },
  metro: { kg: 0.03, label: 'metro', source: `${DEFRA} (light rail and tram)` },
  electric_two_wheeler: {
    kg: 0.03,
    label: 'electric two-wheeler',
    source: 'Assumption: about 35 Wh per km on a grid emitting about 0.7 kg CO₂ per kWh',
  },
  cycle_walk: { kg: 0, label: 'cycling or walking', source: 'No exhaust emissions' },
  none: { kg: 0, label: 'no commute', source: 'No commute' },
};

/** Smoke each cooking fuel puts into the home. */
export const COOKING_SMOKE: Record<string, SmokeLevel> = {
  lpg: 'low',
  piped_gas: 'low',
  electric: 'none',
  biomass: 'high',
  kerosene: 'high',
  coal: 'high',
};

/** Smoke each way of heating puts into the home. */
export const HEATING_SMOKE: Record<string, SmokeLevel> = {
  none: 'none',
  electric: 'none',
  gas: 'low',
  wood_coal: 'high',
  kerosene: 'high',
};

const SMOKE_SOURCE = 'WHO guidance on household air pollution';
const SMOKE_RANK: SmokeLevel[] = ['none', 'low', 'high'];

/** The commute each commute swap moves to. */
const COMMUTE_TARGETS: Record<string, string> = {
  commute_metro: 'metro',
  commute_bus: 'bus',
  commute_cycle_walk: 'cycle_walk',
  commute_electric_two_wheeler: 'electric_two_wheeler',
};
const CARS = new Set(['car_petrol', 'car_diesel', 'car_cng']);
const CARPOOL_SOURCE = 'Assumption: two people share each car journey';

/** Swaps that remove a source of smoke. */
const SOURCE_EFFECTS: Record<string, string> = {
  no_waste_burning:
    'Removes one of the biggest sources of toxic winter smoke in the neighbourhood.',
  no_incense_or_coils: 'Removes a common indoor source of fine particles and irritating smoke.',
};

const NUMBER = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });

const oneDecimal = (value: number): number => Math.round(value * 10) / 10;

/** The factor for a commute key: one of COMMUTES, or electric_two_wheeler. */
const factorOf = (key: string): Factor => COMMUTE_FACTORS[key] as Factor;

/**
 * A CO2 saving for one person, scaled to the whole group when the plan is for a community.
 * @param people 1 for a household, otherwise the group's size
 */
function co2({ perPersonWeek, working, sources }: Saving, people: number): Impact {
  const kgPerWeek = oneDecimal(perPersonWeek * people);
  const scaled =
    people > 1 ? `, × ${NUMBER.format(people)} people = ${NUMBER.format(kgPerWeek)} kg a week` : '';
  return {
    kind: 'co2',
    kgPerWeek,
    kgPerYear: Math.round(perPersonWeek * people * 52),
    people,
    formula: `${working} = ${NUMBER.format(perPersonWeek)} kg CO₂ a week${scaled}`,
    sources,
  };
}

/**
 * The change in indoor smoke from swapping a fuel, or null unless the swap means less smoke.
 * @param levels smoke level of each fuel
 * @param fuel the fuel used now
 * @param to the smoke level after the swap
 */
function smoke(levels: Record<string, SmokeLevel>, fuel: string, to: SmokeLevel): Impact | null {
  const from = levels[fuel] as SmokeLevel;
  return SMOKE_RANK.indexOf(to) < SMOKE_RANK.indexOf(from)
    ? { kind: 'smoke', from, to, sources: [SMOKE_SOURCE] }
    : null;
}

/** The CO2 effect of a commute swap, or null when it would not help. */
function commuteImpact(
  swap: string,
  { commute, commuteKm, commuteDays, audience, people }: Profile,
): Impact | null {
  const from = factorOf(commute);
  const group = audience === 'household' ? 1 : people;
  const trips = `${commuteKm} km × 2 trips`;
  const target = COMMUTE_TARGETS[swap];
  if (target) {
    const to = factorOf(target);
    const saved = commuteKm * 2 * commuteDays * (from.kg - to.kg);
    const working = `${trips} × ${commuteDays} days × (${from.kg} ${from.label} − ${to.kg} ${to.label}) kg/km`;
    const sources = [from.source, to.source];
    return saved > 0 ? co2({ perPersonWeek: saved, working, sources }, group) : null;
  }
  if (swap === 'commute_carpool') {
    if (!CARS.has(commute) || commuteKm * commuteDays === 0) return null;
    const working = `${trips} × ${commuteDays} days × ${from.kg} kg/km ÷ 2`;
    const saved = commuteKm * 2 * commuteDays * from.kg * 0.5;
    return co2({ perPersonWeek: saved, working, sources: [from.source, CARPOOL_SOURCE] }, group);
  }
  // A remote day saves one day's two trips.
  if (commuteDays === 0 || commuteKm * from.kg === 0) return null;
  const working = `${trips} × ${from.kg} kg/km`;
  return co2({ perPersonWeek: commuteKm * 2 * from.kg, working, sources: [from.source] }, group);
}

/**
 * The effect of a swap for this household or group, or null when it would not help (for
 * example, "take the metro" for someone who already does).
 * @param swap one of SWAPS
 */
export function impactOf(swap: string, profile: Profile): Impact | null {
  if (swap.startsWith('commute_')) return commuteImpact(swap, profile);
  switch (swap) {
    case 'cooking_lpg':
      return smoke(COOKING_SMOKE, profile.cooking, 'low');
    case 'cooking_electric':
      return smoke(COOKING_SMOKE, profile.cooking, 'none');
    case 'heating_electric':
      return smoke(HEATING_SMOKE, profile.heating, 'none');
    default:
      return { kind: 'source', effect: SOURCE_EFFECTS[swap] as string };
  }
}
