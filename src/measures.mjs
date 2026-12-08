// The redesign's measurements, computed once, for the terminal and the dashboard.
//
// `judge --scoreboard`, `queries --yield` and the dashboard's Scoreboard and
// Searches pages all read these functions, so the numbers on a page and in a
// terminal can never disagree. Pure reads: nothing here writes to the book.

import { changed, armOf, RECENT_VERSION, FOLLOWUP_SQL, FOLLOWUP_SINCE } from './voice-examples.mjs';
import { localDate } from './dates.mjs';

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

/**
 * Timing in words, for the judge's prompt and the card alike. An upcoming talk
 * is stored with the present tense ("speaks at ...", judge.mjs timing()), and
 * reads forward; everything else is days since.
 */
export function timingText(days, what) {
  if (days == null) return what ?? 'no dated event on file';
  return /^speaks at /.test(String(what ?? '')) ? `${what} in ${days} days` : `${days} days since ${what}`;
}

/**
 * The judge's rating of a person from one batch of runs, on the 1-5 scale.
 * Judgments from before the 1-5 prompt carry only write/skip; they are placed
 * on the same scale (unanimous write 4, split write 3, split skip 2, unanimous
 * skip 1) so old and new can be ordered together. Scoring by write/skip alone
 * treated a 5 and a 3 as equal and understated the judge.
 */
export function ratingOf(runs) {
  const cs = runs.map((j) => j.compelling).filter((x) => x != null);
  if (cs.length) return median(cs);
  if (!runs.length) return null;
  const w = runs.filter((j) => j.verdict === 'write').length;
  return w === runs.length ? 4 : w * 2 > runs.length ? 3 : w === 0 ? 1 : 2;
}

/**
 * Judge against ranker on the operator's forward calls: verdicts clicked on a
 * card after the judge had spoken. The FIRST call after a judgment counts; a
 * later different call is counted as a changed mind. One measure for both:
 * over every pair of a person he would write to and one he would skip, how
 * often does the system put the write above the skip? And the measure that
 * matches his day: of his Write-first picks, how many were in each system's
 * top 5 of that day's cards.
 */
export function scoreboard(db, { since = null, topK = 5 } = {}) {
  const people = db.prepare(`SELECT DISTINCT person_id FROM verdicts WHERE source IN ('card', 'blind')`).all();
  const firstBatchAt = db.prepare(`SELECT MIN(created_at) t FROM judgments WHERE batch = (SELECT batch
      FROM judgments WHERE person_id = ? ORDER BY id DESC LIMIT 1)`);
  const callsAfter = db.prepare(`SELECT verdict, first, source, rank_then, created_at FROM verdicts
      WHERE person_id = ? AND source IN ('card', 'blind') AND created_at >= ? ORDER BY id`);
  const batchBefore = db.prepare(`SELECT verdict, compelling, value, timing_days, target FROM judgments
      WHERE batch = (SELECT batch FROM judgments WHERE person_id = ? AND created_at <= ? ORDER BY id DESC LIMIT 1)`);
  const rows = [];
  let changed = 0;
  for (const { person_id } of people) {
    const jAt = firstBatchAt.get(person_id)?.t;
    if (!jAt || (since && jAt < since)) continue;
    const vs = callsAfter.all(person_id, jAt);
    if (!vs.length) continue;
    if (vs.some((v) => v.verdict !== vs[0].verdict)) changed++;
    const runs = batchBefore.all(person_id, vs[0].created_at);
    if (!runs.length) continue;
    rows.push({ person_id, ...vs[0], judgedOn: String(jAt).slice(0, 10), rating: ratingOf(runs),
      value: Number(runs[0]?.value ?? 0), days: runs[0]?.timing_days ?? 9e9,
      target: runs.find((r) => r.target)?.target ?? null });
  }
  const pairs = (xs, score) => {
    const W = xs.filter((x) => x.verdict === 'write'); const K = xs.filter((x) => x.verdict === 'skip');
    if (!W.length || !K.length) return null;
    let c = 0;
    for (const a of W) for (const b of K) { const d = score(a) - score(b); c += d > 0 ? 1 : d === 0 ? 0.5 : 0; }
    return c / (W.length * K.length);
  };
  const judgeScore = (x) => x.rating;
  const rankerScore = (x) => (x.rank_then == null ? -1e9 : -x.rank_then);
  const summary = (xs) => ({
    calls: xs.length, writes: xs.filter((x) => x.verdict === 'write').length,
    agreed: xs.filter((x) => (x.rating >= 3) === (x.verdict === 'write')).length,
    judge: pairs(xs, judgeScore), ranker: pairs(xs, rankerScore),
  });
  const byDay = new Map();
  for (const r of rows) { if (!byDay.has(r.judgedOn)) byDay.set(r.judgedOn, []); byDay.get(r.judgedOn).push(r); }
  const days = [];
  for (const [day, xs] of [...byDay].sort()) {
    const picks = xs.filter((x) => x.first);
    if (!picks.length) continue;
    const top = (score) => [...xs].sort((a, b) => score(b) - score(a) || b.value - a.value || a.days - b.days)
      .slice(0, topK).map((x) => x.person_id);
    const jTop = top(judgeScore); const rTop = top(rankerScore);
    days.push({ day, cards: xs.length, firsts: picks.length,
      judge: picks.filter((x) => jTop.includes(x.person_id)).length,
      ranker: picks.filter((x) => rTop.includes(x.person_id)).length });
  }
  return {
    forward: summary(rows), blind: summary(rows.filter((x) => x.source === 'blind')),
    days, topK, changed,
    firsts: days.reduce((a, d) => a + d.firsts, 0),
    judgeFirsts: days.reduce((a, d) => a + d.judge, 0),
    rankerFirsts: days.reduce((a, d) => a + d.ranker, 0),
  };
}

/**
 * Each search followed down the funnel: the firms its finds named, how many
 * are vetted and alive, rated 4 or 5 by the judge, written to by the operator's
 * latest call, sent a note, and replied. Every stage is already recorded.
 */
export function searchFunnel(db) {
  const has = (t) => db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(t);
  if (!has('searches')) return [];
  const key = (n) => String(n).toLowerCase().replace(/[^a-z0-9]/g, '');
  const orgs = db.prepare('SELECT id, name FROM orgs').all().map((o) => ({ ...o, k: key(o.name) }));
  const orgOf = (n) => { const k = key(n); if (k.length < 4) return null;
    return orgs.find((o) => o.k === k || (o.k.length > 5 && (o.k.includes(k) || k.includes(o.k))))?.id ?? null; };
  const q = (sql) => db.prepare(sql);
  const alive = q(`SELECT 1 FROM orgs o WHERE o.id = ? AND o.kind IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM gate_results g WHERE g.org_id = o.id AND g.outcome LIKE 'kill%')`);
  const rated = q(`SELECT 1 FROM judgments WHERE org_id = ? AND compelling >= 4`);
  const wrote = q(`SELECT 1 FROM verdicts v WHERE v.org_id = ? AND v.verdict = 'write'
      AND v.id = (SELECT MAX(id) FROM verdicts x WHERE x.person_id = v.person_id)`);
  const sent = q(`SELECT 1 FROM outreach WHERE org_id = ?`);
  const replied = q(`SELECT 1 FROM outreach WHERE org_id = ? AND (status LIKE 'responded%' OR status = 'open_thread')`);
  const hitsOf = q(`SELECT hits FROM search_runs WHERE search_id = ?`);
  return q(`SELECT s.*, COUNT(r.id) runs FROM searches s LEFT JOIN search_runs r ON r.search_id = s.id GROUP BY s.id`)
    .all().map((s) => {
      const hits = hitsOf.all(s.id).flatMap((r) => JSON.parse(r.hits || '[]'));
      const ids = [...new Set(hits.map((h) => orgOf(h.organisation)).filter(Boolean))];
      const n = (st) => ids.filter((id) => st.get(id)).length;
      return { ...s, found: ids.length, alive: n(alive), rated: n(rated), wrote: n(wrote), sent: n(sent), replied: n(replied) };
    })
    .sort((a, b) => a.status.localeCompare(b.status) || b.wrote - a.wrote || b.alive - a.alive || b.found - a.found);
}

/**
 * What the project has spent on AI, from `runs`, where every model call records
 * its cost as it happens (CLAUDE.md: it cannot be retrofitted). Search credits
 * are counted separately; they are not dollars.
 */
export function spend(db, { topStages = 12, stageBands = 6, stageDaysBack = 45 } = {}) {
  const tot = db.prepare(`SELECT ROUND(SUM(cost_usd), 2) usd, SUM(tavily_credits) credits, MIN(started_at) since,
      COUNT(*) runs FROM runs`).get();
  const month = new Date().toISOString().slice(0, 7);
  const week = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const m = db.prepare(`SELECT ROUND(SUM(cost_usd), 2) usd, SUM(tavily_credits) credits FROM runs WHERE substr(started_at, 1, 7) = ?`).get(month);
  const w = db.prepare(`SELECT ROUND(SUM(cost_usd), 2) usd FROM runs WHERE started_at >= ?`).get(week);
  // TODAY IS THE OPERATOR'S DAY, from local midnight: started_at is UTC, and a
  // UTC day would roll over at 5 or 6 in the evening.
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  const t = db.prepare(`SELECT ROUND(SUM(cost_usd), 2) usd, SUM(tavily_credits) credits, COUNT(*) runs
      FROM runs WHERE started_at >= ?`).get(midnight.toISOString());
  const daily = db.prepare(`SELECT substr(started_at, 1, 10) day, ROUND(SUM(cost_usd), 4) usd, SUM(tavily_credits) credits
      FROM runs GROUP BY 1 ORDER BY 1`).all();
  let run = 0;
  const cumulative = daily.map((d) => ({ day: d.day, usd: Math.round((run += d.usd) * 100) / 100 }));
  // TOKENS FROM THE PER-CALL LEDGER (llm_calls, from 2026-10-01). runs.n_in and
  // n_out are item counts for most stages, and were summed here as tokens.
  const hasLedger = Boolean(db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'llm_calls'`).get());
  const tok = (by) => new Map(hasLedger ? db.prepare(`SELECT ${by} k, SUM(input_tokens + cache_read_tokens + cache_write_tokens) n_in,
      SUM(output_tokens) n_out FROM llm_calls GROUP BY 1`).all().map((r) => [r.k, r]) : []);
  const stageTok = tok('stage');
  const stages = db.prepare(`SELECT stage, COUNT(*) runs, ROUND(SUM(cost_usd), 2) usd
      FROM runs GROUP BY stage ORDER BY SUM(cost_usd) DESC`).all()
    .map((r) => ({ ...r, n_in: stageTok.get(r.stage)?.n_in ?? null, n_out: stageTok.get(r.stage)?.n_out ?? null }));
  const top = stages.slice(0, topStages);
  const rest = stages.slice(topStages);
  if (rest.length) top.push({ stage: `other (${rest.length} stages)`, runs: rest.reduce((a, s) => a + s.runs, 0),
    usd: Math.round(rest.reduce((a, s) => a + s.usd, 0) * 100) / 100 });
  // BY MODEL: per call where the ledger has the run, so a run that used two
  // models splits correctly; whole runs before the ledger existed.
  const models = db.prepare(hasLedger ? `SELECT model, COUNT(DISTINCT run) runs, ROUND(SUM(usd), 2) usd FROM (
        SELECT model, run_id run, cost_usd usd FROM llm_calls
        UNION ALL SELECT COALESCE(model, '(no model: a stage that calls none)'), id, cost_usd FROM runs
         WHERE id NOT IN (SELECT run_id FROM llm_calls WHERE run_id IS NOT NULL))
      GROUP BY 1 ORDER BY SUM(usd) DESC`
    : `SELECT COALESCE(model, '(no model: a stage that calls none)') model, COUNT(*) runs,
      ROUND(SUM(cost_usd), 2) usd FROM runs GROUP BY 1 ORDER BY SUM(cost_usd) DESC`).all()
    .map((r) => ({ ...r, n_in: null, n_out: null }));
  const modelTok = tok('model');
  for (const r of models) { r.n_in = modelTok.get(r.model)?.n_in ?? null; r.n_out = modelTok.get(r.model)?.n_out ?? null; }
  // DAILY SPEND BY STAGE, so a model change shows as a step in one band. The
  // stages costing most over the window keep their own band; the rest share one.
  // A stage's model is the one carrying most of its spend that day; a change is
  // marked where it differs from the stage's previous active day and holds on
  // the next, so one bench run on another model does not mark the chart.
  const stageDays = db.prepare(`SELECT substr(started_at, 1, 10) day, stage, COALESCE(model, '') model,
      SUM(cost_usd) usd FROM runs WHERE started_at >= ? GROUP BY 1, 2, 3`)
    .all(localDate(new Date(Date.now() - stageDaysBack * 86_400_000)));
  const stageTotals = new Map();
  for (const r of stageDays) stageTotals.set(r.stage, (stageTotals.get(r.stage) ?? 0) + r.usd);
  const bands = [...stageTotals].sort((a, b) => b[1] - a[1]).slice(0, stageBands).map(([s]) => s);
  const days = [...new Set(stageDays.map((r) => r.day))].sort();
  const cell = new Map();   // `${band}|${day}` -> { usd, models: Map(model -> usd) }
  for (const r of stageDays) {
    const band = bands.includes(r.stage) ? r.stage : 'other';
    const key = `${band}|${r.day}`;
    const c = cell.get(key) ?? { usd: 0, models: new Map() };
    c.usd += r.usd;
    if (band !== 'other' && r.model) c.models.set(r.model, (c.models.get(r.model) ?? 0) + r.usd);
    cell.set(key, c);
  }
  const lead = (c) => [...(c?.models ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const byStageDaily = [...bands, 'other'].map((band) => ({
    stage: band,
    usd: days.map((d) => Math.round((cell.get(`${band}|${d}`)?.usd ?? 0) * 100) / 100),
    model: days.map((d) => (band === 'other' ? '' : lead(cell.get(`${band}|${d}`)) ?? '')),
  })).filter((b) => b.usd.some((x) => x > 0));
  const modelChanges = [];
  for (const b of byStageDaily) {
    const active = b.model.map((m, i) => [days[i], m]).filter(([, m]) => m);
    for (let i = 1; i < active.length - 1; i++) {
      if (active[i][1] !== active[i - 1][1] && active[i][1] === active[i + 1][1]) {
        modelChanges.push({ day: active[i][0], stage: b.stage, from: active[i - 1][1], to: active[i][1] });
      }
    }
  }
  // WEEKLY, over the whole project, in the same bands as the daily chart so a
  // colour means the same stage on both. Weeks start Monday, on the UTC day.
  const monday = (day) => {
    const d = new Date(`${day}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  };
  const weekCell = new Map();
  for (const r of db.prepare(`SELECT substr(started_at, 1, 10) day, stage, SUM(cost_usd) usd FROM runs GROUP BY 1, 2`).all()) {
    const key = `${bands.includes(r.stage) ? r.stage : 'other'}|${monday(r.day)}`;
    weekCell.set(key, (weekCell.get(key) ?? 0) + r.usd);
  }
  const weeks = [...new Set([...weekCell.keys()].map((k) => k.split('|')[1]))].sort();
  // Notes the operator sent each week (every channel), the denominator for cost per note.
  const sentByWeek = new Map();
  for (const r of db.prepare(`SELECT substr(sent_at, 1, 10) day, COUNT(*) n FROM outreach
      WHERE sent_at IS NOT NULL GROUP BY 1`).all()) {
    const w = monday(r.day); sentByWeek.set(w, (sentByWeek.get(w) ?? 0) + r.n);
  }
  const weekBands = [...bands, 'other'].map((band) => ({
    stage: band, usd: weeks.map((w) => Math.round((weekCell.get(`${band}|${w}`) ?? 0) * 100) / 100),
  })).filter((b) => b.usd.some((x) => x > 0));
  return { total: tot.usd ?? 0, credits: tot.credits ?? 0, since: String(tot.since ?? '').slice(0, 10), runs: tot.runs,
    month: { label: month, usd: m.usd ?? 0, credits: m.credits ?? 0 }, week: w.usd ?? 0,
    today: { usd: t.usd ?? 0, credits: t.credits ?? 0, runs: t.runs ?? 0,
      asOf: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) },
    daily, cumulative, stages, byStage: top, models, stageDaily: { days, bands: byStageDaily, changes: modelChanges },
    stageWeekly: { weeks, bands: weekBands, sent: weeks.map((w) => sentByWeek.get(w) ?? 0) } };
}

/**
 * Fixed voice examples against examples picked per recipient
 * (src/voice-examples.mjs). The measure is how much of a draft the operator
 * changes before it goes out: share of words changed on the sent note, how many
 * go out essentially as drafted, and how many revisions he asks for per sent
 * note. Less changing is better. Drafts from before the arms existed are the
 * baseline: the same fixed set, before anything alternated.
 */
export function draftArms(db) {
  const has = db.prepare(`SELECT 1 FROM pragma_table_info('drafts') WHERE name = 'examples'`).get();
  if (!has) return [];
  // A follow-up after an accepted connection is counted apart: it has its own
  // shape and its own example pool, so in either arm it would move the
  // comparison for reasons that are not the comparison (voice-examples.mjs).
  const rows = db.prepare(`SELECT id, person_id, body, sent_text, revised_from, examples, created_at,
      ${FOLLOWUP_SQL('drafts')} AS followup FROM drafts ORDER BY id`).all();
  const arms = new Map();
  // `recent` before RECENT_VERSION dropped any note with a long ask behind it,
  // most of what he revised; it is counted apart, not with the arm as it runs now.
  const arm = (r) => {
    if (r.followup) return r.created_at >= FOLLOWUP_SINCE ? 'followup_plain' : 'followup';
    if (r.examples == null) return 'before';
    const a = armOf(r.examples) ?? 'fixed';
    if (a !== 'recent') return a;
    try { return (JSON.parse(r.examples).v ?? 1) >= RECENT_VERSION ? 'recent' : 'recent_v1'; } catch { return 'recent_v1'; }
  };
  const get = (a) => arms.get(a) ?? arms.set(a, { arm: a, drafted: 0, sent: 0, unchanged: 0, revisions: 0, deltas: [] }).get(a);
  for (const r of rows) {
    const a = get(arm(r));
    if (r.revised_from == null) a.drafted++;
    if (!(r.sent_text ?? '').trim()) continue;
    const d = changed(r.body, r.sent_text);
    a.sent++; a.deltas.push(d);
    if (d < 0.02) a.unchanged++;
    a.revisions += rows.filter((x) => x.person_id === r.person_id && x.id <= r.id
      && x.revised_from != null && arm(x) === arm(r)).length;
  }
  return ['before', 'fixed', 'picked', 'edits', 'recent_v1', 'recent', 'followup', 'followup_plain'].filter((a) => arms.has(a)).map((a) => {
    const x = arms.get(a);
    return { arm: a, drafted: x.drafted, sent: x.sent, unchanged: x.unchanged,
      changed: median(x.deltas), revisionsPerSent: x.sent ? x.revisions / x.sent : null };
  });
}

/**
 * DOES THE GRADER PREDICT WHAT HE REWRITES? Added 2026-10-12 with the advisory
 * strategy question (grade-draft v5). For every sent draft with a grade, the
 * share of words he changed, split by whether the grader flagged it: once on
 * `clean` (the rules) and once on `strategy` (the approach). If flagged drafts
 * are the ones he rewrites, the flag is worth acting on before he sees the
 * draft; if not, it is noise. Latest grade per draft; drafts graded before v5
 * have no strategy verdict and count only toward `clean`.
 */
export function gradePredictsEdits(db) {
  const has = db.prepare(`SELECT 1 FROM pragma_table_info('draft_grades') WHERE name = 'strategy'`).get();
  if (!has) return [];
  const rows = db.prepare(`SELECT d.body, d.sent_text, g.clean, g.strategy FROM drafts d
      JOIN draft_grades g ON g.id = (SELECT MAX(id) FROM draft_grades x
                                      WHERE x.draft_id = d.id AND x.graded_text = 'draft')
     WHERE d.sent_text IS NOT NULL AND TRIM(d.sent_text) <> ''`).all();
  const out = [];
  for (const [check, col] of [['rules (clean)', 'clean'], ['approach (strategy)', 'strategy']]) {
    for (const [label, flagged] of [['flagged', 0], ['not flagged', 1]]) {
      const xs = rows.filter((r) => r[col] === flagged).map((r) => changed(r.body, r.sent_text));
      out.push({ check, label, sent: xs.length, changed: median(xs),
        rewritten: xs.filter((x) => x >= 0.25).length });
    }
  }
  return out;
}
