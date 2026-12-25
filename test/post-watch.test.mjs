import { test } from 'node:test';
import assert from 'node:assert/strict';
import { postDate, postHandle, isTheirs, todaysTopics } from '../src/post-watch.mjs';
import { isIndexedPost, isIndexedProfile } from '../src/sources/tavily.mjs';

const host = ['https://www', 'linkedin', 'com'].join('.').replace('www.linkedin.com', 'www.linkedin.com');
const post = (handle, id) => `${host}/posts/${handle}_some-words-here-activity-${id}-AbCd`;

test('a post address dates itself from its activity id', () => {
  assert.equal(postDate(post('jane-doe', '7538278800657178626')), '2026-12-14');
  assert.equal(postDate(`${host}/posts/jane-doe_words`), null);
});

test('the author handle is read from a post address only', () => {
  assert.equal(postHandle(post('jane-doe-12ab', '7538278800657178626')), 'jane-doe-12ab');
  assert.equal(postHandle(`${host}/in/jane-doe`), null);
});

test('a profile handle decides authorship alone when one is on file', () => {
  const p = { name: 'Jane Doe', profile_url: `${host}/in/jane-doe-12ab/` };
  assert.equal(isTheirs(post('jane-doe-12ab', '1'), p), true);
  assert.equal(isTheirs(post('jane-doe-99zz', '1'), p), false);
});

test('without a profile, the name and a firm word are both needed', () => {
  const p = { name: 'Jane Doe', profile_url: null };
  assert.equal(isTheirs(post('janedoe', '1'), p, 'Jane at Acmeworks on supply chains', 'Acmeworks'), true);
  assert.equal(isTheirs(post('janedoe', '1'), p, 'a post about nothing', 'Acmeworks'), false);
  assert.equal(isTheirs(post('johnsmith', '1'), p, 'Acmeworks', 'Acmeworks'), false);
});

test('each target takes its topics in turn, and retired targets none', () => {
  const targets = [{ name: 'A', post_topics: ['a1', 'a2'] }, { name: 'B', status: 'retired', post_topics: ['b1'] }, { name: 'C' }];
  const d0 = new Date(0); const d1 = new Date(864e5);
  assert.deepEqual(todaysTopics(targets, d0), [{ target: 'A', topic: 'a1' }]);
  assert.deepEqual(todaysTopics(targets, d1), [{ target: 'A', topic: 'a2' }]);
});

test('only post, article and profile addresses count as index copies', () => {
  assert.equal(isIndexedPost(`${host}/posts/x_y`), true);
  assert.equal(isIndexedPost(`${host}/pulse/x`), true);
  assert.equal(isIndexedPost(`${host}/jobs/view/1`), false);
  assert.equal(isIndexedProfile(`${host}/in/x`), true);
  assert.equal(isIndexedProfile(`${host}/company/x`), false);
});
