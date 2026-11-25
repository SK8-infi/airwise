import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calendarLink } from '../public/js/calendar.js';

const air = { time: '2026-11-24T08:00', timezone: 'Asia/Kolkata' };

/** @param {string} link */
const paramsOf = (link) => Object.fromEntries(new URL(link).searchParams);

describe('calendarLink', () => {
  it('fills in a 30-minute Google Calendar event in the place’s time zone', () => {
    const step = { time: '13:00', activity: 'Walk to the market', why: 'Cleanest hours.' };
    const link = calendarLink(step, air);
    assert.match(link, /^https:\/\/calendar\.google\.com\/calendar\/render\?/);
    assert.deepEqual(paramsOf(link), {
      action: 'TEMPLATE',
      text: 'Walk to the market',
      details: 'Cleanest hours.',
      dates: '20261124T130000/20261124T133000',
      ctz: 'Asia/Kolkata',
    });
  });

  it('moves steps whose time has already passed today to tomorrow, across month ends', () => {
    const step = { time: '07:30', activity: 'Masks on', why: 'Morning smog.' };
    assert.equal(paramsOf(calendarLink(step, air)).dates, '20261125T073000/20261125T080000');
    const lastDay = { ...air, time: '2026-11-30T22:00' };
    assert.equal(paramsOf(calendarLink(step, lastDay)).dates, '20261201T073000/20261201T080000');
  });
});
