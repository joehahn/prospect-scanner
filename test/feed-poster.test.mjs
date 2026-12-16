// The author of a post copied from the feed is read from its first lines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { posterOf } from '../src/comment.mjs';

test('name, degree and headline from a copied feed post', () => {
  const t = "View Jane Contoso’s profile\nJane Contoso\n\n  • 2nd\n\nVP, Claims at Fabrikam\n\n3h • \n\nFollow\nPost text";
  assert.deepEqual(posterOf(t), { name: 'Jane Contoso', degree: 2, headline: 'VP, Claims at Fabrikam' });
});

test('a copy without the profile link line still finds the name', () => {
  const t = 'Jane Contoso\n• 3rd+\nFounder | Fabrikam\n1d •\nPost text';
  assert.deepEqual(posterOf(t), { name: 'Jane Contoso', degree: 3, headline: 'Founder | Fabrikam' });
});
