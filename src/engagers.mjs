// PEOPLE WHO ENGAGED WITH THE OPERATOR'S POSTS (2026-12-17).
//
// A workshop on LinkedIn direct messages ranked whom to write to first:
// commenters on your posts, then likers, then profile viewers, and only then
// cold lists. The scanner found people only through news, agendas and
// searches, so it never saw any of them. The operator copies one such list
// from his own notifications, by hand, as he copies profiles, and pastes it on
// the dashboard. Nothing here touches LinkedIn: the text is what he pasted.
//
// One cheap call reads the list and judges each person by the feed-author test
// (prompts/engagers.md). Then, per person:
//   - a card already in the book: the engagement is recorded, as evidence the
//     drafter reads, and a profile is asked for if none is on file;
//   - no card, worth one: the firm and person are filed and put on To paste;
//   - no card, not worth one: nothing is filed; the reason is printed.
// Ranking is untouched (ranking changes go through his verdicts): an engager
// reaches To paste by the ask, not by a boost.

import { readFileSync } from 'node:fs';
import { openDb, startRun, finishRun } from './db.mjs';
import { loadConfig } from './config.mjs';
import { loadBusiness } from './business.mjs';
import { complete, promptBody } from './models.mjs';
import { localDate } from './dates.mjs';
import { fileCard, fold, operatorBrief, POSTER_SCHEMA } from './comment.mjs';

const PROMPT = 'prompts/engagers.md';
export const KINDS = { commented: 'commented on', liked: 'liked', viewed: 'viewed' };

const PERSON = {
  ...POSTER_SCHEMA,
  required: [...POSTER_SCHEMA.required, 'headline', 'degree', 'comment'],
  properties: {
    ...POSTER_SCHEMA.properties,
    headline: { type: 'string' },
    degree: { type: 'integer', enum: [0, 1, 2, 3] },
    comment: { type: 'string' },
  },
};
const SCHEMA = { type: 'object', additionalProperties: false, required: ['people'],
  properties: { people: { type: 'array', items: PERSON } } };

export function ensureTable(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS engagements (
    id        INTEGER PRIMARY KEY,
    person_id TEXT NOT NULL REFERENCES people(id),
    kind      TEXT NOT NULL CHECK (kind IN ('commented', 'liked', 'viewed')),
    post      TEXT NOT NULL DEFAULT '',
    comment   TEXT,
    seen_at   TEXT NOT NULL,
    UNIQUE (person_id, kind, post))`);
}

/** What the engagement says, in one line the drafter and the card can show. */
export function engagementClaim(name, kind, post, date) {
  return kind === 'viewed'
    ? `${name} viewed the operator's LinkedIn profile (seen ${date})`
    : `${name} ${KINDS[kind]} the operator's LinkedIn post${post ? ` about ${post}` : ''} (seen ${date})`;
}

/** Cards whose name matches, folded; more than one is ambiguous and left alone. */
export function cardsNamed(db, name) {
  const n = fold(name);
  if (n.length < 4) return [];
  return db.prepare('SELECT * FROM people').all().filter((p) => fold(p.name) === n);
}

/** Record one engagement on a card, once per person, kind and post. */
export function record(db, person, { kind, post = '', comment = '', date = localDate() }) {
  ensureTable(db);
  const fresh = db.prepare(`INSERT INTO engagements (person_id, kind, post, comment, seen_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(person_id, kind, post) DO NOTHING`).run(person.id, kind, post, comment || null, new Date().toISOString());
  if (!fresh.changes) return false;
  const claim = engagementClaim(person.name, kind, post, date);
  db.prepare(`INSERT INTO evidence (org_id, person_id, kind, claim, source_url, retrieved_at, provenance, body)
      VALUES (?, ?, 'operator_engagement', ?, ?, ?, 'operator_supplied', ?)`)
    .run(person.org_id, person.id, claim, `operator-paste:engagement:${person.id}:${kind}:${date}`,
      new Date().toISOString(), comment ? `${claim}. Their comment: "${comment}"` : claim);
  return true;
}

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).join(' ').split(/\s--/).map((a) => a.replace(/^--/, ''))
    .filter(Boolean).map((a) => { const i = a.indexOf(' '); return i < 0 ? [a, true] : [a.slice(0, i), a.slice(i + 1).trim()]; }));
  const kind = String(args.kind ?? '');
  if (!KINDS[kind]) throw new Error('--kind must be commented, liked or viewed');
  const text = readFileSync(String(args.file), 'utf8').trim();
  if (!text) throw new Error('Nothing pasted.');
  const post = args.post && args.post !== true ? String(args.post).trim() : '';
  const db = openDb();
  ensureTable(db);
  const cfg = await loadConfig();
  const business = loadBusiness(cfg);
  const targets = (business.targets ?? []).map((t) => `- ${t.name}${t.description ? `: ${String(t.description).replace(/\s+/g, ' ').slice(0, 300)}` : ''}`).join('\n');
  const model = cfg.models.cheap ?? cfg.models.default;
  const runId = startRun(db, 'engagers', { model });
  const res = await complete(db, runId, {
    model, maxTokens: 12000, schema: SCHEMA, system: promptBody(PROMPT),
    messages: [{ role: 'user', content: [
      operatorBrief(cfg, business), '', '## The kinds of people he is looking for', targets || '(none listed)', '',
      `## The list: people who ${kind === 'viewed' ? 'viewed his profile' : `${KINDS[kind]} his post${post ? ` about ${post}` : ''}`}`,
      text.slice(0, 30000)].join('\n') }],
  });
  const people = res.data?.people ?? [];
  const today = localDate();
  let known = 0, filed = 0, skipped = 0;
  const hasProfile = db.prepare(`SELECT 1 FROM evidence WHERE person_id = ? AND kind = 'operator_profile' LIMIT 1`);
  for (const d of people) {
    const hits = cardsNamed(db, d.name);
    if (hits.length > 1) { console.log(`${d.name}: ${hits.length} cards share this name (${hits.map((h) => h.id).join(', ')}); left alone`); continue; }
    let person = hits[0];
    if (person) {
      known++;
      const isNew = record(db, person, { kind, post, comment: d.comment, date: today });
      if (!hasProfile.get(person.id)) {
        db.prepare(`INSERT INTO paste_asks (person_id, asked_at, note) VALUES (?, ?, ?)
            ON CONFLICT(person_id) DO UPDATE SET asked_at = excluded.asked_at, note = excluded.note`)
          .run(person.id, new Date().toISOString(), engagementClaim(person.name, kind, post, today).slice(0, 300));
      }
      console.log(`${person.name}: already on a card${isNew ? '; engagement recorded' : '; already recorded'}`);
      continue;
    }
    if (!d.worth_card) { skipped++; console.log(`${d.name}: not worth a card -- ${d.why}`); continue; }
    const made = fileCard(db, { ...d, title: d.title || d.headline }, {
      degree: d.degree || null, source: `operator (${kind === 'viewed' ? 'profile viewer' : `${kind} his post`})`,
      where: `people who ${KINDS[kind]} the operator's ${kind === 'viewed' ? 'profile' : 'post'}`,
      ask: kind === 'viewed' ? 'viewed your profile' : `${KINDS[kind]} your post${post ? ` about ${post}` : ''}` });
    record(db, made.person, { kind, post, comment: d.comment, date: today });
    filed++;
    console.log(`${made.person.name}: worth a card (${made.org}${made.added ? ', new firm' : ''}), on To paste -- ${d.why}`);
  }
  finishRun(db, runId, { cost_usd: res.cost_usd ?? 0, n_in: people.length, n_out: filed });
  console.log(`\n${people.length} read: ${known} already on cards, ${filed} new cards on To paste, ${skipped} not worth a card · $${(res.cost_usd ?? 0).toFixed(4)}`);
  db.close();
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) await main();
