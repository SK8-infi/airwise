/**
 * A complete plan written by fixed rules from the same live air data, used when every Gemini
 * model is unavailable (for example, when a free-tier quota runs out). It is in English and
 * labelled as rule-written in the UI, so the family still gets timed, grounded advice.
 */

import { describeAir } from '../air/exposure.js';
import { impactOf } from './impact.js';
import { SWAPS } from './schemas.js';

/** @type {Record<string, { title: string, how: string, why: string }>} */
const SWAP_TEXT = {
  commute_metro: {
    title: 'Take the metro',
    how: 'Use the metro or train for the regular commute.',
    why: 'Fewer car trips mean less exhaust on your street and lower emissions.',
  },
  commute_bus: {
    title: 'Take the bus',
    how: 'Use the bus for the regular commute.',
    why: 'One bus replaces many private vehicles on the road.',
  },
  commute_carpool: {
    title: 'Share the car',
    how: 'Share the commute with a colleague or neighbour.',
    why: 'Two people in one car halve the exhaust for each of them.',
  },
  commute_cycle_walk: {
    title: 'Walk or cycle short trips',
    how: 'Walk or cycle on days when the air is cleaner, away from main roads.',
    why: 'No exhaust at all, and side streets have less traffic smoke.',
  },
  commute_electric_two_wheeler: {
    title: 'Switch to an electric two-wheeler',
    how: 'Choose an electric scooter for the commute.',
    why: 'No tailpipe smoke where you ride, and lower emissions overall.',
  },
  commute_remote_day: {
    title: 'Work from home one day a week',
    how: 'Ask to work from home on the smoggiest day of the week.',
    why: 'You skip a day of traffic smoke and the trips that add to it.',
  },
  cooking_lpg: {
    title: 'Cook on LPG',
    how: 'Switch from solid fuel or kerosene to an LPG stove.',
    why: 'Far less smoke indoors, where your family breathes it most.',
  },
  cooking_electric: {
    title: 'Cook on induction',
    how: 'Use an induction or electric cooktop for daily cooking.',
    why: 'No flame means no combustion smoke in the kitchen.',
  },
  heating_electric: {
    title: 'Heat with electricity',
    how: 'Replace the brazier or kerosene heater with an electric heater.',
    why: 'Burning fuel indoors fills the room with fine particles and gases.',
  },
  no_waste_burning: {
    title: 'Never burn leaves or rubbish',
    how: 'Compost leaves and hand rubbish to the collection service.',
    why: 'Open burning is a major source of winter smoke in neighbourhoods.',
  },
  no_incense_or_coils: {
    title: 'Skip incense and mosquito coils',
    how: 'Use a net or an electric repellent instead of coils, and limit incense.',
    why: 'Both release fine particles indoors.',
  },
};

/** @type {Record<string, string>} */
const PROTECT = {
  children: 'Keep children indoors during the dirtiest hours and plan play in the cleanest.',
  elderly: 'Older adults should avoid early-morning walks when smog is thickest.',
  pregnant: 'Limit time outdoors and wear a well-fitted N95 or FFP2 mask when out.',
  respiratory: 'Keep inhalers close and follow your asthma or COPD action plan.',
  heart: 'Avoid hard exertion outdoors; stop and rest if you feel chest pain.',
  outdoor_workers: 'Wear an N95 or FFP2 mask at work and take breaks indoors.',
  everyone:
    'Keep time outdoors short when the air is poor, and see a doctor promptly for ' +
    'breathlessness, chest pain or a worsening cough.',
};

/**
 * @param {ReturnType<typeof describeAir>} air
 * @param {boolean} purifier
 */
function routineFor(air, purifier) {
  const night = {
    time: '21:00',
    activity: purifier
      ? 'Run the purifier in the bedroom overnight.'
      : 'Shut the bedroom door and windows for the night.',
    why: 'You breathe bedroom air for eight hours, so keep it the cleanest in the home.',
  };
  const morning = {
    time: '07:00',
    activity: 'Check the air before going out, and keep windows shut until it improves.',
    why: `The air now is ${air.category.label.toLowerCase()} (AQI ${air.aqi}).`,
  };
  const { windows } = air;
  if (!windows) {
    return [
      morning,
      {
        time: '12:00',
        activity: 'Keep outings short and wear a mask.',
        why: 'No forecast is available.',
      },
      {
        time: '18:00',
        activity: 'Stay indoors as evening smog builds.',
        why: 'Smog often thickens after sunset.',
      },
      night,
    ];
  }
  const { cleanest, dirtiest } = windows;
  return [
    morning,
    {
      time: cleanest.from,
      activity: 'Do outdoor errands, exercise or play now.',
      why: `PM2.5 is lowest now, about ${windows.cut}% below the dirtiest hours.`,
    },
    {
      time: cleanest.from,
      activity: 'Open windows for ten minutes to air out the home.',
      why: 'Swaps stale indoor air while the outdoor air is at its cleanest.',
    },
    {
      time: dirtiest.from,
      activity: 'Stay indoors with windows shut until this window passes.',
      why: `These are the dirtiest hours today, until ${dirtiest.to}.`,
    },
    night,
  ];
}

/**
 * @param {import('./schemas.js').Profile} profile
 * @returns {import('./schemas.js').Plan['indoor']}
 */
function indoorFor({ purifier, cooking }) {
  const fixes = [
    {
      title: 'Seal gaps',
      how: 'Close gaps around doors and windows with tape or a draught strip.',
      cost: 'low',
      effort: 'easy',
      why: 'Stops smoggy air leaking in.',
    },
    {
      title: 'Clean with a damp cloth',
      how: 'Wet-mop floors and dust with a damp cloth.',
      cost: 'free',
      effort: 'easy',
      why: 'Dry sweeping throws settled particles back into the air.',
    },
    purifier
      ? {
          title: 'Use your purifier well',
          how: 'Run it on high in the room you use most, with doors shut.',
          cost: 'free',
          effort: 'easy',
          why: 'A purifier cleans one closed room far better than a whole home.',
        }
      : {
          title: 'Build a box-fan filter',
          how: 'Tape a fine air filter to the back of a fan.',
          cost: 'low',
          effort: 'moderate',
          why: 'A cheap way to clean the air of one room.',
        },
  ];
  if (['biomass', 'kerosene', 'coal'].includes(cooking)) {
    fixes.push({
      title: 'Ventilate while cooking',
      how: 'Open the kitchen window and use an exhaust fan while cooking.',
      cost: 'free',
      effort: 'easy',
      why: 'Cooking smoke is the biggest indoor source in your home.',
    });
  }
  return /** @type {import('./schemas.js').Plan['indoor']} */ (fixes);
}

/**
 * Up to five swaps that help: the two first commute options, then every fuel and smoke swap.
 * @param {import('./schemas.js').Profile} profile
 */
function chooseSwaps(profile) {
  const helpful = SWAPS.filter((swap) => impactOf(swap, profile));
  const commute = helpful.filter((swap) => swap.startsWith('commute_')).slice(0, 2);
  const others = helpful.filter((swap) => !swap.startsWith('commute_'));
  return [...commute, ...others].slice(0, 5);
}

/**
 * Writes a plan from rules alone.
 * @param {import('./schemas.js').Profile} profile
 * @param {import('../air/client.js').AirReport} report
 * @returns {import('./schemas.js').Plan}
 */
export function rulesPlan(profile, report) {
  const air = describeAir(report);
  const swaps = chooseSwaps(profile).map((swap) => ({
    swap,
    .../** @type {typeof SWAP_TEXT[string]} */ (SWAP_TEXT[swap]),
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
    protect: groups.map((group) => ({ group, advice: /** @type {string} */ (PROTECT[group]) })),
  };
}
