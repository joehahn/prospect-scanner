// The daily funnel, from a person first appearing to a reply, and the one
// definition of "writable" that the morning run and the dashboard share.
//
// WHY THIS EXISTS. The operator's two daily goals are about 100 high-quality
// prospects found and about 10 compelling notes sent. Neither was a number
// anywhere: the pieces sat in six tables and two pages, and a fix that moved
// one stage could not be seen to move the goal. Every count here is computed
// from the book as it is, with no model and no cost.

import { unconfirmedEmployer } from './employer.mjs';

/**
 * Someone a note could go to today, apart from their rating: not written to,
 * firm not written to in FIRM_COOL_DAYS, firm not killed, not suppressed, not marked
 * "wouldn't" by the operator, an offer fits the firm, and rank does not block
 * them for recruiting the skill sold. `p` is the people row.
 */
// A COLLEAGUE'S NOTE HOLDS A FIRM FOR DAYS, NOT WEEKS (2026-11-19). Fourteen
// days refused a credit union's CEO three days after its CIO was written to;
// the operator: "this should be relaxed". People at one firm are written to
// separately, and a colleague's silence says nothing (his rule since 11-14).
// Three days still stops two notes landing at one firm on the same morning,
// the case an outside review found. The default for
// ranking.thresholds.firm_cooling_days, which draft and rank read.
export const FIRM_COOL_DAYS = 3;
export const WRITABLE = `
       p.id NOT IN (SELECT person_id FROM outreach WHERE person_id IS NOT NULL)
   AND p.org_id NOT IN (SELECT org_id FROM outreach WHERE sent_at > date('now', 'localtime', '-${FIRM_COOL_DAYS} days'))
   AND p.org_id NOT IN (SELECT org_id FROM gate_results WHERE outcome LIKE 'kill%')
   AND p.id NOT IN (SELECT person_id FROM do_not_contact WHERE person_id IS NOT NULL)
   AND p.org_id NOT IN (SELECT org_id FROM do_not_contact WHERE org_id IS NOT NULL)
   AND COALESCE((SELECT v.verdict FROM verdicts v WHERE v.person_id = p.id ORDER BY v.id DESC LIMIT 1), '') <> 'skip'
   -- A firm rank left without an offer: draft refuses it ("no OFFER under it does").
   AND EXISTS (SELECT 1 FROM scores s WHERE s.org_id = p.org_id AND s.package_id IS NOT NULL)
   -- Recruiting the skill sold: rank blocks them (never_when_hiring, src/rank.mjs,
   -- whose wording this matches), since a capacity offer reads as an application.
   AND NOT EXISTS (SELECT 1 FROM person_scores ps WHERE ps.person_id = p.id
                    AND ps.blockers LIKE '%publicly recruiting for this%')`;

// A pasted profile, or an official bio read from the organisation's own site
// or a conference site (bio.mjs): either gives a draft something to stand on.
const HAS_PROFILE = `EXISTS (SELECT 1 FROM evidence e WHERE e.person_id = p.id AND e.kind IN ('operator_profile', 'staff_bio'))`;

/**
 * Everyone the judge rates 3+ (the middle of their latest runs) who is writable,
 * strongest first: rating, then value, then how soon the trigger is.
 */
export function strongWritable(db) {
  const rows = db.prepare(`SELECT j.person_id, j.compelling, j.value, j.timing_days, j.timing_what, j.owner, p.name, p.title,
        p.org_id, p.email, p.degree, o.name AS org_name, ${HAS_PROFILE} AS has_profile
      FROM judgments j JOIN people p ON p.id = j.person_id LEFT JOIN orgs o ON o.id = p.org_id
      JOIN (SELECT person_id, MAX(batch) b FROM judgments GROUP BY person_id) l
        ON l.person_id = j.person_id AND l.b = j.batch
     WHERE ${WRITABLE}`).all();
  const by = new Map();
  for (const r of rows) { if (!by.has(r.person_id)) by.set(r.person_id, []); by.get(r.person_id).push(r); }
  return [...by.values()].map((rs) => {
    const c = rs.map((r) => r.compelling ?? 0).sort((a, b) => a - b);
    return { ...rs[0], rating: c[Math.floor(c.length / 2)], value: Math.max(...rs.map((r) => Number(r.value) || 0)),
      timing: Math.min(...rs.map((r) => r.timing_days ?? 9e9)) };
  }).filter((p) => p.rating >= 3)
    .sort((a, b) => b.rating - a.rating || b.value - a.value || a.timing - b.timing);
}

/**
 * WORTH A PASTE: people a profile is most likely to lift a band, chosen with no
 * model. Asked for on 2026-11-01 after a hand-picked test: of 2s chosen this way,
 * 7 in 19 rose to an average of 3.5 or more once pasted, against 2 in 30 pasted
 * without choosing. What lifted them was a profile showing AI work already under
 * way, which nothing on file shows beforehand; what the choice can do is keep
 * to people the judge held back only for thin evidence, in a seat that owns the
 * work, at a firm neither too small nor too big to buy.
 *
 * `from` is the judge's middle rating now (2); `goal` the average a paste
 * has to reach to count as a lift. Each pick is recorded in paste_picks the first
 * time it is offered, so `pickResults` can say whether the list keeps earning
 * its place. Not a ranking change: no rating moves.
 */
const THIN = /no (visible|named|dated|specific|concrete|fresh)|nothing (on file|named|dated|specific)|thin|unconfirmed|not yet named|generic|plausible but/i;
const STRUCTURAL = /too (big|large|small)|caps the|sells|vendor of|competitor|consultanc|already staffed|outside the operator/i;
// RATED 3 -> 4.5 DROPPED 2026-11-03, the operator's call: in its first three
// days 9 of its picks were pasted and none reached 4.5, against 9 of 27 lifted
// from rated 2. Its past picks stay in paste_picks.
// RATED 2 -> 3.5 DROPPED 2026-11-06, the operator's call: 9 of its first 27
// pasted reached 3.5, then none of the next 19. With no band, nothing is
// offered or recorded; past picks stay in paste_picks.
// RATED 2 -> 3.5 BACK ON 2026-12-01, the operator's call ("yes turn it on"),
// once the hotkey made a paste a few seconds' work. It only fills the paste
// list up to PASTE_TARGET after everyone rated 3+. `since` starts a fresh read:
// only picks offered from then count. Read after 20 pasted: keep at 4+ lifted,
// drop again at 2 or fewer.
// GOAL 3, SAME DAY, the operator's call after the first 21 pasted ("keep the
// 2s, measured against reaching 3"): 1 reached 3.5 but 11 reached 3, the line
// the paste list and his sends use. Chosen after seeing the result, so the
// check that matters is whether these 3s are accepted as often as other 3s.
export const PICK_BANDS = [{ from: 2, goal: 3, since: '2026-12-01' }];

export function worthPasting(db, { from, n = 10 } = {}) {
  // A paste-hold (no profile to be found) takes them off this list too (2026-12-02).
  const pasteHeld = db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'paste_holds'`).get()
    ? `AND p.id NOT IN (SELECT person_id FROM paste_holds WHERE until > date('now', 'localtime'))` : '';
  const rows = db.prepare(`SELECT j.person_id, j.compelling, j.verdict, j.need, j.owner, j.value, j.timing_days,
        j.reason, j.need_why, j.value_why, j.target, p.name, p.title, p.org_id, o.name AS org_name, o.kind, o.headcount_est
      FROM judgments j JOIN people p ON p.id = j.person_id LEFT JOIN orgs o ON o.id = p.org_id
      JOIN (SELECT person_id, MAX(batch) b FROM judgments GROUP BY person_id) l
        ON l.person_id = j.person_id AND l.b = j.batch
     WHERE ${WRITABLE}
       AND NOT EXISTS (SELECT 1 FROM evidence e WHERE e.person_id = p.id AND e.kind = 'operator_profile')
       AND p.id NOT IN (SELECT person_id FROM hold WHERE release_after > date('now', 'localtime'))
       AND p.org_id NOT IN (SELECT id FROM orgs WHERE ${AWARD_SOURCE})
       ${pasteHeld}`).all();
  const by = new Map();
  for (const r of rows) { if (!by.has(r.person_id)) by.set(r.person_id, []); by.get(r.person_id).push(r); }
  const out = [];
  for (const rs of by.values()) {
    const c = rs.map((r) => r.compelling ?? (r.verdict === 'write' ? 4 : 1)).sort((a, b) => a - b);
    if (c[Math.floor(c.length / 2)] !== from) continue;
    const half = rs.length / 2;
    const said = (re, f) => rs.filter((r) => re.test(f(r))).length;
    // A SEAT THAT INFLUENCES THE WORK COUNTS TOO (2026-12-16, the operator: "can we
    // feed her more of other cards instead?" of research-award ones). Owning it
    // was required, and that alone held back 1,023 of 2,203 rated 2s, so the list
    // ran to a handful while the assistant had time to spare. Who owns the work
    // is what a profile settles; the 2s lifted since 12-01 accepted as often as
    // other 3s (19% against 20%). Owners still rank first (score, below).
    const owns = rs.filter((r) => r.owner === 'owns').length;
    if (rs.filter((r) => r.owner === 'owns' || r.owner === 'influences').length <= half) continue;
    if (rs.filter((r) => r.need === 'none').length >= half) continue;
    if (said(STRUCTURAL, (r) => `${r.reason} ${r.value_why}`)) continue;
    // Under one of the operator's targets, in the judge's own reading.
    if (rs.filter((r) => r.target).length <= half) continue;
    // A size on file, in the band an outside builder can sell to; an unknown
    // size let a global insurer through.
    const hc = Number(rs[0].headcount_est) || null;
    if (rs[0].kind !== 'investor' && (hc == null || hc < 100 || hc > 5000)) continue;
    const thin = said(THIN, (r) => `${r.reason} ${r.need_why}`);
    if (thin <= half) continue;
    const soon = rs.some((r) => r.timing_days != null && r.timing_days <= 120);
    out.push({ ...rs[0], rating: from, score: c.reduce((a, b) => a + b, 0) + thin
      + Math.max(...rs.map((r) => Number(r.value) || 0)) + (soon ? 1 : 0) + (owns > half ? 3 : 0) });
  }
  out.sort((a, b) => b.score - a.score || String(a.name).localeCompare(String(b.name)));
  const firms = new Set();
  const picks = [];
  for (const p of out) {
    if (firms.has(p.org_id)) continue;
    firms.add(p.org_id); picks.push(p);
    if (picks.length >= n) break;
  }
  return picks;
}

/** Record picks the first time they are offered (the record pickResults reads). */
export function recordPicks(db, picks, from) {
  // A pick offered in an earlier trial and offered again joins the current one.
  const since = PICK_BANDS.find((b) => b.from === from)?.since ?? '';
  const ins = db.prepare(`INSERT INTO paste_picks (person_id, band, picked_at) VALUES (?, ?, ?)
    ON CONFLICT(person_id, band) DO UPDATE SET picked_at = excluded.picked_at WHERE paste_picks.picked_at < ?`);
  const at = new Date().toISOString();
  for (const p of picks) ins.run(p.person_id, from, at, since);
}

/**
 * Per band: picks pasted since they were offered, and how many of those the
 * re-judge after the paste put at the goal or above.
 */
export function pickResults(db) {
  return PICK_BANDS.map(({ from, goal, since = '' }) => {
    const rows = db.prepare(`SELECT k.person_id,
        (SELECT AVG(COALESCE(j.compelling, CASE j.verdict WHEN 'write' THEN 4 ELSE 1 END)) FROM judgments j
          WHERE j.person_id = k.person_id
            AND j.batch = (SELECT MAX(batch) FROM judgments WHERE person_id = k.person_id)) AS now_avg,
        (SELECT MAX(created_at) FROM judgments WHERE person_id = k.person_id) AS judged_at,
        (SELECT MIN(retrieved_at) FROM evidence e WHERE e.person_id = k.person_id
          AND e.kind = 'operator_profile' AND e.retrieved_at >= k.picked_at) AS pasted_at
      FROM paste_picks k WHERE k.band = ? AND k.picked_at >= ?`).all(from, since);
    const judged = rows.filter((r) => r.pasted_at && r.judged_at >= r.pasted_at);
    return { from, goal, offered: rows.length, pasted: judged.length,
      lifted: judged.filter((r) => r.now_avg >= goal).length };
  });
}

/**
 * THE PROFILES TO PASTE TODAY: five, and only where the seat is the open
 * question. Cut from twenty on 2026-10-08, on the record: across 184 people
 * judged before and after a paste, half the ratings moved (a third move on a
 * re-judge with nothing new), mostly DOWN -- the profile's use is catching the
 * wrong seat, not feeding the note, whose openers come from agendas and the
 * morning research. And two thirds of pasted profiles never led to a send.
 *
 * So a person whose rating rests on a dated event (a talk, a new appointment, a
 * named pilot) goes straight to Draft, and the operator pastes, if at all, when
 * he opens the profile to send. The list keeps the people rated on a title alone
 * or on a seat the judge doubts owns the work, one per firm.
 *
 * WIDENED 2026-11-13: the list is again the five strongest without a profile,
 * whatever the seat. The rule above left people rated on a dated event in a
 * gap: the morning drafts only for people with a profile (daily.mjs), and the
 * list never named them, so 39 of 40 rated 3+ without one were invisible
 * there. `seatUnclear` now only marks which entries are on the list to settle
 * the seat; `unclearOnly: true` still gives the narrow list.
 */
const titleOnly = (p) => !p.timing_what || /^(took the seat|no dated event)/i.test(p.timing_what);
export const seatUnclear = (p) => titleOnly(p) || (p.owner != null && p.owner !== 'owns');

// ALL OF THEM AT ONCE (2026-12-01, the operator: "I would like to be able to use
// the new shortcut to quickly paste 20 or so profiles each day"). With the hotkey
// a paste takes seconds, and five at a time meant waiting on a rebuild for the
// next five. The list now shows up to PASTE_LIST, which most days is everyone
// rated 3+ without a profile (one per firm).
export const PASTE_LIST = 30;
// The day's paste list is filled to this with Worth a paste picks (PICK_BANDS)
// when the 3+ list is shorter. 30 since 2026-12-28 (the operator: "instead of
// Profiles to paste today: 20 make that 30"), to feed twice the sends.
export const PASTE_TARGET = 30;

// RESEARCH AWARDS RUN IN THEIR OWN LANE (2026-12-08, the operator: "I dont want
// the academic in/outbound to impact the private sector"). The day after the
// award feed started, its teams took 115 of the judge's 150 places and most of
// the paste list. A firm the award feed filed (source 'Federal award: ...') now
// has its own small allowance at each step, and never counts against the
// private-sector one: judged up to AWARD_JUDGE a day, researched up to
// AWARD_RESEARCH, up to AWARD_PASTE on the paste list and AWARD_WRITE on To
// write today, each on top of the private numbers.
export const AWARD_SOURCE = `source LIKE 'Federal award:%'`;
export const AWARD_JUDGE = 30;
export const AWARD_RESEARCH = 5;
export const AWARD_PASTE = 5;
export const AWARD_WRITE = 3;
export const awardOrgIds = (db) => new Set(db.prepare(`SELECT id FROM orgs WHERE ${AWARD_SOURCE}`).pluck().all());
/** Ids in order, `n` not from an award firm and up to `nAward` from one. */
export function laneSplit(rows, awardOrgs, n, nAward, orgOf = (r) => r.org_id) {
  const out = []; let a = 0, b = 0;
  for (const r of rows) {
    const award = awardOrgs.has(orgOf(r));
    if (award ? a >= nAward : b >= n) continue;
    out.push(r); award ? a++ : b++;
    if (a >= nAward && b >= n) break;
  }
  return out;
}

export function pasteQueue(db, n = PASTE_LIST, { unclearOnly = false } = {}) {
  const firms = new Set();
  const out = [];
  const award = awardOrgIds(db);
  let nAward = 0, nPrivate = 0;
  // A name held off the ready list has no card to paste into (employer.mjs).
  const held = unconfirmedEmployer(db);
  // Or one held until a date because no profile can be found yet (lead paste-hold).
  const today = new Date().toLocaleDateString('en-CA');
  const onHold = new Set(db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'paste_holds'`).get()
    ? db.prepare('SELECT person_id FROM paste_holds WHERE until > ?').pluck().all(today) : []);
  // Or held off outreach altogether (the hold table, lead hold): no card is
  // built for them, so the list linked to a card that was not there (2026-12-10).
  for (const id of db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'hold'`).get()
    ? db.prepare('SELECT person_id FROM hold WHERE release_after > ?').pluck().all(today) : []) onHold.add(id);
  // Or found on a staff page with nothing of their own on file yet.
  for (const id of waitingForReason(db)) onHold.add(id);
  for (const p of strongWritable(db)) {
    if (p.has_profile || held.has(p.person_id) || onHold.has(p.person_id) || firms.has(p.org_id) || (unclearOnly && !seatUnclear(p))) continue;
    const isAward = award.has(p.org_id);
    if (isAward ? nAward >= AWARD_PASTE : nPrivate >= n) continue;
    firms.add(p.org_id);
    out.push({ ...p, seat_unclear: seatUnclear(p), award: isAward });
    isAward ? nAward++ : nPrivate++;
    if (nPrivate >= n && nAward >= AWARD_PASTE) break;
  }
  // Private sector first; the award teams' few places follow.
  return out.sort((a, b) => a.award - b.award);
}

// WAITING FOR A REASON (operator, 2026-12-24: "yes, build it"). People found on
// a firm's staff page got 179 connection requests by then: 15 accepted, no
// reply ever, against 12 replies from 440 found on conference agendas. A staff
// page gives a name and a seat with nothing happening in their work, so a note
// has nothing real to open on. They are still found, judged and kept; they
// stay off the paste and write lists until something dated of their own is on
// file (a talk, a news item, a filing, a post, an article) from the last
// REASON_DAYS. His own picks, paste asks and write verdicts pass regardless.
// Read ~2027-02-05: do staff-page people written after an event get replies?
export const REASON_DAYS = 180;
export const REASON_KINDS = ['announcement', 'news_event', 'employer_change', 'leadership_change', 'regulatory_filing',
  'public_utterance', 'article', 'board_seats', 'indexed_post', 'operator_post', 'operator_article', 'contract_award'];
export function waitingForReason(db) {
  const since = new Date(Date.now() - REASON_DAYS * 864e5).toISOString();
  const hasTable = (t) => db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(t);
  return new Set(db.prepare(`
    SELECT e.person_id FROM evidence e
     WHERE e.person_id IS NOT NULL AND e.kind IN ('staff_listing', 'staff_bio')
       AND e.id = (SELECT MIN(id) FROM evidence x WHERE x.person_id = e.person_id)
       AND NOT EXISTS (SELECT 1 FROM evidence r WHERE r.person_id = e.person_id
                        AND r.kind IN (${REASON_KINDS.map(() => '?').join(',')}) AND r.retrieved_at >= ?)
       ${hasTable('comments') ? `AND NOT EXISTS (SELECT 1 FROM comments c WHERE c.person_id = e.person_id AND c.worthy = 1
                        AND c.created_at >= ?)` : ''}
       ${hasTable('paste_asks') ? 'AND NOT EXISTS (SELECT 1 FROM paste_asks a WHERE a.person_id = e.person_id)' : ''}
       AND COALESCE((SELECT v.verdict FROM verdicts v WHERE v.person_id = e.person_id ORDER BY v.id DESC LIMIT 1), '') <> 'write'`)
    .pluck().all(...REASON_KINDS, since, ...(hasTable('comments') ? [since] : [])));
}

// Where a person came from: the kind of the first retrieved evidence about them.
const SOURCE = {
  announcement: 'conference agendas', staff_listing: 'firm staff pages', staff_bio: 'firm staff pages',
  board_seats: 'board listings', news_event: 'news searches', job_posting: 'job boards',
};
const sourceOf = (kind) => SOURCE[kind] ?? (kind ? kind.replace(/_/g, ' ') : 'added by hand');

// A bare date ("2026-10-02", how sends are recorded) is already the local day;
// parsed as a time it is UTC midnight, which is the evening before here.
const localDay = (iso) => (!iso ? null : /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso
  : new Date(iso).toLocaleDateString('en-CA'));

/**
 * Per person: the day each stage was first reached. One pass over the book,
 * shared by the daily table and the per-source table.
 */
export function stages(db) {
  const first = (sql) => new Map(db.prepare(sql).all().map((r) => [r.person_id, r.t]));
  const tableExists = (t) => db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(t);
  const found = db.prepare(`SELECT e.person_id, e.retrieved_at t, e.kind, e.provenance FROM evidence e
      WHERE e.person_id IS NOT NULL AND e.id = (SELECT MIN(id) FROM evidence x WHERE x.person_id = e.person_id)`).all();
  const screened = tableExists('screens') ? first('SELECT person_id, MIN(created_at) t FROM screens GROUP BY person_id') : new Map();
  const judged = first('SELECT person_id, MIN(created_at) t FROM judgments GROUP BY person_id');
  const pasted = first(`SELECT person_id, MIN(retrieved_at) t FROM evidence WHERE kind = 'operator_profile' GROUP BY person_id`);
  const drafted = first('SELECT person_id, MIN(created_at) t FROM drafts WHERE person_id IS NOT NULL GROUP BY person_id');
  const clean = first(`SELECT d.person_id, MIN(g.graded_at) t FROM draft_grades g JOIN drafts d ON d.id = g.draft_id
      WHERE g.clean = 1 AND g.graded_text = 'draft' GROUP BY d.person_id`);
  const sent = first(`SELECT person_id, MIN(sent_at) t FROM outreach WHERE sent_at IS NOT NULL AND person_id IS NOT NULL GROUP BY person_id`);
  // A reply is a human answering: not a bounce, and not a connection accepted.
  const replied = first(`SELECT o.person_id, MIN(r.responded_at) t FROM responses r JOIN outreach o ON o.id = r.outreach_id
      WHERE COALESCE(r.sentiment, '') NOT IN ('bounced', 'accepted')
        AND COALESCE(r.outcome, '') NOT LIKE '%undeliverable%' AND COALESCE(r.outcome, '') NOT LIKE '%bounced%'
      GROUP BY o.person_id`);
  const accepted = first(`SELECT o.person_id, MIN(r.responded_at) t FROM responses r JOIN outreach o ON o.id = r.outreach_id
      WHERE r.sentiment = 'accepted' GROUP BY o.person_id`);
  const strongNow = new Set();
  const latest = db.prepare(`SELECT j.person_id, j.compelling FROM judgments j
      JOIN (SELECT person_id, MAX(batch) b FROM judgments GROUP BY person_id) l ON l.person_id = j.person_id AND l.b = j.batch`).all();
  const runs = new Map();
  for (const r of latest) { if (!runs.has(r.person_id)) runs.set(r.person_id, []); runs.get(r.person_id).push(r.compelling ?? 0); }
  const ratingNow = new Map();
  for (const [id, c] of runs) {
    c.sort((a, b) => a - b); ratingNow.set(id, c[Math.floor(c.length / 2)]);
    if (ratingNow.get(id) >= 3) strongNow.add(id);
  }
  // THE RATING AS IT STOOD THAT DAY (2026-11-19). A re-judge under a new judge
  // version moved 17 people to 4 and set them on the days they first arrived,
  // so mornings that delivered none looked as though they had. Per person: the
  // median of the last batch on the local day of their first judgment.
  const thenBatches = new Map();
  for (const j of db.prepare('SELECT person_id, batch, compelling, created_at FROM judgments ORDER BY id').all()) {
    const day = localDay(judged.get(j.person_id));
    if (localDay(j.created_at) !== day) continue;
    const cur = thenBatches.get(j.person_id);
    if (!cur || j.batch > cur.batch) thenBatches.set(j.person_id, { batch: j.batch, c: [j.compelling ?? 0] });
    else if (j.batch === cur.batch) cur.c.push(j.compelling ?? 0);
  }
  const ratingThen = new Map([...thenBatches].map(([id, b]) => {
    const c = b.c.sort((x, y) => x - y); return [id, c[Math.floor(c.length / 2)]];
  }));
  const writable = new Set(strongWritable(db).map((p) => p.person_id));
  return found.map((f) => ({
    ratingThen: ratingThen.get(f.person_id) ?? null,
    id: f.person_id, source: f.provenance === 'operator_supplied' ? 'added by hand' : sourceOf(f.kind),
    found: localDay(f.t), screened: localDay(screened.get(f.person_id)), judged: localDay(judged.get(f.person_id)),
    strong: strongNow.has(f.person_id), rating: ratingNow.get(f.person_id) ?? null, writable: writable.has(f.person_id),
    pasted: localDay(pasted.get(f.person_id)), drafted: localDay(drafted.get(f.person_id)),
    clean: localDay(clean.get(f.person_id)), sent: localDay(sent.get(f.person_id)),
    accepted: localDay(accepted.get(f.person_id)), replied: localDay(replied.get(f.person_id)),
  }));
}

/**
 * One row per local day, newest first. Each column counts people who reached
 * that stage ON that day, except "rated 3+" and "writable", which count the
 * people JUDGED that day by where they stand now.
 */
export function funnelDays(db, days = 14) {
  const ps = stages(db);
  const out = [];
  for (let i = 0; i < days; i++) {
    const day = new Date(Date.now() - i * 86_400_000).toLocaleDateString('en-CA');
    const on = (k) => ps.filter((p) => p[k] === day);
    const judged = on('judged');
    out.push({ day, found: on('found').length, screened: on('screened').length, judged: judged.length,
      strong: judged.filter((p) => p.strong).length, writable: judged.filter((p) => p.writable).length,
      pasted: on('pasted').length, drafted: on('drafted').length, clean: on('clean').length,
      sent: on('sent').length, accepted: on('accepted').length, replied: on('replied').length });
  }
  return out;
}

/** Per source, over people found in the last `days`: how far each source's people got. */
export function sourceYield(db, days = 30) {
  const since = new Date(Date.now() - days * 86_400_000).toLocaleDateString('en-CA');
  const by = new Map();
  for (const p of stages(db).filter((x) => x.found && x.found >= since)) {
    const s = by.get(p.source) ?? { source: p.source, found: 0, judged: 0, strong: 0, writable: 0, sent: 0, accepted: 0, replied: 0 };
    s.found++;
    if (p.judged) s.judged++;
    if (p.strong) s.strong++;
    if (p.writable) s.writable++;
    if (p.sent) s.sent++;
    if (p.accepted) s.accepted++;
    if (p.replied) s.replied++;
    by.set(p.source, s);
  }
  return [...by.values()].sort((a, b) => b.strong - a.strong || b.found - a.found);
}

/**
 * The Worth a paste picks that fill the day's paste list up to PASTE_TARGET:
 * after everyone rated 3+ (pasteQueue) and anyone asked for, at firms not
 * already on the list, and only those `ok` accepts (the Ready page: those with a
 * card there, as a firm the gates refused has none). Empty when PICK_BANDS is.
 */
export function liftPicks(db, { exclude = new Set(), already = 0, ok = () => true } = {}) {
  const q = pasteQueue(db).filter((p) => !exclude.has(p.person_id));
  // Award teams have their own places on the list and leave these alone.
  let room = PASTE_TARGET - already - q.filter((p) => !p.award).length;
  const firms = new Set(q.map((p) => p.org_id));
  const out = [];
  for (const band of PICK_BANDS) {
    for (const p of worthPasting(db, { from: band.from, n: 200 })) {
      if (room <= 0) break;
      if (exclude.has(p.person_id) || firms.has(p.org_id) || !ok(p.person_id)) continue;
      firms.add(p.org_id); out.push({ ...p, band }); room -= 1;
    }
  }
  return out;
}
