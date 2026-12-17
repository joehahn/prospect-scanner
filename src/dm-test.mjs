// THE DM PLAYBOOK TEST: does a quieter way in, then a human conversation, beat
// the connection note and the open-door follow-up?
//
// Asked by the operator on 2026-12-16, after a workshop on LinkedIn direct
// messages: "lets playtest [the speaker's] suggestions on a fraction of outgoing notes,
// maybe 25-33%". The playbook it tests:
//   1. The connection request goes out with no note, or with one short tailored
//      line about something of theirs (a talk, a post, a new role). No pitch,
//      nothing about what the operator does.
//   2. After an accept, one message in three parts: something specific about
//      them, something human about the operator, one easy question answerable
//      in a sentence. No offer, no AI, no call.
//   3. Once they reply: conversation, then their goal and what blocks it, then
//      something small and useful on that blocker, then -- only after they have
//      engaged with it -- a short call.
// The prompt side is prompts/dm-test.md; this file assigns and counts.
//
// ONE IN THREE, ROTATED, NOT CHOSEN. Every connection request on To write today
// joins in turn: two controls (the note and follow-up as they are), then one
// playbook person, whose arm alternates between `silent` and `one_line`. The
// control arm is recorded too, so the comparison is between people who reached
// the list the same way, not between the test and everyone ever written to.
// What he actually sent is what gets counted; the arm only names the cohort.

import { localDate } from './dates.mjs';

export const ARMS = ['control', 'silent', 'one_line'];
// THE FOLLOW-UP-ONLY ARMS (2026-12-16, the operator: "yes, set it up"). People
// who had already accepted a request sent before the test, and had no message
// since, alternate between the playbook's first message and the usual open
// door. Their request went out with a normal note, so they test the message
// after the accept alone, which is where the playbook claims its largest lift.
export const POST_ARMS = ['post_control', 'post_playbook'];
export const PLAYBOOK = new Set(['silent', 'one_line', 'post_playbook']);
export const SILENT_MARK = '(silent connection request, no note)';
/** Days a request has had to be accepted, or a message to be answered, before it counts. */
export const MATURE_DAYS = 14;
export const STARTED = '2026-12-16';

const TABLE_SQL = `CREATE TABLE dm_test (
    person_id   TEXT PRIMARY KEY REFERENCES people(id),
    arm         TEXT NOT NULL CHECK (arm IN ('control', 'silent', 'one_line', 'post_control', 'post_playbook')),
    assigned_at TEXT NOT NULL)`;
export function ensureTable(db) {
  const have = db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'dm_test'`).get()?.sql;
  if (!have) { db.exec(TABLE_SQL); return; }
  if (have.includes('post_playbook')) return;
  // The first table allowed three arms; widen the check, keeping every row.
  db.transaction(() => {
    db.exec('ALTER TABLE dm_test RENAME TO dm_test_old');
    db.exec(TABLE_SQL);
    db.exec('INSERT INTO dm_test SELECT person_id, arm, assigned_at FROM dm_test_old');
    db.exec('DROP TABLE dm_test_old');
  })();
}

/** A person's arm, or null if they are not in the test. */
export function armOf(db, personId) {
  ensureTable(db);
  return db.prepare('SELECT arm FROM dm_test WHERE person_id = ?').get(personId)?.arm ?? null;
}

/** The arm the next person takes: control, control, playbook, with the playbook arm alternating. */
export function nextArm(db) {
  ensureTable(db);
  const n = db.prepare(`SELECT COUNT(*) n FROM dm_test WHERE arm NOT LIKE 'post_%'`).get().n;
  if (n % 3 !== 2) return 'control';
  const last = db.prepare(`SELECT arm FROM dm_test WHERE arm IN ('silent', 'one_line')
      ORDER BY assigned_at DESC, rowid DESC LIMIT 1`).get()?.arm;
  return last === 'silent' ? 'one_line' : 'silent';
}

/**
 * Give each candidate, in order, the next arm in the rotation. Already
 * assigned people keep theirs. Returns a map of person to arm for all given.
 */
export function assign(db, personIds, now = new Date().toISOString()) {
  ensureTable(db);
  const has = db.prepare('SELECT arm FROM dm_test WHERE person_id = ?');
  const ins = db.prepare('INSERT INTO dm_test (person_id, arm, assigned_at) VALUES (?, ?, ?)');
  const out = new Map();
  for (const id of personIds) {
    const prior = has.get(id)?.arm;
    if (prior) { out.set(id, prior); continue; }
    const arm = nextArm(db);
    ins.run(id, arm, now);
    out.set(id, arm);
  }
  return out;
}

/**
 * People who accepted before the test and have had nothing since: each not yet
 * in the test takes the follow-up arm the last one did not. Returns person to arm.
 */
export function assignPost(db, personIds, now = new Date().toISOString()) {
  ensureTable(db);
  const has = db.prepare('SELECT arm FROM dm_test WHERE person_id = ?');
  const ins = db.prepare('INSERT INTO dm_test (person_id, arm, assigned_at) VALUES (?, ?, ?)');
  let last = db.prepare(`SELECT arm FROM dm_test WHERE arm LIKE 'post_%'
      ORDER BY assigned_at DESC, rowid DESC LIMIT 1`).get()?.arm ?? 'post_control';
  const out = new Map();
  for (const id of personIds) {
    const prior = has.get(id)?.arm;
    if (prior) { out.set(id, prior); continue; }
    const arm = last === 'post_control' ? 'post_playbook' : 'post_control';
    ins.run(id, arm, now); out.set(id, arm); last = arm;
  }
  return out;
}

/** The test arm a draft belongs to, for drafts.test_arm: playbook arms only. */
export function draftArm(db, personId) {
  const a = armOf(db, personId);
  return PLAYBOOK.has(a) ? `dm_${a}` : null;
}

/**
 * Per arm: connection requests sent, accepted (of those MATURE_DAYS old),
 * first messages after an accept, and replies to them (of those mature), and
 * conversations that reached a call or a positive reply.
 */
export function results(db, { now = Date.now() } = {}) {
  ensureTable(db);
  const cutoff = localDate(new Date(now - MATURE_DAYS * 86_400_000));
  const people = db.prepare('SELECT person_id, arm FROM dm_test').all();
  const cr = db.prepare(`SELECT o.id, o.sent_at, o.message_text,
      EXISTS (SELECT 1 FROM responses r WHERE r.outreach_id = o.id AND r.sentiment = 'accepted') acc
    FROM outreach o WHERE o.person_id = ? AND o.channel = 'linkedin_connect_note' AND o.sent_at >= ?
    ORDER BY o.sent_at LIMIT 1`);
  const after = db.prepare(`SELECT o.id, o.sent_at,
      EXISTS (SELECT 1 FROM responses r WHERE r.outreach_id = o.id
              AND COALESCE(r.sentiment, '') NOT IN ('accepted', 'bounced')) replied,
      EXISTS (SELECT 1 FROM responses r WHERE r.outreach_id = o.id AND r.sentiment = 'positive') positive
    FROM outreach o WHERE o.person_id = ? AND o.channel = 'linkedin_message' AND o.sent_at > ?
    ORDER BY o.sent_at`);
  const out = Object.fromEntries([...ARMS, ...POST_ARMS].map((a) => [a, { people: 0, sent: 0, silentSent: 0, mature: 0, accepted: 0,
    messaged: 0, msgMature: 0, replied: 0, positive: 0 }]));
  const people2 = db.prepare('SELECT person_id, arm, assigned_at FROM dm_test').all();
  for (const { person_id: id, arm, assigned_at: at } of people2) {
    if (!arm.startsWith('post_')) continue;
    const t = out[arm]; t.people++;
    const msgs = after.all(id, String(at).slice(0, 10));
    if (!msgs.length) continue;
    t.messaged++;
    if (String(msgs[0].sent_at).slice(0, 10) <= cutoff) t.msgMature++;
    if (msgs.some((m) => m.replied)) t.replied++;
    if (msgs.some((m) => m.positive)) t.positive++;
  }
  for (const { person_id: id, arm } of people) {
    if (arm.startsWith('post_')) continue;
    const t = out[arm]; t.people++;
    const c = cr.get(id, STARTED);
    if (!c) continue;
    t.sent++;
    if (String(c.message_text ?? '').trim() === SILENT_MARK) t.silentSent++;
    if (String(c.sent_at).slice(0, 10) <= cutoff) { t.mature++; if (c.acc) t.accepted++; }
    const msgs = after.all(id, c.sent_at);
    if (!msgs.length) continue;
    t.messaged++;
    if (String(msgs[0].sent_at).slice(0, 10) <= cutoff) t.msgMature++;
    if (msgs.some((m) => m.replied)) t.replied++;
    if (msgs.some((m) => m.positive)) t.positive++;
  }
  return { arms: out, matureDays: MATURE_DAYS, started: STARTED };
}

// ONE FRESH FOLLOW-UP AFTER SILENCE, IN THE PLAYBOOK ARMS ONLY (2026-12-17, the
// operator: "yes"). The workshop's notes: ghosting is usually busyness, so one
// or two more messages, each a fresh opener on something new of theirs ("Saw
// your post on X. Honest reaction. New question?"), never "just checking in".
// The narrow version he approved: one, not two; at least MATURE_DAYS after an
// unanswered message; only when there is something new of theirs to react to
// (evidence stored after that message). Everywhere else the rule stands:
// silence means not interested.
export const FOLLOWUP_GAP_DAYS = MATURE_DAYS;

/**
 * Where a person stands for the one follow-up: 'none' (their turn is not
 * pending: no message of his, or they answered the last one), 'too_soon',
 * 'due', or 'used' (two or more of his messages since their last reply).
 * `fresh` counts evidence about them stored after his last message.
 */
export function quietFollowup(db, personId, now = Date.now()) {
  const sends = db.prepare(`SELECT id, channel, sent_at FROM outreach WHERE person_id = ? AND sent_at IS NOT NULL
      ORDER BY sent_at, id`).all(personId);
  const lastReply = db.prepare(`SELECT MAX(r.responded_at) t FROM responses r JOIN outreach o ON o.id = r.outreach_id
      WHERE o.person_id = ? AND r.sentiment NOT IN ('accepted', 'bounced')`).get(personId)?.t ?? '';
  const last = sends.at(-1);
  if (!last || last.channel !== 'linkedin_message') return { state: 'none' };
  const unanswered = sends.filter((s) => s.channel === 'linkedin_message' && String(s.sent_at) > String(lastReply));
  if (!unanswered.length) return { state: 'none' };
  const lastSent = String(last.sent_at);
  const fresh = db.prepare(`SELECT COUNT(*) n FROM evidence WHERE person_id = ? AND retrieved_at > ?`)
    .get(personId, lastSent.length <= 10 ? `${lastSent}T23:59:59` : lastSent).n;
  if (unanswered.length >= 2) return { state: 'used', lastSent, fresh };
  const dueOn = new Date(Date.parse(lastSent.slice(0, 10)) + FOLLOWUP_GAP_DAYS * 864e5).toISOString().slice(0, 10);
  return { state: now >= Date.parse(dueOn) ? 'due' : 'too_soon', lastSent, dueOn, fresh };
}

/** Playbook-arm people whose one follow-up is due, oldest message first. */
export function followupsDue(db, now = Date.now()) {
  ensureTable(db);
  return db.prepare(`SELECT person_id, arm FROM dm_test`).all()
    .filter((r) => PLAYBOOK.has(r.arm))
    .map((r) => ({ ...r, ...quietFollowup(db, r.person_id, now) }))
    .filter((r) => r.state === 'due')
    .sort((a, b) => String(a.lastSent).localeCompare(String(b.lastSent)));
}
