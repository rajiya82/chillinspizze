import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addressProblem, cartTotals, countMeals, fromPrice } from '../src/lib/orderRules.ts';

const chicken = { price_cents: 300 };
const egg = { price_cents: 100 };
const lunch = { price_cents: 800, delivery_fee_cents: 400, region: 'Central', menu_proteins: [chicken, egg] };

test('cart totals match the design: chicken and egg come to $20 plus $4 delivery', () => {
  const items = [{ protein: chicken, quantity: 1 }, { protein: egg, quantity: 1 }];
  assert.deepEqual(cartTotals(lunch, items, 400), { meals: 2000, delivery: 400, total: 2400 });
  assert.equal(cartTotals(lunch, [{ protein: egg, quantity: 3 }], 0).total, 2700);
  assert.equal(countMeals([{ quantity: 2 }, { quantity: 3 }]), 5);
});

test('prices only say "From" when the protein changes them', () => {
  assert.equal(fromPrice(lunch), 'From S$9.00');
  assert.equal(fromPrice({ price_cents: 1500, menu_proteins: [{ price_cents: 0 }] }), 'S$15.00');
});

test('lunch explains a wrong region, and lamprais goes anywhere', () => {
  const check = (menu, address) => addressProblem(menu, 'Monday Lunch', address);
  assert.equal(check(lunch, { region: 'Central' }), null);
  assert.match(check(lunch, { region: 'West' }), /Central region only, and this address is in West/);
  assert.equal(check({ region: null }, { region: 'North' }), null);
});
