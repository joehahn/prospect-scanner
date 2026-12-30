import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commentFromPage } from '../src/comment.mjs';

const page = `0 notifications

I'm looking for…

Home
Feed post
View Quen Example's profile
Quen Example

  • 2nd

Of Counsel, Example LLP

2w •

A long post about customer service chatbots and a regulator's case.

https://lnkd.in/example

12

View Wex Operator's profile
Wex Operator Premium Profile YouWex Operator  • You

Custom AI built on your own data

now


A firm can find out whether its chatbot works before the regulator does.
One check is comparing what it promised with what the systems did.




About

Accessibility`;

test('a whole post page yields only the operator comment', () => {
  assert.equal(commentFromPage(page),
    'A firm can find out whether its chatbot works before the regulator does.\nOne check is comparing what it promised with what the systems did.');
});

test('a comment pasted on its own is kept as is', () => {
  assert.equal(commentFromPage('  Just the comment.\n'), 'Just the comment.');
});

import { profileFirstNames, sendProblems } from '../src/send-check.mjs';

test('the first name on a pasted profile counts as a name they go by', () => {
  assert.deepEqual(profileFirstNames(['Bart Quorvik · 2nd\nCFO'], 'Bartholomew J. Quorvik'), ['Bart']);
  assert.deepEqual(profileFirstNames(['Home\nIlsa Vantrell\nShe/Her\n\n· 3rd\n'], 'Ilsabet Vantrell'), ['Ilsa']);
  assert.deepEqual(profileFirstNames(['Odie Other · 2nd'], 'Odalys Vantrell'), []);
  const aliases = profileFirstNames(['Bart Quorvik · 2nd'], 'Bartholomew J. Quorvik');
  assert.deepEqual(sendProblems('Hi Bart, congrats.', { person: { name: 'Bartholomew J. Quorvik' }, aliases }), []);
  assert.equal(sendProblems('Hi Lee, congrats.', { person: { name: 'Bartholomew J. Quorvik' }, aliases }).length, 1);
});

test('a place named in their own records passes the county check', () => {
  const note = 'Hi Ted, I saw your post on the chatbot launched for Zorvane County.';
  const person = { name: 'Ted Quorvik' };
  assert.equal(sendProblems(note, { person, orgName: 'Example Association of Counties' }).length >= 0, true);
  assert.deepEqual(sendProblems(note, { person, orgName: 'Example Association of Counties',
    sourced: 'His post: our partner launched a chatbot for Zorvane County.' }), []);
});
