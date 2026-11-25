/**
 * Turns live readings into facts a family can act on. Everything here is deterministic: the
 * AI explains these numbers but never computes them.
 */

/** US EPA AQI bands, from cleanest to worst. */
export const CATEGORIES = [
  { key: 'good', label: 'Good', max: 50 },
  { key: 'moderate', label: 'Moderate', max: 100 },
  { key: 'sensitive', label: 'Unhealthy for sensitive groups', max: 150 },
  { key: 'unhealthy', label: 'Unhealthy', max: 200 },
  { key: 'very_unhealthy', label: 'Very unhealthy', max: 300 },
  { key: 'hazardous', label: 'Hazardous', max: Number.POSITIVE_INFINITY },
];

/** WHO 2021 air quality guideline for PM2.5 over 24 hours, in µg/m³. */
export const WHO_PM25_24H = 15;

/** Mask guidance for each band, following common public-health advisories. */
const MASK_ADVICE = {
  good: 'No mask needed. A good time to air out your home.',
  moderate: 'No mask needed for most people. Very sensitive people may wear one outdoors.',
  sensitive:
    'Children, older adults and people with lung or heart conditions should wear a ' +
    'well-fitted N95 or FFP2 mask outdoors.',
  unhealthy:
    'Everyone should wear a well-fitted N95 or FFP2 mask outdoors and keep outdoor ' +
    'exertion short.',
  very_unhealthy:
    'Wear an N95 or FFP2 mask whenever you go out, and keep children and older adults indoors.',
  hazardous: 'Stay indoors with windows shut. If you must go out, wear an N95 or FFP2 mask.',
};

const WINDOW_HOURS = 3;
const FIRST_WAKING_HOUR = 6;
const LAST_WINDOW_START = 19; // So every window ends by 22:00.
/**
 * Assumption: an adult walking breathes about 1 m³ of air an hour (the US EPA Exposure Factors
 * Handbook gives roughly 0.7 to 1.6 m³ an hour for light to moderate activity).
 */
export const BREATHING_M3_PER_HOUR = 1;

/** @param {number} value */
const oneDecimal = (value) => Math.round(value * 10) / 10;

/**
 * @param {number} aqi US AQI
 * @returns {{ key: string, label: string }}
 */
export function categoryOf(aqi) {
  const { key, label } = /** @type {typeof CATEGORIES[number]} */ (
    CATEGORIES.find((band) => aqi <= band.max)
  );
  return { key, label };
}

/**
 * The 24 hourly readings starting at the current hour.
 * @param {import('./client.js').Hour[]} hourly
 * @param {string} now local ISO time of the current reading
 */
export function nextDay(hourly, now) {
  const hour = now.slice(0, 13);
  const start = Math.max(
    0,
    hourly.findIndex((reading) => reading.time.slice(0, 13) >= hour),
  );
  return hourly.slice(start, start + 24);
}

/**
 * Finds the cleanest and dirtiest 3-hour windows that start during waking hours.
 * @param {import('./client.js').Hour[]} hours consecutive hourly readings
 * @returns {{ cleanest: AirWindow, dirtiest: AirWindow, cut: number, ugPerHour: number } | null}
 *   `cut` is how much less PM2.5 (in percent) someone breathes outdoors in the cleanest window
 *   than the dirtiest, and `ugPerHour` how many micrograms less each hour outdoors means
 */
export function windows(hours) {
  /** @type {AirWindow[]} */
  const candidates = [];
  for (let i = 0; i + WINDOW_HOURS <= hours.length; i++) {
    const span = hours.slice(i, i + WINDOW_HOURS);
    const first = /** @type {import('./client.js').Hour} */ (span[0]);
    const startHour = Number(first.time.slice(11, 13));
    if (startHour < FIRST_WAKING_HOUR || startHour > LAST_WINDOW_START) continue;
    const average = span.reduce((sum, reading) => sum + reading.pm25, 0) / WINDOW_HOURS;
    candidates.push({
      day: first.time.slice(0, 10),
      from: `${String(startHour).padStart(2, '0')}:00`,
      to: `${String(startHour + WINDOW_HOURS).padStart(2, '0')}:00`,
      pm25: oneDecimal(average),
    });
  }
  if (candidates.length === 0) return null;
  const sorted = candidates.toSorted((a, b) => a.pm25 - b.pm25);
  const cleanest = /** @type {AirWindow} */ (sorted[0]);
  const dirtiest = /** @type {AirWindow} */ (sorted.at(-1));
  const cut = dirtiest.pm25 > 0 ? Math.round((1 - cleanest.pm25 / dirtiest.pm25) * 100) : 0;
  const ugPerHour = Math.round((dirtiest.pm25 - cleanest.pm25) * BREATHING_M3_PER_HOUR);
  return { cleanest, dirtiest, cut, ugPerHour };
}

/**
 * Summarises a live air report for the plan.
 * @param {import('./client.js').AirReport} report
 */
export function describeAir(report) {
  const { current } = report;
  const category = categoryOf(current.aqi);
  const hours = nextDay(report.hourly, current.time);
  return {
    place: report.place,
    timezone: report.timezone,
    time: current.time,
    aqi: Math.round(current.aqi),
    pm25: oneDecimal(current.pm25),
    pm10: current.pm10 === null ? null : oneDecimal(current.pm10),
    category,
    whoMultiple: oneDecimal(current.pm25 / WHO_PM25_24H),
    mask: MASK_ADVICE[/** @type {keyof typeof MASK_ADVICE} */ (category.key)],
    hours: hours.map(({ time, pm25, aqi }) => ({
      time,
      pm25: oneDecimal(pm25),
      aqi: Math.round(aqi),
      category: categoryOf(aqi).key,
    })),
    windows: windows(hours),
  };
}

/** @typedef {{ day: string, from: string, to: string, pm25: number }} AirWindow */
/** @typedef {ReturnType<typeof describeAir>} AirSummary */
