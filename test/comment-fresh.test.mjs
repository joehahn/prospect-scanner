// Which pastes are worth a comment call. The filter runs on every paste and
// decides whether money is spent, so its edges are pinned here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activitySection, postAges, hasFreshPost } from '../src/comment.mjs';

const NOW = new Date('2026-10-17T12:00:00Z');
const page = (activity) => `Jane Doe\nCOO at Example\n\nAbout\nRuns things.\n\nActivity\n\n1,200 followers\n${activity}\n\nExperience\n\nCOO\nExample\nMay 12, 2021 - Present\n`;

test('the section stops at Experience, so job dates are not post dates', () => {
  const s = activitySection(page('Oct 1\nA post.'));
  assert.ok(s.includes('Oct 1'));
  assert.ok(!s.includes('May 12, 2021'));
});

test('no Activity section, no call', () => {
  assert.equal(hasFreshPost('Jane Doe\nCOO\n\nExperience\nOct 15\n', '2026-10-16T00:00:00Z', NOW), false);
});

test('a dated post inside the window counts; one outside does not', () => {
  assert.equal(hasFreshPost(page('Jane Doe\nOct 13\nWe paused 47 agent jobs.'), '2026-10-16T00:00:00Z', NOW), true);
  assert.equal(hasFreshPost(page('Jane Doe\nSep 23\nHiring.'), '2026-10-16T00:00:00Z', NOW), false);
});

test('relative ages count back from the paste, not from today', () => {
  // Pasted 2026-10-05: "3d" is Oct 2, fifteen days before NOW.
  assert.equal(hasFreshPost(page('2d — an essay'), '2026-10-05T00:00:00Z', NOW), false);
  // Pasted yesterday: "3d" is four days ago.
  assert.equal(hasFreshPost(page('3d • Edited\nan essay'), '2026-10-16T12:00:00Z', NOW), true);
});

test('a yearless date after the paste is last year, and an explicit year is kept', () => {
  const ages = postAges('Activity\nDec 5\nDec 5, 2023\n10mo\n', '2026-10-16T00:00:00Z', NOW);
  assert.ok(ages[0] > 300 && ages[0] < 320);   // Dec 5, 2025
  assert.ok(ages[1] > 1000);
  assert.ok(ages[2] > 290);
});

test('a year on its own is not a day of the month', () => {
  assert.deepEqual(postAges('Activity\nMay 2020 - Present\n', '2026-10-16T00:00:00Z', NOW), []);
});

test('a hand-summarized Activity heading with a follower count still opens the section', () => {
  for (const head of ['Activity (1,200 followers)', 'Activity: 1,200 followers', 'Activity · 1,200 followers']) {
    const body = `Jane Doe\nCOO at Example\n\n${head}\n\n2d: A post.\n\nExperience\nCOO\n`;
    const s = activitySection(body);
    assert.ok(s && s.includes('2d: A post.'), head);
    assert.ok(hasFreshPost(body, NOW.toISOString(), NOW), head);
  }
  assert.equal(activitySection('Jane Doe\nActivity coordinator at Example\n'), null);
});

test('a feed post is matched to its card by the name it opens with', async () => {
  const { matchPoster } = await import('../src/comment.mjs');
  const people = [
    { id: 'jane_doe', name: 'Jane Doe', written: 0 },
    { id: 'jane_doe_2', name: 'Jane Doe', written: 1 },
    { id: 'rene_roe', name: 'René Roe', written: 0 },
    { id: 'jo', name: 'Jo', written: 1 },
  ];
  assert.deepEqual(matchPoster('Jane Doe MBA, PMP\n • 1st\nCOO at Example\n2d •\nA post.', people).map((p) => p.id), ['jane_doe_2']);
  assert.deepEqual(matchPoster('Rene Roe\nCFO\n1w\nText', people).map((p) => p.id), ['rene_roe']);
  assert.deepEqual(matchPoster('Someone Else\nJo is mentioned\nText', people), []);
});
