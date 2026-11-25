/** Renders the live air card and the 24-hour forecast (bars plus an accessible table). */

import { byId, clock, el, NUMBER_FORMAT } from './dom.js';

const DAY_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

/** @type {Record<string, string>} */
const BAND_LABELS = {
  good: 'Good',
  moderate: 'Moderate',
  sensitive: 'Unhealthy for sensitive groups',
  unhealthy: 'Unhealthy',
  very_unhealthy: 'Very unhealthy',
  hazardous: 'Hazardous',
};
/** The top of the AQI scale drawn on screen; readings above it sit at the end. */
const SCALE_MAX = 400;

/** @typedef {import('../../src/plan/finalize.js').FinalPlan['air']} Air */

/**
 * Fills the air card and the forecast.
 * @param {HTMLElement} root the results section
 * @param {Air} air
 */
export function renderAir(root, air) {
  const part = (/** @type {string} */ id) => byId(root, id);
  part('air-now').dataset.band = air.category.key;
  part('air-aqi').textContent = String(air.aqi);
  part('air-category').textContent = air.category.label;
  // Set through the CSSOM, so the strict CSP needs no inline style attribute.
  part('air-marker').style.setProperty('--pos', `${Math.min(air.aqi / SCALE_MAX, 1) * 100}%`);
  const pm25 = `Fine particles (PM2.5): ${NUMBER_FORMAT.format(air.pm25)} µg/m³, `;
  part('air-pm').textContent =
    air.whoMultiple > 1
      ? `${pm25}${NUMBER_FORMAT.format(air.whoMultiple)} times the WHO daily guideline.`
      : `${pm25}within the WHO daily guideline.`;
  part('air-mask').textContent = air.mask;
  const day = new Date(`${air.time.slice(0, 10)}T00:00:00Z`);
  part('air-time').textContent =
    `Reading for ${clock(air.time)} local time on ${DAY_FORMAT.format(day)}.`;
  part('forecast-windows').textContent = describeWindows(air.windows, air.time.slice(0, 10));
  renderForecast(root, air.hours);
}

/**
 * The cleanest and dirtiest hours, and what choosing between them is worth.
 * @param {Air['windows']} windows
 * @param {string} today local date of the reading
 */
function describeWindows(windows, today) {
  if (!windows) return 'No hourly forecast is available right now, so keep time outdoors short.';
  const { cleanest, dirtiest, cut, ugPerHour } = windows;
  const when = (/** @type {{ day: string }} */ window) =>
    window.day === today ? 'today' : 'tomorrow';
  return (
    `Cleanest hours: ${cleanest.from}–${cleanest.to} ${when(cleanest)} (PM2.5 about ` +
    `${NUMBER_FORMAT.format(cleanest.pm25)} µg/m³). Dirtiest: ${dirtiest.from}–${dirtiest.to} ` +
    `${when(dirtiest)} ` +
    `(about ${NUMBER_FORMAT.format(dirtiest.pm25)}). Going out in the cleanest hours instead ` +
    `means breathing about ${cut}% less fine-particle pollution: roughly ${ugPerHour} µg less ` +
    'PM2.5 for every hour outside, for an adult breathing about 1 m³ of air an hour.'
  );
}

/**
 * @param {HTMLElement} root
 * @param {Air['hours']} hours
 */
function renderForecast(root, hours) {
  const peak = Math.max(...hours.map((hour) => hour.pm25), 1);
  byId(root, 'forecast-bars').replaceChildren(
    ...hours.map((hour) => {
      const bar = el('span', { class: 'bar', 'data-band': hour.category }, clock(hour.time));
      bar.style.setProperty('--level', `${Math.max((hour.pm25 / peak) * 100, 4)}%`);
      return bar;
    }),
  );
  byId(root, 'forecast-rows').replaceChildren(
    ...hours.map((hour) =>
      el(
        'tr',
        {},
        el('th', { scope: 'row' }, clock(hour.time)),
        el('td', { class: 'num' }, NUMBER_FORMAT.format(hour.pm25)),
        el('td', { class: 'num' }, String(hour.aqi)),
        el('td', {}, BAND_LABELS[hour.category]),
      ),
    ),
  );
}
