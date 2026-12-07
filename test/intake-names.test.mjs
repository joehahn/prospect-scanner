// A template's sample team is not staff, and a firm printed with a legal
// suffix is the firm already on file without it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { isPlaceholderName } from '../src/people-match.mjs';
import { legalNameKey, orgIdFor } from '../src/org-match.mjs';

test('template placeholders are refused', () => {
  for (const n of ['Partner One', 'Partner Two', 'Team Member 3', 'Advisor A', 'John Doe', 'Speaker TBD', 'Lorem Ipsum', 'First Last', ''])
    assert.equal(isPlaceholderName(n), true, n);
});

test('real names pass, including ones that share a word with a seat', () => {
  for (const n of ['Ann Contoso', 'Bob Partner', 'Michael One', 'J. Mark Lane', 'Sam Lane Jr.', 'Rajveer (Raj) Kumar', 'John Smith', '桑原 聡子'])
    assert.equal(isPlaceholderName(n), false, n);
});

test('legal form is ignored, other words are not', () => {
  assert.equal(legalNameKey('Contoso Foods Inc.'), legalNameKey('Contoso Foods'));
  assert.equal(legalNameKey('Contoso, LLC'), legalNameKey('The Contoso Corp'));
  assert.notEqual(legalNameKey('Contoso Holdings'), legalNameKey('Contoso Capital'));
});

test('a firm on file is reused under another legal form', () => {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE orgs (id TEXT PRIMARY KEY, name TEXT)');
  db.prepare('INSERT INTO orgs VALUES (?, ?)').run('contoso_foods', 'Contoso Foods');
  assert.equal(orgIdFor(db, 'Contoso Foods Inc.', 'contoso_foods_inc'), 'contoso_foods');
  assert.equal(orgIdFor(db, 'Contoso Foods Holdings', 'contoso_foods_holdings'), 'contoso_foods_holdings');
  assert.equal(orgIdFor(db, 'Fabrikam', 'fabrikam'), 'fabrikam');
});
