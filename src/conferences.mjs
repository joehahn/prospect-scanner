// Conferences nobody has configured: find them, then read their agendas.
//
// WHY THIS EXISTS. A conference agenda gives a person and a dated reason in one
// fetch, and it is the channel behind this book's strongest finds. But `events`
// reads only the organizers named in discovery.yml, each with CSS selectors
// written by hand for its markup, so the channel cannot grow faster than
// someone writes selectors. This finds new events and reads their pages with a
// general reader instead.
//
// TWO WAYS TO FIND ONE:
//   - Where the operator's examples speak. A target's `exemplars` are people he
//     wants more of; the circuits they appear on are where their look-alikes
//     appear too. Searched on the open web by name, never on LinkedIn.
//   - Searches a model writes from the targets and examples for current agendas
//     and speaker lists (prompts/find-conferences.md).
// Each result page is read once to decide whether it is a real conference with
// a speaker page (prompts/read-conference-page.md). Found events wait in
// `conferences`, outside the book.
//
// READING ONE. The agenda page is fetched under its robots.txt, a browser only
// where CLAUDE.md's three conditions allow it, and read by a cheap model
// (prompts/extract-agenda.md). Every speaker name it returns must appear in the
// page's own text or it is dropped: a reader that invents a speaker would put a
// person in the book who never spoke. What survives goes through the same path
// as configured organizers (events.mjs loadSpeakers): firms sized, vendors and
// out-of-band firms dropped, the session judged for a named difficulty.
//
// NEVER LINKEDIN, by any route: excluded from every search, and a result on a
// forbidden host is never fetched.
//
// Usage:
//   npm run conferences -- --find [--searches 6]    find events, write nothing to the book
//   npm run conferences -- --find --query "a || b"  only these searches, as written
//   npm run conferences -- --find --compare exa    the same searches on Tavily and Exa, nothing written
//   npm run conferences -- --read [--limit 3]       read waiting agendas into the book
//   npm run conferences -- --read --dry             read and list speakers, write nothing
//   npm run conferences -- --read --ids 4,12        just those
//   npm run conferences -- --show                   what has been found and what each gave

import { openDb, startRun, finishRun, slugify } from './db.mjs';
import { loadConfig } from './config.mjs';
import { loadBusiness } from './business.mjs';
import { complete, promptBody } from './models.mjs';
import { searchNews, creditsUsed } from './sources/tavily.mjs';
import { searchExa, exaUsage } from './sources/exa.mjs';
import { fetchPage, extractText, extractTitle } from './sources/web.mjs';
import { exemplarText } from './exemplars.mjs';
import { loadSpeakers, eventDateFrom, jsonLdEventDate, markAgendaDays, calendarSessions, sessionDayFrom } from './events.mjs';
import { heading, bold, dim, truncate } from './report.mjs';
import { localDate } from './dates.mjs';

const FIND_FILE = 'prompts/find-conferences.md';
const PAGE_FILE = 'prompts/read-conference-page.md';
const AGENDA_FILE = 'prompts/extract-agenda.md';

const QUERIES_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['queries'],
  properties: { queries: { type: 'array', items: { type: 'string' } } },
};
const PAGE_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['is_conference', 'name', 'organizer', 'when', 'country', 'agenda_url', 'other_events'],
  properties: {
    is_conference: { type: 'boolean' },
    country: { type: 'string' },
    name: { type: 'string' }, organizer: { type: 'string' }, when: { type: 'string' },
    agenda_url: { type: 'string' },
    other_events: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['name', 'url'], properties: { name: { type: 'string' }, url: { type: 'string' } } } },
  },
};
const AGENDA_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['speakers', 'event_when', 'event_country'],
  properties: {
    event_when: { type: 'string' },
    event_country: { type: 'string' },
    speakers: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['name', 'title', 'firm', 'session', 'session_date'],
      properties: { name: { type: 'string' }, title: { type: 'string' }, firm: { type: 'string' },
        session: { type: 'string' },
        session_date: { type: 'string', description: 'YYYY-MM-DD of the day the page puts this session on, or empty.' } } } },
  },
};

// WHERE THE EVENT IS, against where the operator works: the business's own
// countries plus any a target adds. Added 2026-09-30 after the first find
// returned European summits whose speakers no target can use. A country the
// page does not state, or an online event, is let through: missing is not out.
const CODES = { US: 'united states', UK: 'united kingdom', GB: 'united kingdom', CA: 'canada',
  AE: 'united arab emirates', SA: 'saudi arabia' };
const ALIASES = { usa: 'united states', 'u s': 'united states', 'u s a': 'united states', us: 'united states',
  america: 'united states', uae: 'united arab emirates', ksa: 'saudi arabia', uk: 'united kingdom',
  england: 'united kingdom' };
const countryName = (c) => { const n = norm(c); return CODES[String(c).trim().toUpperCase()] ?? ALIASES[n] ?? n; };
//
// A target limited to firm kinds (`where.kinds`) adds its countries for firms of
// those kinds only (business.mjs), so it opens no event there: a speaker list
// is every kind of firm, and its countries would file them all. Added
// 2026-12-18 after the offshore-partners target's India let a procurement
// summit in Mumbai through and filed 16 manufacturers' procurement heads.
export function allowedCountries(b) {
  const list = [...(b.where?.countries ?? []), ...(b.targets ?? []).flatMap((t) => [
    ...(t.where?.kinds?.length ? [] : t.where?.countries ?? []), ...(t.reach ?? [])])];
  return new Set(list.map(countryName));
}
export function inOperatorCountries(country, allowed) {
  const n = countryName(country ?? '');
  if (!n || /online|virtual|global|worldwide/.test(n) || !allowed.size) return true;
  // An event in several countries, "United States and United Kingdom", counts if
  // any of them is one the operator works in.
  return String(country).split(/\s*(?:,|;|\/|&|\band\b)\s*/i).map(countryName).some((c) => allowed.has(c));
}

function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) throw new Error(`unexpected argument "${argv[i]}"`);
    const k = argv[i].slice(2); const n = argv[i + 1];
    if (n && !n.startsWith('--')) { a[k] = n; i++; } else a[k] = true;
  }
  return a;
}

function ensureTable(db) {
  const cols = () => db.prepare(`SELECT name FROM pragma_table_info('conferences')`).all().map((r) => r.name);
  db.exec(`CREATE TABLE IF NOT EXISTS conferences (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    key         TEXT NOT NULL UNIQUE,        -- slug of the event's name
    name        TEXT NOT NULL,
    organizer   TEXT,
    when_text   TEXT,                        -- the dates as the page stated them
    url         TEXT NOT NULL,               -- the agenda or speaker page, or the event page
    found_on    TEXT,                        -- the page it was found on
    found_via   TEXT,                        -- 'example' or 'search', and which
    found_by    TEXT,                        -- the search provider: tavily | exa
    status      TEXT NOT NULL DEFAULT 'pending',  -- pending | read | empty | refused | stale | past
    reason      TEXT,
    speakers    INTEGER,                     -- speakers read off the page and verified
    country     TEXT,                        -- where the event is, as the page said
    found_at    TEXT NOT NULL,
    read_at     TEXT)`);
  if (!cols().includes('country')) db.exec('ALTER TABLE conferences ADD COLUMN country TEXT');
  if (!cols().includes('found_by')) db.exec('ALTER TABLE conferences ADD COLUMN found_by TEXT');
}

const hostsOf = (cfg) => (cfg.forbidden_hosts ?? []).map((h) => (typeof h === 'string' ? h : h.host)).filter(Boolean);
const forbidden = (url, hosts) => {
  try { const h = new URL(url).hostname; return hosts.some((x) => h === x || h.endsWith(`.${x}`)); }
  catch { return true; }
};
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim();

/** Same-page links that look like an agenda, program or speaker list. */
function agendaLinks(html, baseUrl) {
  const out = new Map();
  let base; try { base = new URL(baseUrl); } catch { return []; }
  for (const m of String(html ?? '').matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,160}?)<\/a>/gi)) {
    let u; try { u = new URL(m[1], base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    const label = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (/agenda|speaker|program|session|schedule/i.test(u.pathname + ' ' + label)) out.set(u.href, label.slice(0, 60));
  }
  return [...out].map(([url, text]) => ({ url, text }));
}

// ---- find -----------------------------------------------------------------

async function find(db, cfg, b, args) {
  const hosts = hostsOf(cfg);
  const runId = startRun(db, 'conferences-find', { model: cfg.models?.cheap });
  const c0 = creditsUsed();
  const n = Number(args.searches ?? 6);
  const searches = [];
  // THE OPERATOR'S OWN SEARCHES, added 2026-10-02: a series known to run in
  // every state ("Digital Government Summit", "Government Innovation") is worth
  // naming outright, and the written searches kept landing on the home state.
  // Several separated by ||. Given these, only these run: the example and
  // written searches would repeat the last run's and find nothing new.
  const own = typeof args.query === 'string'
    ? args.query.split('||').map((x) => x.trim()).filter(Boolean) : [];
  for (const query of own) searches.push({ query, via: 'operator' });

  // Where the examples speak: their name, their firm, and a speaking word.
  for (const t of own.length ? [] : b.targets ?? []) {
    for (const id of t.exemplars ?? []) {
      const p = db.prepare('SELECT p.name, o.name org FROM people p JOIN orgs o ON o.id = p.org_id WHERE p.id = ?').get(id);
      if (p) searches.push({ query: `"${p.name}" ${p.org} speaker OR panel OR keynote conference`, via: `example:${id}` });
    }
  }
  // EVENTS WHOSE SPEAKERS ANSWERED (2026-11-10). Every positive reply since
  // October came from a speaker list, and from a few kinds of event. The finder
  // is shown those events, best first, so it looks for more like them.
  const answered = db.prepare(`
    SELECT c.name, SUM(o.status LIKE 'responded_pos%') pos, SUM(o.status = 'accepted') acc
      FROM conferences c
      JOIN evidence e ON e.source_url = c.url AND e.kind = 'announcement'
      JOIN outreach o ON o.person_id = e.person_id
     GROUP BY c.id HAVING pos + acc > 0 ORDER BY pos DESC, acc DESC LIMIT 8`).all();
  const answeredText = answered.length
    ? `\n\n## Events whose speakers answered the operator, best first\n`
      + answered.map((r) => `- ${r.name} (${r.pos} replied, ${r.acc} accepted)`).join('\n') : '';
  const discMech = (cfg.mechanisms ?? []).find((m) => m.id === 'conference_discovery') ?? {};
  const lastWords = discMech.read_last ?? [];
  const lastText = lastWords.length
    ? `\n\n## Kinds of event to search for sparingly (at most one search)\nNames containing: ${lastWords.join(', ')}` : '';
  // Event series named in config: the finder looks up this year's agenda for some of them.
  const lookFor = discMech.look_for ?? [];
  const lookText = lookFor.length
    ? `\n\n## Event series worth finding this year's or next year's agenda for\n${lookFor.map((x) => `- ${x}`).join('\n')}` : '';
  // THE LEAST-FED TARGETS GET A SEARCH EACH (2026-11-19). Agendas fill nearly
  // every target, and the finder leaned on events whose speakers had answered,
  // which were PE and state events: in 30 days PE drew 323 people and a
  // week-old target 4. A target with no answered event yet was never
  // searched for. The three with the fewest people judged in two weeks are
  // named, and the prompt gives each one search; the number of searches is
  // unchanged, so this costs nothing more.
  const fed = new Map(db.prepare(`SELECT target, COUNT(DISTINCT person_id) n FROM judgments
      WHERE created_at >= datetime('now', '-14 days') GROUP BY target`).all().map((r) => [r.target, r.n]));
  const starved = [...(b.targets ?? [])].sort((x, y) => (fed.get(x.name) ?? 0) - (fed.get(y.name) ?? 0))
    .slice(0, Math.min(3, n));
  const starvedText = starved.length
    ? `\n\n## Targets the agendas are starving, fewest people in two weeks first\n`
      + starved.map((t) => `- ${t.name} (${fed.get(t.name) ?? 0} people in 14 days)`).join('\n') : '';
  // Searches written from the targets and their examples.
  const examples = (b.targets ?? []).filter((t) => t.exemplars?.length)
    .map((t) => `\n## Examples for "${t.name}"\n${exemplarText(db, t, { full: false })}`).join('\n');
  const q = own.length ? { data: { queries: [] } } : await complete(db, runId, { model: cfg.models?.default, system: promptBody(FIND_FILE),
    schema: QUERIES_SCHEMA, effort: 'low', thinking: false, maxTokens: 1500, messages: [{ role: 'user',
      content: `## The operator's targets\n${(b.targets ?? []).map((t) => `- ${t.name}: ${t.description}`).join('\n')}\n`
        + `${examples}${answeredText}${starvedText}${lookText}${lastText}\n\nToday is ${localDate()}. Write ${n} searches.` }] });
  for (const query of (q.data?.queries ?? []).slice(0, n)) searches.push({ query, via: 'search' });

  if (args.compare) return compare(db, cfg, b, runId, searches, hosts, c0);

  const known = new Set(db.prepare('SELECT key FROM conferences').all().map((r) => r.key));
  const knownUrl = new Set(db.prepare('SELECT url FROM conferences').all().map((r) => r.url));
  const ins = db.prepare(`INSERT OR IGNORE INTO conferences (key, name, organizer, when_text, url, found_on,
    found_via, found_by, found_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const add = (name, organizer, when, url, foundOn, via, by) => {
    const key = slugify(name);
    if (!name?.trim() || !url || forbidden(url, hosts) || known.has(key) || knownUrl.has(url)) return false;
    known.add(key); knownUrl.add(url);
    return ins.run(key, name.trim(), organizer || null, when || null, url, foundOn, via, by, new Date().toISOString()).changes > 0;
  };

  const seen = new Set();
  const allowed = allowedCountries(b);
  let added = 0; let abroad = 0;
  for (const s of searches) {
    // BOTH PROVIDERS, from 2026-11-02. On 27 searches Tavily found 56 conferences
    // and Exa 60, and they shared 18 (--compare exa). Exa's come first since
    // 2026-11-19 (its agendas resolve more often), so a page both return is
    // credited to Exa; found_by says which.
    const [t, e] = await Promise.all([
      searchNews(s.query, { topic: 'general', requireDate: false, maxResults: 6, excludeDomains: hosts }),
      process.env.EXA_API_KEY ? searchExa(s.query, { maxResults: 6, excludeDomains: hosts }) : { results: [] },
    ]);
    if (e.error) console.log(dim(`  exa: ${e.error}`));
    const results = [...(e.results ?? []).map((r) => ({ ...r, by: 'exa' })),
      ...(t.results ?? []).map((r) => ({ ...r, by: 'tavily' }))];
    let fromThis = 0;
    for (const r of results) {
      if (seen.has(r.url) || forbidden(r.url, hosts)) continue;
      seen.add(r.url);
      const page = await fetchPage(r.url, { allowBrowser: false });
      if (!page.ok || !page.text) continue;
      const links = agendaLinks(page.html, page.url).slice(0, 25);
      const res = await complete(db, runId, { model: cfg.models?.cheap, system: promptBody(PAGE_FILE),
        schema: PAGE_SCHEMA, effort: 'low', thinking: false, maxTokens: 2000, messages: [{ role: 'user',
          content: `## Page: ${page.url}\n${page.title ?? ''}\n\n${page.text.slice(0, 15000)}`
            + (links.length ? `\n\n## Links on the page that look like an agenda or speaker list\n`
              + links.map((l) => `- ${l.text}: ${l.url}`).join('\n') : '') }] });
      const d = res.data;
      if (!d) continue;
      // A URL the model gives must be this page or one it links to: never recalled.
      const onPage = (u) => u && (u === page.url || u === r.url || String(page.html).includes(u)
        || links.some((l) => l.url === u));
      if (d.is_conference && !inOperatorCountries(d.country, allowed)) {
        abroad++;
      } else if (d.is_conference) {
        const url = onPage(d.agenda_url) ? d.agenda_url : page.url;
        if (add(d.name, d.organizer, d.when, url, page.url, s.via, r.by)) { added++; fromThis++; }
      }
      for (const ev of d.other_events ?? []) {
        if (onPage(ev.url) && add(ev.name, '', '', ev.url, page.url, s.via, r.by)) { added++; fromThis++; }
      }
    }
    console.log(dim(`  ${String(fromThis).padStart(2)} new  ${truncate(s.query, 90)}`));
  }
  const u = exaUsage();
  finishRun(db, runId, { tavily_credits: creditsUsed() - c0, notes: u.requests ? `exa ${u.requests} searches, $${u.dollars.toFixed(3)}` : null });
  console.log(`\n${searches.length} searches · ${bold(String(added))} new conferences found, none read yet` +
    (abroad ? `; ${abroad} outside the operator's countries left out ` : ' ') +
    '(npm run conferences -- --read)');
}

// ---- compare ----------------------------------------------------------------

// THE SEARCH PROVIDER BAKE-OFF (F3, 2026-11-02). The same searches go to Tavily
// and to Exa; every page either returns is read once, by the same prompt and
// model as --find, and nothing is written to the book. Scored on conferences in
// the operator's countries: how many each found, how many only it found, and how
// many were already on file. Already on file is not the score, since every
// conference on file was found through Tavily.
async function compare(db, cfg, b, runId, searches, hosts, c0) {
  if (!process.env.EXA_API_KEY) { console.log('no EXA_API_KEY in .env'); return; }
  const allowed = allowedCountries(b);
  const knownKey = new Set(db.prepare('SELECT key FROM conferences').all().map((r) => r.key));
  const knownUrl = new Set(db.prepare('SELECT url FROM conferences').all().map((r) => r.url));
  const by = { tavily: new Map(), exa: new Map() };   // url -> rank, per provider
  const errors = { tavily: 0, exa: 0 };
  for (const s of searches) {
    const [t, e] = await Promise.all([
      searchNews(s.query, { topic: 'general', requireDate: false, maxResults: 6, excludeDomains: hosts }),
      searchExa(s.query, { maxResults: 6, excludeDomains: hosts }),
    ]);
    if (t.error) errors.tavily++;
    if (e.error) { errors.exa++; console.log(dim(`  exa: ${e.error}`)); }
    for (const [name, r] of [['tavily', t], ['exa', e]]) {
      for (const x of r.results ?? []) if (!forbidden(x.url, hosts) && !by[name].has(x.url)) by[name].set(x.url, s.via);
    }
  }
  const urls = [...new Set([...by.tavily.keys(), ...by.exa.keys()])];
  console.log(dim(`  ${searches.length} searches · tavily ${by.tavily.size} pages · exa ${by.exa.size} · ${urls.length} distinct, reading each once`));
  const conf = new Map();   // url -> { key, name, known }
  let cur = 0;
  const work = async () => {
    for (let i = cur++; i < urls.length; i = cur++) {
      const url = urls[i];
      const page = await fetchPage(url, { allowBrowser: false });
      if (!page.ok || !page.text) continue;
      const links = agendaLinks(page.html, page.url).slice(0, 25);
      let res;
      try {
        res = await complete(db, runId, { model: cfg.models?.cheap, system: promptBody(PAGE_FILE),
          schema: PAGE_SCHEMA, effort: 'low', thinking: false, maxTokens: 2000, messages: [{ role: 'user',
            content: `## Page: ${page.url}\n${page.title ?? ''}\n\n${page.text.slice(0, 15000)}`
              + (links.length ? `\n\n## Links on the page that look like an agenda or speaker list\n`
                + links.map((l) => `- ${l.text}: ${l.url}`).join('\n') : '') }] });
      } catch { continue; }
      const d = res.data;
      if (!d?.is_conference || !d.name?.trim() || !inOperatorCountries(d.country, allowed)) continue;
      // One event under two names ("... 2026 (East)") counts once.
      const key = slugify(d.name.replace(/\([^)]*\)/g, ' '));
      conf.set(url, { key, name: d.name.trim(), known: knownKey.has(key) || knownUrl.has(url) || knownUrl.has(page.url) });
    }
  };
  await Promise.all(Array.from({ length: 6 }, work));
  const keysOf = (name) => new Map([...by[name].keys()].filter((u) => conf.has(u)).map((u) => [conf.get(u).key, conf.get(u)]));
  const T = keysOf('tavily'); const E = keysOf('exa');
  const row = (name, mine, other) => {
    const only = [...mine.keys()].filter((k) => !other.has(k));
    const fresh = [...mine.values()].filter((c) => !c.known).length;
    console.log(`  ${bold(name.padEnd(7))} ${String(mine.size).padStart(3)} conferences · ${String(only.length).padStart(3)} only it found · `
      + `${String(fresh).padStart(3)} not on file · ${by[name].size} pages returned`);
    return only;
  };
  console.log(`\n${bold('Conferences in the operator\'s countries, by search provider')}`);
  const tOnly = row('tavily', T, E); const eOnly = row('exa', E, T);
  console.log(dim(`  both found ${[...T.keys()].filter((k) => E.has(k)).length}`));
  for (const [label, only, m] of [['only exa', eOnly, E], ['only tavily', tOnly, T]]) {
    for (const k of only.slice(0, 15)) console.log(dim(`    ${label}: ${m.get(k).name}${m.get(k).known ? ' (on file)' : ''}`));
  }
  const u = exaUsage();
  finishRun(db, runId, { tavily_credits: creditsUsed() - c0, notes: `compare: exa ${u.requests} searches, $${u.dollars.toFixed(3)}` });
  console.log(dim(`\nnothing written to the book · tavily ${creditsUsed() - c0} credits · exa ${u.requests} searches, $${u.dollars.toFixed(3)}`
    + (errors.tavily || errors.exa ? ` · failed searches: tavily ${errors.tavily}, exa ${errors.exa}` : '')));
}

// ---- read -----------------------------------------------------------------

/**
 * The event's own schedule page, linked from a page that listed speakers with
 * no sessions: same host, a path naming a schedule, agenda, program or
 * sessions, and not the page itself. Null when the page links none.
 */
export function schedulePageOf(page) {
  let here;
  try { here = new URL(page.url); } catch { return null; }
  for (const m of String(page.html ?? '').matchAll(/href\s*=\s*["']([^"'#]+)["']/gi)) {
    let u;
    try { u = new URL(m[1], here); } catch { continue; }
    if (u.host !== here.host || u.pathname.replace(/\/$/, '') === here.pathname.replace(/\/$/, '')) continue;
    if (/(schedule|agenda|program|sessions)/i.test(u.pathname)) return u.href;
  }
  return null;
}

/**
 * THE AGENDA MAY BE LAST YEAR'S. Added 2026-10-27: an event site's header
 * advertised next year's edition while the agenda below it, titled "... 2026 |
 * Agenda" and offering "the 2026 agenda", was the July 2026 one. The event was
 * filed as 2027, and nine people who had already spoken went into the book as
 * speaking, one note saying "you're keynoting" a talk given in July.
 *
 * Returns the year the page's own title names, when that is before the
 * event's year; otherwise null. The title only: body text links archived
 * agendas ("the 2025 agenda") on current pages, and would misfire.
 */
export function staleAgendaYear(page, eventYear) {
  const y = Number((String(page.title ?? '').match(/\b(20\d\d)\b/) ?? [])[1]);
  return eventYear && y && y < eventYear ? y : null;
}

/**
 * Only speakers the page itself names, with a title and a firm. A model reading
 * a page can return a plausible name that is not on it; that person never spoke
 * there, and one note naming a talk they did not give is worse than none.
 */
export function verifiedSpeakers(speakers, pageText) {
  // Whole words: padded, so "Jane Do" cannot pass on the strength of "Jane Doerr".
  const plain = ` ${norm(pageText)} `;
  return (speakers ?? []).filter((s) => s.name?.trim() && s.firm?.trim() && s.title?.trim()
    && plain.includes(` ${norm(s.name)} `));
}

// The page as the model reads it: the plain text, with each day block of a
// tabbed multi-day agenda labelled "[DAY yyyy-mm-dd]" so a session can be
// dated. Falls back to the plain text when the page marks no days.
const dayText = (page) => {
  if (!page.html) return page.text;
  const marked = markAgendaDays(page.html);
  return marked === page.html ? page.text : extractText(marked);
};

/** Speakers off one page, each name checked against the page's own text. */
// A LONG AGENDA IS READ IN PARTS (2026-11-30). Two large summits' speaker lists
// overran the answer's 16,000 tokens on every read and sat waiting for days. Each
// part is read on its own and the speakers joined; the event's date and country
// come from the first part that names them.
export function agendaParts(text, size = 20000) {
  const parts = [];
  let rest = text;
  while (rest.length > size) {
    const cut = rest.lastIndexOf('\n', size);
    const at = cut > size / 2 ? cut : size;
    parts.push(rest.slice(0, at));
    rest = rest.slice(at);
  }
  if (rest.trim() || !parts.length) parts.push(rest);
  return parts;
}

async function speakersOn(db, cfg, runId, page) {
  const all = [];
  const seen = new Set();
  let when = ''; let country = '';
  for (const part of agendaParts(dayText(page).slice(0, 60000))) {
    const res = await complete(db, runId, { model: cfg.models?.cheap, system: promptBody(AGENDA_FILE),
      schema: AGENDA_SCHEMA, effort: 'low', thinking: false, maxTokens: 16000, messages: [{ role: 'user',
        content: `## Page: ${page.url}\n${page.title ?? ''}\n\n${part}` }] });
    for (const sp of res.data?.speakers ?? []) {
      const key = `${sp.name ?? ''}|${sp.org ?? sp.firm ?? ''}`.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key); all.push(sp);
    }
    when ||= res.data?.event_when ?? '';
    country ||= res.data?.event_country ?? '';
  }
  const kept = verifiedSpeakers(all, page.text);
  return { kept, dropped: all.length - kept.length, when, country };
}

// NEAREST EVENTS FIRST (2026-11-09). The waiting agendas were read in the
// order found, so the near ones went first by luck and what remained were
// spring summits: two of 130 in the next 45 days. A speaker whose talk is weeks
// away, or just happened, is a dated reason to write; one months out is not.
// Order: the next 60 days soonest first, then the last 30 days most recent
// first, then 60-120 days, then undated, then later, then older.
export function readOrder(whenText, today = localDate()) {
  const d = eventDateFrom(whenText ?? '');
  if (!d) return 4e6;
  const days = Math.round((Date.parse(d.starts_on) - Date.parse(today)) / 86_400_000);
  if (days >= 0 && days <= 60) return days;
  if (days < 0 && days >= -30) return 1e6 - days;
  if (days > 60 && days <= 120) return 2e6 + days;
  if (days > 120) return 5e6 + days;
  return 6e6 - days;
}

// THE KIND OF EVENT BEFORE ITS DATE (2026-11-10). Ordered by date alone, the
// nearest agendas one week were all public-sector, and public bodies had
// answered none of 81 notes since October while two kinds of event had
// produced every positive reply. The mechanism in discovery.yml names both:
// `read_first` and `read_last` are word prefixes matched at a word's start in
// the event's name or organizer, and `read_last_share` caps how much of a
// day's reading the second kind may take. Reduced, not stopped: when nothing
// else waits, they are read.
const wordsMatch = (text, prefixes) => (prefixes ?? []).some((w) =>
  new RegExp(`(^|[^\\p{L}])${String(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'iu').test(text ?? ''));
export function readTier(c, mech = {}) {
  const text = `${c.name ?? ''} ${c.organizer ?? ''}`;
  if (wordsMatch(text, mech.read_first)) return 0;
  if (wordsMatch(text, mech.read_last)) return 2;
  return 1;
}
export function pickToRead(rows, mech = {}, limit = 3, today) {
  // A retry never takes a new agenda's place: anything not read before goes first.
  const retry = (r) => (r.status === 'empty' || r.status === 'stale' ? 1 : 0);
  const sorted = [...rows].sort((a, b) => retry(a) - retry(b) || readTier(a, mech) - readTier(b, mech)
    || readOrder(a.when_text, today) - readOrder(b.when_text, today) || a.id - b.id);
  const share = Number(mech.read_last_share ?? 1);
  const capLast = Math.max(1, Math.round(limit * share));
  const out = []; const held = [];
  let last = 0;
  for (const r of sorted) {
    if (out.length >= limit) break;
    if (readTier(r, mech) === 2 && last >= capLast) { held.push(r); continue; }
    if (readTier(r, mech) === 2) last++;
    out.push(r);
  }
  return out;
}

// AN AGENDA FROM A PAST YEAR IS NOT A REASON TO WRITE (2026-11-10). The finder
// handed in a 2017 meteorology meeting and agendas from 2020 to 2024, and each
// was fetched and read. SIX MONTHS, NOT A YEAR (2026-11-18): the judge rated
// speakers from talks 247 and 504 days old as stale and none above 3, so an
// event more than six months past, or one named only by a year that ended more
// than six months ago, is set aside without a fetch.
export const PAST_DAYS = 182;
export function longPast(c, today = localDate()) {
  const d = eventDateFrom(c.when_text ?? '');
  if (d) return (Date.parse(today) - Date.parse(d.starts_on)) / 86_400_000 > PAST_DAYS;
  const years = [...`${c.name ?? ''} ${c.when_text ?? ''}`.matchAll(/\b(20\d\d)\b/g)].map((m) => Number(m[1]));
  return years.length > 0 && (Date.parse(today) - Date.parse(`${Math.max(...years)}-12-31`)) / 86_400_000 > PAST_DAYS;
}

async function read(db, cfg, b, args) {
  const allowed = allowedCountries(b);
  const hosts = hostsOf(cfg);
  const limit = Number(args.limit ?? 3);
  const ids = args.ids && args.ids !== true ? String(args.ids).split(',').map(Number) : null;
  const mech = (cfg.mechanisms ?? []).find((m) => m.id === 'conference_discovery') ?? {};
  // EXA'S FINDS ARE READ FIRST (2026-11-19). Of the agendas each provider found
  // and the reader resolved, 62 of 105 from Exa held speakers to load against
  // 35 of 98 from Tavily: Tavily leans to listing and ticket pages. With a daily
  // cap on reads, the order decides which get read.
  // AN EMPTY AGENDA IS READ AGAIN (2026-11-30). Organisers post speakers one to
  // three months before the event, so a page read early is often empty: 225
  // were, and none was ever looked at again while the queue of new agendas ran
  // down to 2. Each is retried every 30 days for six months after it was found;
  // the six-month past-event check below still sets aside one already over.
  const waiting = db.prepare(`SELECT * FROM conferences WHERE status = 'pending'
      OR (status = 'stale' AND read_at < datetime('now', '-30 days'))
      OR (status = 'empty' AND read_at < datetime('now', '-30 days')
          AND found_at > datetime('now', '-180 days'))
      ORDER BY CASE found_by WHEN 'exa' THEN 0 ELSE 1 END, id`).all()
    .filter((r) => !ids || ids.includes(r.id));
  const past = db.prepare(`UPDATE conferences SET status = 'past', reason = ?, read_at = ? WHERE id = ?`);
  const current = [];
  for (const r of waiting) {
    if (!ids && longPast(r)) past.run('held more than six months ago; not read', new Date().toISOString(), r.id);
    else current.push(r);
  }
  if (current.length < waiting.length) console.log(dim(`  ${waiting.length - current.length} set aside as more than six months past`));
  const rows = ids ? current : pickToRead(current, mech, limit);
  if (!rows.length) { console.log('no conferences waiting. Run with --find first.'); return; }
  const runId = startRun(db, 'conferences-read', { model: cfg.models?.cheap });
  const done = db.prepare(`UPDATE conferences SET status = ?, reason = ?, speakers = ?, read_at = ? WHERE id = ?`);
  const all = [];
  console.log(heading(`Reading ${rows.length} agenda(s)`));
  // ONE FAILED CALL MUST NOT LOSE THE REST (2026-10-30). A connection error
  // fifty events in killed the run after twenty had been marked read, and their
  // speakers, held for the write at the end, were lost. A failure now leaves
  // that event waiting; the write still happens for everything read.
  for (const c of rows) {
   try {
    const now = new Date().toISOString();
    if (forbidden(c.url, hosts)) { done.run('refused', 'forbidden host', 0, now, c.id); continue; }
    let page = await fetchPage(c.url);
    if (!page.ok) {
      done.run('refused', page.skipped ? 'robots.txt disallows it' : `fetch failed (${page.status ?? page.error ?? '?'})`, 0, now, c.id);
      console.log(`  ${dim('refused')} ${c.name}`);
      continue;
    }
    let got = await speakersOn(db, cfg, runId, page);
    // An event page that is not itself the agenda usually links to it.
    if (!got.kept.length) {
      for (const l of agendaLinks(page.html, page.url).slice(0, 2)) {
        if (forbidden(l.url, hosts)) continue;
        const p2 = await fetchPage(l.url);
        if (!p2.ok) continue;
        const g2 = await speakersOn(db, cfg, runId, p2);
        if (g2.kept.length) { page = p2; got = g2; break; }
      }
    }
    // A PAGE BUILT BY JAVASCRIPT reads as empty to a fetch (2026-10-30: 31 events
    // "empty", MODEX and CHAINge among them). The fetch succeeding means robots.txt
    // allowed the path; the browser succeeding means the site serves one; the
    // forbidden-host check above and the browser's own blocklist keep LinkedIn out.
    // Those are CLAUDE.md's three conditions. Said in the reason, so which events
    // needed a browser stays auditable.
    let browsed = false;
    if (!got.kept.length && !page.viaBrowser) {
      const { fetchPageWithBrowser } = await import('./sources/browser.mjs');
      const b = await fetchPageWithBrowser(page.url);
      if (b.ok) {
        const html = b.text ?? '';
        const bp = { ok: true, url: b.finalUrl ?? page.url, html, title: extractTitle(html), text: extractText(html), viaBrowser: true };
        const gb = await speakersOn(db, cfg, runId, bp);
        if (gb.kept.length) { page = bp; got = gb; browsed = true; }
      }
    }
    if (got.country && !inOperatorCountries(got.country, allowed)) {
      done.run('refused', `outside the operator's countries (${got.country})`, 0, now, c.id);
      console.log(`  ${dim('abroad')}  ${c.name} (${got.country})`);
      continue;
    }
    if (!got.kept.length) {
      done.run('empty', 'no speakers with a title and firm found on the page or its agenda link', 0, now, c.id);
      console.log(`  ${dim('empty')}   ${c.name}`);
      continue;
    }
    // The page's schema.org Event block first: it is the organiser's own
    // statement, where the reader's `when` can be taken from session timestamps.
    const parsed = jsonLdEventDate(page.html) ?? eventDateFrom(got.when) ?? eventDateFrom(page.html);
    // A DATE FROM ANOTHER YEAR IS SOME OTHER DATE ON THE PAGE. Added 2026-10-02:
    // a 2026 police technology conference came back dated September 11, 2001,
    // and a 2026 forum August 1, 2021 -- dates the pages mention, not the event.
    // Where the event's own name carries a year, a date more than a year from it
    // is dropped, and the speaker record says the date is not published.
    const named = Number((String(c.name).match(/\b(20\d\d)\b/) ?? [])[1]);
    const when = parsed && named && Math.abs(Number(parsed.starts_on.slice(0, 4)) - named) > 1 ? null : parsed;
    // An earlier edition's agenda: its talks are past and undated, so they are
    // no dated reason to write. Left as 'stale' and read again in a month, by
    // when the new edition's speakers may be out.
    const stale = staleAgendaYear(page, Number(when?.starts_on?.slice(0, 4)) || named || null);
    if (stale) {
      done.run('stale', `the agenda is the ${stale} edition's; the page advertises a later one`, 0, now, c.id);
      console.log(`  ${dim('stale')}   ${c.name} (agenda is ${stale})`);
      continue;
    }
    // A session's calendar link outranks the reader: it is the page's own
    // statement of the day, and the reader may not have been shown the headings.
    const cal = calendarSessions(page.html);
    const dayOf = (s) => (cal.length ? sessionDayFrom(cal, s.session) : null) ?? s.session_date;
    all.push(...got.kept.map((s) => ({ ...s, session_date: dayOf(s), event: c.key, event_name: String(c.name).replace(/(\s*\(schedule\))+$/, ''), url: page.url, when })));
    // A SPEAKER LIST IS NOT AN AGENDA (2026-10-30). One organizer's speaker
    // page carried names and titles but no sessions, its schedule page had a
    // session for every speaker, and a whole sector was nearly written off as
    // "agendas name nobody's topic". Queue the site's own schedule page.
    const sessionless = got.kept.length > 0 && !got.kept.some((s) => s.session);
    // Once only: a schedule page that is itself sessionless often names
    // itself as its schedule page, and queuing it again grew a chain of
    // "(schedule) (schedule)" rows for one URL, each read in turn.
    const found = sessionless && !String(c.key).endsWith('_schedule') ? schedulePageOf(page) : null;
    const sibling = found && found !== page.url && found !== c.url ? found : null;
    if (sibling) {
      db.prepare(`INSERT OR IGNORE INTO conferences (key, name, organizer, when_text, url, found_on, found_via, found_at)
        VALUES (?, ?, ?, ?, ?, ?, 'operator', ?)`).run(`${c.key}_schedule`, `${c.name} (schedule)`, c.organizer, c.when_text,
        sibling, page.url, now);
    }
    done.run('read', [got.dropped ? `${got.dropped} name(s) not found on the page, dropped` : null,
      sessionless ? `speaker list only, no sessions on this page${sibling ? `; queued ${sibling}` : ''}` : null,
      browsed ? 'needed a browser: the page is built by JavaScript' : null]
      .filter(Boolean).join('; ') || null, got.kept.length, now, c.id);
    if (sessionless) {
      console.log(`  ${bold('NO SESSIONS')} on ${page.url}: names and titles only, so no talk says what anyone works on`);
      console.log(dim(sibling ? `    queued the schedule page: ${sibling}` : '    no schedule page linked; find one before judging this event'));
    }
    console.log(`  ${bold('read')}    ${c.name}: ${got.kept.length} speakers${browsed ? ' (browser)' : ''}` +
      `${got.kept.filter((s) => s.session).length ? `, ${got.kept.filter((s) => s.session).length} with a session` : ''}` +
      `${got.dropped ? dim(` (${got.dropped} unverifiable, dropped)`) : ''}${when ? dim(` · ${when.text}`) : ''}`);
   } catch (err) {
    console.log(`  ${dim('failed')}  ${c.name}: ${String(err.message ?? err).slice(0, 80)} (left waiting)`);
   }
  }
  if (args.dry) {
    for (const s of all.slice(0, 40)) console.log(dim(`    ${s.name} · ${truncate(s.title, 40)} · ${s.firm} · ${truncate(s.session, 50)}`));
    // A dry read leaves the events waiting, so the real read can take them.
    db.prepare(`UPDATE conferences SET status = 'pending', read_at = NULL WHERE id IN (${rows.map((r) => r.id).join(',')})
      AND status = 'read'`).run();
    finishRun(db, runId, {});
    console.log(dim('\n  --dry: nothing written to the book'));
    return;
  }
  if (all.length) {
    try {
      await loadSpeakers(db, runId, all, { model: cfg.models?.default, source: 'conference_discovery' });
    } catch (err) {
      // Nothing was written, so nothing these events gave is on file: wait again.
      const keys = [...new Set(all.map((x) => x.event))];
      db.prepare(`UPDATE conferences SET status = 'pending', read_at = NULL WHERE key IN (${keys.map(() => '?').join(',')})`).run(...keys);
      throw err;
    }
  }
  finishRun(db, runId, {});
  if (all.length) console.log(dim('  next: npm run gate && npm run rank'));
}

function show(db) {
  const rows = db.prepare('SELECT name, status, speakers, found_via, reason, url FROM conferences ORDER BY status, id').all();
  if (!rows.length) { console.log('nothing found yet.'); return; }
  for (const r of rows) {
    console.log(`  ${r.status.padEnd(8)} ${truncate(r.name, 50).padEnd(50)} ${String(r.speakers ?? '').padStart(3)} ` +
      dim(`${r.found_via} · ${truncate(r.reason ?? r.url, 60)}`));
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cfg = loadConfig();
  const mech = (cfg.mechanisms ?? []).find((m) => m.id === 'conference_discovery');
  if (!mech) throw new Error('no `conference_discovery` mechanism in config/discovery.yml');
  if (mech.automation !== 'allowed') throw new Error(`conference_discovery automation is "${mech.automation}"`);
  const b = loadBusiness(cfg);
  const db = openDb();
  ensureTable(db);
  if (args.show) return show(db);
  if (args.find) return find(db, cfg, b, args);
  if (args.read) return read(db, cfg, b, args);
  console.log('Try: --find | --read [--limit N] [--dry] | --show');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}
