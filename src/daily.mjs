// One command for the day: find, vet, judge, and rebuild the Ready page.
//
// Each step is an existing stage, run in order, so this adds no logic of its
// own beyond deciding what each step should cover:
//
//   0. network    wait up to an hour for the model API to answer; stop if it never does
//   1. searches   the measured search list, --save, but only on Monday (it
//                 costs a search credit per search, and the news does not turn
//                 over daily); --searches forces it
//   1b. agendas   speakers from conference agendas (`npm run events`), also
//                 weekly: a session abstract is a named practitioner saying what
//                 they are working on, which no news search reaches; --events
//                 forces it
//   2. vet        firms the searches added and nobody has vetted: resolve their
//                 website, then vet the ones that have one
//   3. rank       still needed: it supplies the order in which the judge meets
//                 people it has not seen
//   4. screen     one pass on the cheap model over people never judged, up to
//                 --screen (new people first), so the full judge's three runs go
//                 to the ones worth it
//   4. judge      in full, the best screened people, up to --judge
//   4a. research  a third-party summary from across the web, LinkedIn blocked,
//                 for the best --research people rated 3+ with no pasted profile
//                 and no research in 30 days; anyone found is judged again
//   4a2. plans    a public body's own published plan, read for the AI work it
//                 will fund, for up to --plans bodies (default 0: off); quotes are
//                 checked against the document, and anyone there is judged again
//   4a3. posts    the past week's LinkedIn posts on each target's topic of the
//                 day, from a web search index (npm run posts -- --topics): a
//                 post by someone on a card gets a comment check; a new author
//                 who fits gets a card (at most 5 a day). --no-posts skips it
//   4b. draft     a first draft for the top --drafts people the judge rated 3+,
//                 one per firm, so the morning starts with notes to edit, not
//                 cards to draft from. Email where an address is confirmed,
//                 otherwise a LinkedIn connection note. Nothing is sent.
//   4c. grade     those drafts, by a model other than the drafter; a failing
//                 one is flagged on its card with the words that failed
//   4d. addresses for the firms of writable people rated 4+ where nobody has
//                 one, read off the firm's own pages (up to --addresses firms)
//   4e. segments  an industry for each firm newly written to or carded (Results page)
//   5. dash       rebuild the pages
//
// Every stage records its own cost in `runs`; the summary at the end adds them
// up for this run. Nothing is sent to anyone.
//
// Usage:
//   npm run daily                 the day's run
//   npm run daily -- --searches   run the searches even if they ran this week
//   npm run daily -- --events     run the conference agendas even if they ran this week
//   npm run daily -- --screen N   how many people to screen (default 600)
//   npm run daily -- --judge N    how many screened people to judge in full (default 150)
//   npm run daily -- --research N how many people rated 3+ to research (default 20)
//   npm run daily -- --plans N    public bodies whose own plan to read (default 0, off since 2026-11-12)
//   npm run daily -- --drafts N   first drafts to write (default 0: drafting is on the card's button)
//   npm run daily -- --addresses N firms to look up an address for (default 8)
//   npm run daily -- --no-batch   send every model call directly, at full price
//   npm run daily -- --dry        say what would run, run nothing

import { execFile, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.mjs';
import { strongWritable, pasteQueue, FIRM_COOL_DAYS } from './funnel.mjs';
import { ratingOf } from './measures.mjs';
import { heading, bold, dim } from './report.mjs';
import { localDate } from './dates.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dry = args.includes('--dry');
// 150, not 3 (2026-10-01): the operator's goal is about 100 strong prospects
// and about 10 strong notes a day, and judging three a day was the narrowest
// point in the whole pipeline (390 of ~4,000 people ever judged). New people
// are judged first, because the backlog in the old ranker's order rates 1-2;
// the ranker's list only fills what is left.
const argN = (flag, dflt) => { const i = args.indexOf(flag); const n = i >= 0 ? Number(args[i + 1]) : NaN; return Number.isFinite(n) && n >= 0 ? n : dflt; };
const judgeN = argN('--judge', 150);
// THE SCREEN, added 2026-10-02 (judge.mjs --screen). Measured on 80 people the
// full judge had rated: passing those the screen rates 2+ kept all 10 the judge
// rated 3+ and sent 52 of 80 on, at $0.006 a person against $0.036. Small n; the
// threshold is re-checked with `npm run judge -- --screen --eval`.
const screenN = argN('--screen', 600);
const SCREEN_PASS = 2;
// HALF PRICE ON THE STEPS NOBODY WATCHES (2026-10-02): screening, judging and
// grading go through the Batches API (models.mjs). One step each, so each is
// one batch; the time limit covers the batch's own 40-minute deadline plus the
// direct calls it falls back to. --no-batch sends them the ordinary way.
const BATCH = args.includes('--no-batch') ? null
  : { env: { CLAUDE_BATCH: '1', CLAUDE_BATCH_WAIT_MIN: '40' }, limitMs: 75 * 60_000 };
// NO DRAFTS BY DEFAULT, from 2026-10-05, at the operator's word. Drafts the
// morning wrote were sent 0 times in 8 while drafts he asked for were sent 40
// in 58, and the morning cannot know the channel: some prospects take a free
// Open Profile InMail, which he only sees when he opens a message to them, and
// he was undoing connection-request drafts to write InMails. Drafting happens
// on the card's Draft button, graded on the click. --drafts N turns it back on.
const draftN = argN('--drafts', 0);
const started = new Date().toISOString();

const STEP_LIMIT_MS = 10 * 60_000;   // generous: a vet with a browser fallback takes a few minutes
const run = (label, cmd, { env = {}, limitMs = STEP_LIMIT_MS } = {}) => {
  console.log(`\n${bold(label)} ${dim(`npm run ${cmd.join(' ')}`)}`);
  if (dry) return '';
  try {
    // A TIME LIMIT PER STEP, added 2026-09-29: one firm's enrich sat idle for
    // over twenty minutes with no socket open and no child process, and the
    // whole run waited on it. A step that fails here is logged and the run
    // moves on, as any other failure does.
    const out = execFileSync('npm', ['run', '--silent', ...cmd], { cwd: ROOT, encoding: 'utf8',
      env: { ...process.env, ...env }, maxBuffer: 64 << 20, timeout: limitMs, killSignal: 'SIGKILL' });
    return out.replace(/\x1b\[[0-9;]*m/g, '');
  } catch (e) {
    console.log(`  FAILED: ${String(e.stderr || e.message).split('\n').filter((l) => !/warning/.test(l)).slice(-3).join(' ')}`);
    return '';
  }
};
const q = (sql, ...p) => { const db = openDb(); try { return db.prepare(sql).all(...p); } finally { db.close(); } };

const runAsync = (label, cmd) => {
  console.log(`\n${bold(label)} ${dim(`npm run ${cmd.join(' ')}`)}`);
  if (dry) return Promise.resolve('');
  return new Promise((done) => execFile('npm', ['run', '--silent', ...cmd], { cwd: ROOT, encoding: 'utf8',
    maxBuffer: 64 << 20, timeout: STEP_LIMIT_MS, killSignal: 'SIGKILL' }, (e, out, err) => {
    // EXIT 2 IS A VERDICT, NOT A CRASH. draft exits 2 when the note was written
    // and stored but tripped one of its own checks; logging that as FAILED hid
    // eight stored drafts on 2026-10-02 and threw away which check fired. Name
    // the checks instead: they are the all-caps headings draft prints.
    if (e?.code === 2) {
      const flags = [...new Set(String(out).replace(/\x1b\[[0-9;]*m/g, '').split('\n')
        .map((l) => l.trim()).filter((l) => /^[A-Z][A-Z_ ]{4,}( —|$)/.test(l) && !/^(DRAFT|NOTES|SUBJECT)$/.test(l))
        .map((l) => l.split(' — ')[0]))];
      console.log(`  FLAGGED ${label}: stored, but ${flags.join(', ') || 'a check fired'}`);
      return done(String(out));
    }
    if (e) console.log(`  FAILED ${label}: ${String(err || e.message).split('\n').filter((l) => !/warning/.test(l)).slice(-2).join(' ')}`);
    done(e ? '' : String(out));
  }));
};

/**
 * Who gets a first draft this morning: the judge's 3+ ratings who are writable
 * (funnel.mjs) and have a pasted profile, nobody drafted in the last 14 days,
 * one per firm. Ordered as the Ready page orders: rating, then value, then how
 * soon the trigger is.
 */
function draftPicks(n) {
  // WRITABLE IS DEFINED ONCE, in funnel.mjs, so the paste list and the picks
  // cannot drift apart. A DRAFT WAITS FOR A PASTED PROFILE (2026-10-02): the
  // profile is where a note's substance comes from, and drafting without it
  // wrote three notes that morning that the profiles pasted an hour later
  // overturned. Those without one go on the paste list instead.
  const db = openDb();
  let people;
  try {
    const recentDraft = new Set(db.prepare(`SELECT person_id FROM drafts WHERE created_at >= datetime('now', '-14 days')
        AND person_id IS NOT NULL`).all().map((r) => r.person_id));
    people = strongWritable(db).filter((p) => p.has_profile && !recentDraft.has(p.person_id));
  } finally { db.close(); }
  // ONE FIRM CAN BE ON FILE TWICE: speaker harvests name a firm as the agenda
  // prints it, so "Acme" and "Acme Holdings" are two orgs, and a firm written
  // to this morning under one name came up for a draft under the other. Names
  // are compared without their legal endings.
  const firmKey = (name) => String(name ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b(holdings?|group|inc|incorporated|corp|corporation|co|company|llc|ltd|limited|plc|the)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const orgName = new Map(q('SELECT id, name FROM orgs').map((o) => [o.id, o.name]));
  const recent = new Set(q(`SELECT DISTINCT org_id FROM outreach WHERE sent_at > date('now', 'localtime', '-${FIRM_COOL_DAYS} days')`)
    .map((r) => firmKey(orgName.get(r.org_id))));
  const firms = new Set();
  const picks = [];
  for (const p of people) {
    const key = firmKey(orgName.get(p.org_id));
    if (firms.has(p.org_id) || recent.has(key) || firms.has(key)) continue;
    firms.add(key);
    firms.add(p.org_id);
    // A confirmed address is the only reason to email; a guess bounces silently.
    // A 1st-degree connection gets a message, not a request to connect to
    // someone already connected (2026-10-05: two were about to).
    picks.push({ ...p, channel: p.email ? 'email' : Number(p.degree) === 1 ? 'dm' : 'connect' });
    if (picks.length >= n) break;
  }
  return picks;
}

// Local time in the header: the log's own "=== <date>" line is local, and a
// UTC header beside it read as a 7-hour stall that was not there.
const localStart = new Date().toLocaleString('sv-SE', { hour12: false }).slice(0, 16);
console.log(heading(`daily · ${localStart}${dry ? ' · dry run' : ''}`));

// WAIT FOR THE NETWORK (2026-11-18). One morning every outside call timed out,
// and the run went on to screen, judge and research nobody, so the day's list
// was empty. Now the run first checks it can reach the model API; while it
// cannot, it waits and asks again, for up to an hour, and gives up without
// running anything if the network never comes back. Any HTTP answer counts as
// reachable. The error code is logged, so a failed name lookup (ENOTFOUND,
// EAI_AGAIN: DNS) can be told from a dead connection (a timeout).
const NET_WAIT_MS = 60 * 60_000, NET_EVERY_MS = 2 * 60_000;
async function reachable() {
  try { await fetch('https://api.anthropic.com/', { method: 'HEAD', signal: AbortSignal.timeout(15_000) }); return null; }
  catch (e) { return e?.cause?.code || e?.cause?.name || e?.name || String(e); }
}
if (!dry) {
  const t0 = Date.now();
  let why = await reachable();
  while (why && Date.now() - t0 < NET_WAIT_MS) {
    console.log(dim(`  network: model API unreachable (${why}) at ${new Date().toLocaleTimeString('en-US', { hour12: false })}; trying again in 2 minutes`));
    await new Promise((r) => setTimeout(r, NET_EVERY_MS));
    why = await reachable();
  }
  if (why) {
    console.log(`\n${bold('stopped')}: the model API was unreachable for an hour (${why}). Nothing ran; the Ready page is unchanged. Run \`npm run daily\` once the network is back.`);
    process.exit(1);
  }
  if (Date.now() - t0 > 1000) console.log(dim(`  network: back after ${Math.round((Date.now() - t0) / 60_000)} minute(s)`));
}

// THE WEEKLY STEPS RUN ON MONDAY (2026-11-10). They used to run on the first
// weekday six days after the last run, which drifted them onto Tuesday. Monday
// starts the week on a full week's news. A Monday the laptop slept through is
// made up on the next weekday, and the Monday after still runs, since two days
// apart is enough for a catch-up and the regular slot to both be worth it.
const weeklyDue = (age) => (new Date().getDay() === 1 && age >= 2) || age >= 7.5;

// 1. searches, weekly
// Only a run of the whole list sets the clock; a hand run of chosen searches does not.
const last = q(`SELECT MAX(run_at) t FROM search_runs WHERE COALESCE(partial, 0) = 0`)[0]?.t;
const ageDays = last ? (Date.now() - Date.parse(last)) / 86_400_000 : Infinity;
let searched = false;
if (args.includes('--searches') || weeklyDue(ageDays)) {
  // A target below two active searches gets new ones first (2026-11-19):
  // retirement alone had left whole targets with none.
  run('1. searches · top up thin targets', ['queries', '--', '--replenish']);
  const out = run('1. searches', ['queries', '--', '--run', '--save']);
  searched = true;
  const m = out.match(/Ran (\d+) searches · (\d+) credits · (\d+) new finds/);
  if (m) console.log(`  ${m[1]} searches, ${m[3]} new finds`);
} else {
  console.log(`\n${bold('1. searches')} ${dim(`skipped: last run ${ageDays.toFixed(1)} days ago, weekly on Monday (--searches to force)`)}`);
}

// 1b. conference agendas, weekly. The stage loads speakers with their firm's
// kind already set, so rank and the judge's queue meet them without a vet.
// Only a run that finished counts (2026-11-18): a stage that failed leaves
// ended_at empty, and counting it skipped the re-run the same morning.
const lastEv = q(`SELECT MAX(started_at) t FROM runs WHERE stage = 'events' AND ended_at IS NOT NULL`)[0]?.t;
const evAge = lastEv ? (Date.now() - Date.parse(lastEv)) / 86_400_000 : Infinity;
let agendas = false;
if (args.includes('--events') || weeklyDue(evAge)) {
  // 45 minutes, not the usual 10 (2026-11-10): this step sends one half-price
  // batch of a few hundred calls, which models.mjs waits up to 40 minutes for.
  // At 10 the step was killed while the batch was still processing and logged
  // as FAILED, and once the results were lost with it.
  const out = run('1b. conference agendas', ['events'], { limitMs: 45 * 60_000 });
  agendas = true;
  const w = out.match(/wrote (\d+) people/); const f = out.match(/(\d+) of (\d+) sessions named a difficulty/);
  if (w || f) console.log(`  ${w ? `${w[1]} people` : ''}${f ? ` · ${f[1]} of ${f[2]} sessions named a difficulty` : ''}`);
} else {
  console.log(`\n${bold('1b. conference agendas')} ${dim(`skipped: last run ${evAge.toFixed(1)} days ago, weekly on Monday (--events to force)`)}`);
}

// 1c. conferences nobody configured (added 2026-09-30): find new ones weekly,
// read two waiting agendas every weekday so the list moves without anyone
// asking. Speakers arrive through the same path as 1b, so gate runs after.
const lastFind = q(`SELECT MAX(started_at) t FROM runs WHERE stage = 'conferences-find' AND ended_at IS NOT NULL`)[0]?.t;
const findAge = lastFind ? (Date.now() - Date.parse(lastFind)) / 86_400_000 : Infinity;
// DAILY since 2026-10-02 (it was weekly): new people arrived in bursts --
// 160, 99, then 12, 15, 13 a day -- and the goal is a daily one. Eight search
// credits and about fifteen cents a run.
if (args.includes('--conferences') || findAge >= 0.5) {
  // TWELVE SEARCHES, NOT SIX (2026-11-30): the queue of agendas ran down to two,
// and the finder is the cheapest stage that refills it (about 2 cents a search).
const out = run('1c. find conferences', ['conferences', '--', '--find', '--searches', '12'], { limitMs: 30 * 60_000 });
  const m = out.match(/(\d+) new conferences found/);
  if (m) console.log(`  ${m[1]} new conferences found`);
} else {
  console.log(`\n${bold('1c. find conferences')} ${dim(`skipped: last run ${findAge.toFixed(1)} days ago, daily (--conferences to force)`)}`);
}
// THIRTY A DAY since 2026-11-18 (fifteen from 2026-10-30, four before that):
// agendas are where most people the judge rates 4-5 come from, 116 found
// conferences sat unread, and at fifteen a day finding kept pace with reading,
// so some passed before anyone read them. A read is one cheap call. Fifteen
// took up to ten minutes, the default step limit, so the step gets 45, as 1b does: its batch is waited on for up to 40.
{
  const out = run('1c. read conference agendas', ['conferences', '--', '--read', '--limit', '30'], { limitMs: 45 * 60_000 });
  const w = out.match(/wrote (\d+) people/);
  if (w) { agendas = true; console.log(`  ${w[1]} people from new agendas`); }
}

// 1d. SEC 8-K Item 2.01 (added 2026-11-12): public companies in the revenue band
// that just closed the purchase of an operating company. Four days back, so a
// Monday covers the weekend; a filing seen twice is deduplicated by the book.
// Free data, one cheap read per filing in the band (about two a week).
run('1d. SEC acquisitions and new officers', ['lead', '--', 'edgar', '--days', '4']);

// 1e. Federal research awards (added 2026-12-07): teams that just started a
// grant or research contract in the scope set in runtime.yml (sources.awards).
// NSF a week back, USAspending further (it reports late); an award on file is
// not read twice. One cheap read per new award, a few cents a day.
run('1e. research awards', ['lead', '--', 'awards', '--days', '7']);
// 1f. An award firm with no website: its SAM.gov registration states one and
// names its contacts. The key allows ten calls a day; the command counts them.
run('1f. SAM.gov registrations', ['lead', '--', 'sam']);

// 2. vet what the searches, the SEC feed and the award feed added
// An award recipient is filed with a kind (the award reader named it), so it is
// vetted once, until its own site has been read (any evidence beyond the award
// and its registration; every org with a kind is gated, so gate results do
// not say this), to find its founders. Never a university or institute group:
// its investigator came with the award, and the institution's site lists a
// president and a board, not the team (2026-12-07).
const AWARD_TO_VET = `(source LIKE 'Federal award:%'
  AND id NOT IN (SELECT org_id FROM evidence WHERE kind NOT IN ('contract_award', 'registration'))
  AND name NOT LIKE '% group, %' AND name NOT LIKE '%Universit%' AND name NOT LIKE '%College%')`;
const unvetted = () => q(`SELECT id, name, domain FROM orgs WHERE ((source LIKE 'intake search:%' OR source LIKE 'SEC 8-K%') AND kind IS NULL) OR ${AWARD_TO_VET}`);
// A website that could not be confirmed is retried for three days, not forever.
const recent = localDate(new Date(Date.now() - 3 * 86_400_000));
const noSite = q(`SELECT id, name FROM orgs WHERE (((source LIKE 'intake search:%' OR source LIKE 'SEC 8-K%') AND kind IS NULL) OR ${AWARD_TO_VET})
    AND (domain IS NULL OR TRIM(domain) = '') AND first_seen >= ?`, recent);
for (const o of noSite) run(`2. domain · ${o.name}`, ['lead', '--', 'domains', '--org', o.id]);
const vetted = [];
for (const o of unvetted().filter((x) => x.domain)) {
  const out = run(`2. vet · ${o.name}`, ['lead', '--', 'vet', '--id', o.id, '--name', o.name, '--domain', o.domain]);
  const verdict = out.match(/— ([A-Z ]{6,})/)?.[1]?.trim();
  if (verdict) console.log(`  ${verdict}`);
  vetted.push(o.id);
}

// 3. gate and rank. The gates cost nothing (no model call) and a week's
// agenda speakers arrive ungated; firms the vet step saw were gated there.
if (agendas) run('3. gate', ['gate']);
run('3. rank', ['rank']);

const alive = vetted.length ? q(`SELECT id FROM orgs WHERE id IN (${vetted.map(() => '?').join(',')})
    AND kind IS NOT NULL AND id NOT IN (SELECT org_id FROM gate_results WHERE outcome LIKE 'kill%')`, ...vetted).map((r) => r.id) : [];

// 4. screen, then judge. Every person not yet judged or screened gets one cheap
// pass, new people first (the window a trigger is newest), in steps of 150 so
// no step nears the time limit; the full judge then takes the best screened.
if (BATCH) {
  if (screenN > 0) run(`4. screen · up to ${screenN}, one batch`, ['judge', '--', '--screen', '--backlog', '--limit', String(screenN)], BATCH);
  if (judgeN > 0) run(`4. judge · screened ${SCREEN_PASS}+, up to ${judgeN}, one batch`,
    ['judge', '--', '--passed', '--min', String(SCREEN_PASS), '--limit', String(judgeN)], BATCH);
} else {
  for (let done = 0; done < screenN; done += 150) {
    const n = Math.min(150, screenN - done);
    const out = run(`4. screen · ${done + n} of up to ${screenN}`, ['judge', '--', '--screen', '--backlog', '--limit', String(n)]);
    if (/screened 0\b/.test(out)) break;
  }
  for (let done = 0; done < judgeN; done += 40) {
    const n = Math.min(40, judgeN - done);
    const out = run(`4. judge · screened ${SCREEN_PASS}+, ${done + n} of up to ${judgeN}`,
      ['judge', '--', '--passed', '--min', String(SCREEN_PASS), '--limit', String(n)]);
    if (/judge · 0 person/.test(out)) break;
  }
}

// 4a. research (research.mjs): what third parties publish about the best
// unpasted people rated 3+, from across the web with LinkedIn blocked. It
// replaced the official-bio lookup on 2026-10-06: research reads the firm's own
// pages too, and on the day it was added it moved 21 of 64 cards up a rating.
// Anyone found is judged again before the drafts are picked.
const researchN = argN('--research', 20);
let researchedAt = null, researchedIds = [];
if (researchN > 0) {
  researchedAt = new Date().toISOString();
  const out = run(`4a. research · up to ${researchN} rated 3+`,
    ['research', '--', '--min', '3', '--limit', String(researchN), '--no-judge'], BATCH ?? {});
  // Who was researched and NOT judged again, and why, so the count is never a
  // silent gap (on 2026-10-07, 16 of 20 were judged and the log said nothing of the 4).
  for (const l of out.split('\n').filter((l) => /\s(little found|failed:)/.test(l))) console.log(`  not judged again: ${l.trim()}`);
  const got = out.match(/^FOUND (.+)$/m)?.[1];
  researchedIds = got ? got.split(',') : [];
  if (got) run(`4a. judge · ${researchedIds.length} with research now`, ['judge', '--', '--ids', got], BATCH ?? {});
}

// 4a2. PUBLIC BODIES' OWN PLANS (plans.mjs), added 2026-11-06 at the operator's
// word: most public bodies rated 3+ had no live signal, and their published
// strategic, IT and budget plans name the AI work they mean to fund. On its
// five-body trial it found verified AI lines at two. Read after a week: if
// fewer than about one body in five yields a dated plan, it comes out.
// plans.mjs re-judges the people at any body it signals.
//
// OFF BY DEFAULT FROM 2026-11-12, at the operator's word. Public bodies had
// answered 0 of 81 notes, both outside reviewers advised stopping cold
// public-sector outreach, and this step only feeds that segment. `--plans N`
// still runs it on a day it is wanted; plans.mjs is unchanged.
const plansN = argN('--plans', 0);
if (plansN > 0) run(`4a2. plans · up to ${plansN} public bodies`, ['plans', '--', '--limit', String(plansN)], BATCH ?? {});

// 4a3. posts worth a comment, found by topic (operator, 2026-12-24: "yes, build
// it"). Before this every such post turned up by accident in a profile paste.
if (!process.argv.includes('--no-posts')) run('4a3. posts · one topic per target, past week', ['posts', '--', '--topics']);

// 4b. first drafts for the strongest, so the operator edits rather than drafts.
if (draftN > 0) {
  const picks = draftPicks(draftN);
  for (let i = 0; i < picks.length; i += 3) {
    // Three at a time, each its own step: a draft is a minute or two, and one
    // slow note must not take the others' time limit with it.
    await Promise.all(picks.slice(i, i + 3).map((p) => runAsync(`4b. draft · ${p.name} · ${p.channel}`,
      ['draft', '--', '--person', p.person_id, '--channel', p.channel, '--no-dash'])));
  }
}

// 4c. grade this morning's drafts with a model other than the drafter, so a
// note that recites the reader's own post, or points at something it never
// named, is flagged on the card before the operator edits it.
if (draftN > 0) run('4c. grade · this morning\'s drafts', ['grade', '--', '--since', started], BATCH ?? {});

// 4d. ADDRESSES. A real address is the free channel that reaches someone
// wherever they are, so look one up for every firm with a writable 4+ person
// and none on file. `addresses` reads the firm's own pages, then at most one
// press search. (The email-or-LinkedIn test these once fed was stopped on
// 2026-10-27, operator: "stop the channel test".)
const addrN = argN('--addresses', 8);
const ADDR_RECHECK_DAYS = 14;   // a firm that published nothing is not asked again for two weeks
if (addrN > 0 && !dry) {
  const db = openDb();
  let firms = [];
  try {
    const anyAddr = db.prepare(`SELECT 1 FROM people WHERE org_id = ? AND (email IS NOT NULL OR email_guess IS NOT NULL)`);
    const since = new Date(Date.now() - ADDR_RECHECK_DAYS * 86_400_000).toISOString();
    const recent = db.prepare('SELECT 1 FROM orgs WHERE id = ? AND addresses_checked_at > ?');
    const seen = new Set();
    for (const p of strongWritable(db)) {
      if (p.rating < 4 || seen.has(p.org_id) || anyAddr.get(p.org_id) || recent.get(p.org_id, since)) continue;
      seen.add(p.org_id);
      firms.push({ id: p.org_id, name: p.org_name ?? p.org_id });
      if (firms.length >= addrN) break;
    }
  } finally { db.close(); }
  for (const f of firms) {
    const hasDomain = () => q('SELECT domain FROM orgs WHERE id = ?', f.id)[0]?.domain;
    if (!hasDomain()) run(`4d. domain · ${f.name}`, ['lead', '--', 'domains', '--org', f.id]);
    if (hasDomain()) run(`4d. addresses · ${f.name}`, ['lead', '--', 'addresses', '--org', f.id]);
    // THE LOOKUP'S OWN OUTPUT IS NOT LOGGED, so say what it came to.
    const got = q(`SELECT COUNT(*) n FROM people WHERE org_id = ? AND (email IS NOT NULL OR email_guess IS NOT NULL)`, f.id)[0].n;
    console.log(`  ${got ? `${got} address(es) on file` : 'none usable'}`);
  }
}

// 4e. an industry segment for any firm written to that has none, for the
// Results page (one cheap call per new firm, a cent or so a week).
run('4e. segments', ['segments']);

// 5. pages
run('5. dash', ['dash']);

// summary
if (!dry) {
  const cost = q(`SELECT ROUND(SUM(cost_usd), 3) c, SUM(tavily_credits) t FROM runs WHERE started_at >= ?`, started)[0];
  // RATINGS ARE EACH PERSON'S LATEST JUDGMENT, the median of that batch's runs
  // (ratingOf, as the cards show it), not any judgment this run: a card research
  // moved down from 3 to 2 is not rated 3+, and F1 counts NEW 3+ cards (rated 3+
  // now, not before this run).
  const ratingsAt = (cmp, at) => {
    const by = new Map();
    for (const r of q(`SELECT person_id, verdict, compelling FROM judgments j WHERE batch = (SELECT batch FROM judgments
        WHERE person_id = j.person_id AND created_at ${cmp} ? ORDER BY id DESC LIMIT 1)`, at)) {
      by.set(r.person_id, [...(by.get(r.person_id) ?? []), r]);
    }
    return new Map([...by].map(([id, runs]) => [id, ratingOf(runs)]));
  };
  const before = ratingsAt('<', started);
  const now = ratingsAt('>=', started);
  const judged = now.size;
  const strong = [...now.values()].filter((c) => c >= 3).length;
  const newTop = [...now].filter(([id, c]) => c >= 4 && !((before.get(id) ?? 0) >= 4)).length;
  // F1's bar counts NEW 3+ cards (2026-11-24, the operator: "count 3+ toward
  // the bar"): sends to 3s accepted and replied no worse than sends to 4-5s.
  const newStrong = [...now].filter(([id, c]) => c >= 3 && !((before.get(id) ?? 0) >= 3)).length;
  let moved = '';
  if (researchedIds.length) {
    const pre = ratingsAt('<', researchedAt);
    const d = researchedIds.map((id) => (now.get(id) ?? 0) - (pre.get(id) ?? 0));
    moved = ` · research: ${d.filter((x) => x > 0).length} up, ${d.filter((x) => x < 0).length} down, `
      + `${d.filter((x) => x === 0).length} same of ${researchedIds.length}`;
  }
  const drafted = q(`SELECT COUNT(*) n FROM drafts WHERE created_at >= ?`, started)[0].n;
  // The page's own count: it already knows who is live, uncontacted and undecided.
  let waiting = '?';
  try { waiting = readFileSync(resolve(ROOT, 'data/dash/ready.html'), 'utf8').match(/(\d+) to decide/)?.[1] ?? '0'; } catch { /* no page yet */ }
  console.log(heading('done'));
  console.log(`  searches ${searched ? 'ran' : 'skipped'} · agendas ${agendas ? 'ran' : 'skipped'} · ${vetted.length} firm(s) vetted, ${alive.length} alive · `
    + `${judged} judged, ${strong} rated 3+, ${newStrong} new at 3+ (${newTop} at 4-5)${moved} · ${drafted} drafted · $${cost.c ?? 0} model cost · ${cost.t ?? 0} search credits`);
  console.log(`  ${waiting} people waiting on the Ready page`);
  // THE OPERATOR'S PART OF THE MORNING: the few strongest writable people whose
  // seat is the open question and who have no profile on file (funnel.mjs).
  const db = openDb();
  try {
    const screened = db.prepare('SELECT COUNT(DISTINCT person_id) n FROM screens WHERE created_at >= ?').get(started)?.n ?? 0;
    const paste = pasteQueue(db);
    console.log(`  ${screened} screened · ${paste.length} profile(s) to paste today${paste.length ? ':' : ''}`);
    for (const p of paste) console.log(`    ${p.rating}/5  ${p.name} — ${p.title ?? ''}, ${p.org_name ?? p.org_id}${p.seat_unclear ? dim('  (to settle the seat)') : ''}`);
  } catch { /* screens table not created yet */ } finally { db.close(); }
  console.log(dim('  open http://127.0.0.1:8787/ready.html'));
}
