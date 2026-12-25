import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  areaNames, deadlineFor, deliveryDates, formatDate, formatDeadline, formatPrice, groupByDay, isRegionTaken, isTaken, lunchPhotoIndex, menuForRegions, menuTitle, openDeadline, parsePrice,
} from '../src/lib/menuRules.ts';
import { codesLabel, regionForPostalCode, REGIONS } from '../src/lib/regions.ts';

const at = (iso) => Date.parse(iso);

test('only valid delivery days are offered', () => {
  const now = at('2027-02-26T09:00:00+08:00'); // a Friday
  assert.deepEqual(deliveryDates('lunch', now, 4), ['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04']);
  assert.deepEqual(deliveryDates('lamprais', now, 3), ['2027-02-27', '2027-02-28', '2027-03-06']);
});

test('lunches for several regions on one day share one card', () => {
  const lunch = (delivery_date, region) => ({ kind: 'lunch', delivery_date, region });
  const [monEast, monCentral] = [lunch('2027-03-01', 'East'), lunch('2027-03-01', 'Central')];
  const sat = { kind: 'lamprais', delivery_date: '2027-02-27', region: null };
  const tue = lunch('2027-03-02', 'West');
  const days = groupByDay([sat, monEast, monCentral, tue]);
  assert.deepEqual(days, [[sat], [monCentral, monEast], [tue]]);
  assert.deepEqual(days.map(areaNames), [['Island-wide'], ['Central', 'East'], ['West']]);
  assert.deepEqual(areaNames(REGIONS.map(({ name }) => lunch('2027-03-01', name))), ['All regions']);
  // Opens the customer's own region, then island-wide, then the first one.
  assert.equal(menuForRegions(days[1], ['West', 'East']), monEast);
  assert.equal(menuForRegions(days[1], []), monCentral);
  const everywhere = lunch('2027-03-01', null);
  assert.equal(menuForRegions([monCentral, everywhere], ['North']), everywhere);
  assert.equal(menuForRegions([everywhere, monCentral], ['Central']), monCentral);
});

test('a day is no longer offered once its last deadline has passed', () => {
  assert.equal(deliveryDates('lunch', at('2027-02-28T21:59:00+08:00'), 1)[0], '2027-03-01');
  assert.equal(deliveryDates('lunch', at('2027-02-28T22:00:00+08:00'), 1)[0], '2027-03-02');
  // 1 am on Monday in Singapore is still Sunday in UTC.
  assert.equal(deliveryDates('lunch', at('2027-03-01T01:00:00+08:00'), 1)[0], '2027-03-02');
});

test('standard lunch photos change by day and region, and stay the same for one menu', () => {
  const week = ['2027-03-01', '2027-03-02', '2027-03-03'].map((date) => lunchPhotoIndex(date, 'North', 3));
  assert.deepEqual([...week].sort(), [0, 1, 2]);
  const regions = REGIONS.map(({ name }) => lunchPhotoIndex('2027-03-01', name, 3));
  assert.equal(new Set(regions).size, 3);
  assert.equal(lunchPhotoIndex('2027-03-01', 'North', 3), week[0]);
  assert.ok([0, 1, 2].includes(lunchPhotoIndex('2027-03-01', null, 3)));
});

test('dates and deadlines read correctly', () => {
  assert.equal(formatDate('2027-03-01'), 'Mon, 1 Mar');
  assert.deepEqual(deadlineFor('2027-03-01', 4), { iso: '2027-02-28T20:00:00+08:00', label: 'Sun, 28 Feb, 8:00 PM' });
  assert.equal(deadlineFor('2027-03-01', 1).label, 'Sun, 28 Feb, 12:00 PM');
  assert.equal(openDeadline('2027-03-01', 4, at('2027-02-28T19:00:00+08:00')), 4);
  assert.equal(openDeadline('2027-03-01', 4, at('2027-02-28T21:00:00+08:00')), 5);
});

const on = (delivery_date, region = null) => ({ delivery_date, region });

test('one lamprais menu takes the whole weekend', () => {
  assert.equal(isTaken('lamprais', '2027-02-28', [on('2027-02-27')]), true);
  assert.equal(isTaken('lamprais', '2027-02-27', [on('2027-02-28')]), true);
  assert.equal(isTaken('lamprais', '2027-03-06', [on('2027-02-28')]), false);
  assert.equal(isTaken('lunch', '2027-03-01', [on('2027-02-28')]), false);
});

test('a lunch day is taken only when every region has a menu', () => {
  const day = '2027-03-01';
  const all = REGIONS.map(({ name }) => on(day, name));
  assert.equal(isTaken('lunch', day, all), true);
  assert.equal(isTaken('lunch', day, all.slice(1)), false);
  assert.equal(isRegionTaken(day, 'East', [on(day, 'East')]), true);
  assert.equal(isRegionTaken(day, 'West', [on(day, 'East')]), false);
  assert.equal(isRegionTaken('2027-03-03', 'East', [on(day, 'East')]), false);
});

test('postal codes find their region', () => {
  assert.equal(regionForPostalCode('048616'), 'Central');
  assert.equal(regionForPostalCode('819663'), 'East');
  for (const code of ['', '04861', '000001', '830001', '04861a']) assert.equal(regionForPostalCode(code), null, code);
  assert.deepEqual(REGIONS.map(codesLabel), ['01-08, 17-30', '09-16', '31-41', '42-52, 81', '53-57, 82', '58-71', '72-80']);
});

test('prices become exact cents', () => {
  const cases = { '11': 1100, '11.5': 1150, 'S$11.05': 1105, '$0': 0, '500': 50000, '500.01': null, '': null, '-1': null, '1.234': null, abc: null };
  for (const [text, cents] of Object.entries(cases)) assert.equal(parsePrice(text), cents, text);
  assert.equal(formatPrice(1105), 'S$11.05');
});

test('home shows menu names and the exact saved deadline in Singapore time', () => {
  // Supabase returns UTC.
  assert.equal(formatDeadline('2027-02-28T12:00:00+00:00'), 'Sun 8:00 PM');
  assert.equal(formatDeadline('2027-02-28T17:30:00+00:00'), 'Mon 1:30 AM');
  assert.equal(formatDeadline('2027-02-28T04:00:00+00:00'), 'Sun 12:00 PM');
  assert.equal(menuTitle('lunch', '2027-03-03'), 'Wednesday Lunch');
  assert.equal(menuTitle('lunch', '2027-03-04'), 'Thursday Lunch');
  assert.equal(menuTitle('lamprais', '2027-02-27'), 'Weekend Lamprais');
});
