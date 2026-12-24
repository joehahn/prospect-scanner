// An outside review of the whole system by models from other makers.
//
// WHY THIS EXISTS. The system is built and revised by one model, and a run of
// small revisions can move it away from optimal without any one of them looking
// wrong: on 2026-11-12 a replay found eleven drafting-prompt versions made no
// measurable difference to how close drafts came to what the operator sent. A
// reviewer from another maker is not anchored on those choices. The operator
// asked for one now and quarterly after that.
//
// WHAT THEY GET. One packet, the same for each reviewer: the docs, every prompt,
// the operator's config, the header comment of every source file (what it does
// and why, not its code), the funnel and cost numbers, and the last N days of
// outreach as drafted, as sent, and what happened. Email addresses and phone
// numbers are taken out; names are not, at the operator's call (2026-11-12):
// they are public and already go to the model that builds this. Every call goes
// through OpenRouter to zero-data-retention endpoints only (openrouter.mjs).
//
// WHAT HAPPENS TO THEIR ADVICE. Nothing automatic. A suggestion is adopted only
// if it removes something, or a replay or the outcome numbers show a gain.
// Reports land in data/reviews/.
//
// Usage:
//   npm run review -- [--days 60] [--models a,b] [--packet-only] [--focus discovery]
//   npm run review -- --focus segment --segment <industry id> [--packet-only]
//   npm run review -- [--context <file>]   append the operator's own note (tests
//                                          running and their read dates, goals)

import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, startRun, finishRun } from './db.mjs';
import { loadConfig } from './config.mjs';
import { complete, promptBody } from './models.mjs';
import { ratingOf } from './measures.mjs';
import { heading, dim } from './report.mjs';
import { localDate } from './dates.mjs';
import { sends, requestCalls, personTargets, MATURE_DAYS, ACCEPT_DAYS } from './outcomes.mjs';
import { stages } from './funnel.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PROMPT = 'prompts/outside-review.md';
const PROMPT_DISCOVERY = 'prompts/outside-review-discovery.md';
const PROMPT_SEGMENT = 'prompts/outside-review-segment.md';

function arg(name, dflt) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : dflt;
}

const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');
const scrub = (s) => String(s ?? '')
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
  .replace(/\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g, '[phone]');

/** The leading comment block of a source file: what it does and why. */
function header(rel) {
  const out = [];
  for (const line of read(rel).split('\n')) {
    if (/^\s*(\/\/|\/\*|\*)/.test(line) || (!line.trim() && out.length)) out.push(line);
    else if (out.length || line.trim()) break;
    if (out.length >= 80) break;
  }
  return out.join('\n').trim();
}

function files(dir, ext) {
  const abs = resolve(ROOT, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs, { withFileTypes: true }).flatMap((e) => (e.isDirectory()
    ? files(join(dir, e.name), ext) : e.name.endsWith(ext) ? [join(dir, e.name)] : []));
}

function numbers(db, since) {
  const rows = (sql, ...a) => db.prepare(sql).all(...a);
  const table = (rs) => (rs.length ? [Object.keys(rs[0]).join(' | '), ...rs.map((r) => Object.values(r).join(' | '))].join('\n') : '(none)');
  return [
    `### Outreach by channel and outcome since ${since}`,
    table(rows(`SELECT o.channel, COUNT(*) sent,
        SUM(EXISTS(SELECT 1 FROM responses r WHERE r.outreach_id = o.id AND r.sentiment = 'accepted')) accepted,
        SUM(EXISTS(SELECT 1 FROM responses r WHERE r.outreach_id = o.id AND r.sentiment = 'positive')) positive,
        SUM(EXISTS(SELECT 1 FROM responses r WHERE r.outreach_id = o.id AND r.sentiment IN ('negative','neutral'))) other_reply,
        SUM(EXISTS(SELECT 1 FROM responses r WHERE r.outreach_id = o.id AND r.sentiment = 'bounced')) bounced
       FROM outreach o WHERE o.sent_at >= ? GROUP BY 1 ORDER BY 2 DESC`, since)),
    '\n### Outreach, all time, by month',
    table(rows(`SELECT substr(o.sent_at, 1, 7) month, COUNT(*) sent,
        SUM(EXISTS(SELECT 1 FROM responses r WHERE r.outreach_id = o.id AND r.sentiment = 'positive')) positive
       FROM outreach o GROUP BY 1 ORDER BY 1`)),
    `\n### Model spend by stage and model since ${since}`,
    table(rows(`SELECT stage, model, COUNT(*) calls, ROUND(SUM(cost_usd), 2) usd
       FROM llm_calls WHERE at >= ? GROUP BY 1, 2 ORDER BY 4 DESC LIMIT 40`, since)),
    '\n### People and firms on file',
    table(rows(`SELECT (SELECT COUNT(*) FROM people) people, (SELECT COUNT(*) FROM orgs) firms,
        (SELECT COUNT(DISTINCT person_id) FROM judgments) judged, (SELECT COUNT(*) FROM drafts) drafts`)),
  ].join('\n');
}

function outreachHistory(db, since) {
  const rows = db.prepare(`SELECT o.id, o.person_id, o.channel, substr(o.sent_at, 1, 10) sent_at, o.service_pitched,
        o.subject, o.message_text, p.title, g.name org, g.kind,
        (SELECT d.body FROM drafts d WHERE d.person_id = o.person_id AND d.channel = o.channel
          AND d.created_at <= o.sent_at || 'T23:59' ORDER BY d.id DESC LIMIT 1) drafted,
        (SELECT group_concat(r.sentiment || COALESCE(': ' || r.outcome, ''), '; ') FROM responses r
          WHERE r.outreach_id = o.id) outcome
       FROM outreach o JOIN people p ON p.id = o.person_id LEFT JOIN orgs g ON g.id = o.org_id
      WHERE o.sent_at >= ? ORDER BY o.sent_at DESC`).all(since);
  const judgments = db.prepare(`SELECT verdict, compelling, target, reason FROM judgments j
      WHERE person_id = ? AND batch = (SELECT batch FROM judgments WHERE person_id = j.person_id
        AND created_at <= ? ORDER BY id DESC LIMIT 1)`);
  return rows.map((r) => {
    const js = judgments.all(r.person_id, `${r.sent_at}T23:59`);
    const draftNote = r.drafted ? String(r.drafted).split(/^NOTES\s*$/m)[0]
      .replace(/^OFFER\s*\n-+\n.*\n/m, '').trim() : '(no draft on file)';
    return [`### Outreach #${r.id} · ${r.channel} · ${r.sent_at}`,
      `To: ${r.title ?? '?'} at ${r.org ?? '?'} (${r.kind ?? '?'}) · offer: ${r.service_pitched ?? '?'}`,
      // The reason from a run that gave the rating shown, as the cards do: the
      // first run's reason could argue for a different number (2026-12-23 review).
      js.length ? (() => { const rt = ratingOf(js); const j = js.find((x) => Number(x.compelling) === rt) ?? js[0];
        return `Judge's rating when sent: ${rt} of 5, target "${j.target ?? ''}": ${j.reason ?? ''}`; })() : '',
      `Outcome: ${r.outcome ?? 'no response recorded'}`,
      r.subject ? `Subject: ${r.subject}` : '',
      `\nAs drafted:\n${draftNote}`,
      `\nAs sent:\n${r.message_text ?? '(not recorded)'}`].filter(Boolean).join('\n');
  }).join('\n\n');
}

// DISCOVERY ONLY (--focus discovery, 2026-11-19). Between the quarterly reviews
// the operator asked for one on discovery alone: where people come from, which
// targets each source feeds, and how they rate. The packet drops drafting and
// the outreach history, and carries these tables instead.
function discoveryNumbers(db) {
  const rows = (sql, ...a) => db.prepare(sql).all(...a);
  const table = (rs) => (rs.length ? [Object.keys(rs[0]).join(' | '), ...rs.map((r) => Object.values(r).join(' | '))].join('\n') : '(none)');
  const latest = `(SELECT j.person_id, j.target, j.compelling FROM judgments j
      JOIN (SELECT person_id, MAX(id) mid FROM judgments GROUP BY person_id) m ON m.mid = j.id)`;
  const firstJudged = `(SELECT person_id, MIN(created_at) t FROM judgments GROUP BY person_id)`;
  const source = `(SELECT CASE WHEN e.provenance = 'operator_supplied' THEN 'added by hand' ELSE e.kind END
      FROM evidence e WHERE e.person_id = l.person_id ORDER BY e.id LIMIT 1)`;
  const accepted = `EXISTS (SELECT 1 FROM responses r JOIN outreach y ON y.id = r.outreach_id
      WHERE y.person_id = x.person_id AND r.sentiment = 'accepted')`;
  return [
    '### People first judged in the last 30 days, by target (latest rating)',
    table(rows(`SELECT COALESCE(NULLIF(l.target, ''), '(no target)') target, COUNT(*) judged,
        SUM(l.compelling >= 3) rated_3plus, SUM(l.compelling >= 4) rated_4_5
       FROM ${latest} l JOIN ${firstJudged} f USING (person_id)
      WHERE f.t >= date('now', 'localtime', '-30 days') GROUP BY 1 ORDER BY 2 DESC`)),
    '\n### The same people by target and by the source that first found them',
    table(rows(`SELECT COALESCE(NULLIF(l.target, ''), '(no target)') target, ${source} source, COUNT(*) judged,
        SUM(l.compelling >= 4) rated_4_5
       FROM ${latest} l JOIN ${firstJudged} f USING (person_id)
      WHERE f.t >= date('now', 'localtime', '-30 days') GROUP BY 1, 2 HAVING COUNT(*) >= 3 ORDER BY 1, 3 DESC`)),
    '\n### Connection requests at least 14 days old, by target of the person (accepted)',
    table(rows(`SELECT COALESCE(NULLIF(l.target, ''), '(no target)') target, COUNT(*) sent, SUM(${accepted}) accepted
       FROM outreach x JOIN ${latest} l ON l.person_id = x.person_id
      WHERE x.channel = 'linkedin_connect_note' AND x.sent_at <= date('now', 'localtime', '-14 days')
      GROUP BY 1 ORDER BY 2 DESC`)),
    '\n### Everyone ever judged, by industry of the firm',
    table(rows(`SELECT COALESCE(g.segment, '(unlabelled)') industry, COUNT(*) judged, SUM(l.compelling >= 3) rated_3plus,
        SUM(l.compelling >= 4) rated_4_5
       FROM ${latest} l JOIN people p ON p.id = l.person_id JOIN orgs g ON g.id = p.org_id
      GROUP BY 1 ORDER BY 2 DESC`)),
    '\n### Weekly searches by target and status',
    table(rows(`SELECT COALESCE(target, '(none)') target, status, COUNT(*) searches FROM searches GROUP BY 1, 2 ORDER BY 1, 2`)),
    '\n### Conference agendas by how they were found and their state',
    table(rows(`SELECT COALESCE(NULLIF(found_by, ''), 'named or older') found_by, status, COUNT(*) agendas
       FROM conferences GROUP BY 1, 2 ORDER BY 1, 3 DESC`)),
  ].join('\n');
}

// ONE INDUSTRY (--focus segment, 2026-12-21). The operator asked how his own
// mix of skills and experience could widen the funnel into one industry that
// was accepting but never reaching a call. The packet carries who he is (his
// config), the targets and offers, the judge's prompt, and that industry's
// record against every other: requests, accepts, replies, calls; every send
// into it as sent with what came back; and what the judge made of the people
// it found there.
function segmentNumbers(db, segment) {
  const table = (rs) => (rs.length ? [Object.keys(rs[0]).join(' | '), ...rs.map((r) => Object.values(r).join(' | '))].join('\n') : '(none)');
  const rows = sends(db);
  const tOf = personTargets(db);
  const calls = new Set(requestCalls(rows).filter((r) => r.call).map((r) => r.person_id));
  const first = new Map();
  for (const r of rows) if (r.person_id && !first.has(r.person_id)) first.set(r.person_id, r);
  const people = [...first.values()].filter((r) => r.channel === 'linkedin_connect_note' && r.acceptMature && !r.bounced);
  const everPositive = new Set(rows.filter((r) => r.positive).map((r) => r.person_id));
  const tally = (keyOf, list) => {
    const by = new Map();
    for (const r of list) {
      const k = keyOf(r) ?? '(none)';
      const g = by.get(k) ?? { group: k, requests: 0, accepted: 0, positive_reply: 0, call: 0 };
      g.requests++; if (r.accepted) g.accepted++; if (everPositive.has(r.person_id)) g.positive_reply++; if (calls.has(r.person_id)) g.call++;
      by.set(k, g);
    }
    return [...by.values()].sort((a, b) => b.requests - a.requests)
      .map((g) => ({ ...g, accept_rate: `${Math.round(100 * g.accepted / g.requests)}%` }));
  };
  const inSeg = people.filter((r) => r.segment === segment);
  const segSends = rows.filter((r) => r.segment === segment);
  const sendText = db.prepare('SELECT message_text FROM outreach WHERE id = ?');
  const judgedIn = db.prepare(`SELECT p.title, g.name org, j.compelling, j.target, j.reason FROM judgments j
      JOIN (SELECT person_id, MAX(id) mid FROM judgments GROUP BY person_id) m ON m.mid = j.id
      JOIN people p ON p.id = j.person_id JOIN orgs g ON g.id = p.org_id WHERE g.segment = ?`).all(segment);
  const byRating = {};
  for (const j of judgedIn) byRating[j.compelling ?? '?'] = (byRating[j.compelling ?? '?'] ?? 0) + 1;
  const sample = (list, n) => list.filter((_, i) => i % Math.max(1, Math.floor(list.length / n)) === 0).slice(0, n);
  const positives = rows.filter((r) => r.positive && r.reply_note)
    .map((r) => `- ${r.title ?? '?'} at ${r.org_name ?? '?'} (${r.segment ?? '?'}), first touch ${first.get(r.person_id)?.channel ?? '?'}: ${r.reply_note}${calls.has(r.person_id) ? ' [CALL]' : ''}`);
  return [
    `### Connection requests at least ${ACCEPT_DAYS} days old, by industry (one row per person, by their first send; a reply or call on any later send counts)`,
    table(tally((r) => r.segment, people)),
    `\n### The same for ${segment}, by the target the judge filed the person under`,
    table(tally((r) => tOf.get(r.person_id)?.target, inSeg)),
    `\n### The same for ${segment}, by function`,
    table(tally((r) => r.func, inSeg)),
    `\n### The same for ${segment}, by level`,
    table(tally((r) => r.level, inSeg)),
    '\n### Every positive reply on record, all industries ([CALL] = led to a call or meeting)',
    positives.join('\n') || '(none)',
    `\n### People judged at ${segment} firms (${judgedIn.length}), by latest rating`,
    table(Object.entries(byRating).sort().map(([rating, people]) => ({ rating, people }))),
    `\n### A sample of the judge's reasons at ${segment} firms, rated 4 or 5`,
    sample(judgedIn.filter((j) => j.compelling >= 4), 25).map((j) => `- ${j.compelling}: ${j.title} at ${j.org} [${j.target ?? 'no target'}]: ${j.reason}`).join('\n') || '(none)',
    `\n### A sample of the judge's reasons at ${segment} firms, rated 1 or 2`,
    sample(judgedIn.filter((j) => j.compelling <= 2), 40).map((j) => `- ${j.compelling}: ${j.title} at ${j.org} [${j.target ?? 'no target'}]: ${j.reason}`).join('\n') || '(none)',
    `\n### Every send into ${segment}, newest first, as sent and what came back (sends under ${MATURE_DAYS} days old may not have an answer yet)`,
    segSends.slice().reverse().map((r) => [`#### ${r.sent_at.slice(0, 10)} · ${r.channel} · ${r.title ?? '?'} at ${r.org_name ?? '?'}`,
      `Target: ${tOf.get(r.person_id)?.target ?? '(none)'} · rating when sent: ${r.rating ?? '?'} · ${r.bounced ? 'bounced' : r.accepted ? 'accepted' : r.channel === 'linkedin_connect_note' ? 'not accepted' : ''}${r.reply_note ? ` · reply: ${r.reply_note}` : ''}`,
      sendText.get(r.id)?.message_text ?? '(text not recorded)'].join('\n')).join('\n\n'),
  ].join('\n');
}

// BY SOURCE, THROUGH TO CALLS (2026-12-23). The year-end review asked which
// sources to grow and which to drop; a source's card count says little until
// its people accept, reply and reach a call. One row per source that first
// found the person, rated 3+ when judged; accepts count only for requests old
// enough to have an answer.
function sourceFunnel(db) {
  const table = (rs) => (rs.length ? [Object.keys(rs[0]).join(' | '), ...rs.map((r) => Object.values(r).join(' | '))].join('\n') : '(none)');
  const calls = new Set(requestCalls(sends(db)).filter((r) => r.call).map((r) => r.person_id));
  const old = localDate(new Date(Date.now() - ACCEPT_DAYS * 864e5));
  // Accepts are read off connection requests only: an email has nothing to accept.
  const crs = new Set(db.prepare(`SELECT DISTINCT person_id FROM outreach WHERE channel = 'linkedin_connect_note'`).pluck().all());
  const by = new Map();
  for (const p of stages(db)) {
    if ((p.ratingThen ?? p.rating ?? 0) < 3 || !p.judged) continue;
    const g = by.get(p.source) ?? { source: p.source, rated_3plus: 0, last_30_days: 0, sent: 0, requests_mature: 0, accepted: 0, replied: 0, call: 0 };
    g.rated_3plus++; if (p.judged >= localDate(new Date(Date.now() - 30 * 864e5))) g.last_30_days++;
    if (p.sent) { g.sent++; if (p.sent <= old && crs.has(p.id)) { g.requests_mature++; if (p.accepted) g.accepted++; } }
    if (p.replied) g.replied++; if (calls.has(p.id)) g.call++;
    by.set(p.source, g);
  }
  return [`### People rated 3+ when judged, by the source that first found them (accepted counts connection requests at least ${ACCEPT_DAYS} days old; call = a reply that led to a call or meeting)`,
    table([...by.values()].sort((a, b) => b.rated_3plus - a.rated_3plus)
      .map((g) => ({ ...g, accept_rate: g.requests_mature ? `${Math.round(100 * g.accepted / g.requests_mature)}%` : '-' })))].join('\n');
}

const DRAFTING = /\/(draft|grade|comment|followup|revise|voice|note|investor|outside-review)/;

function packet(db, days, focus = null, segment = null) {
  const since = localDate(new Date(Date.now() - days * 864e5));
  const docs = ['README.md', ...files('docs', '.md').filter((f) => !f.includes('/private/') && !f.includes('/writeups/'))];
  const prompts = files('prompts', '.md').filter((f) => !f.endsWith('.example.md') && !f.includes('outside-review')
    && (focus !== 'discovery' || !DRAFTING.test(f)));
  if (focus === 'segment') {
    if (!segment) throw new Error('--focus segment needs --segment <industry id>');
    const config = ['config/me.yml', 'config/business.yml', 'config/offers.yml', 'config/segments.yml'].filter((f) => existsSync(resolve(ROOT, f)));
    const part = (title, list, body) => `\n\n# ${title}\n\n${list.map((f) => `## ${f}\n\n${body(f)}`).join('\n\n')}`;
    return scrub([
      `# Packet for an outside review of one industry: ${segment}, ${localDate()}`,
      part('How the system works', ['docs/how-it-works.md'].filter((f) => existsSync(resolve(ROOT, f))), read),
      part('The operator, targets, offers and industries (his own config)', config, read),
      part('The judge\'s prompt', ['prompts/judge.md'], read),
      `\n\n# Numbers\n\n${segmentNumbers(db, segment)}`,
    ].join(''));
  }
  if (focus === 'discovery') {
    const config = files('config', '.yml').filter((f) => !f.endsWith('.example.yml') && !f.endsWith('sectors.yml'));
    const part = (title, list, body) => `\n\n# ${title}\n\n${list.map((f) => `## ${f}\n\n${body(f)}`).join('\n\n')}`;
    return scrub([
      `# Packet for an outside review of discovery, ${localDate()}`,
      part('Docs', docs, read),
      part('Discovery prompts', prompts, read),
      part('Configuration (the operator\'s own)', config, read),
      part('Source files: header comments only', files('src', '.mjs'), header),
      `\n\n# Discovery numbers\n\n${discoveryNumbers(db)}`,
    ].join(''));
  }
  // The operator's own config, not the public templates. sectors.yml is a large
  // catalogue of industries and adds little a reviewer can act on.
  const config = files('config', '.yml').filter((f) => !f.endsWith('.example.yml') && !f.endsWith('sectors.yml'));
  const src = files('src', '.mjs');
  const part = (title, list, body) => `\n\n# ${title}\n\n${list.map((f) => `## ${f}\n\n${body(f)}`).join('\n\n')}`;
  return scrub([
    `# Packet for outside review, ${localDate()}`,
    part('Docs', docs, read),
    part('Prompts', prompts, read),
    part('Configuration (the operator\'s own)', config, read),
    part('Source files: header comments only', src, header),
    `\n\n# Numbers\n\n${numbers(db, since)}`,
    `\n\n# Discovery numbers\n\n${sourceFunnel(db)}\n\n${discoveryNumbers(db)}`,
    `\n\n# Outreach since ${since}: as drafted, as sent, and what happened\n\n${outreachHistory(db, since)}`,
  ].join(''));
}

async function main() {
  const cfg = loadConfig();
  const days = Number(arg('days', 60));
  const models = String(arg('models', (cfg.models.reviewers ?? []).join(','))).split(',').filter(Boolean);
  const db = openDb();
  const focus = arg('focus', null);
  const segment = arg('segment', null);
  const prompt = focus === 'discovery' ? PROMPT_DISCOVERY : focus === 'segment' ? PROMPT_SEGMENT : PROMPT;
  const context = arg('context', null);
  const text = packet(db, days, focus, segment)
    + (context ? scrub(`\n\n# A note from the operator\n\n${readFileSync(resolve(process.cwd(), context), 'utf8')}`) : '');
  const stamp = `${localDate()}${focus === 'segment' ? `-${segment}` : focus ? `-${focus}` : ''}`;
  const dir = resolve(ROOT, 'data/reviews');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${stamp}-packet.md`), text);
  console.log(dim(`  packet: ${Math.round(text.length / 1000)}k characters, about ${Math.round(text.length / 4000)}k tokens`));
  if (process.argv.includes('--packet-only')) return;
  if (!models.length) throw new Error('no reviewers: set models.reviewers in config/runtime.yml or pass --models');

  console.log(heading(`OUTSIDE REVIEW: ${models.join(', ')}`));
  const runId = startRun(db, 'outside-review', { model: models.join(' '), notes: `${days} days` });
  let total = 0;
  await Promise.all(models.map(async (model) => {
    try {
      const r = await complete(db, runId, { model, system: promptBody(prompt), maxTokens: 32000, effort: 'high',  // 16000 cut one report off mid-list (2026-11-12)
        messages: [{ role: 'user', content: text }] });
      total += r.cost_usd ?? 0;
      const file = join(dir, `${stamp}-${model.replace(/[^\w.-]+/g, '_')}.md`);
      writeFileSync(file, `# Outside review by ${model}, ${stamp}\n\n${r.text}\n`);
      console.log(`  ${model}: $${(r.cost_usd ?? 0).toFixed(2)} · ${file}`);
    } catch (e) { console.log(`  ${model} FAILED: ${e.message}`); }
  }));
  finishRun(db, runId, { cost_usd: total });
  console.log(dim(`  total $${total.toFixed(2)}`));
}

main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
