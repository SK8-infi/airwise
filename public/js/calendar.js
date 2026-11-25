/**
 * Builds "Add to Google Calendar" links for routine steps, so a family can be reminded when
 * the cleanest hours start. It is a plain link: nothing is loaded from Google unless the user
 * follows it, and only the step's own text is sent.
 */

const CALENDAR_URL = 'https://calendar.google.com/calendar/render';
const REMINDER_MINUTES = 30;

/**
 * Formats a wall-clock date as Google Calendar expects for a time zone given separately.
 * @param {Date} date wall-clock time stored in the UTC fields
 */
const stamp = (date) => `${date.toISOString().slice(0, 16).replaceAll(/[-:]/g, '')}00`;

/**
 * A link that opens Google Calendar with the step filled in. Steps earlier than the reading's
 * time are for tomorrow, since today's has passed.
 * @param {{ time: string, activity: string, why: string }} step
 * @param {{ time: string, timezone: string }} air local ISO time of the reading and its zone
 */
export function calendarLink(step, air) {
  const start = new Date(`${air.time.slice(0, 10)}T${step.time}:00Z`);
  if (step.time < air.time.slice(11, 16)) start.setUTCDate(start.getUTCDate() + 1);
  const end = new Date(start.getTime() + REMINDER_MINUTES * 60_000);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: step.activity,
    details: step.why,
    dates: `${stamp(start)}/${stamp(end)}`,
    ctz: air.timezone,
  });
  return `${CALENDAR_URL}?${params}`;
}
