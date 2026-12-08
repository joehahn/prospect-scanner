// "Today" is the local calendar day, not the UTC one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localDate } from '../src/dates.mjs';

test('localDate formats the local calendar day as YYYY-MM-DD', () => {
  assert.equal(localDate(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
  assert.equal(localDate(new Date(2026, 11, 31, 0, 1)), '2026-12-31');
});

test('localDate stays on the local day late in the evening', () => {
  // 23:59 local is still that day whatever the UTC date is.
  const d = new Date(2026, 5, 15, 23, 59);
  assert.equal(localDate(d), '2026-06-15');
});

test('localDate defaults to now', () => {
  assert.match(localDate(), /^\d{4}-\d{2}-\d{2}$/);
});
