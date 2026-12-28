// Stage 5i: fresh posts by the people on cards, found through a search index.
//
// Every post worth a comment used to turn up by accident: 28 of 301 profile
// pastes carried one (2026-12-24), and nothing looked for them on purpose. This
// asks a web search index for each rated person's own recent posts, on a
// rotation (rated 4-5 every two weeks, rated 3 every month), and hands any post
// from the comment window to the same check and drafts as a pasted one.
//
// NOTHING HERE REQUESTS A LINKEDIN ADDRESS. The search provider holds the index;
// the title and snippet are its copy, and the operator's ruling (2026-12-24)
// allows reading them: "using google or other crawlers to recover LI content or
// their extract is allowed". The post's address is stored so the card can link
// to it for him to click; nothing follows it.
//
// Who is searched: anyone rated 3+ who has not declined, is not on
// do_not_contact and is not held. That includes people whose connection request
// went unanswered: a new post of theirs is a new event, and a public comment on
// it is the one follow-up the operator allows after silence (2026-12-24).
//
// Usage:
//   npm run posts                       the people due today (default 50)
//   npm run posts -- --limit 20 --dry   who would be searched, without searching
//   npm run posts -- --person <id>      one person, due or not
//   npm run posts -- --topics           each target's topic of the day (daily step 4a3)
//   npm run posts -- --topics --target "space risk"   every topic of the matching targets

import { openDb, startRun, finishRun } from './db.mjs';
import { loadConfig } from './config.mjs';
import { stages } from './funnel.mjs';
import { searchNews } from './sources/tavily.mjs';
import { draftForPost, WINDOW_DAYS } from './comment.mjs';
import { heading, bold, dim } from './report.mjs';

export const EVERY_DAYS = { top: 14, rest: 30 };   // 4-5, then 3
export const DAILY_LIMIT = 50;

export function ensureTable(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS post_searches (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    person_id   TEXT NOT NULL REFERENCES people(id),
    searched_at TEXT NOT NULL,
    results     INTEGER NOT NULL,   -- post addresses the index returned
    theirs      INTEGER NOT NULL,   -- of those, the person's own
    fresh       INTEGER NOT NULL,   -- of those, inside the comment window and new to us
    error       TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_post_searches_person ON post_searches(person_id);`);
}

/** The posting time a LinkedIn activity id carries: its top bits are milliseconds since 1970. */
export function postDate(url) {
  const m = String(url ?? '').match(/activity[-:](\d{15,22})/);
  if (!m) return null;
  const ms = Number(BigInt(m[1]) >> 22n);
  if (!(ms > Date.UTC(2015, 0, 1)) || ms > Date.now() + 864e5) return null;
  return new Date(ms).toISOString().slice(0, 10);
}

export const fold = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** The author part of a post address: /posts/<handle>_<words>-activity-... */
export function postHandle(url) {
  try {
    const m = new URL(url).pathname.match(/^\/posts\/([^_/]+)_/);
    return m ? decodeURIComponent(m[1]).toLowerCase() : null;
  } catch { return null; }
}

const profileHandle = (u) => String(u ?? '').match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1]?.toLowerCase() ?? null;

/**
 * Whether a post address is this person's own. Their profile handle when we have
 * it decides alone; without one, the handle must carry their last name and their
 * first name or initial (a shared name is the risk, so a firm word in the title
 * or snippet is also required then).
 */
export function isTheirs(url, person, text = '', org = '') {
  const h = postHandle(url);
  if (!h) return false;
  const own = profileHandle(person.profile_url);
  if (own) return decodeURIComponent(own) === h;
  const parts = fold(person.name).replace(/\b(dr|phd|mba|jr|sr|ii|iii|pe|cpa)\b\.?/g, ' ')
    .replace(/[^a-z\s-]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
  if (parts.length < 2) return false;
  const first = parts[0]; const last = parts[parts.length - 1];
  const fh = fold(h).replace(/[^a-z]/g, '');
  if (!fh.includes(last) || !(fh.startsWith(first) || fh.startsWith(first[0]))) return false;
  const firmWords = fold(org).split(/[^a-z]+/).filter((w) => w.length > 3 && !/^(group|holdings|company|corporation|inc|llc|partners|services|university)$/.test(w));
  const hay = fold(text);
  return !firmWords.length || firmWords.some((w) => hay.includes(w)) || hay.includes(fold(person.name));
}

/** Who is due, best-rated and longest-unsearched first. */
export function due(db, { limit = DAILY_LIMIT, today = new Date() } = {}) {
  ensureTable(db);
  const rated = stages(db).filter((s) => Number(s.rating) >= 3);
  const last = new Map(db.prepare('SELECT person_id, MAX(searched_at) t FROM post_searches GROUP BY person_id').all()
    .map((r) => [r.person_id, r.t]));
  const blocked = new Set(db.prepare(`
      SELECT p.id FROM people p WHERE EXISTS (SELECT 1 FROM do_not_contact d WHERE d.person_id = p.id OR d.org_id = p.org_id)
         OR EXISTS (SELECT 1 FROM hold h WHERE h.person_id = p.id AND h.release_after > date('now', 'localtime'))
         OR EXISTS (SELECT 1 FROM responses r JOIN outreach o ON o.id = r.outreach_id
                     WHERE o.person_id = p.id AND r.sentiment = 'negative')`).all().map((r) => r.id));
  const out = [];
  for (const s of rated) {
    if (blocked.has(s.id)) continue;
    const every = s.rating >= 4 ? EVERY_DAYS.top : EVERY_DAYS.rest;
    const t = last.get(s.id);
    const age = t ? (today - new Date(t)) / 864e5 : Infinity;
    if (age < every) continue;
    out.push({ id: s.id, rating: s.rating, age });
  }
  out.sort((a, b) => b.rating - a.rating || b.age - a.age);
  return out.slice(0, limit);
}

/** File one indexed post as evidence about its author; null when it is already on file. */
export function filePost(db, person, x) {
  const now = new Date().toISOString();
  const body = `Activity\n\nFound in a web search index on ${now.slice(0, 10)}; the post's address dates it ${x.date}. `
    + `This is the index's title and excerpt, not the whole post.\n\n${person.name} posted this on ${x.date}:\n${x.title}\n${x.snippet}`;
  const ev = db.prepare(`INSERT OR IGNORE INTO evidence (org_id, person_id, kind, claim, source_url, retrieved_at, provenance, body)
      VALUES (?, ?, 'indexed_post', ?, ?, ?, 'retrieved', ?)`)
    .run(person.org_id, person.id, `A LinkedIn post by ${person.name} dated ${x.date}, as a search index holds it`, x.url, now, body);
  return ev.changes ? { id: ev.lastInsertRowid, retrieved_at: now, body, date: x.date, url: x.url } : null;
}

/** Search one person; file any fresh post of theirs as evidence and run the comment check on it. */
export async function searchOne(db, person, { draft = true, windowDays = WINDOW_DAYS } = {}) {
  ensureTable(db);
  const org = db.prepare('SELECT name FROM orgs WHERE id = ?').get(person.org_id)?.name ?? '';
  const q = `"${person.name}" ${org}`.trim();
  const r = await searchNews(q, { topic: 'general', requireDate: false, includeDomains: ['linkedin.com'],
    allowIndexedPosts: true, maxResults: 10 });
  const posts = (r.results ?? []).filter((x) => /linkedin\.com\/posts\//.test(x.url));
  const theirs = posts.filter((x) => isTheirs(x.url, person, `${x.title} ${x.snippet}`, org));
  const cutoff = new Date(Date.now() - windowDays * 864e5).toISOString().slice(0, 10);
  const known = db.prepare('SELECT 1 FROM evidence WHERE source_url = ?');
  // THE SAME POST FROM A PASTE: a comment card already dated within a day of it
  // means the post was checked once; a paste dates posts only roughly.
  const seen = db.prepare(`SELECT 1 FROM comments WHERE person_id = ? AND post_date IS NOT NULL
      AND abs(julianday(post_date) - julianday(?)) <= 1`);
  const fresh = theirs.map((x) => ({ ...x, date: postDate(x.url) }))
    .filter((x) => x.date && x.date >= cutoff && !known.get(x.url) && !seen.get(person.id, x.date))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO post_searches (person_id, searched_at, results, theirs, fresh, error) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(person.id, now, posts.length, theirs.length, fresh.length, r.error ?? null);
  const filed = fresh.map((x) => filePost(db, person, x)).filter(Boolean);
  const checked = [];
  if (draft && filed.length) {
    // The newest is the one worth a comment; older ones stay on file as events.
    checked.push(await draftForPost(db, person, filed[0]));
  }
  return { posts: posts.length, theirs: theirs.length, fresh: filed, checked, error: r.error ?? null };
}

// ---- the topic sweep -------------------------------------------------------
//
// THE WAY THAT WORKS (2026-12-24, measured): a search index finds a post by its
// words, not its author's name. Name searches found 0 of 12 posts known from
// pastes; 12 topic searches limited to the past week found 73 posts, all under
// two weeks old. So each day one topic per target (its `post_topics` in the
// business file, taken in turn) is searched for the past week's posts. A post
// by someone on a card is filed and checked for a comment. A post by someone
// new has its author's profile looked up in the same index (the post address
// carries only their handle); the feed-poster check decides whether they are
// worth a card, and a yes files the card, asks for their profile on To paste,
// and checks the post for a comment. Capped per day, since each new card asks
// for his attention.

// 17 searches + 30 lookups is about 47 credits a day, ~1,400 a month: inside
// the 1,500 the operator approved (2026-12-24).
export const TOPIC_LIMITS = { lookups: 30, newCards: 5 };

function ensureSeen(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS post_seen (
    url     TEXT PRIMARY KEY,
    seen_at TEXT NOT NULL,
    topic   TEXT,
    outcome TEXT NOT NULL        -- book | card | not_worth | no_profile | capped
  )`);
}

/** The topic each target searches today: its list taken in turn, one a day. */
export function todaysTopics(targets, day = new Date()) {
  const n = Math.floor(day.getTime() / 864e5);
  return targets.filter((t) => t.status !== 'retired' && Array.isArray(t.post_topics) && t.post_topics.length)
    .map((t) => ({ target: t.name, topic: t.post_topics[n % t.post_topics.length] }));
}

/** The author's profile as the search index holds it, by the exact handle in their post's address. */
export async function lookupProfile(handle) {
  const r = await searchNews(`linkedin.com/in/${handle}`, { topic: 'general', requireDate: false,
    includeDomains: ['linkedin.com'], allowIndexedPosts: true, allowIndexedProfiles: true, maxResults: 5 });
  const hit = (r.results ?? []).find((x) => profileHandle(x.url) === handle);
  if (!hit) return null;
  const text = String(hit.snippet ?? '');
  const name = text.match(/^#\s*([^\n#]+?)\s+Headline:/)?.[1]?.trim() ?? text.match(/^#\s*([^\n]+)/)?.[1]?.trim();
  const headline = text.match(/Headline:\s*(.+?)(?:\s+Current role:|\s+Seniority:|\s+Location:|$)/)?.[1]?.trim() ?? '';
  const role = text.match(/Current role:\s*(.+?)(?:\s+Seniority:|\s+Location:|$)/)?.[1]?.trim() ?? '';
  // A copy that opens on LinkedIn's own button text ("View X's full profile") has no clean name.
  if (!name || /^view\b/i.test(name) || /full profile/i.test(name)) return null;
  return { name, headline: [headline, role && !headline.includes(role) ? `Current role: ${role}` : ''].filter(Boolean).join(' · '), url: hit.url };
}

export async function topicSweep(db, { limits = TOPIC_LIMITS, dry = false, log = console.log, only = null } = {}) {
  ensureTable(db); ensureSeen(db);
  const cfg = await loadConfig();
  const { loadBusiness } = await import('./business.mjs');
  const { cardFromPost } = await import('./comment.mjs');
  const targets = loadBusiness(cfg).targets ?? [];
  // --target: every topic of the targets whose name contains it, not just today's
  // one, to try a new target's topics at once.
  const topics = only
    ? targets.filter((t) => t.status !== 'retired' && t.name.toLowerCase().includes(String(only).toLowerCase()))
      .flatMap((t) => (t.post_topics ?? []).map((topic) => ({ target: t.name, topic })))
    : todaysTopics(targets);
  const byHandle = new Map();
  for (const p of db.prepare(`SELECT * FROM people WHERE profile_url IS NOT NULL`).all()) {
    const h = profileHandle(p.profile_url); if (h) byHandle.set(decodeURIComponent(h), p);
  }
  const seen = db.prepare('SELECT 1 FROM post_seen WHERE url = ?');
  const known = db.prepare('SELECT 1 FROM evidence WHERE source_url = ?');
  const mark = db.prepare(`INSERT OR REPLACE INTO post_seen (url, seen_at, topic, outcome) VALUES (?, ?, ?, ?)`);
  const cutoff = new Date(Date.now() - WINDOW_DAYS * 864e5).toISOString().slice(0, 10);
  const tally = { searches: 0, posts: 0, fresh: 0, book: 0, lookups: 0, cards: 0, notWorth: 0, worthy: 0, cost: 0 };
  for (const { target, topic } of topics) {
    if (dry) { log(`  ${target}: "${topic}"`); continue; }
    const r = await searchNews(topic, { topic: 'general', requireDate: false, includeDomains: ['linkedin.com'],
      allowIndexedPosts: true, timeRange: 'week', maxResults: 20 });
    tally.searches++;
    for (const x of r.results ?? []) {
      const h = postHandle(x.url); if (!h) continue;
      tally.posts++;
      const date = postDate(x.url);
      if (!date || date < cutoff || seen.get(x.url) || known.get(x.url)) continue;
      tally.fresh++;
      const post = { ...x, date };
      let person = byHandle.get(h);
      let outcome = 'book';
      if (!person) {
        if (tally.lookups >= limits.lookups || tally.cards >= limits.newCards) { continue; }   // not marked: try again tomorrow
        tally.lookups++;
        const prof = await lookupProfile(h);
        if (!prof) { mark.run(x.url, new Date().toISOString(), topic, 'no_profile'); continue; }
        const same = db.prepare('SELECT * FROM people WHERE lower(name) = lower(?)').all(prof.name);
        if (same.length === 1 && !same[0].profile_url) {
          person = same[0];
        } else {
          const made = await cardFromPost(db, cfg, `${prof.name}\n${prof.headline}\n\n${x.title}\n${x.snippet}`, {
            source: 'search index (topic post)', where: `a web search for posts on "${topic}"`,
            ask: 'post found by search', heading: 'as a web search index holds it (title and excerpt only)' });
          if (!made.person) { tally.notWorth++; mark.run(x.url, new Date().toISOString(), topic, 'not_worth'); log(dim(`  no      ${String(prof.name).padEnd(26)} ${String(made.why).slice(0, 80)}`)); continue; }
          person = made.person; outcome = 'card'; tally.cards++;
        }
        if (!person.profile_url) db.prepare('UPDATE people SET profile_url = ? WHERE id = ?').run(prof.url, person.id);
        person = db.prepare('SELECT * FROM people WHERE id = ?').get(person.id);
        byHandle.set(h, person);
      } else tally.book++;
      mark.run(x.url, new Date().toISOString(), topic, outcome);
      const already = db.prepare(`SELECT 1 FROM comments WHERE person_id = ? AND post_date IS NOT NULL
          AND abs(julianday(post_date) - julianday(?)) <= 1`).get(person.id, date);
      const filed = filePost(db, person, post);
      if (!filed || already) continue;
      const c = await draftForPost(db, person, filed);
      tally.cost += c.cost ?? 0; if (c.worthy) tally.worthy++;
      log(`  ${c.worthy ? bold('COMMENT') : 'post   '} ${String(person.name).padEnd(26)} ${dim(`${outcome === 'card' ? 'new card · ' : ''}${date} · ${String(c.worthy ? c.summary : c.why).slice(0, 70)}`)}`);
    }
  }
  return tally;
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (k) => { const i = argv.indexOf(`--${k}`); return i < 0 ? undefined : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
  const db = openDb();
  ensureTable(db);
  await loadConfig();
  if (arg('topics')) {
    console.log(heading('POSTS BY TOPIC — the past week\'s posts on each target\'s topic of the day'));
    const runId = startRun(db, 'post-watch', { notes: 'topic sweep' });
    const only = typeof arg('target') === 'string' ? arg('target') : null;
    const t = await topicSweep(db, { dry: Boolean(arg('dry')), only });
    console.log(dim(`\n  ${t.searches} searches · ${t.posts} posts · ${t.fresh} new in the last ${WINDOW_DAYS} days · `
      + `${t.book} by people on cards · ${t.lookups} authors looked up · ${t.cards} new cards (${t.notWorth} not worth one) · `
      + `${t.worthy} worth a comment · $${t.cost.toFixed(4)} drafting`));
    finishRun(db, runId, { cost_usd: t.cost, n_in: t.fresh, n_out: t.worthy });
    db.close(); return;
  }
  let list;
  if (arg('person')) list = [{ id: String(arg('person')), rating: null }];
  else list = due(db, { limit: Number(arg('limit')) || DAILY_LIMIT });
  console.log(heading(`POSTS — ${list.length} people to search for a post from the last ${WINDOW_DAYS} days`));
  if (arg('dry')) {
    for (const p of list) console.log(`  ${String(p.rating ?? '-')}  ${p.id}`);
    db.close(); return;
  }
  const runId = startRun(db, 'post-watch', { notes: `${list.length} searched` });
  let found = 0; let worthy = 0; let cost = 0;
  for (const p of list) {
    const person = db.prepare('SELECT * FROM people WHERE id = ?').get(p.id);
    if (!person) continue;
    const r = await searchOne(db, person);
    found += r.fresh.length;
    for (const c of r.checked) { cost += c.cost ?? 0; if (c.worthy) worthy++; }
    if (r.fresh.length || r.error) {
      console.log(`  ${r.checked[0]?.worthy ? bold('COMMENT') : 'post   '} ${String(person.name).padEnd(26)} `
        + dim(r.error ? `error: ${r.error}` : `${r.fresh[0].date} ${String(r.checked[0]?.summary || r.checked[0]?.why || '').slice(0, 80)}`));
    }
  }
  console.log(dim(`\n  ${found} fresh post(s), ${worthy} worth a comment, of ${list.length} searched · $${cost.toFixed(4)}`));
  finishRun(db, runId, { cost_usd: cost, n_in: list.length, n_out: worthy });
  db.close();
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) await main();
