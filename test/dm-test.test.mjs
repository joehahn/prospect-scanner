// The DM playbook test puts one connection request in three into the playbook,
// alternating silent and one-line, and counts accepts only on mature requests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { assign, armOf, draftArm, results, SILENT_MARK } from '../src/dm-test.mjs';

const fresh = () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE people (id TEXT PRIMARY KEY);
    CREATE TABLE outreach (id INTEGER PRIMARY KEY, person_id TEXT, channel TEXT, sent_at TEXT, message_text TEXT);
    CREATE TABLE responses (id INTEGER PRIMARY KEY, outreach_id INTEGER, sentiment TEXT)`);
  for (const id of 'abcdefgh') db.prepare('INSERT INTO people (id) VALUES (?)').run(id);
  return db;
};

test('two controls, then a playbook arm, alternating silent and one line', () => {
  const db = fresh();
  const m = assign(db, [...'abcdef']);
  assert.deepEqual([...m.values()], ['control', 'control', 'silent', 'control', 'control', 'one_line']);
  assert.equal(assign(db, ['c']).get('c'), 'silent', 'an assigned person keeps the arm');
  assert.equal(armOf(db, 'zz'), null);
  assert.equal(draftArm(db, 'c'), 'dm_silent');
  assert.equal(draftArm(db, 'a'), null);
});

test('accepts count on mature requests; replies on messages after the request', () => {
  const db = fresh();
  assign(db, [...'abc']);
  const now = Date.parse('2027-01-20T12:00:00Z');
  const ins = db.prepare('INSERT INTO outreach (id, person_id, channel, sent_at, message_text) VALUES (?, ?, ?, ?, ?)');
  ins.run(1, 'c', 'linkedin_connect_note', '2026-12-17', SILENT_MARK);
  ins.run(2, 'c', 'linkedin_message', '2026-12-20', 'hi');
  ins.run(3, 'a', 'linkedin_connect_note', '2027-01-15', 'note');
  db.prepare("INSERT INTO responses (outreach_id, sentiment) VALUES (1, 'accepted'), (2, 'positive'), (3, 'accepted')").run();
  const r = results(db, { now }).arms;
  assert.deepEqual([r.silent.sent, r.silent.silentSent, r.silent.mature, r.silent.accepted], [1, 1, 1, 1]);
  assert.deepEqual([r.silent.messaged, r.silent.replied, r.silent.positive], [1, 1, 1]);
  assert.deepEqual([r.control.sent, r.control.mature, r.control.accepted], [1, 0, 0], 'a 5-day-old request is not counted yet');
});

test('earlier accepts alternate between the open door and the three-part message, apart from the request rotation', async () => {
  const { assignPost, assign: assignCr } = await import('../src/dm-test.mjs');
  const db = fresh();
  const m = assignPost(db, ['a', 'b', 'c']);
  assert.deepEqual([...m.values()], ['post_playbook', 'post_control', 'post_playbook']);
  assert.equal(draftArm(db, 'a'), 'dm_post_playbook');
  // The request rotation still starts at control, control, playbook.
  assert.deepEqual([...assignCr(db, ['d', 'e', 'f']).values()], ['control', 'control', 'silent']);
});

test('a three-arm table from before is widened in place', async () => {
  const { ensureTable } = await import('../src/dm-test.mjs');
  const db = fresh();
  db.exec(`CREATE TABLE dm_test (person_id TEXT PRIMARY KEY, arm TEXT NOT NULL CHECK (arm IN ('control', 'silent', 'one_line')), assigned_at TEXT NOT NULL);
    INSERT INTO dm_test VALUES ('a', 'silent', '2026-12-16')`);
  ensureTable(db);
  assert.equal(armOf(db, 'a'), 'silent');
  db.prepare(`INSERT INTO dm_test VALUES ('b', 'post_playbook', '2026-12-16')`).run();
});

test('one fresh follow-up: due after two weeks of silence, needs something new, then used', async () => {
  const { quietFollowup, followupsDue } = await import('../src/dm-test.mjs');
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE people (id TEXT PRIMARY KEY);
    CREATE TABLE outreach (id INTEGER PRIMARY KEY, person_id TEXT, channel TEXT, sent_at TEXT, message_text TEXT);
    CREATE TABLE responses (id INTEGER PRIMARY KEY, outreach_id INTEGER, sentiment TEXT, responded_at TEXT);
    CREATE TABLE evidence (id INTEGER PRIMARY KEY, person_id TEXT, retrieved_at TEXT)`);
  db.prepare("INSERT INTO people VALUES ('a')").run();
  const ins = db.prepare('INSERT INTO outreach (id, person_id, channel, sent_at) VALUES (?, ?, ?, ?)');
  ins.run(1, 'a', 'linkedin_connect_note', '2026-11-01');
  db.prepare("INSERT INTO responses (outreach_id, sentiment, responded_at) VALUES (1, 'accepted', '2026-11-03')").run();
  ins.run(2, 'a', 'linkedin_message', '2026-12-01');
  const day = (d) => Date.parse(`${d}T12:00:00Z`);
  assert.equal(quietFollowup(db, 'a', day('2026-12-10')).state, 'too_soon');
  const due = quietFollowup(db, 'a', day('2026-12-20'));
  assert.deepEqual([due.state, due.fresh], ['due', 0], 'due, but nothing new to react to');
  db.prepare("INSERT INTO evidence (person_id, retrieved_at) VALUES ('a', '2026-12-18T10:00:00Z')").run();
  assert.equal(quietFollowup(db, 'a', day('2026-12-20')).fresh, 1);
  db.exec("CREATE TABLE IF NOT EXISTS dm_test (person_id TEXT PRIMARY KEY, arm TEXT, assigned_at TEXT); INSERT INTO dm_test VALUES ('a', 'post_playbook', '2026-12-16')");
  assert.equal(followupsDue(db, day('2026-12-20')).length, 1);
  ins.run(3, 'a', 'linkedin_message', '2026-12-21');
  assert.equal(quietFollowup(db, 'a', day('2027-01-30')).state, 'used', 'one follow-up only');
  db.prepare("INSERT INTO responses (outreach_id, sentiment, responded_at) VALUES (3, 'positive', '2026-12-22')").run();
  assert.equal(quietFollowup(db, 'a', day('2027-01-30')).state, 'none', 'a reply resets it: their turn is not pending');
});
