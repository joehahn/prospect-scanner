// An offer whose variant names a live event is the one argued for (2026-12-15):
// the router uses it where a firm's kind alone would pick the wrong offer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offersArguedFor } from '../src/business.mjs';

const business = {
  offers: [
    { name: 'Hours', replaces: ['hourly_old'], variants: [{ name: 'v', events: ['wrote about widgets'], pitch: 'p' }] },
    { name: 'Build', replaces: ['build_old'] },
    { name: 'Gone', status: 'retired', replaces: ['gone_old'], variants: [{ name: 'v', events: ['wrote about widgets'], pitch: 'p' }] },
  ],
};

test('a live event named by a variant returns that offer\'s old ids', () => {
  assert.deepEqual(offersArguedFor(business, ['wrote_about_widgets']), ['hourly_old']);
});

test('no live event, or one no variant names, returns nothing', () => {
  assert.deepEqual(offersArguedFor(business, []), []);
  assert.deepEqual(offersArguedFor(business, ['something_else']), []);
  assert.deepEqual(offersArguedFor(null, ['wrote_about_widgets']), []);
});
