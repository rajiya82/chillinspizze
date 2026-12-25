import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  addressLine, canCancel, cookingList, formatMoment, formatPhone, initials, isUpcoming, matchesSearch, mealSummary,
  paymentTag, paymentView, riderList, timeline,
} from '../src/lib/orderView.ts';

const meal = (protein, quantity = 1, note = null) => ({ protein, quantity, unit_price_cents: 1100, note });
const order = (changes = {}) => ({
  id: 'x', number: 1001, status: 'accepted', payment_status: 'unpaid', address_kind: 'work', street: '1 Raffles Place',
  unit: '#05-01', postal_code: '048616', region: 'Central', reason: null,
  created_at: '2027-02-28T12:15:00Z', accepted_at: '2027-02-28T12:20:00Z', out_for_delivery_at: null, delivered_at: null,
  menu: { id: 'm', kind: 'lunch', delivery_date: '2027-03-01', region: 'Central', deadline: '2027-02-28T14:00:00Z' },
  customer: { user_id: 'u', name: 'Nimal Perera', phone: '+6591234567' },
  meals: [meal('Chicken'), meal('Egg', 2, 'Less spicy')],
  ...changes,
});

test('the cooking list counts accepted meals and keeps waiting ones apart', () => {
  const list = cookingList([
    order(),
    order({ number: 1002, status: 'delivered', meals: [meal('chicken', 3)] }),
    order({ number: 1003, status: 'pending', meals: [meal('Fish', 4, 'No bones')] }),
    order({ number: 1004, status: 'rejected' }),
    order({ number: 1005, status: 'cancelled' }),
  ]);
  assert.deepEqual(list.proteins, [{ name: 'Chicken', count: 4 }, { name: 'Egg', count: 2 }]);
  assert.deepEqual([list.total, list.waiting], [6, 4]);
  assert.deepEqual(list.notes, [{ number: 1001, meal: '2 × Lunch w. Egg', note: 'Less spicy' }]);
});

test('riders get only what they need, for orders still to deliver', () => {
  const text = riderList(order().menu, [order(), order({ number: 1002, status: 'delivered' }), order({ number: 1003, status: 'pending' })]);
  assert.equal(text, 'Monday Lunch, 1 Mar (Central)\n\n1. Nimal Perera, +65 9123 4567\n1 Raffles Place, #05-01, S(048616)\n#OMM1001: Lunch w. Chicken, 2 × Lunch w. Egg');
  assert.ok(!text.includes('Less spicy'));
});

test('the timeline follows the order, and stops when it is rejected', () => {
  assert.deepEqual(timeline(order()).map((s) => [s.label, s.done]), [
    ['Placed', true], ['Accepted', true], ['Out for delivery', false], ['Delivered', false],
  ]);
  assert.deepEqual(timeline(order({ status: 'rejected', accepted_at: null })).map((s) => s.label), ['Placed']);
  assert.equal(formatMoment('2027-02-28T12:15:00Z'), 'Sun, 8:15 PM');
});

test('cancelling is offered only while the database would allow it', () => {
  const before = Date.parse('2027-02-28T13:00:00Z');
  assert.equal(canCancel(order(), before), true);
  assert.equal(canCancel(order({ status: 'pending' }), before), true);
  assert.equal(canCancel(order(), Date.parse('2027-02-28T14:00:00Z')), false);
  assert.equal(canCancel(order({ payment_status: 'customer_paid' }), before), false);
  assert.equal(canCancel(order({ status: 'out_for_delivery' }), before), false);
});

test('orders move to Past when they finish or their day goes by', () => {
  assert.equal(isUpcoming(order(), '2027-03-01'), true);
  assert.equal(isUpcoming(order(), '2027-03-02'), false);
  for (const status of ['delivered', 'rejected', 'cancelled']) assert.equal(isUpcoming(order({ status }), '2027-02-01'), false);
});

test('payments are sorted into check, unpaid and paid, and refunds are checked', () => {
  assert.equal(paymentView(order()), 'unpaid');
  assert.equal(paymentView(order({ payment_status: 'customer_paid' })), 'check');
  assert.equal(paymentView(order({ payment_status: 'confirmed', status: 'delivered' })), 'paid');
  assert.equal(paymentView(order({ payment_status: 'confirmed', status: 'rejected' })), 'check');
  assert.equal(paymentTag(order({ payment_reason: 'Not in our bank' })).label, 'Payment not received');
  assert.equal(paymentTag(order({ payment_status: 'customer_paid', payment_reason: 'Old' })).label, 'Payment pending');
  assert.equal(paymentTag(order()).label, 'Unpaid');
});

test('names, phones and search', () => {
  assert.equal(mealSummary(order({ menu: { ...order().menu, kind: 'lamprais' }, meals: [meal('Chicken', 3)] })), '3 × Lamprais');
  assert.equal(addressLine(order({ unit: null })), '1 Raffles Place, S(048616)');
  assert.equal(formatPhone('+6591234567'), '+65 9123 4567');
  assert.deepEqual(['Nimal Perera', 'Nimal', 'Ana Maria de Silva', ''].map(initials), ['NP', 'N', 'AS', '']);
  const person = order().customer;
  for (const text of ['', 'perera', ' NIM', '9123 4567', '+65 9123']) assert.equal(matchesSearch(person, text), true, text);
  for (const text of ['silva', '0000', 'perera 9']) assert.equal(matchesSearch(person, text), false, text);
});
