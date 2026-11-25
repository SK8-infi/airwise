/**
 * The wording of rule-written plans (src/plan/rules.js): the text for each swap, routine step,
 * indoor fix and protection advice. Kept apart from the rules so the logic stays short and the
 * wording can change without touching it.
 */

/** @type {Record<string, { title: string, how: string, why: string }>} the text of each swap */
export const SWAP_TEXT = {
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

/** @type {Record<string, string>} advice for each vulnerable group, or everyone */
export const PROTECT = {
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

/** Fixed routine steps; the forecast steps are timed by the cleanest and dirtiest windows. */
export const STEPS = {
  morning: {
    time: '07:00',
    activity: 'Check the air before going out, and keep windows shut until it improves.',
  },
  nightWithPurifier: {
    time: '21:00',
    activity: 'Run the purifier in the bedroom overnight.',
    why: 'You breathe bedroom air for eight hours, so keep it the cleanest in the home.',
  },
  nightWithoutPurifier: {
    time: '21:00',
    activity: 'Shut the bedroom door and windows for the night.',
    why: 'You breathe bedroom air for eight hours, so keep it the cleanest in the home.',
  },
  noForecast: [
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
  ],
  outdoors: { activity: 'Do outdoor errands, exercise or play now.' },
  airing: {
    activity: 'Open windows for ten minutes to air out the home.',
    why: 'Swaps stale indoor air while the outdoor air is at its cleanest.',
  },
  dirtiest: { activity: 'Stay indoors with windows shut until this window passes.' },
};

/** Indoor fixes, picked by whether the home has a purifier and how it cooks. */
export const FIXES = {
  sealGaps: {
    title: 'Seal gaps',
    how: 'Close gaps around doors and windows with tape or a draught strip.',
    cost: 'low',
    effort: 'easy',
    why: 'Stops smoggy air leaking in.',
  },
  dampCleaning: {
    title: 'Clean with a damp cloth',
    how: 'Wet-mop floors and dust with a damp cloth.',
    cost: 'free',
    effort: 'easy',
    why: 'Dry sweeping throws settled particles back into the air.',
  },
  purifier: {
    title: 'Use your purifier well',
    how: 'Run it on high in the room you use most, with doors shut.',
    cost: 'free',
    effort: 'easy',
    why: 'A purifier cleans one closed room far better than a whole home.',
  },
  boxFanFilter: {
    title: 'Build a box-fan filter',
    how: 'Tape a fine air filter to the back of a fan.',
    cost: 'low',
    effort: 'moderate',
    why: 'A cheap way to clean the air of one room.',
  },
  kitchenVentilation: {
    title: 'Ventilate while cooking',
    how: 'Open the kitchen window and use an exhaust fan while cooking.',
    cost: 'free',
    effort: 'easy',
    why: 'Cooking smoke is the biggest indoor source in your home.',
  },
};
