// Stage 5h: a public comment on a fresh post, found in a profile the operator pasted.
//
// A pasted profile carries its Activity section, and a few of those carry a
// post the person wrote in the last few days. A short, useful comment there is
// seen by the poster and their network while the post is still in feeds, and
// the operator's headline beside it does whatever selling there is. Measured on
// 507 pastes, 2026-10-17: about one in nine had the person's own post a week
// old or less, and about one in ten of those was worth a comment. So most
// pastes cost nothing here, and the rest cost one short call.
//
// NOTHING HERE TOUCHES LINKEDIN. It reads text the operator copied himself and
// already stored with its provenance marker. It drafts; he posts, by hand, and
// records what he posted.
//
// Usage:
//   npm run comment -- --person <id> [--redo]      the latest paste for one person
//   npm run comment -- --recent [days] [--dry]     every paste of the last N days (default 7)
//   npm run comment -- --revise <id> --file <f>    rewrite draft A on his note
//   npm run comment -- --posted <id> --file <f>    record what he posted
//   npm run comment -- --skip <id>
//   npm run comment -- --replied <id> [--file <f>] [--date YYYY-MM-DD]   what they said back
//   npm run comment -- --email <id>
//   npm run comment -- --more <id> [--url <article>] [--thread <f>]   redraft having read the
//                      article the post links to and/or the comments he pasted from under it
//   npm run comment -- --post <f> [--person <id>] [--url <post>]   one post he copied from his
//                      feed; the poster is matched to their card by name

import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, startRun, finishRun, slugify } from './db.mjs';
import { loadConfig } from './config.mjs';
import { loadBusiness, liveOffers } from './business.mjs';
import { complete, promptBody } from './models.mjs';
import { neverClaimHits } from './never-claim.mjs';
import { heading, bold, dim } from './report.mjs';
import { fetchPage } from './sources/web.mjs';
import { localDate } from './dates.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PROMPT_FILE = 'prompts/draft-comment.md';
const VOICE_FILE = 'prompts/comment-voice.md';
const REVISE_FILE = 'prompts/revise-comment.md';
// FOURTEEN DAYS, counted from today (was seven until 2026-11-07). Seven suited a
// comment written for people scrolling a feed, where a post fades in days. The
// reader is now the poster (prompt v8), and LinkedIn tells them of a comment
// however old the post is; past two weeks they have moved on.
export const WINDOW_DAYS = 14;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['worthy', 'post_date', 'post_excerpt', 'post_excerpt_en', 'summary', 'why', 'draft_a', 'draft_b', 'draft_why'],
  properties: {
    worthy: { type: 'boolean' },
    post_date: { type: 'string', description: 'YYYY-MM-DD, or "" when no post qualifies.' },
    post_excerpt: { type: 'string', description: 'The first ten or so words of the chosen post, as pasted.' },
    post_excerpt_en: { type: 'string', description: 'Those words in English when the post is in another language; "" when it is in English.' },
    summary: { type: 'string', description: 'What the post says, in one or two plain sentences.' },
    why: { type: 'string', description: 'Why it is worth a comment, or which test it fails.' },
    draft_a: { type: 'string' },
    draft_b: { type: 'string' },
    draft_why: { type: 'string', description: 'Why draft A is the comment to post.' },
  },
};

const REVISE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['draft', 'why'],
  properties: {
    draft: { type: 'string', description: 'The revised comment.' },
    why: { type: 'string', description: 'What changed, and why the poster would want to answer it.' },
  },
};

const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const UNIT_DAYS = { m: 1 / 1440, h: 1 / 24, d: 1, w: 7, mo: 30, yr: 365 };

/** The Activity section of a pasted profile, or null when it has none. */
export function activitySection(body) {
  const lines = String(body ?? '').split(/\r\n?|\n/);
  // LinkedIn prints the heading alone; a profile summarized by hand often writes
  // it with the follower count ("Activity (1,200 followers)", "Activity: ...").
  const start = lines.findIndex((l) => /^Activity\s*($|[:(·])/.test(l.trim()));
  if (start < 0) return null;
  const rest = lines.slice(start);
  const end = rest.findIndex((l, i) => i > 0
    && /^(Experience|Education|About|Skills|Licenses & certifications|Interests|Volunteering)$/.test(l.trim()));
  return rest.slice(0, end > 0 ? end : 400).join('\n').slice(0, 12000);
}

/**
 * Every date that opens a line of an Activity section, as days before `now`.
 * LinkedIn prints "Sep 23", "Dec 5, 2023" or "10mo"; a summary pasted by hand
 * writes "2d — text". Relative ages count back from the paste, not from today.
 */
export function postAges(section, pastedAt, now = new Date()) {
  const pasted = new Date(pastedAt);
  const ages = [];
  for (const raw of String(section ?? '').split(/\r\n?|\n/)) {
    const l = raw.trim();
    let d = null; let m;
    if ((m = l.match(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})(?:, (\d{4}))?(?![\d])/))) {
      const y = m[3] ? Number(m[3]) : pasted.getUTCFullYear();
      d = new Date(Date.UTC(y, MONTHS[m[1]], Number(m[2])));
      // A date with no year that lands after the paste was last year's.
      if (!m[3] && d > pasted) d.setUTCFullYear(y - 1);
    } else if ((m = l.match(/^(\d+)\s?(mo|yr|m|h|d|w)\b/))) {
      d = new Date(pasted.getTime() - Number(m[1]) * UNIT_DAYS[m[2]] * 86400000);
    }
    if (d) ages.push((now.getTime() - d.getTime()) / 86400000);
  }
  return ages;
}

/** Whether a paste holds anything young enough to be worth a call. */
export function hasFreshPost(body, pastedAt, now = new Date(), windowDays = WINDOW_DAYS) {
  const section = activitySection(body);
  if (!section) return false;
  return postAges(section, pastedAt, now).some((a) => a >= -1 && a <= windowDays);
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) args[key] = true;
    else { args[key] = next; i++; }
  }
  return args;
}

// ONLY THE EXAMPLES, not the file's explanation of itself: everything after the
// --- line. A fresh clone has no voice file, and gets the posted comments alone.
function voiceExamples(db) {
  let file = '';
  try {
    const raw = readFileSync(resolve(ROOT, VOICE_FILE), 'utf8');
    const at = raw.indexOf('\n---\n');
    file = (at < 0 ? raw : raw.slice(at + 5)).trim();
  } catch { /* none */ }
  // What he actually posted outranks what he once liked, so the latest go first.
  const posted = db.prepare(`SELECT posted_text FROM comments WHERE posted_text IS NOT NULL
      ORDER BY posted_at DESC LIMIT 8`).all().map((r) => `- "${r.posted_text.replace(/\s+/g, ' ').trim()}"`);
  // They teach the voice AND mark what is spent: a prospect skimming his activity
  // sees these beside the new one, so a result in them must not appear again.
  // HIS NOTES ON EARLIER DRAFTS, so a correction made once is not made again.
  // The note and the draft it was about, not a rule distilled from them.
  const notes = db.prepare(`SELECT note, before_text FROM comment_revisions
      ORDER BY id DESC LIMIT 8`).all()
    .map((r) => `- On "${String(r.before_text ?? '').replace(/\s+/g, ' ').trim()}" he asked: ${r.note.replace(/\s+/g, ' ').trim()}`);
  return [posted.length ? `Comments the operator posted, latest first. Match their voice, but every result ` +
      `they cite is already used: do not cite it again.\n${posted.join('\n')}` : '',
    notes.length ? `Changes the operator asked for on earlier drafts, latest first. Draft so he would not ` +
      `have to ask again.\n${notes.join('\n')}` : '',
    file ? `Comments the operator likes:\n${file}` : ''].filter(Boolean).join('\n\n');
}

export function operatorBrief(cfg, business) {
  const you = business.you ?? {};
  const list = (xs) => (xs ?? []).map((x) => `- ${typeof x === 'string' ? x : x.claim}`).join('\n');
  return [
    `## What the operator works on`,
    liveOffers(business)
      .map((o) => `- ${o.name}${o.for ? `: for ${o.for}` : ''}`).join('\n'),
    you.strengths?.length ? `\n## The operator's strengths (stay within these)\n${list(you.strengths)}` : '',
    you.proof_points?.length ? `\n## Public proof points (no client names)\n${list(you.proof_points)}` : '',
    `\n## Never claim\n${list(cfg.operator?.never_claim ?? you.never_claim)}`,
  ].filter(Boolean).join('\n');
}

async function commentOne(db, runId, ctx, person, paste, extra = {}) {
  const org = db.prepare('SELECT name FROM orgs WHERE id = ?').get(person.org_id) ?? {};
  const today = localDate();
  const user = [
    `Today is ${today}. The window is ${WINDOW_DAYS} days: only a post dated ${WINDOW_DAYS} days ago or later qualifies.`,
    `The profile was pasted on ${String(paste.retrieved_at).slice(0, 10)}.`,
    ``,
    `## The person`,
    `${person.name} — ${person.title ?? '(no title)'}, ${org.name ?? person.org_id}`,
    ``,
    ctx.brief,
    ``,
    ctx.examples ? `## Examples of the operator's comments (match the register, not the topics)\n${ctx.examples}\n` : '',
    `## The Activity section, as the operator pasted it`,
    activitySection(paste.body),
    extra.article ? `\n## THE ARTICLE THE POST LINKS TO (${extra.article.url}), as retrieved\n${extra.article.text}` : '',
    extra.thread ? `\n## THE COMMENTS ALREADY UNDER THE POST, as the operator pasted them\n${extra.thread}` : '',
  ].join('\n');
  const res = await complete(db, runId, {
    model: ctx.model, maxTokens: 6000, schema: SCHEMA, system: ctx.prompt,
    messages: [{ role: 'user', content: user }],
  });
  const d = res.data ?? {};
  // THE SAME LITERAL SCREEN THE NOTES PASS. A comment is public, under his name,
  // so a draft naming something he never claims is dropped, not shown.
  const clean = (t) => {
    const s = String(t ?? '').trim();
    return s && !neverClaimHits(s, ctx.neverClaim).length ? s : '';
  };
  const a = clean(d.draft_a); const b = clean(d.draft_b);
  const worthy = Boolean(d.worthy) && Boolean(a || b);
  // A REDRAFT (--more) REPLACES THE DRAFTS IN PLACE, so the card keeps its id
  // and his revise notes; a first draft inserts.
  db.prepare(extra.replaceId
    ? `UPDATE comments SET worthy = @worthy, post_date = @date, post_excerpt = @excerpt, post_excerpt_en = @excerptEn, summary = @summary,
        why = @why, draft_a = @a, draft_b = @b, draft_why = @dwhy, model = @model, prompt_file = @pf,
        cost_usd = COALESCE(cost_usd, 0) + @cost, run_id = @run WHERE id = ${Number(extra.replaceId)}`
    : `INSERT INTO comments (person_id, evidence_id, worthy, post_date, post_excerpt, post_excerpt_en, summary, why,
      draft_a, draft_b, draft_why, model, prompt_file, cost_usd, run_id, created_at)
    VALUES (@person, @ev, @worthy, @date, @excerpt, @excerptEn, @summary, @why, @a, @b, @dwhy, @model, @pf, @cost, @run, @now)`)
    .run({ person: person.id, ev: paste.id, worthy: worthy ? 1 : 0, date: d.post_date || null,
      excerpt: d.post_excerpt ?? '', excerptEn: String(d.post_excerpt_en ?? '').trim() || null, summary: d.summary ?? '',
      why: (d.why ?? '') + (d.worthy && !worthy ? ' (drafts dropped: they named something on the never-claim list)' : ''),
      a: worthy ? (a || b) : '', b: worthy && a ? b : '',
      // The reason is A's; when A was dropped and B stands in, it no longer applies.
      dwhy: worthy && a ? String(d.draft_why ?? '').trim() : '', model: res.model ?? ctx.model, pf: PROMPT_FILE,
      cost: res.cost_usd ?? 0, run: runId, now: new Date().toISOString() });
  return { worthy, why: d.why ?? '', summary: d.summary ?? '', cost: res.cost_usd ?? 0 };
}

/**
 * REDRAFT HAVING READ MORE (2026-11-13): the article the post links to, fetched
 * under the usual robots.txt rule (never LinkedIn; getJson refuses it), and/or
 * the comments he copied from under the post. Both are optional; one is needed.
 */
async function more(db, args) {
  const id = Number(args.more);
  const row = db.prepare('SELECT * FROM comments WHERE id = ?').get(id);
  if (!row) throw new Error(`no comment ${id}`);
  const paste = db.prepare('SELECT id, person_id, retrieved_at, body FROM evidence WHERE id = ?').get(row.evidence_id);
  const person = db.prepare('SELECT * FROM people WHERE id = ?').get(row.person_id);
  const extra = { replaceId: id };
  let url = args.url && args.url !== true ? String(args.url).trim() : '';
  const cfg = await loadConfig();
  const hasThread = args.thread && args.thread !== true;
  if (url) {
    // NEVER A FORBIDDEN HOST, checked at run time against the config's own list,
    // so a pasted LinkedIn link is refused here rather than trusted to robots.txt.
    // With a pasted thread beside it (2026-11-23), the link is dropped and the
    // thread used: the post's own address in the article box had thrown away
    // fourteen pasted comments with it.
    const host = new URL(url).hostname.toLowerCase();
    const banned = (cfg.forbidden_hosts ?? []).map((h) => String(typeof h === 'string' ? h : h.host).toLowerCase());
    if (banned.some((h) => host === h || host.endsWith(`.${h}`))) {
      if (!hasThread) throw new Error(`${host} is never fetched. Paste its text into the comments box instead.`);
      console.log(`${host} is never fetched; the link is ignored and the pasted comments are used.`);
      url = '';
    }
  }
  if (url) {
    const page = await fetchPage(url, { allowBrowser: false });
    if (!page?.ok || !page.text) throw new Error(`could not read ${url}${page?.skipped ? ' (robots.txt disallows it)' : ''}`);
    extra.article = { url, text: page.text.slice(0, 12000) };
    db.prepare(`INSERT INTO evidence (org_id, person_id, kind, claim, source_url, retrieved_at, provenance, body)
      VALUES (?, ?, 'article', ?, ?, ?, 'retrieved', ?)`).run(person.org_id, person.id,
      `Article linked from a post: ${page.title ?? url}`.slice(0, 200), url, new Date().toISOString(), extra.article.text);
  }
  if (args.thread && args.thread !== true) extra.thread = readFileSync(String(args.thread), 'utf8').trim().slice(0, 8000) || '';
  if (!extra.article && !extra.thread) throw new Error('Give the article address, the comments under the post, or both.');
  const business = loadBusiness(cfg);
  const ctx = { model: cfg.models.draft ?? cfg.models.default, prompt: promptBody(PROMPT_FILE),
    brief: operatorBrief(cfg, business), examples: voiceExamples(db),
    neverClaim: cfg.operator?.never_claim ?? business.you?.never_claim };
  const runId = startRun(db, 'comment', { model: ctx.model, notes: `more ${id}` });
  const r = await commentOne(db, runId, ctx, person, paste, extra);
  finishRun(db, runId, { cost_usd: r.cost, n_in: 1, n_out: r.worthy ? 1 : 0 });
  const now = db.prepare('SELECT draft_a, draft_b FROM comments WHERE id = ?').get(id);
  console.log(r.worthy ? `A: ${now.draft_a}\n\nB: ${now.draft_b}` : `not worth a comment now: ${r.why}`);
}

/** Rewrite draft A on the operator's note; keep the note, and the text before and after. */
// THE POST ITSELF, NOT ONLY ITS SUMMARY (2026-12-18). A revise saw an 80-character
// opening and a summary, so "say which numbered item the comment answers" could
// not be done: the numbers were never in front of it. The evidence row holds the
// post, or a whole profile paste with the post in its Activity; from a profile,
// the post is cut out from where its opening appears.
export function postText(db, row, max = 6000) {
  const ev = row.evidence_id ? db.prepare('SELECT body FROM evidence WHERE id = ?').get(row.evidence_id) : null;
  const body = String(ev?.body ?? '');
  if (!body) return '';
  const head = String(row.post_excerpt ?? '').replace(/[\u2026.]+$/, '').trim().slice(0, 60);
  const at = head ? body.indexOf(head) : -1;
  if (at >= 0) return body.slice(at, at + max).trim();
  return body.length <= max ? body.trim() : '';
}

async function revise(db, args) {
  const id = Number(args.revise);
  const row = db.prepare(`SELECT c.*, p.name, p.title, p.org_id FROM comments c
      JOIN people p ON p.id = c.person_id WHERE c.id = ?`).get(id);
  if (!row) throw new Error(`no comment ${id}`);
  const note = args.file && args.file !== true ? readFileSync(String(args.file), 'utf8').trim() : '';
  if (!note) throw new Error('--revise needs --file with what to change');
  const cfg = await loadConfig();
  const business = loadBusiness(cfg);
  const model = cfg.models.draft ?? cfg.models.default;
  const neverClaim = cfg.operator?.never_claim ?? business.you?.never_claim;
  const org = db.prepare('SELECT name FROM orgs WHERE id = ?').get(row.org_id) ?? {};
  const user = [
    `## The poster`, `${row.name} — ${row.title ?? '(no title)'}, ${org.name ?? row.org_id}`, ``,
    `## The post`, `Starts: "${row.post_excerpt ?? ''}"`, `In short: ${row.summary ?? ''}`, ``,
    ...(postText(db, row) ? [`## The post as stored (read it for numbering and wording)`, postText(db, row), ``] : []),
    `## The comment drafted for it`, row.draft_a ?? '', ``,
    `## The operator's note`, note, ``,
    operatorBrief(cfg, business), ``,
    voiceExamples(db),
  ].join('\n');
  const runId = startRun(db, 'comment-revise', { model });
  const res = await complete(db, runId, {
    model, maxTokens: 3000, schema: REVISE_SCHEMA, system: promptBody(REVISE_FILE),
    messages: [{ role: 'user', content: user }],
  });
  const draft = String(res.data?.draft ?? '').trim();
  const cost = res.cost_usd ?? 0;
  finishRun(db, runId, { cost_usd: cost, n_in: 1, n_out: draft ? 1 : 0 });
  if (!draft) throw new Error('the revision came back empty; the draft is unchanged');
  // THE SAME SCREEN AS A FIRST DRAFT. His note does not license a never-claim.
  const hits = neverClaimHits(draft, neverClaim);
  if (hits.length) throw new Error(`the revision named something on the never-claim list (${hits.map((h) => h.term).join(', ')}); the draft is unchanged`);
  const why = String(res.data?.why ?? '').trim();
  db.transaction(() => {
    db.prepare(`INSERT INTO comment_revisions (comment_id, note, before_text, after_text, model, prompt_file,
        cost_usd, run_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, note, row.draft_a, draft, res.model ?? model, REVISE_FILE, cost, runId, new Date().toISOString());
    db.prepare('UPDATE comments SET draft_a = ?, draft_why = ? WHERE id = ?').run(draft, why || row.draft_why, id);
  })();
  console.log(`comment ${id} revised · $${cost.toFixed(4)}\n  ${draft}`);
}

// A PAUSE AFTER A COMMENT (2026-11-14). The operator: no outreach to anyone he
// commented on until the comment has had a day to be seen as itself, not as
// the opening of a pitch. His rule, in his words: "a comment on Friday or over
// the weekend clears on Monday, one on Monday clears on Wednesday". So one full
// day after the comment's day, rolled forward to a weekday, and a weekend
// comment clears on the Monday after it. The hold table already stops the
// drafter and shows on the dashboard, so the pause is a hold.
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** The first local date outreach may resume after a comment posted on `day` (a Date). */
export function commentPauseEnds(day) {
  const d = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  d.setDate(d.getDate() + (d.getDay() === 0 ? 1 : 2));
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return ymd(d);
}

/**
 * THE COMMENT OUT OF A WHOLE PAGE (2026-12-28, the operator: "this is not
 * formatted properly"). He sometimes copies the whole post page, with his
 * comment under it, into the Posted box, and the page went in as the comment:
 * 3,000 characters of LinkedIn chrome on the card, and in the drafter's examples
 * of his comments. On a page paste, his comment is the text after the line that
 * marks his own reply ("... • You", or "You" alone), past its time line ("now",
 * "5m", "2h", "1d"), up to the next blank-line gap or the page footer. Anything
 * else is kept as pasted.
 */
export function commentFromPage(text) {
  const t = String(text ?? '').replace(/\r/g, '');
  if (t.length < 600 && !/notifications/i.test(t)) return t.trim();
  const lines = t.split('\n');
  const youAt = lines.map((l, i) => (/(•\s*You\s*$|^\s*You\s*$)/.test(l) ? i : -1)).filter((i) => i >= 0);
  for (const at of youAt.reverse()) {
    let i = at + 1;
    // Skip the headline and the time line (and blank lines around them).
    const timeAt = lines.slice(i, i + 6).findIndex((l) => /^\s*(now|\d+\s*(m|h|d|w|mo|yr))\s*(•.*)?$/i.test(l));
    if (timeAt < 0) continue;
    i += timeAt + 1;
    while (i < lines.length && !lines[i].trim()) i++;
    const out = [];
    for (; i < lines.length; i++) {
      const l = lines[i];
      if (/^\s*(About|Like|Reply|Accessibility|Help Center|See translation)\s*$/.test(l)) break;
      if (!l.trim() && !lines[i + 1]?.trim()) break;
      out.push(l);
    }
    // LinkedIn's own "… more" link rides along at the end of a long comment.
    const c = out.join('\n').replace(/\s*…\s*more\s*$/, '').trim();
    if (c) return c;
  }
  return t.trim();
}

function record(db, args) {
  const id = Number(args.posted ?? args.skip ?? args.replied ?? args.email);
  const row = db.prepare('SELECT * FROM comments WHERE id = ?').get(id);
  if (!row) throw new Error(`no comment ${id}`);
  const now = new Date().toISOString();
  if (args.posted) {
    const text = commentFromPage(args.file && args.file !== true ? readFileSync(String(args.file), 'utf8') : '');
    if (!text) throw new Error('--posted needs --file with the comment as posted');
    db.prepare('UPDATE comments SET posted_text = ?, posted_at = ?, skipped_at = NULL WHERE id = ?').run(text, now, id);
    const until = commentPauseEnds(new Date());
    const why = `commented on their post; no outreach until a day has passed (comment ${id})`;
    db.prepare(`DELETE FROM hold WHERE person_id = ? AND condition LIKE 'commented on their post;%' AND seeded = 0`).run(row.person_id);
    db.prepare('INSERT INTO hold (person_id, release_after, condition) VALUES (?, ?, ?)').run(row.person_id, until, why);
    console.log(`posted comment ${id} recorded; no outreach to them until ${until}`);
  } else if (args.skip) {
    db.prepare('UPDATE comments SET skipped_at = ? WHERE id = ?').run(now, id);
    console.log(`comment ${id} skipped`);
  } else if (args.replied) {
    // Their words, when he pastes them, so a note can build on the thread.
    const text = args.file && args.file !== true ? readFileSync(String(args.file), 'utf8').trim() : '';
    const date = args.date && args.date !== true ? String(args.date) : now.slice(0, 10);
    db.prepare(`UPDATE comments SET replied = 1, replied_at = COALESCE(replied_at, ?),
        reply_text = COALESCE(NULLIF(?, ''), reply_text) WHERE id = ?`).run(date, text, id);
    console.log(`comment ${id}: they replied${text ? ', their reply recorded' : ''}`);
  } else {
    db.prepare('UPDATE comments SET led_to_email = 1 WHERE id = ?').run(id);
    console.log(`comment ${id}: led to an email`);
  }
}

export const fold = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * WHOSE POST IS IT (2026-12-03). A post copied from the feed opens with the
 * poster's name, often twice and with a suffix ("Jane Doe MBA", "• 1st"). The
 * card is the person whose name starts one of the first lines; when several
 * people share it, the ones he has written to win; still more than one is a
 * refusal that names them, so he can say which.
 */
export function matchPoster(text, people) {
  const lines = String(text).split(/\r?\n/).map(fold).filter(Boolean).slice(0, 12);
  const hits = people.filter((p) => {
    const n = fold(p.name);
    return n.length >= 4 && lines.some((l) => l === n || l.startsWith(`${n} `) || l.startsWith(`${n},`));
  });
  if (hits.length <= 1) return hits;
  const longest = Math.max(...hits.map((p) => fold(p.name).length));
  const best = hits.filter((p) => fold(p.name).length === longest);
  const written = best.filter((p) => p.written);
  return written.length ? written : best;
}

const POSTER_PROMPT = 'prompts/feed-poster.md';
export const POSTER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['worth_card', 'why', 'name', 'title', 'org_name', 'kind'],
  properties: {
    worth_card: { type: 'boolean' },
    why: { type: 'string', description: 'One line: the seat and why it fits a target, or which test it fails.' },
    name: { type: 'string', description: 'The author\'s name as shown.' },
    title: { type: 'string', description: 'Their current title, from the headline.' },
    org_name: { type: 'string', description: 'The organization they work in now, from the headline; "" if none.' },
    kind: { type: 'string', enum: ['end_client', 'public_body', 'investor', 'advisor', 'delivery_firm', 'individual'] },
  },
};

/** The author's name, degree and headline from the top of a copied feed post. */
export function posterOf(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const view = lines.findIndex((l) => /^view\b.*profile$/i.test(l));
  const rest = view >= 0 ? lines.slice(view + 1) : lines.filter((l) => !/^feed post/i.test(l));
  const name = rest[0] ?? '';
  const deg = rest.slice(1, 3).find((l) => /^[•·]?\s*(1st|2nd|3rd\+?)$/.test(l));
  const degree = deg ? Number(deg.match(/\d/)[0]) : null;
  const headline = rest.slice(1, 5).find((l) => l !== deg && !/^[•·]/.test(l) && !/^follow$/i.test(l)
    && !/^\d+\s*[mhdw]\b/.test(l) && l !== name) ?? '';
  return { name, degree, headline };
}

/**
 * AN AUTHOR WITH NO CARD (2026-12-16, the operator: "decides if he is worth a
 * card and if his post is worth a comment", and "put his card in the to paste
 * section if worthy"). One cheap call decides from the headline and the post;
 * a yes files the firm and the person, asks for their profile (lead paste-ask),
 * and the post then goes through the same comment check as any other. A no
 * files nothing and says why.
 */
export async function cardFromPost(db, cfg, text, {
  source = 'operator (feed post)', where = "the operator's feed", ask = 'from your feed', heading = 'as copied from his feed',
} = {}) {
  const poster = posterOf(text);
  if (!poster.name) throw new Error('Could not read the author\'s name at the top of the post.');
  const business = loadBusiness(cfg);
  const targets = (business.targets ?? []).map((t) => `- ${t.name}${t.description ? `: ${String(t.description).replace(/\s+/g, ' ').slice(0, 300)}` : ''}`).join('\n');
  const model = cfg.models.cheap ?? cfg.models.default;
  const runId = startRun(db, 'feed-poster', { model });
  const res = await complete(db, runId, {
    model, maxTokens: 3000, schema: POSTER_SCHEMA, system: promptBody(POSTER_PROMPT),
    messages: [{ role: 'user', content: [
      operatorBrief(cfg, business), '', '## The kinds of people he is looking for', targets || '(none listed)', '',
      `## The post, ${heading}`, text.slice(0, 8000)].join('\n') }],
  });
  finishRun(db, runId, { cost_usd: res.cost_usd ?? 0, n_in: 1, n_out: res.data?.worth_card ? 1 : 0 });
  const d = res.data ?? {};
  if (!d.worth_card) return { person: null, why: d.why ?? '', name: d.name || poster.name };
  return { ...fileCard(db, { ...d, name: d.name || poster.name, title: d.title || poster.headline },
    { degree: poster.degree, source, where, ask }), why: d.why };
}

/**
 * FILE A CARD FROM A JUDGED NAME AND HEADLINE: the firm (if new), the person,
 * and a request for their profile on To paste. Shared by the feed-post check
 * and the paste of people who engaged with his posts (src/engagers.mjs).
 */
export function fileCard(db, d, { degree = null, source, where, ask }) {
  const orgName = String(d.org_name || '').trim() || `${d.name} (independent)`;
  const known = db.prepare('SELECT id FROM orgs WHERE lower(name) = lower(?)').get(orgName);
  const orgId = known?.id ?? slugify(orgName);
  const today = localDate();
  if (!known) {
    db.prepare(`INSERT INTO orgs (id, name, first_seen, source, kind, seeded) VALUES (?, ?, ?, ?, ?, 0)
        ON CONFLICT(id) DO NOTHING`).run(orgId, orgName, today, source, d.kind === 'individual' ? 'individual' : d.kind);
  }
  const personId = slugify(d.name);
  db.prepare(`INSERT INTO people (id, org_id, name, title, degree, notes) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO NOTHING`).run(personId, orgId, d.name, d.title || null, degree, `From ${where} ${today}: ${d.why}`);
  db.prepare(`INSERT INTO paste_asks (person_id, asked_at, note) VALUES (?, ?, ?)
      ON CONFLICT(person_id) DO UPDATE SET asked_at = excluded.asked_at, note = excluded.note`)
    .run(personId, new Date().toISOString(), `${ask}: ${d.why}`.slice(0, 300));
  return { person: db.prepare('SELECT * FROM people WHERE id = ?').get(personId), name: d.name, org: orgName, added: !known };
}

/**
 * ONE POST FROM HIS FEED (2026-12-03, his call). The profile paste found one
 * thread worth answering in 55 since 11-24: most prospects' own Activity is
 * reposts and pep talks. The people he is connected to post in his feed, which
 * he reads anyway, so he can copy one post and get the same check and drafts.
 * Stored as its own evidence row (kind operator_post), never as a profile, so
 * the judge and the paste lists see no change.
 */
async function postOne(db, args) {
  const file = String(args.post);
  const text = readFileSync(file, 'utf8').trim();
  if (!text) throw new Error('the post is empty');
  let person;
  if (args.person && args.person !== true) {
    person = db.prepare('SELECT * FROM people WHERE id = ?').get(String(args.person));
    if (!person) throw new Error(`no person ${args.person}`);
  } else {
    const people = db.prepare(`SELECT p.*, EXISTS (SELECT 1 FROM outreach o WHERE o.person_id = p.id) AS written
        FROM people p`).all();
    const hits = matchPoster(text, people);
    if (!hits.length) {
      const made = await cardFromPost(db, await loadConfig(), text);
      if (!made.person) {
        console.log(`${made.name}: not worth a card, so no comment check -- ${made.why}`);
        return;
      }
      console.log(`${made.person.name}: worth a card (${made.org}${made.added ? ', new firm' : ''}) -- ${made.why}`);
      console.log('  added to To paste: open their profile and paste it on the card.');
      hits.push(made.person);
    }
    if (hits.length > 1) throw new Error(`More than one card has this name: ${hits.map((p) => p.id).join(', ')}. Give --person.`);
    person = hits[0];
  }
  const now = new Date().toISOString();
  const url = args.url && args.url !== true ? String(args.url).trim() : (person.profile_url || `operator-paste:post:${person.id}`);
  // The Activity heading lets the same reader take it; the line under it dates
  // an undated copy, since a post in his feed today is a post from this window.
  const body = `Activity\n\nCopied by the operator from his feed on ${now.slice(0, 10)}; if the post shows no date, it is from the last few days.\n\n${text}`;
  const ev = db.prepare(`INSERT INTO evidence (org_id, person_id, kind, claim, source_url, retrieved_at, provenance, body)
      VALUES (?, ?, 'operator_post', ?, ?, ?, 'operator_supplied', ?)`)
    .run(person.org_id, person.id, `A post by ${person.name}, copied by the operator from his feed ${now}`, url, now, body);
  const cfg = await loadConfig();
  const business = loadBusiness(cfg);
  const ctx = {
    model: cfg.models.draft ?? cfg.models.default,
    prompt: promptBody(PROMPT_FILE),
    brief: operatorBrief(cfg, business),
    examples: voiceExamples(db),
    neverClaim: cfg.operator?.never_claim ?? business.you?.never_claim,
  };
  const runId = startRun(db, 'comment', { model: ctx.model });
  const r = await commentOne(db, runId, ctx, person, { id: ev.lastInsertRowid, retrieved_at: now, body });
  finishRun(db, runId, { cost_usd: r.cost, n_in: 1, n_out: r.worthy ? 1 : 0 });
  console.log(`${person.name}: ${r.worthy ? 'worth a comment' : 'not worth a comment'} -- ${String(r.worthy ? r.summary : r.why).slice(0, 200)}`);
}

/**
 * THE CHECK AND DRAFTS FOR ONE POST ALREADY FILED AS EVIDENCE (2026-12-24), for
 * src/post-watch.mjs: a post a search index holds, its title and excerpt only.
 */
export async function draftForPost(db, person, paste) {
  const cfg = await loadConfig();
  const business = loadBusiness(cfg);
  const ctx = {
    model: cfg.models.draft ?? cfg.models.default,
    prompt: promptBody(PROMPT_FILE),
    brief: operatorBrief(cfg, business),
    examples: voiceExamples(db),
    neverClaim: cfg.operator?.never_claim ?? business.you?.never_claim,
  };
  const runId = startRun(db, 'comment', { model: ctx.model, notes: 'indexed post' });
  const r = await commentOne(db, runId, ctx, person, paste);
  finishRun(db, runId, { cost_usd: r.cost, n_in: 1, n_out: r.worthy ? 1 : 0 });
  return r;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const db = openDb();
  if (args.post) { await postOne(db, args); db.close(); return; }
  if (args.revise) { await revise(db, args); db.close(); return; }
  if (args.more) { await more(db, args); db.close(); return; }
  if (args.posted || args.skip || args.replied || args.email) { record(db, args); db.close(); return; }

  const latestPaste = db.prepare(`SELECT id, person_id, retrieved_at, body FROM evidence
      WHERE kind = 'operator_profile' AND person_id = ? AND body IS NOT NULL ORDER BY id DESC LIMIT 1`);
  let pastes;
  if (args.person && args.person !== true) {
    pastes = [latestPaste.get(String(args.person))].filter(Boolean);
  } else if (args.recent) {
    const days = Number(args.recent === true ? WINDOW_DAYS : args.recent) || WINDOW_DAYS;
    const since = new Date(Date.now() - days * 86400000).toISOString();
    pastes = db.prepare(`SELECT DISTINCT person_id FROM evidence
        WHERE kind = 'operator_profile' AND retrieved_at >= ? AND body IS NOT NULL`).all(since)
      .map((r) => latestPaste.get(r.person_id)).filter(Boolean);
  } else {
    console.log('Pass --person <id>, or --recent [days].');
    db.close(); return;
  }
  const done = new Set(db.prepare('SELECT evidence_id FROM comments').all().map((r) => r.evidence_id));
  const now = new Date();
  pastes = pastes.filter((p) => (args.redo || !done.has(p.id)) && hasFreshPost(p.body, p.retrieved_at, now));
  console.log(heading(`COMMENT — ${pastes.length} paste(s) with a post from the last ${WINDOW_DAYS} days`));
  if (!pastes.length || args.dry) {
    for (const p of pastes) console.log(`  ${p.person_id}`);
    db.close(); return;
  }

  const cfg = await loadConfig();
  const business = loadBusiness(cfg);
  const ctx = {
    model: cfg.models.draft ?? cfg.models.default,
    prompt: promptBody(PROMPT_FILE),
    brief: operatorBrief(cfg, business),
    examples: voiceExamples(db),
    neverClaim: cfg.operator?.never_claim ?? business.you?.never_claim,
  };
  const runId = startRun(db, 'comment', { model: ctx.model });
  let spent = 0; let worthy = 0;
  for (const p of pastes) {
    const person = db.prepare('SELECT * FROM people WHERE id = ?').get(p.person_id);
    if (!person) continue;
    const r = await commentOne(db, runId, ctx, person, p);
    spent += r.cost; if (r.worthy) worthy++;
    console.log(`  ${r.worthy ? bold('COMMENT') : dim('no     ')} ${String(person.name).padEnd(24)} `
      + dim(String(r.worthy ? r.summary : r.why).slice(0, 90)));
  }
  console.log(dim(`\n  ${worthy} worth a comment of ${pastes.length} · $${spent.toFixed(4)}`));
  finishRun(db, runId, { cost_usd: spent, n_in: pastes.length, n_out: worthy });
  db.close();
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) await main();
