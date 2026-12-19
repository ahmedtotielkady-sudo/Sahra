import test from 'node:test';
import assert from 'node:assert/strict';
import { usdToCoins } from '../src/payroll.js';

test('host salary USD converts at exactly 1,800 coins per dollar', () => {
  assert.equal(usdToCoins(10), 18000);
  assert.equal(usdToCoins(45), 81000);
  assert.equal(usdToCoins(86), 154800);
});

test('conversion preserves fractional dollar rounding to nearest coin', () => {
  assert.equal(usdToCoins(0.5), 900);
});
