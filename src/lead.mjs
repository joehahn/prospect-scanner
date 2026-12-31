// The hand-fed front door.
//
// Under the inverted build order (§13.8) the whole loop runs on firms the
// operator types in, before `scan` can find any. This is not a workaround: the
// operator's own research is a first-class source, and pasted LinkedIn text is
// explicitly allowed (CLAUDE.md, as amended) because a person reading a page in
// their own browser is not automation.
//
// Everything pasted is stored with provenance = 'operator_supplied' so it is
// never confused with something the system retrieved.
//
// Usage:
//   npm run lead -- vet        --name "Firm Name" --domain x.com [--kind ...] [--vertical id]
//                              READ THIS FIRM'S OWN SITE AND GATE IT, before any profile
//                              lookup. ~2 cents, no LinkedIn. Run this first.
//   npm run lead -- vet        --candidates [--limit N] [--jobs 4]
//                              The same pass over every firm `news --discover` left
//                              unvetted. Fills in the `kind` that makes them visible
//                              to gate and rank.
//   npm run lead -- add-org    --name "Firm Name" [--domain x.com] [--vertical id]
//                              [--aum 21e9] [--revenue N] [--headcount N] [--hq "City ST"]
//                              [--kind end_client|public_body|investor|advisor|delivery_firm|marketplace|staffing|individual]
//   npm run lead -- add-person --org <org_id> --name "Full Name" --title "Title"
//                              [--url <profile-url>] [--degree 1|2|3] [--email a@b.c]
//   npm run lead -- move       --person <id> --to <org_id> --url <source-url>
//                              [--title "New Title"] [--since YYYY-MM] [--dry]
//                              They changed employers. Signals stay with the old firm.
//   npm run lead -- paste      --person <id>|--org <id> --url <source-url>
//                              [--file path]   (otherwise reads stdin)
//                              [--claim "one-line summary"] [--kind profile|article|filing]
//                              [--provenance operator_supplied|retrieved]  who obtained it;
//                              defaults to operator_supplied, the hand-fed door
//                              [--title "..."] [--degree 1|2|3] [--email a@b.c] [--role "..."]
//                              [--extract]  read the fields off the page with a cheap model
//                              [--check]  run the refusals only and store nothing
//                              [--via assistant]  his assistant copied the page: her
//                              connection degree is not his, so the degree on file stands
//                              [--confirmed confirmed|unclear|contradicted]  does the page back the title up
//                              [--activity dormant|low|active|high] [--followers N]
//                              [--in-seat-since YYYY-MM] [--referral 0..1]
//                              [--location "London, UK"] [--country "United Kingdom"]
//   npm run lead -- sent       --person <id> --channel linkedin_inmail --service read_proposal
//                              [--date YYYY-MM-DD] [--subject "..."] [--file message.txt]
//                              [--as-drafted]  you sent the latest draft unedited: take its
//                              text and its subject verbatim, no file to write
//                              [--to addr@firm.com]  which address it actually went to;
//                              defaults to the address on file, guess included
//                              [--summary "..."] [--warm] [--credit] [--status ...]
//                              [--free]  an InMail to an Open Profile: no credit spent
//                              [--again]  the same message really went twice; without
//                              it an identical message within 7 days is refused
//   npm run lead -- unsend     --outreach <id>
//   npm run lead -- merge      --from <person id> --into <person id>
//                              one person on file twice: every row moves to --into,
//                              blank fields on --into are filled from --from, and
//                              --from is removed
//   npm run lead -- merge-org  --from <org id> --into <org id> | --list
//                              one firm on file twice: every row naming --from moves
//                              to --into, blank fields are filled, --from is removed.
//                              --list shows firms sharing a domain (a tell, not proof)
//                              Undo a `sent` recorded by mistake. Removes the outreach row,
//                              unpairs the draft, and frees the person back onto the
//                              shortlist. `sent` is easy to run while meaning to READ a
//                              draft — use `npm run draft -- --person <id> --show` for that.
//   npm run lead -- accepted   --person <id> [--date YYYY-MM-DD]
//                              they accepted your connection request: recorded on the
//                              latest one sent them, and NOT counted as a reply
//   npm run lead -- paste-ask  --person <id>[,<id>...] [--note "..."] | --drop <id>[,...]
//                              put people at the top of Ready and Profiles to paste,
//                              whatever their rating, until their profile is pasted
//   npm run lead -- paste-hold --person <id>[,<id>...] --until YYYY-MM-DD [--note "..."] | --drop <id>[,...]
//   npm run lead -- write-queue --person <id>[,<id>...] [--note "..."] | --drop <id>[,...]
//                              people to write to, in order, at the top of Ready
//                              keep people off Profiles to paste until a date, when no
//                              profile can be found for them yet; nothing else changes
//   npm run lead -- reply      --outreach <id> --sentiment positive|negative|neutral|bounced
//                              [--date YYYY-MM-DD] [--outcome "..."] [--file reply.txt]
//   npm run lead -- edgar      [--days 4] [--dry]
//                              public companies whose 8-K says they just completed an
//                              acquisition (Item 2.01), in the revenue band: filed as
//                              firms with a dated capital_event, then vetted like any other
//   npm run lead -- awards     [--days 7] [--limit 40] [--dry]
//                              federal research grants and contracts that just started
//                              (NSF, USAspending), in the scope set in config: the
//                              recipient filed with a dated contract_award_won, and the
//                              NSF principal investigator as a person
//   npm run lead -- sam        [--limit 10] [--dry]
//                              award firms with no website: the website and named
//                              contacts from their SAM.gov registration (SAM_API_KEY)
//   npm run lead -- banks      --thesis <id> --state "Texas" [--min 2] [--max 25] [--dry]
//                              Every FDIC-insured bank in an asset band, from the
//                              quarterly regulatory filing. Enumerates by SIZE; the
//                              trigger is found afterwards by vet and enrich.
//   npm run lead -- bank-efficiency [--state "Texas"] [--quarter YYYYMMDD] [--dry]
//                              Banks in the book against national peers their size,
//                              from the latest call report: efficiency_lagging_peers
//                              and crossed_ten_billion_assets. No model calls.
//   npm run lead -- domains    [--org <id>] [--limit N] [--dry]
//                              Resolve a discovered firm's NAME to its own website,
//                              then FETCH that site and check it names the firm before
//                              writing it. A wrong domain describes another company.
//   npm run lead -- addresses --org <id> [--dry] [--pages N] [--no-press]
//                              Read the firm's OWN pages for a published address and
//                              derive the pattern from it, then fill in everyone. If
//                              the site names none, search press releases, where a
//                              media contact has to be a person (one Tavily credit).
//                              Finds nothing at a firm that publishes nothing.
//   npm run lead -- emails     --org <id> [--example "Jane Doe:jdoe@firm.com"]
//                              Derive the firm's address pattern from one known
//                              address and apply it to everyone else named there.
//                              Writes email_guess, never email.
//   npm run lead -- list [--vertical id]

import { sendProblems, quotedAliases, profileFirstNames } from './send-check.mjs';
import { noteOnly, isDeclined } from './note-text.mjs';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, startRun, finishRun, slugify } from './db.mjs';
import { distinctWords, otherOrgInTitle, orgIdFor } from './org-match.mjs';
import { ensureBoardSeats, roleWords } from './boards.mjs';
import { nameParts as personName, pageNames, samePersonOnFile } from './people-match.mjs';
import { nameParts } from './address-name.mjs';
import { loadConfig, capabilityTitles } from './config.mjs';
import { loadTargeting as loadTargetingFn } from './targeting.mjs';
import { loadTargeting } from './targeting.mjs';
import { complete, batchMode, promptBody } from './models.mjs';
import { table, heading, bold, dim, truncate } from './report.mjs';
import { hiringQuote, capabilityTerms } from './hiring.mjs';
import { fieldsNear } from './paste-match.mjs';
import { regionOf } from './region.mjs';
import { notThisPerson, withoutMessaging, headerName, nameKey, sameName, slugFits } from './profile-identity.mjs';
import { localDate } from './dates.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EXTRACT_PROMPT = 'prompts/extract-profile.md';

// `addresses` falls back to the news index when a firm publishes nothing, which
// spends Tavily credits from a command nobody thinks of as a retrieval stage.
// Recorded for the same reason model calls are: an unrecorded cost stream makes
// cost per qualified prospect a smaller number than the truth.
let tavilySpent = 0;

// The fields the ranking turns on. Extracted rather than hand-flagged, because
// role_confirmed and platform_activity are judgments about what a page MEANS —
// exactly the case the design reserves for a classification pass.
// NO `['string', 'null']` UNIONS IN THIS SCHEMA, and they are not coming back.
// Twelve of them accumulated here, and each one doubles the branches a strict
// schema has to enumerate: the request started failing with a flat 400 "Schema
// is too complex", which takes down the WHOLE extraction rather than the field
// that tipped it over. Nothing in this schema needs them. `required` names six
// properties and every other one is already optional, so a value the page does
// not give is simply absent -- which is what null was being used to say, in a
// form that costs 2^n.
const PROFILE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  // EVERY PROPERTY IS REQUIRED, and that is what makes this schema legal rather
  // than a stylistic choice. A strict schema has to enumerate the shapes it will
  // accept, and each OPTIONAL property doubles that count: eighteen properties
  // with six required left twelve optional and 2^12 = 4,096 shapes, which the
  // API refused outright with a flat 400 "Schema is too complex". The refusal
  // takes down the whole extraction, so a paste stored its text and silently set
  // no fields at all -- for long enough that nobody noticed which paste was the
  // last one to work.
  //
  // Absence is expressed in the VALUE now, not in the key: '' for a string, 0
  // for a number, [] for a list. `blank()` below turns those back into null on
  // the way in, so nothing downstream sees an empty string where it expects a
  // missing fact.
  required: ['location', 'country', 'title', 'role_confirmed', 'role_note', 'in_seat_since',
             'hiring_for_capability', 'degree', 'email', 'platform_activity', 'followers',
             'decision_role', 'capability_authority', 'builds_in_house', 'buyer_remit',
             'referral_value', 'other_people', 'facts', 'current_employer',
             'employer_is_firm_on_file', 'other_roles'],
  properties: {
    location: { type: 'string',
      description: 'Where the profile says this person is, verbatim.' },
    country: { type: 'string',
      description: 'Country only, as a plain name.' },
    title: { type: 'string' },
    role_confirmed: { type: 'string', enum: ['confirmed', 'unclear', 'contradicted'] },
    role_note: { type: 'string',
      description: 'One line on why role_confirmed came out as it did.' },
    in_seat_since: { type: 'string', description: 'YYYY-MM from the experience section.' },
    hiring_for_capability: { type: 'string', description:
      'Verbatim quote if THIS PERSON is recruiting for the capability being sold. See the prompt.' },
    degree: { type: 'integer', description: 'LinkedIn connection degree, 1 2 or 3.' },
    email: { type: 'string' },
    platform_activity: { type: 'string', enum: ['high', 'active', 'low', 'dormant'] },
    followers: { type: 'integer' },
    decision_role: { type: 'string',
      description: 'One line: what this person can and cannot decide.' },
    // The same judgment as decision_role, in a form the ranker can read. The
    // prose version has been written correctly for months — "likely cannot make
    // technology or AI investments" — and scored nothing, because nothing parses
    // a sentence. A COO whose career is self-storage operations and a COO who
    // runs technology are the same title and not the same prospect.
    capability_authority: { type: 'string',
      enum: ['owns', 'influences', 'none', 'unclear'],
      description: 'owns | influences | none | unclear. See the prompt.' },
    // A DIFFERENT QUESTION FROM capability_authority, and asking them together
    // was how a COO who publishes daily on building AI agents read as a firm
    // with "nobody in-house to build it". Budget and hands are not the same
    // fact: the first names a buyer, the second names a disqualifier.
    builds_in_house: { type: 'string',
      description: 'Verbatim evidence that THIS PERSON personally builds or runs it. See the prompt.' },
    // WHOSE TECHNOLOGY — THE ONE THEY SELL, OR THE ONE THEY RUN. A third
    // question distinct from the two above, and the profile that forced it was
    // a CTO whose own paste said, in the operator's words, "sets external
    // product strategy, not internal technology operations" and "none of it
    // concerns [the firm] adopting AI for its own internal operations".
    // That reached the drafter, which refused, and never reached rank, which
    // had him top of the writable list. capability_authority could not carry
    // it: he genuinely owns a large technology budget, so "owns" is the true
    // answer and it is the wrong fact. Budget, hands, and WHICH TECHNOLOGY are
    // three separate things and this is the third.
    // The vocabulary only. The guidance for choosing between these lives in
    // prompts/extract-profile.md, where every other judgment's does -- and it
    // has to: written out here in full, this field alone took the request over
    // Anthropic's schema-complexity limit and the whole extraction failed 400.
    // NO `enum` HERE, unlike its two siblings, and it is not an oversight. This
    // schema was already at Anthropic's complexity ceiling: adding one more
    // enumerated property returned 400 "Schema is too complex" and killed every
    // extraction, not just this field. The vocabulary is in the description and
    // in prompts/extract-profile.md, and anything outside it is discarded on
    // the way in — checked in code a few lines below, where an unexpected value
    // becomes null rather than reaching the database.
    buyer_remit: { type: 'string',
      description: 'internal | external | both | unclear. See the prompt.' },
    referral_value: { type: 'number' },
    other_people: {
      type: 'array',
      description: 'Colleagues at the SAME firm, from the profile body only, never the sidebars. See the prompt.',
      items: { type: 'object', additionalProperties: false,
        required: ['name'],
        properties: { name: { type: 'string' }, title: { type: 'string' },
                      degree: { type: 'integer' } } },
    },
    facts: {
      type: 'array',
      items: { type: 'object', additionalProperties: false,
        required: ['claim', 'quote'],
        properties: { claim: { type: 'string' }, quote: { type: 'string' } } },
    },
    // WHO EMPLOYS THEM NOW, AND IS IT THE FIRM ON FILE. Asked outright because
    // role_confirmed alone came back `confirmed` for a man two jobs on from the
    // firm on file: the title on file had already been rewritten to his new
    // employer, and the page agreed with the title. Plain strings and a boolean,
    // not enums -- see the note on buyer_remit about the complexity ceiling.
    current_employer: { type: 'string', description: 'The employer the experience section shows now. See the prompt.' },
    employer_is_firm_on_file: { type: 'boolean',
      description: 'True when current_employer is the firm on file, a parent, subsidiary or brand of it. See the prompt.' },
    other_roles: {
      type: 'array',
      description: 'Board, advisory, investor and founder roles besides the job. See the prompt.',
      items: { type: 'object', additionalProperties: false,
        required: ['company', 'role', 'current'],
        properties: { company: { type: 'string' }, role: { type: 'string' },
                      current: { type: 'boolean' } } },
    },
  },
};

function parseArgs(argv) {
  const cmd = argv[0];
  const args = {};
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    let prev = null;
    for (let j = i - 1; j >= 0; j--) {
      if (String(argv[j]).startsWith('--')) { prev = String(argv[j]).slice(2); break; }
    }
    if (!a.startsWith('--')) throw new Error(`unexpected argument "${a}"` +
      (prev ? `\n\n  This usually means an unquoted value. "${prev}" took only the first word ` +
        'of what followed. Wrap multi-word values in SINGLE quotes:\n' +
        `    --${prev} 'the whole phrase, dashes and $ and all'\n\n` +
        '  Single quotes, not double: the shell expands $2 inside double quotes and ' +
        'a price like $1,999 silently becomes ",999".' : ''));
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) args[key] = true;
    else { args[key] = next; i++; }
  }
  return { cmd, args };
}

const num = (v) => (v === undefined ? null : Number(String(v).replace(/[_,]/g, '')));
const today = () => localDate();

function requireArg(args, key, cmd) {
  if (!args[key] || args[key] === true) throw new Error(`${cmd} needs --${key}`);
  return String(args[key]);
}

function addOrg(db, cfg, targeting, args) {
  const name = requireArg(args, 'name', 'add-org');
  const id = args.id && args.id !== true ? String(args.id) : slugify(name);

  if (args.vertical && args.vertical !== true) {
    const known = targeting.verticals.map((v) => v.id);
    if (!known.includes(String(args.vertical))) {
      throw new Error(`unknown --vertical "${args.vertical}". Declared: ${known.join(', ')}`);
    }
  }

  const KINDS = ['end_client', 'public_body', 'investor', 'advisor', 'delivery_firm', 'marketplace', 'staffing', 'individual'];
  const kind = args.kind && args.kind !== true ? String(args.kind) : null;
  if (kind && !KINDS.includes(kind)) {
    throw new Error(`--kind must be one of: ${KINDS.join(', ')}`);
  }

  const existing = db.prepare('SELECT * FROM orgs WHERE id = ?').get(id);
  db.prepare(`
    INSERT INTO orgs (id, name, domain, industry, revenue_est, headcount_est, hq, aum_usd,
                      first_seen, source, kind, seeded)
    VALUES (@id, @name, @domain, @industry, @revenue, @headcount, @hq, @aum, @today, @source, @kind, 0)
    ON CONFLICT(id) DO UPDATE SET
      name          = excluded.name,
      domain        = COALESCE(excluded.domain, orgs.domain),
      industry      = COALESCE(excluded.industry, orgs.industry),
      revenue_est   = COALESCE(excluded.revenue_est, orgs.revenue_est),
      headcount_est = COALESCE(excluded.headcount_est, orgs.headcount_est),
      hq            = COALESCE(excluded.hq, orgs.hq),
      kind          = COALESCE(excluded.kind, orgs.kind),
      aum_usd       = COALESCE(excluded.aum_usd, orgs.aum_usd)`)
    .run({
      id, name,
      domain: args.domain && args.domain !== true ? String(args.domain) : null,
      industry: args.industry && args.industry !== true ? String(args.industry) : null,
      revenue: num(args.revenue), headcount: num(args.headcount), aum: num(args.aum),
      hq: args.hq && args.hq !== true ? String(args.hq) : null, kind,
      today: today(),
      // AN EXPLICIT SOURCE WINS. This hardcoded "operator" for every caller,
      // so 48 banks enumerated from a federal register were filed as though the
      // operator had typed them in — and provenance is the one thing this book
      // is strict about everywhere else. A caller that knows where a firm came
      // from says so; a human adding one by hand still gets the old label.
      source: args.source && args.source !== true ? String(args.source)
        : args.vertical && args.vertical !== true
          ? `operator (${args.vertical})` : 'operator',
    });

  // The thesis assignment is stored as a signal-free tag rather than a column,
  // so an org can sit in more than one thesis without a schema change.
  if (args.vertical && args.vertical !== true) {
    db.prepare(`INSERT OR IGNORE INTO org_verticals (org_id, vertical_id, assigned_at)
                VALUES (?, ?, ?)`).run(id, String(args.vertical), today());
  }

  console.log(`${existing ? 'updated' : 'added'} org ${bold(name)} (${id})`);
  return id;
}

// A PERSON'S EMPLOYER CHANGES AND NOTHING COULD RECORD IT, found 2026-09-23. A
// head of manufacturing and supply chain had moved firms in June; the book still
// had him at the employer he left, four months on, because `paste` writes a
// profile onto whatever org the person already sits at and has no way to say
// "he is somewhere else now". The conference channel makes this routine rather
// than rare -- an agenda names the seat a person held on the day it was
// published, and people move.
//
// THE SIGNALS STAY WITH THE OLD FIRM, deliberately. A signal is a fact about an
// organisation: the acquisition the previous employer made still happened, and
// it is still not this person's to answer for. Only the person moves.
//
// The target org must already exist, and that is not friction for its own sake.
// An org created here would carry no `kind`, and a firm with no kind is
// invisible to gate and rank -- the person would move somewhere they cannot be
// scored, which is worse than the wrong firm because it looks like nothing.
// `vet` is what sets that, so `vet` is what the error points at.
function move(db, args) {
  const personId = requireArg(args, 'person', 'move');
  const toOrg = requireArg(args, 'to', 'move');
  const url = requireArg(args, 'url', 'move');   // every factual claim carries a source

  const person = db.prepare('SELECT * FROM people WHERE id = ?').get(personId);
  if (!person) throw new Error(`no person "${personId}". Check the id with: npm run lead -- list`);
  const dest = db.prepare('SELECT * FROM orgs WHERE id = ?').get(toOrg);
  if (!dest) {
    throw new Error(`no org "${toOrg}". Create and gate it first:\n`
      + `  npm run lead -- vet --name "Firm Name" --domain firm.com\n`
      + 'A firm with no `kind` is invisible to gate and rank, so add-org alone is not enough.');
  }
  if (person.org_id === toOrg) {
    console.log(`${bold(person.name)} is already at ${toOrg}; nothing to do`);
    return;
  }
  const from = db.prepare('SELECT name FROM orgs WHERE id = ?').get(person.org_id);
  const fromName = from?.name ?? person.org_id;
  const since = args.since && args.since !== true ? String(args.since) : null;
  const title = args.title && args.title !== true ? String(args.title) : null;
  const today = localDate();

  if (args.dry) {
    console.log(`would move ${bold(person.name)}: ${fromName} -> ${dest.name}`
      + (title ? ` as "${title}"` : '') + (since ? ` since ${since}` : ''));
    return;
  }

  db.transaction(() => {
    db.prepare('UPDATE people SET moved_to = NULL WHERE id = ?').run(personId);
    db.prepare('UPDATE people SET org_id = ?, title = COALESCE(?, title) WHERE id = ?')
      .run(toOrg, title, personId);

    // The move is a claim about the world, so it carries a source like any other.
    db.prepare(`INSERT OR IGNORE INTO evidence
      (org_id, person_id, kind, claim, source_url, retrieved_at, provenance, body)
      VALUES (?, ?, 'employer_change', ?, ?, ?, 'operator_supplied', ?)`)
      .run(toOrg, personId,
        `${person.name} moved from ${fromName} to ${dest.name}`.slice(0, 300),
        url, new Date().toISOString(),
        `EMPLOYER CHANGE recorded ${today}.\n\n`
        + `${person.name}\n  was: ${fromName} (${person.org_id})`
        + `${person.title ? ` — ${person.title}` : ''}\n`
        + `  now: ${dest.name} (${toOrg})${title ? ` — ${title}` : ''}\n`
        + `${since ? `  since: ${since}\n` : ''}`
        + `\nSignals stay with the former employer: a signal is a fact about a firm,\n`
        + `and events at ${fromName} are not this person's to answer for.\n`);

    // Stale score rows are keyed to the old firm and would survive a re-rank as
    // a second, wrong card. Drop them and let rank rebuild from the new org.
    db.prepare('DELETE FROM person_scores WHERE person_id = ?').run(personId);
  })();

  // A SILENT DEMOTION IS THE WORST OUTCOME HERE, and the first real move caused
  // one. `vet` creates and gates a firm but assigns it no thesis, so the person
  // arrived at a firm with no vertical, fell into the unassigned bucket, and
  // dropped fifteen points for a reason nothing on the screen explained. Say it.
  const destVerticals = db.prepare('SELECT COUNT(*) c FROM org_verticals WHERE org_id = ?')
    .get(toOrg).c;
  if (!destVerticals) {
    const srcVerticals = db.prepare(
      'SELECT group_concat(vertical_id) v FROM org_verticals WHERE org_id = ?')
      .get(person.org_id).v;
    console.log(bold(`\n  ${dest.name} is in no thesis, so ${person.name} will score `)
      + bold('as unassigned.')
      + (srcVerticals ? dim(`\n  ${fromName} was in: ${srcVerticals}`) : '')
      + dim('\n  If the new firm belongs to the same one, say so before ranking:')
      + `\n    npm run lead -- add-org --id ${toOrg} --name ${JSON.stringify(dest.name)}`
      + ` --vertical ${srcVerticals ? srcVerticals.split(',')[0] : '<thesis_id>'}\n`);
  }

  console.log(`moved ${bold(person.name)}: ${fromName} ${dim('->')} ${bold(dest.name)}`
    + (title ? `\n  title: ${title}` : '')
    + (since ? `\n  since: ${since}` : '')
    + dim(`\n  ${db.prepare('SELECT COUNT(*) c FROM signals WHERE org_id = ? AND retracted_at IS NULL')
        .get(person.org_id).c} signal(s) stay with ${fromName}`)
    // THE CARD WAITS ON A JUDGMENT AT THE NEW FIRM (2026-11-21): the judgments
    // on file are about the old firm, so the cards drop the person until the
    // judge has read them again; after a move a card vanished from the board.
    + bold(`\n  the card is hidden until they are judged at the new firm: npm run judge -- --person ${person.id}`)
    + dim('\n  then `npm run rank` and `npm run dash`'));
}

// LOCATIONS FROM PASTED PROFILES (2026-11-24, the operator: "should we not use
// profiles to determine location?"). A paste sets the location when it is
// stored; pastes from before that parser read it carry it in their text all the
// same. This reads each person's latest pasted profile and, failing that, a
// "Location as stated on the profile" fact, and writes what it finds. The
// profile wins over a location a search source gave. --dry shows, writes nothing.
function locations(db, cfgRegion, args) {
  const people = db.prepare(`SELECT p.id, p.name, p.location, p.country,
      (SELECT body FROM evidence e WHERE e.person_id = p.id AND e.kind = 'operator_profile' ORDER BY e.id DESC LIMIT 1) AS body,
      (SELECT claim FROM evidence e WHERE e.person_id = p.id AND e.kind = 'profile_fact'
         AND e.claim LIKE 'Location as stated on the profile%' ORDER BY e.id DESC LIMIT 1) AS fact
    FROM people p WHERE EXISTS (SELECT 1 FROM evidence e WHERE e.person_id = p.id
      AND (e.kind = 'operator_profile' OR (e.kind = 'profile_fact' AND e.claim LIKE 'Location as stated on the profile%')))`).all();
  const set = db.prepare('UPDATE people SET location = ?, country = COALESCE(?, country) WHERE id = ?');
  let changed = 0, same = 0, none = 0;
  for (const p of people) {
    let loc = null, country = null;
    if (p.body) ({ location: loc = null, country = null } = fieldsNear(p.body, p.name));
    if (!loc && p.fact) loc = p.fact.match(/—\s*"([^"]+)"/)?.[1] ?? null;
    // Older pastes were stored as a summary: "Location: Austin, Texas, United
    // States", or a line opening "Houston, Texas · University of Houston · ...".
    if (!loc && p.body) loc = p.body.match(/^\s*Location:\s*([^·\n]+?)\s*(?:·|$)/m)?.[1] ?? null;
    if (!loc && p.body) {
      loc = p.body.split('\n').slice(0, 15).map((l) => l.split(' · ')[0].trim())
        .find((l) => l.length <= 45 && !/degree|followers|connections|:|\|/i.test(l)
          && ['home_metro', 'home_region', 'home_country', 'canada', 'europe', 'middle_east'].includes(regionOf({ location: l }, cfgRegion))
          && !/\b(University|College|School|Institute|Inc|LLC|Capital|Partners|Group)\b/.test(l)) ?? null;
    }
    // A summary line can run on ("..., United States. Florida State University.");
    // a name, a venue or an address is not a place a person lives.
    if (loc && (/[()\d]|He\/Him|She\/Her/.test(loc) || /\b(Partner|Group|Marriott|Hotel|House|Center|Centre)\b/.test(loc))) loc = null;
    loc = loc ? loc.split(/\.\s/)[0].replace(/\.$/, '').trim() : null;
    if (!loc) { none++; continue; }
    if (loc === p.location) { same++; continue; }
    if (!args.dry) set.run(loc, country, p.id);
    changed++;
    if (args.verbose) console.log(`  ${p.name}: ${p.location ?? '(none)'} -> ${loc}`);
  }
  console.log(`${people.length} people with a pasted profile: ${changed} location${changed === 1 ? '' : 's'} ${args.dry ? 'would be ' : ''}written, ${same} already right, ${none} with no location on the page`);
}

function addPerson(db, args) {
  const orgId = requireArg(args, 'org', 'add-person');
  const name = requireArg(args, 'name', 'add-person');
  if (!db.prepare('SELECT 1 FROM orgs WHERE id = ?').get(orgId)) {
    throw new Error(`no org "${orgId}". Run add-org first, or check the id with: npm run lead -- list`);
  }
  const id = args.id && args.id !== true ? String(args.id) : slugify(name);
  const str = (k) => (args[k] && args[k] !== true ? String(args[k]) : null);

  db.prepare(`
    INSERT INTO people (id, org_id, name, title, decision_role, profile_url, notes, degree, email)
    VALUES (@id, @org, @name, @title, @role, @url, @notes, @degree, @email)
    ON CONFLICT(id) DO UPDATE SET
      org_id        = excluded.org_id,
      title         = COALESCE(excluded.title, people.title),
      decision_role = COALESCE(excluded.decision_role, people.decision_role),
      profile_url   = COALESCE(excluded.profile_url, people.profile_url),
      notes         = COALESCE(excluded.notes, people.notes),
      degree        = COALESCE(excluded.degree, people.degree),
      email         = COALESCE(excluded.email, people.email)`)
    .run({ id, org: orgId, name, title: str('title'), role: str('role'),
           url: str('url'), notes: str('note'), degree: num(args.degree), email: str('email') });

  console.log(`added person ${bold(name)} (${id}) at ${orgId}`);
  return id;
}

// Stored in source_url when the operator is the source. Not a URL, and treated
// as one nowhere: the dashboard prints it as a sentence.
const FIRST_HAND = 'operator:first-hand';

/**
 * Undo a mis-recorded send.
 *
 * `sent` writes an outreach row, burns a credit in the record and takes the
 * person off the shortlist, with no confirmation — and it is easy to reach for
 * while meaning only to look at a draft. That happened, and unwinding it meant
 * editing the database by hand, which is not a thing this tool should require.
 */
/**
 * ONE PERSON, TWO RECORDS. Added 2026-10-02: a firm's team page and a profile's
 * sidebar named the same founder two ways, and a managing partner was on file
 * twice with a send under one record and the judgments under the other. Both
 * read as two people, so one could be written to while the other was on hold.
 * Every table that holds a person_id is moved over; a row that would collide
 * with one --into already has is dropped, except a send or a verdict, which
 * stops the merge instead.
 */
function merge(db, args) {
  const from = String(requireArg(args, 'from', 'merge'));
  const into = String(requireArg(args, 'into', 'merge'));
  if (from === into) throw new Error('--from and --into are the same person');
  const a = db.prepare('SELECT * FROM people WHERE id = ?').get(from);
  const b = db.prepare('SELECT * FROM people WHERE id = ?').get(into);
  if (!a) throw new Error(`no person "${from}"`);
  if (!b) throw new Error(`no person "${into}"`);
  const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all().map((t) => t.name)
    .filter((t) => db.prepare(`PRAGMA table_info(${t})`).all().some((c) => c.name === 'person_id'));
  db.transaction(() => {
    const moved = [];
    for (const t of tables) {
      const n = db.prepare(`UPDATE OR IGNORE ${t} SET person_id = ? WHERE person_id = ?`).run(into, from).changes;
      const left = db.prepare(`SELECT COUNT(*) n FROM ${t} WHERE person_id = ?`).get(from).n;
      if (left && ['outreach', 'verdicts'].includes(t)) {
        throw new Error(`${left} ${t} row(s) for ${from} would collide with ${into}'s; nothing merged.`);
      }
      if (left) db.prepare(`DELETE FROM ${t} WHERE person_id = ?`).run(from);
      if (n) moved.push(`${t} ${n}`);
    }
    // A judgment batch is "<person id>@<time>" and the latest is MAX(batch), so a
    // moved batch keeping the old id sorts by name, not time: "miguel_…@" beat
    // "jose_miguel_…@" and an older rating read as the current one.
    db.prepare(`UPDATE judgments SET batch = ? || substr(batch, ?) WHERE person_id = ? AND batch LIKE ? ESCAPE '\\'`)
      .run(into, from.length + 1, into, `${from.replace(/[\\%_]/g, '\\$&')}@%`);
    // Blank fields on the kept record take the other's value; nothing is overwritten.
    const cols = db.prepare('PRAGMA table_info(people)').all().map((c) => c.name)
      .filter((c) => !['id', 'org_id', 'name'].includes(c) && b[c] == null && a[c] != null)
      // NOT THE SIDEBAR MARK (2026-11-23). "Surfaced from …'s profile page" says
      // the record is an unconfirmed sidebar pick and hides it; carried onto a
      // researched record by a merge, it hid a rated 3 from the paste list.
      .filter((c) => !(c === 'notes' && /^Surfaced from .*profile page/.test(String(a[c]))));
    for (const c of cols) db.prepare(`UPDATE people SET ${c} = ? WHERE id = ?`).run(a[c], into);
    db.prepare('DELETE FROM people WHERE id = ?').run(from);
    console.log(`merged ${bold(a.name)} (${from}) into ${bold(b.name)} (${into})`
      + (moved.length ? dim(` · moved ${moved.join(', ')}`) : '')
      + (cols.length ? dim(` · filled ${cols.join(', ')}`) : ''));
  })();
  console.log(dim('  run `npm run rank` so the board sees one person'));
}

/**
 * ONE FIRM, TWO RECORDS. Added 2026-10-16: a state agency was on file twice,
 * once from a news run and once from a conference agenda, with the state CIO
 * under one and his new deputy under the other. The fourteen days between
 * notes to one firm is counted per record, so it could not see across them.
 * Every column that holds an org id is moved over; a row that would collide
 * with one --into already has is dropped. A shared domain is the usual tell,
 * but not proof: a whole state government can sit on one domain, and a parent
 * and its listed subsidiary can share one too. `--list` shows the pairs; which
 * are one firm is the operator's call.
 */
const FIRM_FILLER = new Set(['the', 'of', 'and', 'inc', 'llc', 'ltd', 'lp', 'l', 'p', 'co', 'corp', 'corporation',
  'company', 'companies', 'group', 'holdings', 'partners', 'capital', 'management', 'state', 'department',
  'agency', 'office', 'services', 'international', 'na', 'national', 'association', 'plc', 'gmbh', 'sa', 'ag', 'limited']);
/** A firm's name with corporate and agency filler dropped, words sorted: equal keys are likely one firm. */
export function firmNameKey(name) {
  return String(name ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/).filter((w) => w && !FIRM_FILLER.has(w)).sort().join(' ');
}

function mergeOrg(db, args) {
  if (args.list) {
    const rows = db.prepare(`SELECT domain, GROUP_CONCAT(id || ' (' || name || ')', '  |  ') ids
        FROM orgs WHERE domain IS NOT NULL AND TRIM(domain) <> ''
       GROUP BY LOWER(domain) HAVING COUNT(*) > 1 ORDER BY domain`).all();
    for (const r of rows) console.log(`${bold(r.domain)}  ${r.ids}`);
    if (!rows.length) console.log('no two firms share a domain');
    // THE SAME NAME, SHORT AND LONG (2026-10-31). an acronym and the same firm's full name ("XYZ" and "XYZ Capital
    // Partners"), a state agency named two ways by two sources: fifteen such
    // records hid second notes from the one-note-per-firm check. Names that are
    // equal once corporate and agency filler is dropped are listed too.
    const names = new Map();
    for (const o of db.prepare('SELECT id, name FROM orgs').all()) {
      const k = firmNameKey(o.name);
      if (k) (names.get(k) ?? names.set(k, []).get(k)).push(`${o.id} (${o.name})`);
    }
    const same = [...names.entries()].filter(([, v]) => v.length > 1);
    for (const [k, v] of same) console.log(`${bold(k)}  ${v.join('  |  ')}`);
    console.log(dim(`\n${rows.length} domain(s) shared, ${same.length} name(s) alike. Merge the ones that are one firm:` +
      ' npm run lead -- merge-org --from <id> --into <id>'));
    return;
  }
  const from = String(requireArg(args, 'from', 'merge-org'));
  const into = String(requireArg(args, 'into', 'merge-org'));
  if (from === into) throw new Error('--from and --into are the same firm');
  const a = db.prepare('SELECT * FROM orgs WHERE id = ?').get(from);
  const b = db.prepare('SELECT * FROM orgs WHERE id = ?').get(into);
  if (!a) throw new Error(`no org "${from}"`);
  if (!b) throw new Error(`no org "${into}"`);
  const cols = [];
  for (const { name: t } of db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name <> 'orgs'`).all()) {
    for (const { name: c } of db.prepare(`PRAGMA table_info(${t})`).all()) {
      if (['org_id', 'company_id', 'investor_id'].includes(c)) cols.push([t, c]);
    }
  }
  db.transaction(() => {
    const moved = [];
    for (const [t, c] of cols) {
      const n = db.prepare(`UPDATE OR IGNORE ${t} SET ${c} = ? WHERE ${c} = ?`).run(into, from).changes;
      const left = db.prepare(`DELETE FROM ${t} WHERE ${c} = ?`).run(from).changes;
      if (n || left) moved.push(`${t} ${n}${left ? ` (${left} duplicate dropped)` : ''}`);
    }
    // Blank fields on the kept record take the other's value; nothing is overwritten.
    const fill = db.prepare('PRAGMA table_info(orgs)').all().map((c) => c.name)
      .filter((c) => !['id', 'name'].includes(c) && b[c] == null && a[c] != null);
    for (const c of fill) db.prepare(`UPDATE orgs SET ${c} = ? WHERE id = ?`).run(a[c], into);
    db.prepare('DELETE FROM orgs WHERE id = ?').run(from);
    console.log(`merged ${bold(a.name)} (${from}) into ${bold(b.name)} (${into})`
      + (moved.length ? dim(` · moved ${moved.join(', ')}`) : '')
      + (fill.length ? dim(` · filled ${fill.join(', ')}`) : ''));
  })();
  console.log(dim('  run `npm run rank` so the board sees one firm'));
}

function unsend(db, args) {
  const id = Number(requireArg(args, 'outreach', 'unsend'));
  const row = db.prepare(`SELECT o.*, p.name AS person FROM outreach o
      LEFT JOIN people p ON p.id = o.person_id WHERE o.id = ?`).get(id);
  if (!row) throw new Error(`no outreach #${id}`);
  if (row.seeded) {
    throw new Error(`outreach #${id} came from the operator's own history, not from ` +
      '`sent`. Refusing to delete it — that is the record this system was seeded with.');
  }
  const paired = db.prepare('SELECT id, version FROM drafts WHERE outreach_id = ?').all(id);
  db.prepare('UPDATE drafts SET sent_text = NULL, outreach_id = NULL, sent_recorded_at = NULL WHERE outreach_id = ?').run(id);
  db.prepare('DELETE FROM responses WHERE outreach_id = ?').run(id);
  db.prepare('DELETE FROM outreach WHERE id = ?').run(id);
  console.log(`removed outreach #${id}: ${bold(row.person ?? row.org_id)} · ` +
    `${row.channel} · ${row.sent_at}`);
  for (const d of paired) {
    console.log(dim(`  unpaired draft #${d.id} v${d.version} — it is a draft again, not a send`));
  }
  console.log(dim('  run `npm run rank` to put them back on the shortlist'));
}

async function paste(db, cfg, args) {
  const personId = args.person && args.person !== true ? String(args.person) : null;
  // A URL is required for anything RETRIEVED, because a retrieved claim with no
  // source is exactly the defect the design exists to stop. It cannot be required
  // for what the operator knows first-hand: he worked there, and there is no
  // page to cite. Demanding one invites a fabricated citation, which is worse
  // than none — so `operator_supplied` may stand on its own provenance, and the
  // dossier renders "no source on file" where the link would be.
  const provenance = args.provenance && args.provenance !== true
    ? String(args.provenance) : 'operator_supplied';
  // evidence.source_url is NOT NULL, and the right answer to that is not a
  // fabricated link. FIRST_HAND is a marker, not a URL: it never renders as one,
  // it greps, and it says plainly that the source is the operator himself.
  let url = args.url && args.url !== true ? String(args.url)
    : provenance === 'operator_supplied' ? FIRST_HAND
    : requireArg(args, 'url', 'paste');
  if (url === FIRST_HAND) {
    console.log(dim('no --url: recorded as something you know first-hand rather than something ' +
      'retrieved. The dossier will say so where a link would be.'));
  }
  if (!personId && !(args.org && args.org !== true)) {
    throw new Error('paste needs --person <id> or --org <id>');
  }

  const person = personId
    ? db.prepare('SELECT * FROM people WHERE id = ?').get(personId)
    : null;
  if (personId && !person) throw new Error(`no person "${personId}"`);
  const orgId = person?.org_id ?? String(args.org);
  if (!db.prepare('SELECT 1 FROM orgs WHERE id = ?').get(orgId)) {
    throw new Error(`no org "${orgId}"`);
  }

  // Refuse before the operator spends a lookup on a firm already disqualified.
  // Twelve of thirteen profiles pasted on 2026-08-31 were at firms the gates
  // kill from public web evidence alone — evidence that costs a cent to gather.
  const kills = db.prepare(
    `SELECT gate_id, reason FROM gate_results WHERE org_id = ? AND outcome LIKE 'kill%'`)
    .all(orgId);
  if (kills.length && !args.force) {
    console.error(`${bold('NOT WORTH A LOOKUP')} — ` +
      `${db.prepare('SELECT name FROM orgs WHERE id = ?').get(orgId).name} is already killed:`);
    for (const k of kills) console.error(`  · ${k.gate_id}: ${truncate(k.reason ?? '', 200)}`);
    console.error(dim('\nNothing stored. Re-run with --force if you want it on file anyway.'));
    process.exit(2);
  }

  let body = args.file && args.file !== true
    ? readFileSync(String(args.file), 'utf8')
    : readFileSync(0, 'utf8');
  if (!body.trim()) throw new Error('nothing to paste: stdin was empty and no --file given');
  // Never the messaging overlay: his conversations, not the subject (profile-identity.mjs).
  // LINE BREAKS AS \r (2026-12-14). From 12-11 every paste arrived with bare
  // carriage returns between lines, so each profile read as one long line and
  // anything that reads line by line (the comment check's post dates) saw
  // nothing. Normalised here, where every paste enters, CLI or inbox.
  body = body.replace(/\r\n?/g, '\n');
  body = withoutMessaging(body);

  // A PROFILE PASTED ONTO THE WRONG CARD becomes that person's record: on
  // 2026-10-16 one director's page went onto a colleague's card at the same
  // firm, and three days later a note was drafted to the colleague from the
  // director's career. A person's own profile page names them, so a page that
  // never mentions the card's surname is someone else; and a profile address
  // already on another record is that record. Refused, not warned: the paste
  // box shows the refusal with the text still in it. --force when it really is
  // them under another name.
  if (person && (args.kind && args.kind !== true ? String(args.kind) : 'profile') === 'profile' && !args.force) {
    // THE SEARCH'S FIRST RESULT IS NOT ALWAYS THEM (2026-10-29): 10-20% of the
    // time, most often a same-named person at another firm, and the paste box
    // now ingests without a look. The page's own header must be this person,
    // and their own part of the page must name this firm (profile-identity.mjs).
    // On 651 stored pastes this refused 4 that were someone else's page, 1
    // whose card was stale, and 1 that named the parent company instead.
    const firmName = db.prepare('SELECT name FROM orgs WHERE id = ?').get(person.org_id)?.name;
    const stranger = notThisPerson(body, person.name, firmName);
    if (stranger) throw new Error(`${stranger}\nNothing stored. Paste the right page, or run again with --force if it is them.`);
    const parts = personName(person.name);
    // OUTSIDE THE NETWORK a page prints the surname as an initial ("Beth M S."),
    // so it can never name it; the header check above has already matched that
    // initial and the first name, and the firm (2026-11-14).
    const head = nameKey(headerName(body));
    const initialOnly = head && head.last.length === 1 && sameName(head, person.name);
    if (parts && !initialOnly && !pageNames(body, person.name)) {
      throw new Error(`This page never mentions "${parts.last}", so it is probably not ${person.name}'s profile. ` +
        'Nothing stored. Paste it on the right card, or run again with --force if it is them under another name.');
    }
    if (/linkedin\.com\/in\//i.test(url)) {
      const slug = (u) => String(u ?? '').toLowerCase().match(/linkedin\.com\/in\/([^/?#]+)/)?.[1];
      const owner = db.prepare(`SELECT id, name, profile_url FROM people WHERE id <> ? AND profile_url LIKE ?`)
        .all(person.id, '%linkedin.com/in/%').find((r) => slug(r.profile_url) === slug(url));
      if (owner) {
        throw new Error(`That profile is already on file as ${owner.name} (${owner.id}). Nothing stored. ` +
          `If ${person.name} and ${owner.name} are one person, merge them: npm run lead -- merge --from ${person.id} --into ${owner.id}`);
      }
    }
  }

  // AN ADDRESS THAT CANNOT BE THEIRS is dropped, the paste kept: a profile
  // URL left in the form from the last person went onto the next card.
  // UNLESS IT HEADS THE PASTE ITSELF (2026-12-31): the hotkey copies the address
  // bar and the page together, so an address on the paste's first line is that
  // page's own, however cryptic the handle (letters and digits only). Four profiles lost their
  // address to this check.
  const headsPaste = String(body ?? '').trimStart().split(/\s/)[0].replace(/\/$/, '').toLowerCase()
    === String(url ?? '').replace(/\/$/, '').toLowerCase();
  if (person && /linkedin\.com\/in\//i.test(url) && !headsPaste && !slugFits(url, person.name)) {
    console.log(dim(`${url} has nothing of ${person.name}'s name in it, so it is not stored as their profile ` +
      'address; the page itself is. If it really is theirs, paste again with --force.'));
    if (!args.force) url = FIRST_HAND;
  }

  // --check: the refusals above and nothing else, in under a second. The paste
  // form runs this while the operator waits and the rest in the background.
  if (args.check) { console.log('ok'); return; }

  const kind = args.kind && args.kind !== true ? String(args.kind) : 'profile';
  const claim = args.claim && args.claim !== true
    ? String(args.claim)
    : `${kind === 'profile' ? 'Profile' : 'Source'} text for ` +
      // WHO PASTED IT (2026-11-20, the operator: "can you tell if michele used
      // this solution at her end?"; it could not). Her pastes said "supplied by
      // the operator" like his. Provenance stays operator_supplied, since a
      // person read the page either way; the claim says which person.
      `${person ? person.name : orgId}, supplied by ${args.via === 'assistant' ? 'the assistant' : 'the operator'} on ${today()}.`;

  const row = db.prepare(`
    INSERT INTO evidence (org_id, person_id, kind, claim, source_url, retrieved_at,
                          provenance, body)
    VALUES (@org, @person, @kind, @claim, @url, @at, @prov, @body)
    ON CONFLICT(org_id, kind, source_url, claim) DO UPDATE SET
      body = excluded.body, retrieved_at = excluded.retrieved_at
    RETURNING id`)
    .get({ org: orgId, person: personId, kind: `operator_${kind}`, claim, url,
           at: new Date().toISOString(), body,
           // Provenance is a claim about WHO OBTAINED THIS. Hardcoding
           // 'operator_supplied' made the command lie the first time the
           // assistant used it to store something fetched from the web, which is
           // exactly the confusion the provenance rule exists to prevent.
           prov: args.provenance && args.provenance !== true
             ? String(args.provenance) : 'operator_supplied' });

  // A pasted profile carries facts the person record lacked, and those facts are
  // the whole reason the paste changes the ranking. Storing the text without
  // them would leave authority stuck at "no title on record".
  if (person) {
    // FIRST_HAND IS NOT A URL. It is the marker that stands in for `evidence
    // .source_url` when the operator knows something first-hand and there is no
    // page to cite, and writing it here claimed the opposite of what it means:
    // `rank` reads a non-empty profile_url as reach.profile_only and stops
    // reporting "no profile on file", and the dashboard renders it as an href.
    // A paste with no --url must leave this column alone.
    //
    // AND `||` BINDS TIGHTER THAN `?:`, which made the line below read
    // `(person.profile_url || url === FIRST_HAND) ? null : url` -- so ANY
    // existing value, including a conference agenda page, blocked the real
    // profile URL from ever landing. 35 people carried an executiveplatforms or
    // insuretechconnect agenda link in `profile_url` while the LinkedIn URL the
    // operator had pasted sat on the evidence row beside it. The dashboard
    // rendered the agenda as the person's profile link, and `rank` counted it as
    // reach.profile_only, so a page listing forty speakers was scoring as a way
    // to reach one of them.
    //
    // A linkedin.com/in/ URL is the canonical profile and always wins. Anything
    // else only fills a blank.
    const isProfile = (u) => /linkedin\.com\/in\//i.test(String(u ?? ''));
    const updates = {
      profile_url: (!url || url === FIRST_HAND) ? null
        : (isProfile(url) || !person.profile_url) ? url
        : null };
    for (const [flag, col] of [['title', 'title'], ['role', 'decision_role'],
                               ['email', 'email'], ['note', 'notes'],
                               ['confirmed', 'role_confirmed'],
                               ['in-seat-since', 'in_seat_since'],
                               ['location', 'location'], ['country', 'country'],
                               ['activity', 'platform_activity'],
                               // THE ONE FACT NO SOURCE CAN SUPPLY. Everything
                               // else on a person can in principle be retrieved;
                               // whether the operator already knows them cannot,
                               // and it is the fact that decides whether a large
                               // firm is reachable at all. See too_big in gate.mjs.
                               ['relationship', 'prior_relationship']]) {
      if (args[flag] && args[flag] !== true) updates[col] = String(args[flag]);
    }
    if (args.degree && args.degree !== true) updates.degree = num(args.degree);
    if (args.followers && args.followers !== true) updates.followers = num(args.followers);
    if (args.referral && args.referral !== true) updates.referral_value = Number(args.referral);

    // These two are judgement calls the operator makes while reading the page,
    // and they are the only things that let a paste move a score DOWNWARD.
    const enums = { role_confirmed: ['confirmed', 'unclear', 'contradicted'],
                    platform_activity: ['dormant', 'low', 'active', 'high'] };
    for (const [col, allowed] of Object.entries(enums)) {
      if (updates[col] && !allowed.includes(updates[col])) {
        throw new Error(`--${col === 'role_confirmed' ? 'confirmed' : 'activity'} ` +
          `must be one of: ${allowed.join(', ')}`);
      }
    }

    const set = Object.entries(updates).filter(([, v]) => v !== null && v !== undefined);
    if (set.length) {
      db.prepare(`UPDATE people SET ${set.map(([c]) => `${c} = ?`).join(', ')} WHERE id = ?`)
        .run(...set.map(([, v]) => v), personId);
      console.log(dim(`  updated ${set.map(([c]) => c).join(', ')}`));
    }
    const stillMissing = ['title', 'degree', 'email']
      .filter((c) => !updates[c === 'degree' ? 'degree' : c] && !person[c]);
    if (stillMissing.length) {
      console.log(dim(`  still unknown: ${stillMissing.join(', ')} — pass --title / ` +
        '--degree / --email to have the paste change the ranking'));
    }
  }

  console.log(`stored ${bold(String(body.length))} chars as evidence #${row.id} ` +
    `(${dim(`provenance: ${args.provenance && args.provenance !== true
      ? String(args.provenance) : 'operator_supplied'}`)}) for ${person ? person.name : orgId}`);

  // --extract turns the paste into one step: the flags that move a score are
  // read off the page instead of being typed. Off by default because it costs
  // money and the operator may already know the answers.
  if (args.extract && person) {
    await extractProfile(db, cfg, person, body, url, args);
  }
  console.log(dim('run `npm run rank` to re-rank with it'));
  return row.id;
}

/** One cheap call: read the pasted page, fill the structured fields, say what changed. */
/**
 * Record the operator's own call on a person: would he write to them, and why.
 * Stores the rank the ranker had given them at that moment, among live people,
 * so the ranker can later be scored against him without reconstructing the list.
 */
function verdict(db, args) {
  const personId = requireArg(args, 'person', 'verdict');
  const person = db.prepare('SELECT id, name, org_id FROM people WHERE id = ?').get(personId);
  if (!person) throw new Error(`no person "${personId}"`);
  // `first` is a write he would send before the others: --first, or --verdict first.
  const first = Boolean(args.first) || String(args.verdict) === 'first';
  const v = first || args.write ? 'write' : args.skip ? 'skip'
    : ['write', 'skip'].includes(String(args.verdict)) ? String(args.verdict) : null;
  if (!v) throw new Error('verdict needs --first, --write or --skip (or --verdict first|write|skip)');
  const why = args.why && args.why !== true ? String(args.why).trim() : '';
  const pos = db.prepare(`
    WITH latest AS (SELECT * FROM person_scores s
                     WHERE id = (SELECT MAX(id) FROM person_scores x WHERE x.person_id = s.person_id)),
         live AS (SELECT * FROM latest WHERE org_id NOT IN
                   (SELECT org_id FROM gate_results WHERE outcome LIKE 'kill%')),
         r AS (SELECT person_id, total, RANK() OVER (ORDER BY total DESC) rk,
                      COUNT(*) OVER () n FROM live)
    SELECT rk, n, total FROM r WHERE person_id = ?`).get(personId);
  db.prepare(`INSERT INTO verdicts (person_id, org_id, verdict, first, reason, rank_then, live_then,
      score_then, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(person.id, person.org_id, v, first ? 1 : 0, why || null, pos?.rk ?? null, pos?.n ?? null,
      pos?.total ?? null, args.source && args.source !== true ? String(args.source) : 'cli',
      new Date().toISOString());
  console.log(`${bold(person.name)}: ${first ? 'would write FIRST' : v === 'write' ? 'would write' : 'would not write'}` +
    `${why ? ` — ${why}` : ''}${pos ? dim(`  (ranker had them #${pos.rk} of ${pos.n})`) : dim('  (not on the live list)')}`);
}

/**
 * Read a profile ALREADY PASTED, without pasting it again. Added 2026-09-25:
 * the paste box ran without --extract for three days, and re-pasting would add
 * a second copy of each page. `--missing` takes every person whose latest
 * pasted profile has no extracted facts yet. `--all` takes every pasted
 * profile, and `--only hiring` writes hiring_for_capability and nothing else.
 */
async function reextract(db, cfg, args) {
  const latest = `SELECT e.person_id, e.body, e.source_url FROM evidence e
     WHERE e.kind = 'operator_profile' AND e.body IS NOT NULL AND trim(e.body) <> ''
       AND e.id = (SELECT max(id) FROM evidence x WHERE x.person_id = e.person_id
                    AND x.kind = 'operator_profile' AND x.body IS NOT NULL)`;
  const rows = args.all ? db.prepare(latest).all()
    : args.missing
    ? db.prepare(`${latest} AND NOT EXISTS (SELECT 1 FROM evidence f
        WHERE f.person_id = e.person_id AND f.kind = 'profile_fact')`).all()
    : db.prepare(`${latest} AND e.person_id = ?`).all(requireArg(args, 'person', 'extract'));
  if (!rows.length) { console.log('nothing to extract'); return; }
  for (const r of rows) {
    const person = db.prepare('SELECT * FROM people WHERE id = ?').get(r.person_id);
    if (!person) continue;
    console.log(`\n${bold(person.name)}`);
    try { await extractProfile(db, cfg, person, r.body, r.source_url, args); }
    catch (err) { console.log(`  FAILED: ${err.message}`); }
  }
}

async function extractProfile(db, cfg, person, body, url, args) {
  const runId = startRun(db, 'extract', { model: cfg.models.cheap, notes: person.id });
  const res = await complete(db, runId, {
    model: cfg.models.cheap,
    system: readFileSync(resolve(ROOT, EXTRACT_PROMPT), 'utf8'),
    effort: 'medium',
    maxTokens: 8000,
    schema: PROFILE_SCHEMA,
    messages: [{ role: 'user', content:
      `Person on file: ${person.name}${person.title ? `, currently recorded as "${person.title}"` : ''}` +
      // THE FIRM ON FILE, added 2026-09-25. Without it the model could only ask
      // whether the page agreed with itself, and a headline two jobs stale both
      // became the title and marked a sitting CFO as contradicted -- a 0.25x cut
      // to her score, for a seat her own experience section confirmed.
      ` at ${db.prepare('SELECT name FROM orgs WHERE id = ?').get(person.org_id)?.name ?? person.org_id}.\n` +
      `Capability titles the operator sells against: ${capabilityTitles(cfg).join(', ')}\n` +
      // WITHOUT THIS THE MODEL CANNOT RESOLVE A RELATIVE DATE, AND IT GUESSES.
      // A LinkedIn page dates its activity as "1 month ago", never absolutely,
      // and an appointment announcement in that feed is the best evidence of a
      // start date there is. Two profiles pasted with an activity feed and no
      // experience section came back with in_seat_since wrong by 31 and 33
      // months -- both reading as years in seat when both were weeks, which
      // switched off the router cap for the one kind of person it exists for.
      `TODAY'S DATE IS ${localDate()}. Relative dates on the ` +
      'page ("1mo", "6 months ago", "2w") are relative to today; resolve them against it.\n\n' +
      `PROFILE AS PASTED:\n${body.slice(0, 40_000)}` }],
  });
  // '' and 0 mean "the page does not say", because a strict schema cannot make a
  // property optional without exploding (see the note on PROFILE_SCHEMA). Undone
  // here, once, so every line below reads the way it did when the fields were
  // nullable.
  // ABSENCE ALSO ARRIVES AS THE WORD. The schema says absence is '' for a
  // string, and most of the time it is -- but a model told that every property
  // is required and that it must emit something will sometimes emit the string
  // "null" for a fact the page does not give. That went straight into the
  // column: five people carried the literal text 'null' in `email`, which is
  // worse than an empty column, because `email` is the VERIFIED address and
  // everything downstream reads a non-empty value there as a fact rather than
  // a guess.
  //
  // THIS LIST HOLDS ONLY WORDS NO FIELD CAN LEGITIMATELY CARRY, and the first
  // draft of it did not. It included "none" and "unknown", which would have
  // silently erased a real answer: `capability_authority` is an enum whose
  // members are owns | influences | none | unclear, and "none" -- this person
  // has no authority over the capability -- is a finding, not a gap. Forty
  // people on file carry it. Anything added here must be checked against the
  // enums in PROFILE_SCHEMA first.
  const ABSENT = new Set(['null', 'undefined', 'n/a', '-', '%', '?', '.']);
  const blank = (v) => (v === '' || v === 0 || (Array.isArray(v) && !v.length)
    || (typeof v === 'string' && ABSENT.has(v.trim().toLowerCase())) ? null : v);
  const d = Object.fromEntries(
    Object.entries(res.data ?? {}).map(([k, v]) => [k, blank(v)]));

  // ONE FIELD, FOR A BACKFILL. Added 2026-10-02: the UPDATE below left out
  // hiring_for_capability, so the extractor's answer was dropped for every
  // paste and rank's never_when_hiring block saw it on one person of 4,092.
  // Re-reading every profile in full to recover it would also let a
  // nondeterministic model rewrite decision_role, authority and the rest, and
  // move rankings nobody asked to move. `--only hiring` writes that column
  // alone, and only where the page shows a search.
  if (args.only === 'hiring') {
    const quote = hiringQuote(d.hiring_for_capability, body, capabilityTerms(capabilityTitles(cfg)));
    if (quote) db.prepare('UPDATE people SET hiring_for_capability = ? WHERE id = ?').run(quote, person.id);
    console.log(quote ? `  hiring: "${truncate(quote, 160)}"` : dim('  not hiring for it'));
    finishRun(db, runId, { cost_usd: res.cost_usd ?? 0 });
    return;
  }

  // A DIFFERENT EMPLOYER IS A CONTRADICTION, whatever role_confirmed said. The
  // model answers the employer question on its own line, and that answer wins:
  // a person at another company is not in a seat at this one.
  const moved = d.current_employer && res.data?.employer_is_firm_on_file === false;
  if (moved) d.role_confirmed = 'contradicted';

  const set = {
    title: d.title ?? person.title,
    role_confirmed: d.role_confirmed,
    // A DATE OR NOTHING, same reasoning as `email` below. The blocklist in
    // ABSENT is whack-a-mole -- 'null' arrived first, then '%', then '+' -- and
    // this column has exactly one legal shape, YYYY or YYYY-MM, so match the
    // shape and let every invented token fall through to null.
    // A FULL DATE IS A BETTER ANSWER, NOT A WRONG ONE. The model sometimes gives
    // the day an appointment was announced; the check accepted only YYYY or
    // YYYY-MM, and threw away six dates that way on the 2026-09-25 backfill --
    // including a CEO who took his seat that week. Kept to the month, which is
    // the resolution everything downstream reads.
    in_seat_since: /^\d{4}(-\d{2}(-\d{2})?)?$/.test(String(d.in_seat_since ?? '').trim())
      ? String(d.in_seat_since).trim().slice(0, 7) : person.in_seat_since,
    hiring_for_capability: hiringQuote(d.hiring_for_capability, body, capabilityTerms(capabilityTitles(cfg))) ?? person.hiring_for_capability,
    // THE HEADER'S DEGREE WINS. The paste form reads "· 3rd" beside the name and
    // passes it as --degree; the model's own reading overrode it, and two 3rd-
    // degree strangers were stored as 1st-degree connections (2026-10-05), which
    // made them look warm and picked the wrong channel.
    // SOMEONE ELSE'S DEGREE IS NOT HIS (2026-11-17). A page the assistant copied
    // shows her connection degree to the person, not the operator's, so with
    // --via assistant the degree on file stands whatever the page says.
    degree: args?.via === 'assistant' ? person.degree
      : (args?.degree && args.degree !== true ? Number(args.degree) : null) ?? d.degree ?? person.degree,
    // AN ADDRESS OR NOTHING. `email` is the VERIFIED column -- rank scores a
    // value here above an email_guess, and draft addresses the note to it --
    // so the one thing it must never hold is a token the model emitted to
    // satisfy a required property. Blocklisting the tokens is a losing game:
    // 'null' arrived first, then '%'. Match the SHAPE instead, which is what
    // the column actually means, and let anything else fall through to null.
    // AND IT MUST BE THEIRS. A pasted page carries other people's addresses --
    // a repost naming a colleague as the contact -- and one was stored as a
    // CIO's verified address on 2026-10-05, a morning before a draft would have
    // gone to it. The address has to fit the person's name, and a shared inbox
    // (info@, inquiries@) is nobody's. --email typed by the operator is not checked.
    email: ownEmail(bareEmail(d.email), person.name) ?? person.email,
    platform_activity: d.platform_activity,
    followers: d.followers ?? person.followers,
    decision_role: d.decision_role ?? person.decision_role,
    capability_authority: d.capability_authority ?? person.capability_authority ?? null,
    builds_in_house: d.builds_in_house ?? person.builds_in_house ?? null,
    buyer_remit: (['internal', 'external', 'both', 'unclear'].includes(d.buyer_remit)
      ? d.buyer_remit : null) ?? person.buyer_remit ?? null,
    referral_value: d.referral_value ?? person.referral_value,
  };
  db.prepare(`UPDATE people SET title=@title, role_confirmed=@role_confirmed,
      in_seat_since=@in_seat_since, degree=@degree, email=@email,
      platform_activity=@platform_activity, followers=@followers,
      decision_role=@decision_role, referral_value=@referral_value,
      capability_authority=@capability_authority,
      builds_in_house=@builds_in_house, buyer_remit=@buyer_remit,
      hiring_for_capability=@hiring_for_capability
    WHERE id=@id`).run({ ...set, id: person.id });
  db.prepare('UPDATE people SET moved_to = ? WHERE id = ?').run(moved ? String(d.current_employer).trim() : null, person.id);

  const insEv = db.prepare(`
    INSERT INTO evidence (org_id, person_id, kind, claim, source_url, retrieved_at, provenance)
    VALUES (?, ?, 'profile_fact', ?, ?, ?, 'operator_supplied')
    ON CONFLICT(org_id, kind, source_url, claim) DO NOTHING`);

  // REPLACE the previous extraction of this page, do not add to it.
  //
  // The ON CONFLICT above dedupes identical claims, and re-extraction almost
  // never produces an identical claim — the model rewords. Re-pasting one
  // profile took its evidence from 7 rows to 11, none of them exact duplicates
  // and all of them saying the same things twice. A dossier that repeats itself
  // is a dossier the operator stops reading.
  //
  // Rows a signal or a gate result points at are LEFT ALONE. Those references
  // are the audit trail behind a live trigger or a kill, and a re-extraction is
  // not grounds to break one.
  const stale = db.prepare(`
    SELECT id FROM evidence
     WHERE person_id = ? AND source_url = ? AND kind = 'profile_fact'
       AND id NOT IN (SELECT evidence_id FROM signals WHERE evidence_id IS NOT NULL)
       AND id NOT IN (SELECT evidence_id FROM gate_results WHERE evidence_id IS NOT NULL)
  `).all(person.id, url).map((r) => r.id);
  if (stale.length) {
    db.prepare(`DELETE FROM evidence WHERE id IN (${stale.map(() => '?').join(',')})`).run(...stale);
    console.log(dim(`  replaced ${stale.length} fact(s) from the previous read of this page`));
  }

  for (const f of d.facts ?? []) {
    insEv.run(person.org_id, person.id, `${f.claim} — "${truncate(f.quote, 240)}"`,
      url, new Date().toISOString());
  }

  // THE OTHER COMPANIES THIS PERSON HOLDS A ROLE AT, into board_seats, which
  // the read and the drafter already read as routes to a buyer (boards.mjs).
  // This page's rows are replaced, as its facts are; rows from a bio page stay.
  const roles = (d.other_roles ?? [])
    .map((r) => ({ company: String(r.company ?? '').trim(), role: roleWords(r.role), current: r.current !== false }))
    .filter((r) => r.company && r.role);
  ensureBoardSeats(db);
  db.prepare('DELETE FROM board_seats WHERE person_id = ? AND source_url = ?').run(person.id, url);
  const today = localDate();
  for (const r of roles) {
    db.prepare(`INSERT OR REPLACE INTO board_seats (person_id, company, status, source_url, first_seen, role)
        VALUES (?, ?, ?, ?, COALESCE((SELECT first_seen FROM board_seats WHERE person_id = ? AND company = ?), ?), ?)`)
      .run(person.id, r.company, r.current ? 'current' : 'past', url, person.id, r.company, today, r.role);
  }

  // Others named on the page are the lateral moves, and they are free to capture.
  let added = 0;
  const insP = db.prepare(`INSERT INTO people (id, org_id, name, title, degree, notes)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`);
  // A TITLE THAT NAMES ANOTHER FIRM IS NOT A COLLEAGUE, whatever the extractor
  // decided. `other_people` is filed under the pasted person's org
  // unconditionally, and that is fine while the model obeys its instruction to
  // take only people the page places at the SAME firm -- which it does not
  // always do. A govtech vendor's chief technology officer, captured off a
  // county commissioner's profile, was filed as county staff and reached fifth
  // place on the prospect board; his own title said "@ [a govtech vendor]" the whole time,
  // and that vendor sells AI platforms into exactly the bodies this thesis
  // targets, so the board was ranking a competitor.
  //
  // Checked here rather than in the prompt because a prompt is a request and
  // this is cheap to verify: the title carries the firm, and a firm that is not
  // this one is disqualifying on its face.
  const ownOrg = db.prepare('SELECT name FROM orgs WHERE id = ?').get(person.org_id);
  const orgWords = distinctWords(ownOrg?.name);
  const namesAnotherFirm = (title) => otherOrgInTitle(title, ownOrg?.name);
  // A SURNAME CUT TO AN INITIAL IS NOT A NAME. LinkedIn shows "Jane D." for
  // anyone outside the viewer's network, and a record under that name cannot
  // be searched, emailed or told apart from the next Jane D. Said aloud and
  // not filed, so the operator can look them up by hand if the page mattered.
  // ONE WORD IS NOT A NAME EITHER. "Andrew", "John", "Sheila" were filed off one
  // pasted page -- seven such records across the book, none findable.
  const initialOnly = (name) => /\s[A-Z]\.?$/.test(String(name).trim())
    || !/\s/.test(String(name).trim());
  // A TITLE THAT ENDS IN A COMPANY NAME, the comma form the ` at ` check misses:
  // "Group CEO, Northwind Plc" and "CEO Contoso Companies, Inc." were filed as staff
  // of an insurer and a retailer they do not work for. A trailing legal suffix
  // is the tell; it counts only when none of this firm's own words appear.
  const namesAnotherCompany = (title) => {
    const m = String(title ?? '').match(/([A-Z][\w&.' -]{1,50}?)[, ]+(plc|inc\.?|llc|ltd\.?|limited|corp\.?|corporation|companies|group|holdings|ag|sa|nv|gmbh)\.?$/i);
    if (!m || !orgWords.length) return null;
    const claimed = m[0].toLowerCase();
    return orgWords.some((w) => claimed.includes(w)) ? null : m[0].trim();
  };
  // THE FIRM'S OWN TEAM PAGE OUTRANKS A PROFILE'S SIDEBAR. Added 2026-10-02.
  // "People also viewed" names arrive with no title, so the checks above have
  // nothing to test, and five of them were filed as staff of a PE firm whose
  // own team page lists none of them -- each with a guessed address at its
  // domain. Where the firm's team page is on file, a name joins the firm only
  // if that page lists it. With no team page on file, the old rule stands.
  const nameKey = (n) => String(n ?? '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/)
    .filter((w) => w.length > 1).filter((w, i, all) => i === 0 || i === all.length - 1).join(' ');
  // Same surname, and one first name starting the other: "Ron" is "Ronald".
  const team = db.prepare(`SELECT DISTINCT p.name FROM evidence e JOIN people p ON p.id = e.person_id
      WHERE p.org_id = ? AND e.kind IN ('staff_listing', 'staff_bio')`).all(person.org_id).map((r) => nameKey(r.name).split(' '));
  const onTeam = (name) => {
    const [f, l] = nameKey(name).split(' ');
    return team.some(([tf, tl]) => tl === l && (tf.startsWith(f) || f.startsWith(tf)));
  };
  const elsewhere = [];
  const partial = [];
  const offTeam = [];
  const onFile = [];
  const untitled = [];
  for (const o of d.other_people ?? []) {
    if (!o.name) continue;
    if (initialOnly(o.name)) { partial.push(`${o.name} — ${o.title ?? ''}`); continue; }
    const other = namesAnotherFirm(o.title) ?? namesAnotherCompany(o.title);
    if (other) { elsewhere.push(`${o.name} — ${o.title}`); continue; }
    if (team.length && !onTeam(o.name)) { offTeam.push(`${o.name} — ${o.title ?? ''}`); continue; }
    // NO TITLE, NO TEAM PAGE, NOT FILED (2026-11-08). A sidebar name with no
    // title carries nothing that ties it to this firm: five names off one state
    // IT officer's page were filed as that agency's staff and rated 3 on the
    // agency alone, and the one the operator looked up was a graduate student at
    // a university. Said aloud below, like the other names not filed.
    if (!team.length && !String(o.title ?? '').trim()) { untitled.push(o.name); continue; }
    // ALREADY ON FILE under another spelling ("Ron" for "Ronald"), or at the
    // firm they really work for. people-match.mjs.
    const known = samePersonOnFile(db, { name: o.name, title: o.title, orgId: person.org_id });
    if (known) { onFile.push(`${o.name} — on file as ${known.name}${known.sameOrg ? '' : ` at ${known.org_id}`}`); continue; }
    const changed = insP.run(slugify(o.name), person.org_id, o.name, o.title ?? null,
      o.degree ?? null, `Surfaced from ${person.name}'s profile page. Not researched.`).changes;
    added += changed;
  }
  if (elsewhere.length) {
    console.log(dim(`  ${elsewhere.length} name(s) NOT filed here — their own title names ` +
      `another firm:\n    ${elsewhere.slice(0, 5).join('\n    ')}`));
  }
  if (partial.length) {
    console.log(dim(`  ${partial.length} name(s) NOT filed — surname shown only as an ` +
      `initial:\n    ${partial.slice(0, 5).join('\n    ')}`));
  }
  if (onFile.length) {
    console.log(dim(`  ${onFile.length} name(s) NOT filed — already on file:\n    ${onFile.slice(0, 5).join('\n    ')}`));
  }
  if (offTeam.length) {
    console.log(dim(`  ${offTeam.length} name(s) NOT filed — not on the firm's own team page:` +
      `\n    ${offTeam.slice(0, 5).join('\n    ')}`));
  }
  if (untitled.length) {
    console.log(dim(`  ${untitled.length} name(s) NOT filed — no title, and no team page to place them:` +
      `\n    ${untitled.slice(0, 5).join('\n    ')}`));
  }

  const flag = { confirmed: 'confirmed', unclear: 'UNCLEAR', contradicted: 'CONTRADICTED' }[d.role_confirmed];
  console.log(`  ${bold(flag)} · ${d.platform_activity}` +
    `${d.followers != null ? ` (${d.followers} followers)` : ''}` +
    `${d.degree ? ` · ${d.degree}° ` : ''}${d.in_seat_since ? ` · in seat since ${d.in_seat_since}` : ''}`);
  if (d.title && d.title !== person.title) console.log(dim(`  title → ${d.title}`));
  if (moved) {
    const orgName = db.prepare('SELECT name FROM orgs WHERE id = ?').get(person.org_id)?.name ?? person.org_id;
    console.log(bold(`  works at ${d.current_employer} now, not ${orgName}.`)
      + dim(`\n  If that is a move: npm run lead -- vet --name "${d.current_employer}" --domain <domain>`
        + `\n                    npm run lead -- move --person ${person.id} --to <org_id> --url ${url}`));
  }
  for (const r of roles) {
    console.log(dim(`  ${r.current ? '' : 'formerly '}${r.role} at ${r.company}`));
  }
  if (d.role_note) console.log(dim(`  ${d.role_note}`));
  if (d.decision_role) console.log(dim(`  role: ${d.decision_role}`));
  if (d.capability_authority && d.capability_authority !== 'unclear') {
    console.log(dim(`  controls the spend: ${d.capability_authority}`));
  }
  console.log(dim(`  ${(d.facts ?? []).length} sourced facts` +
    `${added ? `, ${added} lateral contact(s) added` : ''} · $${(res.cost_usd ?? 0).toFixed(4)}`));

  finishRun(db, runId, { cost_usd: res.cost_usd ?? 0 });
}

const CHANNELS = ['linkedin_inmail', 'linkedin_message', 'linkedin_connect_note',
  'linkedin_conversation', 'linkedin_and_email', 'email', 'phone', 'referral', 'other'];

// Nobody types "linkedin_inmail" at a prompt, and the short form is what the
// operator reaches for. `draft` carries the same table; both must accept the
// same words or a note is drafted on one channel and recorded on another.
const CHANNEL_ALIAS = {
  inmail: 'linkedin_inmail', li_inmail: 'linkedin_inmail',
  li: 'linkedin_message', linkedin: 'linkedin_message', dm: 'linkedin_message',
  message: 'linkedin_message', msg: 'linkedin_message',
  connect: 'linkedin_connect_note', note: 'linkedin_connect_note',
  mail: 'email', e: 'email',
};
const resolveChannel = (raw) => {
  const v = String(raw).trim().toLowerCase().replace(/[\s-]+/g, '_');
  return CHANNEL_ALIAS[v] ?? v;
};

/**
 * Record something the operator already sent, by hand. The system never sends
 * — this is bookkeeping after the fact, and it is what keeps the
 * suppression list honest.
 */
function sent(db, cfg, args) {
  const personId = requireArg(args, 'person', 'sent');
  const person = db.prepare('SELECT * FROM people WHERE id = ?').get(personId);
  if (!person) throw new Error(`no person "${personId}"`);

  const channel = resolveChannel(requireArg(args, 'channel', 'sent'));
  if (!CHANNELS.includes(channel)) {
    throw new Error(`--channel must be one of: ${CHANNELS.join(', ')}`);
  }
  const service = args.service && args.service !== true ? String(args.service) : null;
  if (service && !cfg.packages.some((s) => s.id === service)) {
    throw new Error(`--service "${service}" is not declared in config/offers.yml. ` +
      `Declared: ${cfg.packages.map((s) => s.id).join(', ')}`);
  }
  const date = args.date && args.date !== true ? String(args.date) : today();

  // The channel rule the operator paid for: no second note on a channel that
  // went silent. Warn loudly rather than block — they may have a reason.
  const prior = db.prepare(
    'SELECT * FROM outreach WHERE person_id = ? ORDER BY sent_at DESC').all(personId);
  const sameChannel = prior.filter((o) => o.channel === channel);
  if (sameChannel.length && sameChannel.every((o) => o.status === 'sent_no_reply')) {
    console.warn(dim(`  WARNING: ${person.name} already got a ${channel} on ` +
      `${sameChannel[0].sent_at} and never replied. The channel rule says a second ` +
      'attempt needs a NEW channel plus new substance, or go lateral.'));
  }
  const blocked = db.prepare(
    'SELECT reason FROM do_not_contact WHERE person_id = ?').get(personId);
  if (blocked) console.warn(dim(`  WARNING: ${person.name} is on do_not_contact — ${blocked.reason}`));

  // --file holds what he ACTUALLY sent, which is the point: the gap between it
  // and the draft is the only thing that teaches the drafter his voice.
  //
  // But when he sends a draft unedited there is no gap, and making him copy the
  // note out of the database into a file to say so is busywork that invents a
  // transcription error. --as-drafted takes the latest draft on this person and
  // channel verbatim, and takes its subject too unless he overrides it.
  let body = args.file && args.file !== true ? readFileSync(String(args.file), 'utf8') : null;
  let draftedSubject = null;
  if (args['as-drafted'] || args.asDrafted) {
    if (body) throw new Error('pass --file or --as-drafted, not both');
    const d = db.prepare(`SELECT id, version, body, subject FROM drafts
        WHERE person_id = ? AND channel = ? AND sent_text IS NULL
        ORDER BY version DESC, id DESC LIMIT 1`).get(personId, channel);
    if (!d) {
      throw new Error(`--as-drafted: no unsent ${channel} draft for "${personId}". ` +
        'Run `npm run draft` first, or pass --file with what you sent.');
    }
    // The NOTES section is written for the operator and never goes to anyone.
    body = String(d.body).split(/^NOTES\s*$/m)[0]
      .replace(/^\s*DRAFT\s*\n-+\s*\n/m, '').trim();
    draftedSubject = d.subject;
    console.log(dim(`--as-drafted: recording draft #${d.id} v${d.version} as sent verbatim ` +
      `(${body.length} chars)${d.subject ? `, subject "${d.subject}"` : ', no subject on it'}`));
  }
  const str = (k) => (args[k] && args[k] !== true ? String(args[k]) : null);

  // THE TEXT THAT WENT OUT, CHECKED (2026-11-12, src/send-check.mjs): internal
  // notes pasted along with the note, a wrong county or greeting, a word typed
  // twice. Refused with the reason; --checked records it anyway. The paste of
  // the drafter's own words (--as-drafted) is checked too: its NOTES are cut,
  // and anything left is still worth catching.
  if (body && !args.checked) {
    const orgName = db.prepare('SELECT name FROM orgs WHERE id = ?').get(person.org_id)?.name;
    const aliases = [...quotedAliases(db.prepare(
      'SELECT claim FROM evidence WHERE person_id = ?').all(person.id).map((r) => r.claim), person.name),
      ...profileFirstNames(db.prepare(`SELECT body FROM evidence WHERE person_id = ? AND kind = 'operator_profile'`)
        .all(person.id).map((r) => r.body), person.name)];
    const sourced = db.prepare('SELECT claim, body FROM evidence WHERE person_id = ?').all(person.id)
      .map((r) => `${r.claim ?? ''}\n${r.body ?? ''}`).join('\n');
    const problems = sendProblems(body, { person, orgName, aliases, sourced });
    if (problems.length) {
      throw new Error(`Before this is recorded as sent, check:\n${problems.map((x) => `  - ${x}`).join('\n')}\n`
        + 'Nothing recorded. If it went out like that anyway, record it with --checked '
        + '(on the card: tick "it went out as is").');
    }
  }

  // THE SAME NOTE TWICE IS ONE SEND RECORDED TWICE, almost always. Added
  // 2026-10-02: one email was recorded on two consecutive days, identical but
  // for a line ending, which counted an extra send and an extra non-reply and
  // marked a draft he never sent as sent. Refused within seven days unless
  // --again says it really went twice.
  if (body && !args.again) {
    const norm = (x) => String(x ?? '').replace(/\r/g, '').replace(/\s+/g, ' ').trim();
    const twin = db.prepare(`SELECT id, channel, sent_at, message_text FROM outreach
        WHERE person_id = ? AND sent_at IS NOT NULL
          AND ABS(julianday(sent_at) - julianday(?)) <= 7`).all(personId, date)
      .find((o) => norm(o.message_text) === norm(body));
    if (twin) {
      throw new Error(`outreach #${twin.id} already records this exact message to ${person.name}, ` +
        `sent ${twin.sent_at} by ${twin.channel}. Nothing recorded. If it really went twice, ` +
        'pass --again.');
    }
  }

  // Resolved once, because the row and the warning below have to agree about
  // which address was used.
  const sentTo = str('to') ?? (channel.includes('email')
    ? (person.email ?? person.email_guess ?? null) : null);

  const row = db.prepare(`
    INSERT INTO outreach (org_id, person_id, channel, sent_at, service_pitched, message_text,
                          subject, pitch_summary, status, warm, credit_spent, source_memory,
                          sent_to, seeded)
    VALUES (@org, @pid, @ch, @date, @svc, @body, @subj, @sum, @status, @warm, @credit, @src,
            @to, 0)
    RETURNING id`)
    .get({ org: person.org_id, pid: personId, ch: channel, date, svc: service, body,
           subj: str('subject') ?? draftedSubject, sum: str('summary'),
           // Default to whatever address was on file, guess included, since that is
           // what he would have copied out of the dashboard.
           to: str('to') ?? (channel.includes('email')
             ? (person.email ?? person.email_guess ?? null) : null),
           status: str('status') ?? 'sent_no_reply',
           warm: args.warm ? 1 : 0,
           // --free: an InMail to an Open Profile (a Premium member who takes free
           // messages) spends no credit and must not count against the balance.
           credit: args.free ? 0 : args.credit ? 1 : (channel === 'linkedin_inmail' ? 1 : 0),
           src: 'recorded via npm run lead -- sent' });

  // Pair the sent text with the draft it came from. `drafts.sent_text` and
  // `drafts.outreach_id` exist for exactly this and nothing was filling them:
  // the sent text was captured in `outreach`, the draft sat in `drafts`, and the
  // DIFF between them — which the design calls the highest-value signal in the
  // system — could only be reconstructed by hand. The most recent unsent draft
  // on this person and channel is the one he edited.
  //
  // SAME CHANNEL FIRST, THEN ANY CHANNEL. Matching on channel alone lost the
  // pairing in the commonest case there is: a note drafted for InMail and then
  // sent as email, because deciding the channel is part of deciding to send. The
  // draft was there, the sent text was there, and the diff between them was
  // dropped on the floor with a line saying there was nothing to pair. The
  // fallback is reported rather than silent, because a cross-channel pair is a
  // slightly weaker comparison — some of the edit is the channel, not the voice.
  let linked = null;
  let crossChannel = false;
  if (body) {
    // A REFUSAL IS NOT A DRAFT. When the model declines to write a note it
    // returns NOTES and no DRAFT section, and pairing that against what was
    // actually sent reported "365 words drafted, 120 sent" -- a 67% cut that
    // never happened, because the 365 words were an argument for not sending at
    // all. The pair is the training signal; poisoning it with refusals makes the
    // one measurement this command exists for meaningless.
    // Asked by the note's text, not its DRAFT heading, which the drafter sometimes
    // bolds or leaves out (note-text.mjs).
    const hasDraft = (d) => d && !isDeclined(d.body);
    // A DRAFT OLDER THAN THE LAST SEND IS NOT THIS SEND'S DRAFT. An unused
    // connection-note draft from a month earlier was paired with a hand-written
    // reply to the same person: two sends had gone out since it was written, so
    // it was either already superseded or abandoned, and the "edit" between them
    // was a different message entirely. Only drafts written on or after the
    // previous send to this person are candidates.
    const prevSent = db.prepare(
      'SELECT MAX(sent_at) AS d FROM outreach WHERE person_id = ? AND id != ?').get(personId, row.id)?.d ?? null;
    // Sends carry a date, not a time, so the test above lets through a draft
    // written the same day as the previous send. A draft older than one already
    // paired with a send was superseded by it: a same-day thank-you was paired
    // with the first version of that morning's connection note.
    const prevPaired = db.prepare(
      `SELECT MAX(created_at) AS t FROM drafts WHERE person_id = ? AND outreach_id IS NOT NULL
         AND outreach_id != ?`).get(personId, row.id)?.t ?? null;
    const q = (extra, ...params) => {
      const rows = db.prepare(
        `SELECT id, version, body, channel, package_id FROM drafts
          WHERE person_id = ? AND sent_text IS NULL
            AND (? IS NULL OR substr(created_at, 1, 10) >= ?)
            AND (? IS NULL OR created_at > ?) ${extra}
          ORDER BY version DESC, id DESC`).all(personId, prevSent, prevSent, prevPaired, prevPaired, ...params);
      return rows.find(hasDraft) ?? null;
    };
    linked = q('AND channel = ?', channel);
    if (!linked && service) { linked = q('AND package_id = ?', service); crossChannel = Boolean(linked); }
    if (!linked) { linked = q(''); crossChannel = Boolean(linked); }
    if (linked) {
      db.prepare('UPDATE drafts SET sent_text = ?, outreach_id = ?, sent_recorded_at = ? WHERE id = ?')
        .run(body, row.id, new Date().toISOString(), linked.id);
    }
  }

  console.log(`recorded outreach #${row.id}: ${bold(person.name)} · ${channel} · ${date}` +
    `${service ? ` · pitched ${service}` : ''}`);
  const sentRow = db.prepare('SELECT sent_to, address_basis FROM outreach WHERE id = ?')
    .get(row.id);
  const to = sentRow?.sent_to;
  if (to) {
    const guessed = sentRow?.address_basis === 'guess'
      || (!person.email && person.email_guess
        && bareEmail(person.email_guess) === bareEmail(to));
    console.log(dim(`  to ${to}${guessed ? '' : ` (${sentRow?.address_basis ?? 'unrecorded'})`}`));
    // SAID LOUDLY, because the failure is silent by construction. A hard bounce
    // lands in his own inbox and he can act on it; a catch-all that swallows
    // the note, a quiet spam filter, or a real address belonging to a different
    // person of the same name all return exactly nothing — and "nothing" is
    // also what a read-and-ignored note returns. Two rows already in this
    // record went to inferred addresses and sit in the denominator as sent
    // with no reply, which may be true of the market or may be true of the
    // address, and nothing distinguishes them.
    if (guessed) {
      console.log(`  ${bold('THIS WENT TO A PATTERN GUESS, not a verified address.')}`);
      console.log(dim('  Silence here is not evidence about the market — the note may never ' +
        'have arrived. If it bounces, record it so the denominator stays honest:\n' +
        `    npm run lead -- reply --outreach ${row.id} --sentiment bounced ` +
        '--outcome "bounced: address was a guess"\n' +
        '  If a day passes with no bounce, that is the verification — promote it:\n' +
        `    npm run lead -- paste --person ${person.id} --url <profile> --email ${to}`));
    }
  }
  if (!body) console.log(dim('  no --file given, so the sent text was not captured. ' +
    'The draft is in the database and the sent text is only in your mail client, ' +
    'which nothing here can read — pair them now or the edit is gone. That edit is ' +
    'the highest-value signal in the system.'));
  else if (linked) {
    // Count the note, not the NOTES section under it. That briefing is written
    // for the operator and never sent, and counting it reported a 20% trim as
    // an 80% rewrite everywhere the pair was shown.
    const drafted = noteOnly(linked.body).split(/\s+/).filter(Boolean).length;
    const actual = body.split(/\s+/).filter(Boolean).length;
    console.log(dim(`  paired with draft #${linked.id} v${linked.version} ` +
      `(${drafted} words drafted, ${actual} sent). The edit is the training signal.`));
    if (crossChannel && linked.channel !== channel) {
      console.log(dim(`  that draft was written for ${linked.channel} and sent as ${channel}, ` +
        'so part of the edit is the channel change rather than the voice.'));
    }
    if (service && linked.package_id && linked.package_id !== service) {
      // A word count across two different pitches is not an edit measurement.
      // Sheh's capacity note paired against a buyers_side draft at 122 words vs
      // 120 sent, which reads as "barely touched" for a note that shares no
      // sentence with it.
      console.log(dim(`  NOTE: that draft pitches ${linked.package_id}, this send pitches ` +
        `${service}. The word counts above compare two different notes and are not an edit ` +
        'measurement.'));
    }
  } else if (body) {
    console.log(dim('  no unsent draft on this person at all to pair it with, ' +
      'so this is recorded as sent text without a before.'));
  }
  return row.id;
}

/**
 * ASKED TO PASTE: people the operator wants in front of him to paste, whatever
 * the judge rates them. Not a ranking change: nothing about their rating moves,
 * and once the profile arrives the re-judge after a paste places them.
 */
function pasteAsk(db, args) {
  const ids = (v) => String(v).split(',').map((s) => s.trim()).filter(Boolean);
  if (args.drop && args.drop !== true) {
    for (const id of ids(args.drop)) {
      const n = db.prepare('DELETE FROM paste_asks WHERE person_id = ?').run(id).changes;
      console.log(n ? `dropped ${id}` : `not on the list: ${id}`);
    }
    return;
  }
  const at = new Date().toISOString();
  const note = args.note && args.note !== true ? String(args.note) : null;
  for (const id of ids(requireArg(args, 'person', 'paste-ask'))) {
    const p = db.prepare('SELECT name FROM people WHERE id = ?').get(id);
    if (!p) { console.log(`no person "${id}"`); continue; }
    db.prepare(`INSERT INTO paste_asks (person_id, asked_at, note) VALUES (?, ?, ?)
                ON CONFLICT(person_id) DO UPDATE SET asked_at = excluded.asked_at, note = excluded.note`).run(id, at, note);
    console.log(`asked: ${bold(p.name)}`);
  }
}

/**
 * TO WRITE TODAY (2026-12-01, the operator: "can you queue these cards up for
 * me"): people to write to, in the order given, at the top of Ready, opened five
 * at a time. Each leaves once a send to them is recorded. A list, not a verdict.
 */
function writeQueue(db, args) {
  const ids = (v) => String(v).split(',').map((s) => s.trim()).filter(Boolean);
  if (args.drop && args.drop !== true) {
    for (const id of ids(args.drop)) {
      const n = db.prepare('DELETE FROM write_queue WHERE person_id = ?').run(id).changes;
      console.log(n ? `dropped ${id}` : `not on the list: ${id}`);
    }
    return;
  }
  const at = new Date().toISOString();
  const note = args.note && args.note !== true ? String(args.note) : null;
  let pos = db.prepare('SELECT COALESCE(MAX(pos), 0) FROM write_queue').pluck().get();
  for (const id of ids(requireArg(args, 'person', 'write-queue'))) {
    const p = db.prepare('SELECT name FROM people WHERE id = ?').get(id);
    if (!p) { console.log(`no person "${id}"`); continue; }
    db.prepare(`INSERT INTO write_queue (person_id, queued_at, pos, note) VALUES (?, ?, ?, ?)
                ON CONFLICT(person_id) DO UPDATE SET queued_at = excluded.queued_at, pos = excluded.pos, note = excluded.note`)
      .run(id, at, ++pos, note);
    console.log(`queued to write: ${bold(p.name)}`);
  }
}

function pasteHold(db, args) {
  const ids = (v) => String(v).split(',').map((s) => s.trim()).filter(Boolean);
  if (args.drop && args.drop !== true) {
    for (const id of ids(args.drop)) {
      const n = db.prepare('DELETE FROM paste_holds WHERE person_id = ?').run(id).changes;
      console.log(n ? `released ${id}` : `not held: ${id}`);
    }
    return;
  }
  const until = String(requireArg(args, 'until', 'paste-hold'));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error(`--until is a date, YYYY-MM-DD; got "${until}"`);
  const note = args.note && args.note !== true ? String(args.note) : null;
  for (const id of ids(requireArg(args, 'person', 'paste-hold'))) {
    const p = db.prepare('SELECT name FROM people WHERE id = ?').get(id);
    if (!p) { console.log(`no person "${id}"`); continue; }
    db.prepare(`INSERT INTO paste_holds (person_id, until, note) VALUES (?, ?, ?)
                ON CONFLICT(person_id) DO UPDATE SET until = excluded.until, note = excluded.note`).run(id, until, note);
    console.log(`held off Profiles to paste until ${until}: ${bold(p.name)}`);
  }
}

/** Record a reply the operator pasted in. Classifies nothing automatically yet. */
/**
 * A CONNECTION REQUEST ACCEPTED IS NOT A REPLY, AND IT IS NOT NOTHING. Added
 * 2026-10-02. Sixteen connection requests sat as "no reply" whether or not
 * they were accepted, so the channel could not be judged at all. Like a bounce
 * it gets its own sentiment, kept out of every reply count; unlike a bounce it
 * is evidence about the market: the note was read and the door opened.
 */
function accepted(db, args) {
  const personId = String(requireArg(args, 'person', 'accepted'));
  const o = db.prepare(`SELECT o.id, o.status, o.sent_at, p.name FROM outreach o JOIN people p ON p.id = o.person_id
      WHERE o.person_id = ? AND o.channel = 'linkedin_connect_note' ORDER BY o.sent_at DESC, o.id DESC LIMIT 1`).get(personId);
  if (!o) throw new Error(`no connection request on record for "${personId}"`);
  if (db.prepare(`SELECT 1 FROM responses WHERE outreach_id = ? AND sentiment = 'accepted'`).get(o.id)) {
    console.log(`already recorded: ${o.name} accepted outreach #${o.id}`); return;
  }
  const date = args.date && args.date !== true ? String(args.date) : today();
  db.prepare(`INSERT INTO responses (outreach_id, responded_at, sentiment, outcome, notes)
              VALUES (?, ?, 'accepted', 'connection request accepted', NULL)`).run(o.id, date);
  if (o.status === 'sent_no_reply') db.prepare(`UPDATE outreach SET status = 'accepted' WHERE id = ?`).run(o.id);
  // Connected now, so the card offers a 1st-degree message rather than another request.
  db.prepare(`UPDATE people SET degree = 1 WHERE id = ?`).run(personId);
  console.log(`recorded: ${bold(o.name)} accepted the connection request sent ${o.sent_at} (outreach #${o.id})`);
  console.log(dim('  not a reply, and not counted as one; a message to them now goes as a 1st-degree message'));
}

function reply(db, args) {
  const outreachId = Number(requireArg(args, 'outreach', 'reply'));
  const o = db.prepare(`SELECT o.*, p.name FROM outreach o LEFT JOIN people p
                        ON p.id = o.person_id WHERE o.id = ?`).get(outreachId);
  if (!o) throw new Error(`no outreach #${outreachId}`);

  const sentiment = requireArg(args, 'sentiment', 'reply');
  // `bounced` IS NOT A SENTIMENT AND MUST NOT BE COUNTED AS ONE. A bounce is
  // the mail system saying the note never arrived; it is the one outcome that
  // is evidence about the ADDRESS and no evidence at all about the market.
  // Filed under negative it would read as a refusal, which is exactly the
  // confusion this exists to remove — a guessed address that silently fails
  // and a note that was read and ignored both return nothing, and until a
  // bounce can be recorded there is nowhere to put the difference.
  if (!['positive', 'negative', 'neutral', 'bounced'].includes(sentiment)) {
    throw new Error('--sentiment must be positive, negative, neutral or bounced');
  }
  const notes = args.file && args.file !== true
    ? readFileSync(String(args.file), 'utf8')
    : (args.note && args.note !== true ? String(args.note) : null);

  db.prepare(`INSERT INTO responses (outreach_id, responded_at, sentiment, outcome, notes)
              VALUES (?, ?, ?, ?, ?)`)
    .run(outreachId, args.date && args.date !== true ? String(args.date) : today(),
         sentiment, args.outcome && args.outcome !== true ? String(args.outcome) : null, notes);

  db.prepare('UPDATE outreach SET status = ? WHERE id = ?')
    .run(sentiment === 'bounced' ? 'bounced'
      : sentiment === 'neutral' ? 'open_thread'
      : `responded_${sentiment}`, outreachId);
  if (sentiment === 'bounced') {
    console.log(dim('  recorded as BOUNCED, which is a fact about the address and not about ' +
      'the market. It should be excluded from any response rate — a note that never ' +
      'arrived cannot have been ignored.'));
  }

  console.log(`recorded ${sentiment} reply from ${bold(o.name ?? o.person_id)} ` +
    `on outreach #${outreachId}`);
}

/**
 * Decide a firm before spending a single profile lookup on it.
 *
 * Adds the org, reads its own website, applies the gates, and says go or no-go.
 * Costs about two cents and needs no LinkedIn. This is the command that should
 * run before the operator opens a browser, not after.
 *
 * `--candidates` runs the same pass over every firm `news --discover` left
 * behind. Discovery is the only stage that names a firm the operator never
 * heard of, and it deliberately writes those with `kind` NULL so nothing
 * unvetted can reach the shortlist. But filling the kind in was one hand-typed
 * command per firm, so sixteen candidates sat between the two stages doing
 * nothing. Sourcing that stops one step short of the ranked list has not
 * sourced anything.
 */
async function vet(db, cfg, args) {
  if (args.candidates) return vetCandidates(db, cfg, args);

  const name = requireArg(args, 'name', 'vet');
  const id = args.id && args.id !== true ? String(args.id) : slugify(name);

  addOrg(db, cfg, loadTargetingSafe(cfg), { ...args, name, id });
  const v = await vetOne(db, cfg, id);

  console.log(heading(`${v.org.name} — ${verdictWord(v)}`));
  console.log(`  kind: ${bold(v.org.kind ?? 'unknown')}` +
    `${v.org.sells_ai_advisory ? dim(' · sells AI advisory') : ''}` +
    `${v.org.sells_ai_delivery ? dim(' · builds AI') : ''}` +
    `${v.org.headcount_est ? dim(` · ~${v.org.headcount_est} people`) : ''}`);

  for (const g of v.kills) console.log(`  ${bold('KILL')} ${g.gate_id}\n       ${g.reason ?? ''}`);
  for (const g of v.warns) console.log(`  ${dim('warn')} ${g.gate_id} — ${truncate(g.reason ?? '', 150)}`);
  if (v.unreachable) {
    console.log(dim('  their site did not answer this crawler: ' + v.unreachable));
    console.log(dim('  Not a finding about the firm. The page may be plain HTML that a browser ' +
      'loads instantly; what was refused is the user-agent. Evidence has to come from a press ' +
      'release, trade press, or a page you read yourself and paste.'));
  } else if (!v.gates.length) {
    console.log(dim('  no gate could be decided from what their site says.'));
  }

  if (v.kills.length) {
    console.log(`\n${bold('Do not spend a profile lookup here.')}`);
    return;
  }

  console.log(`\n  ${v.people.length} people named on their site, ` +
    `${bold(String(v.worth.length))} in a buying seat:`);
  for (const p of v.worth) console.log(`    ${p.name.padEnd(24)} ${truncate(p.title ?? '', 46)}`);
  if (!v.worth.length && v.people.length) {
    console.log(dim('    none — the site names staff, but no seat that buys this.'));
  }
  if (!v.people.length) {
    console.log(dim('    their site names nobody. A profile lookup is the only way in here.'));
  }
  if (v.worth.length) {
    console.log(dim('\n  Now the lookups are worth it. For each:'));
    for (const p of v.worth.slice(0, 5)) {
      console.log(dim(`    npm run lead -- paste --person ${p.id} --url <profile> --file p.txt --extract`));
    }
  }
}

/**
 * One firm: read its own pages, apply the gates, report what came back.
 * Prints progress but not the verdict, so the batch can render its own.
 */
async function vetOne(db, cfg, id, { quiet = false } = {}) {
  const { execFileSync } = await import('node:child_process');
  const run = (script, extra) => {
    try {
      return execFileSync('node', ['--env-file-if-exists=.env', script, ...extra],
        { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      return (err.stdout ?? '') + (err.stderr ?? '');
    }
  };

  if (!quiet) console.log(dim('\nreading the firm\'s own pages...'));
  const enriched = run('src/enrich.mjs', ['--org', id, '--all']);
  // What enrich says about the fetch, kept so the verdict can distinguish a firm
  // whose evidence was ambiguous from one whose site never answered.
  const unreachable = (enriched.match(/site unreachable: (.+)/) ?? [])[1]?.trim()
    ?? (/\b(403|401)\b.*(forbidden|blocked)/i.test(enriched) ? 'refused with 403' : null);
  if (!quiet) {
    for (const line of enriched.split('\n')) {
      if (/named|sourced facts|partnerships|unreachable|"/.test(line)) console.log(dim(line));
    }
  }

  if (!quiet) console.log(dim('\napplying the gates...'));
  run('src/gate.mjs', ['--org', id]);

  const org = db.prepare('SELECT * FROM orgs WHERE id = ?').get(id);
  const gates = db.prepare(
    'SELECT gate_id, outcome, reason FROM gate_results WHERE org_id = ?').all(id);
  const buyerTitles = [...new Set(cfg.packages.flatMap((x) => x.buyer_titles ?? []))];
  const people = db.prepare('SELECT * FROM people WHERE org_id = ? ORDER BY name').all(id);

  return {
    org, gates, people, unreachable,
    kills: gates.filter((g) => g.outcome.startsWith('kill')),
    warns: gates.filter((g) => g.outcome === 'warn'),
    worth: people.filter((p) => matchesTitle(p.title, buyerTitles)),
    // enrich prints its own cost. No cost means it never reached the model,
    // which means it could not read enough of the site to ask.
    unread: /\$0\.0000/.test(enriched) || !/page\(s\)/.test(enriched),
  };
}

/**
 * A firm whose `kind` is still NULL is NOT vetted, however clean its gates look.
 * `gate` and `rank` both filter on `kind IS NOT NULL`, so calling this one
 * "worth an hour" would promise a shortlist entry that never appears. Seen live
 * on the first batch: a global law firm passed every gate and stayed invisible.
 */
// UNREACHABLE IS NOT UNDECIDED, and reporting both as "kind unknown" hid a
// whole failure mode. Eleven firms were vetted in one batch and nine came back
// unknown; the reading was that their evidence did not settle anything. It had
// not been read at all. Their sites answer a browser in under 300ms and refuse
// this crawler's user-agent -- two hang until the timeout, three return 403.
//
// The two states need different actions and that is the whole point of telling
// them apart. Undecided means gather more evidence. Refused means their own site
// is closed to us and the evidence has to come from somewhere else: a press
// release, trade press, or a page the operator reads himself. Ranking harder
// fixes neither, but only one of them is worth another fetch.
const verdictWord = (v) =>
  v.kills.length ? 'DO NOT PURSUE'
    : v.unreachable ? 'SITE REFUSED US — no evidence, not a verdict'
    : !v.org.kind ? 'KIND UNKNOWN — still invisible to rank'
    : v.warns.length ? 'PROCEED WITH CARE' : 'WORTH AN HOUR';

/**
 * Every candidate discovery left behind, in one pass.
 *
 * A candidate with no domain is skipped rather than guessed at: `enrich` reads
 * whatever domain it is handed, and a wrong one describes another company
 * entirely, which is worse than no answer. Those are printed for the operator
 * to supply by hand.
 */
async function vetCandidates(db, cfg, args) {
  const rows = db.prepare(`
    SELECT o.id, o.name, o.domain,
           (SELECT vertical_id FROM org_verticals WHERE org_id = o.id LIMIT 1)        AS vertical,
           (SELECT trigger_id  FROM signals WHERE org_id = o.id
             ORDER BY detected_at DESC LIMIT 1)                                       AS trigger_id,
           (SELECT MAX(detected_at) FROM signals WHERE org_id = o.id)                 AS dated
      FROM orgs o
     WHERE o.kind IS NULL
     ORDER BY dated DESC, o.name`).all();

  if (!rows.length) {
    console.log('No unvetted candidates. Run: npm run news -- --discover');
    return;
  }

  const blocked = rows.filter((r) => !r.domain);
  const limit = num(args.limit) ?? Infinity;
  const ready = rows.filter((r) => r.domain).slice(0, limit);

  console.log(heading(`VETTING ${ready.length} CANDIDATE(S)`));
  console.log(dim(`about $${(ready.length * 0.02).toFixed(2)}, no LinkedIn, ` +
    'nothing sent. Each firm\'s own site, then the gates.\n'));

  // A FEW AT A TIME, because every firm here is a different host and a
  // different model call, and neither waits on the other. Serial, this pass
  // took about twenty seconds a firm: a hundred and twenty-eight candidates
  // sat unvetted at the end of 2026-09-22 because the queue moved slower than
  // discovery filled it, and an unvetted firm reaches no score and no
  // shortlist. Throughput was the binding constraint, not judgement.
  //
  // THE ONE-FETCH-PER-FIRM RULE IS UNTOUCHED. CLAUDE.md requires fetches to be
  // one per firm and rate-limited, and they still are: concurrency here is
  // ACROSS firms, never within one, so no single site sees a second request any
  // sooner than it did before. What overlaps is one site's page load with a
  // different site's, which is not a thing either site can notice.
  //
  // Bounded low on purpose. The ceiling that matters is the model API, not the
  // websites, and a number that merely looks brave would trade a slow queue for
  // a rate-limited one.
  const jobs = Math.max(1, Math.min(8, num(args.jobs) ?? 4));
  const done = new Array(ready.length);
  let next = 0, finished = 0;
  const worker = async () => {
    while (next < ready.length) {
      const i = next++;
      const r = ready[i];
      const v = await vetOne(db, cfg, r.id, { quiet: true });
      done[i] = { ...r, v };
      finished += 1;
      // Printed on completion rather than on start: out of order is honest
      // when the work is out of order, and a half-written line from two
      // workers at once would be worse than either.
      console.log(dim(`  [${String(finished).padStart(3)}/${ready.length}] ` +
        `${String(r.name).slice(0, 38).padEnd(39)}${verdictWord(v)}` +
        `${v.org.kind ? ` (${v.org.kind})` : ''}`));
    }
  };
  const started = Date.now();
  await Promise.all(Array.from({ length: jobs }, worker));
  console.log(dim(`\n  ${ready.length} vetted ${jobs} at a time in ` +
    `${Math.round((Date.now() - started) / 1000)}s`));

  // ---- what came back ------------------------------------------------------
  // Three outcomes, not two. A firm can survive every gate and still be
  // invisible, because the gates never ran on a kind nobody established.
  const killed  = done.filter((d) => d.v.kills.length);
  const unknown = done.filter((d) => !d.v.kills.length && !d.v.org.kind);
  const live    = done.filter((d) => !d.v.kills.length && d.v.org.kind);

  console.log(heading(`RESULT — ${live.length} of ${done.length} reached the shortlist`));
  console.log(table(done.map((d) => ({
    verdict: d.v.kills.length ? 'KILL' : !d.v.org.kind ? (d.v.unread ? 'unread' : 'no kind')
      : d.v.warns.length ? 'care' : 'WORTH',
    name: d.name,
    kind: d.v.org.kind ?? '·',
    trigger: d.trigger_id ?? '·',
    dated: d.dated ?? '·',
    why: truncate(d.v.kills[0]?.reason ?? d.v.warns[0]?.reason
      ?? (d.v.org.kind ? '' : d.v.unread ? 'could not read their site'
        : 'site read, kind undecided'), 52),
    ppl: `${d.v.worth.length}/${d.v.people.length}`,
  })), [
    { key: 'verdict', label: '', width: 7 },
    { key: 'name', label: 'FIRM', width: 26 },
    { key: 'kind', label: 'KIND', width: 13 },
    { key: 'trigger', label: 'TRIGGER', width: 26 },
    { key: 'dated', label: 'DATED', width: 10 },
    { key: 'ppl', label: 'BUY/ALL', width: 7, align: 'right' },
    { key: 'why', label: 'WHY', width: 52 },
  ]));

  if (blocked.length) {
    console.log(`\n${bold('No domain, so not vetted')} — the extractor withholds one unless ` +
      'confident, and a wrong domain enriches another company entirely:');
    for (const b of blocked) {
      console.log(dim(`  npm run lead -- vet --id ${b.id} --name "${b.name}" --domain <domain>` +
        `${b.vertical ? ` --vertical ${b.vertical}` : ''}`));
    }
  }

  if (unknown.length) {
    console.log(`\n${bold(`${unknown.length} passed their gates and are STILL INVISIBLE`)} — ` +
      'enrich could not establish a kind, and rank skips a firm without one. ' +
      'Set it by hand, or re-run: the classification is not deterministic.');
    for (const d of unknown) {
      console.log(dim(`  npm run lead -- vet --id ${d.id} --name "${d.name}" ` +
        `--domain ${d.domain} --kind end_client` +
        `${d.vertical ? ` --vertical ${d.vertical}` : ''}`));
    }
  }

  const worthLooking = live.filter((d) => d.v.worth.length);
  if (worthLooking.length) {
    console.log(`\n${bold('These name someone in a buying seat')} — now a profile lookup pays:`);
    for (const d of worthLooking) {
      for (const p of d.v.worth.slice(0, 3)) {
        console.log(dim(`  ${d.name}: ${p.name} — ${truncate(p.title ?? '', 40)}`));
      }
    }
  }
  console.log(dim(`\n${live.length} firm(s) now carry a kind, so gate and rank see them. ` +
    `${killed.length} killed, ${unknown.length} undecided, ${blocked.length} lacking a domain.` +
    (live.length ? '\nNext: npm run rank && npm run dash' : '')));
}

const matchesTitle = (title, patterns) => {
  const hay = ` ${String(title ?? '').toLowerCase()} `;
  return patterns.some((t) => hay.includes(String(t).toLowerCase()));
};

function loadTargetingSafe(cfg) {
  try { return loadTargetingFn(cfg); } catch { return { live: [], verticals: [] }; }
}

// Address patterns, most common first. A firm that publishes one address has
// effectively published all of them.
const PATTERNS = [
  { id: 'first.last', fn: (f, l) => `${f}.${l}` },
  { id: 'first',      fn: (f) => f },
  { id: 'flast',      fn: (f, l) => `${f[0]}${l}` },
  { id: 'firstl',     fn: (f, l) => `${f}${l[0]}` },
  { id: 'first_last', fn: (f, l) => `${f}_${l}` },
  { id: 'firstlast',  fn: (f, l) => `${f}${l}` },
  { id: 'lastf',      fn: (f, l) => `${l}${f[0]}` },
];


/**
 * Pull a bare address out of whatever string holds it. The seed's guesses carry
 * the operator's own annotations — "jane.doe@example.com (first.last@ pattern)" —
 * which are useful to a human and useless to a matcher.
 */
const bareEmail = (v) => String(v ?? '').match(/[\w.+_-]+@[\w.-]+\.[a-z]{2,}/i)?.[0] ?? null;
// Whether an address plausibly belongs to this person: a name of three or more
// letters in it, or first initial plus surname, or initials. Null otherwise.
export function ownEmail(email, name) {
  if (!email) return null;
  const local = String(email).split('@')[0].toLowerCase().replace(/[^a-z]/g, '');
  if (/^(info|inquiries|inquiry|contact|hello|sales|admin|office|support|team|careers|jobs|hr|press|media)$/.test(local)) return null;
  const w = String(name ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z ]/g, ' ').split(/\s+/).filter((x) => x.length > 1);
  if (!w.length) return null;
  const first = w[0]; const last = w[w.length - 1];
  const fits = w.some((x) => x.length >= 3 && local.includes(x))
    || (local.startsWith(first[0]) && local.includes(last.slice(0, 4)))
    || local === w.map((x) => x[0]).join('') || local === first;
  return fits ? email : null;
}

/** Which pattern produces `email` for `name`, or null. */
function inferPattern(name, email) {
  const p = nameParts(name);
  const local = bareEmail(email)?.split('@')[0]?.toLowerCase();
  if (!p || !local) return null;
  return PATTERNS.find((x) => x.fn(p.first, p.last) === local)?.id ?? null;
}

/**
 * Derive a firm's address pattern from any address already known there, then
 * apply it to everyone else named at that firm.
 *
 * No API and no purchase: one confirmed address at a firm gives you the rest.
 * Results are written to `email_guess`, NEVER to `email` — the schema has
 * carried that distinction since day one ("unverified pattern guess, never
 * treated as fact"), and the ranking scores a guess below a known address
 * because a bounced note is worse than no note.
 *
 *   npm run lead -- emails --org capstreet [--example "Jane Doe:jdoe@firm.com"]
 */
async function emails(db, args) {
  const orgId = requireArg(args, 'org', 'emails');
  const org = db.prepare('SELECT * FROM orgs WHERE id = ?').get(orgId);
  if (!org) throw new Error(`no org "${orgId}"`);
  if (!org.domain) throw new Error(`${org.name} has no domain on file; add one with add-org --domain`);
  // THE WEBSITE IS NOT ALWAYS THE MAIL DOMAIN. On 2026-09-30 a note to an
  // insurer's CIO went to its website's domain, which has no MX record and
  // receives no mail at all; the firm's mail runs on a sibling domain its site
  // publishes a contact address at. An example address names the real mail
  // domain, so it wins over the website's.
  const exampleDomain = args.example && args.example !== true
    ? (String(args.example).split(':')[1] ?? '').trim().split('@')[1]?.toLowerCase() : null;
  const domain = exampleDomain || String(org.domain).replace(/^www\./, '');
  // A DOMAIN THAT RECEIVES NO MAIL gets no guesses: every one would fail to
  // deliver, and a bounce reads as a dead prospect. A DNS lookup, nothing sent.
  const { promises: dns } = await import('node:dns');
  const mx = await dns.resolveMx(domain).catch(() => []);
  if (!mx.length) {
    console.log(heading(`${org.name} — ${domain} receives no email`));
    console.log(`  It has no MX record, so any address there would fail to deliver.`);
    console.log(dim('  Find the domain its mail really uses (a contact address on its own site usually names it),'));
    console.log(dim(`  then:  npm run lead -- emails --org ${orgId} --example "Jane Doe:jdoe@<mail domain>"`));
    return;
  }

  const people = db.prepare('SELECT * FROM people WHERE org_id = ?').all(orgId);
  // VERIFIED ADDRESSES FIRST, ALWAYS. The first version took whichever person
  // happened to have an address of either kind, which let a guess win on nothing
  // but row order — and then printed that guess as the basis for the pattern, as
  // if it were evidence. It was self-confirming: run this once from an unverified
  // example and every later run re-derives the same pattern from its own previous
  // output and reports it as confirmed. The pattern could never be falsified.
  // A guess is still worth working from when it is all there is, but it is now
  // used last and labelled as what it is.
  const withAddr = (col) => people.filter((p) => bareEmail(p[col]))
    .map((p) => ({ ...p, addr: bareEmail(p[col]), verified: col === 'email' }));
  const known = [...withAddr('email'), ...withAddr('email_guess')];

  // An operator-supplied example beats inference — one real address is enough.
  let pattern = null;
  let basis = null;
  if (args.example && args.example !== true) {
    const [nm, em] = String(args.example).split(':');
    pattern = inferPattern(nm, em);
    basis = `the example you gave (${nm?.trim()} = ${em?.trim()})`;
    if (!pattern) throw new Error(`could not match "${em}" to any known pattern for "${nm}"`);
  } else {
    for (const p of known) {
      const hit = inferPattern(p.name, p.addr);
      if (hit) {
        pattern = hit;
        basis = `${p.name} <${p.addr}>${p.verified ? '' : ' — ITSELF A GUESS'}`;
        break;
      }
    }
  }

  if (!pattern) {
    console.log(heading(`${org.name} — no pattern to work from`));
    console.log(`  ${known.length} address(es) on file at this firm, none matching a known shape.`);
    console.log(dim('  Supply one and every other name at the firm follows:'));
    console.log(dim(`    npm run lead -- emails --org ${orgId} --example "Jane Doe:jdoe@${domain}"`));
    console.log(dim('\n  One address is usually findable: a press contact, a conference bio, a ' +
      'filing signature, or the firm\'s own contact page.'));
    return;
  }

  const shape = PATTERNS.find((x) => x.id === pattern);
  const upd = db.prepare('UPDATE people SET email_guess = ? WHERE id = ?');
  const rows = [];
  for (const p of people) {
    const have = bareEmail(p.email);
    if (have) { rows.push({ p, addr: have, state: 'known' }); continue; }
    const parts = nameParts(p.name);
    if (!parts) { rows.push({ p, addr: '—', state: 'no surname' }); continue; }
    const addr = `${shape.fn(parts.first, parts.last)}@${domain}`;
    upd.run(addr, p.id);
    // A surname particle may be a middle name, and a middle name may be half
    // of the given name: show the other readings.
    const others = [parts.alt && shape.fn(parts.first, parts.alt),
      parts.altFirst && shape.fn(parts.altFirst, parts.last)].filter(Boolean);
    rows.push({ p, addr, state: others.length
      ? `guess; or ${others.map((x) => `${x}@`).join(' or ')}` : 'guess' });
  }

  console.log(heading(`${org.name} — pattern "${pattern}" from ${basis}`));
  if (/ITSELF A GUESS/.test(basis)) {
    console.log(dim('  Nothing at this firm is verified, so the whole column below rests on an ' +
      'assumption about one name. Find one real address before sending.'));
  }
  console.log(table(rows.map((r) => ({
    name: r.p.name, title: truncate(r.p.title ?? '', 34),
    addr: r.addr, state: r.state,
  })), [
    { key: 'name', label: 'NAME', width: 24 }, { key: 'title', label: 'TITLE', width: 36 },
    { key: 'addr', label: 'ADDRESS', width: 34 }, { key: 'state', label: '', width: 28 },
  ]));
  console.log(dim(`\n${rows.filter((r) => r.state.startsWith('guess')).length} written to email_guess, ` +
    'not to email. A guess raises reachability but is scored below a verified address, ' +
    'because a bounce costs more than a delay.'));
  console.log(dim('Verify before sending — most mail providers accept a probe, and a firm\'s ' +
    'contact form will often confirm the shape.'));
}

function list(db, args) {
  const filter = args.vertical && args.vertical !== true ? String(args.vertical) : null;
  const rows = db.prepare(`
    SELECT o.id, o.name, o.domain,
           (SELECT group_concat(vertical_id, ' ') FROM org_verticals WHERE org_id = o.id) AS verticals,
           (SELECT COUNT(*) FROM people   WHERE org_id = o.id) AS people,
           (SELECT COUNT(*) FROM evidence WHERE org_id = o.id
              AND provenance = 'operator_supplied') AS pasted,
           (SELECT COUNT(*) FROM outreach WHERE org_id = o.id) AS sent
    FROM orgs o
    WHERE o.seeded = 0 AND (o.source LIKE 'operator%' OR ? IS NULL)
    ORDER BY o.first_seen DESC, o.name`).all(filter);

  const shown = filter ? rows.filter((r) => (r.verticals ?? '').includes(filter)) : rows;
  console.log(heading(`LEADS (${shown.length})`));
  if (!shown.length) {
    console.log('None yet. Add one:\n  npm run lead -- add-org --name "Firm Name" ' +
      '--domain firm.com --vertical hedge_fund_ai_ramp');
    return;
  }
  console.log(table(shown.map((r) => ({
    id: r.id, name: r.name, domain: r.domain ?? '·',
    vertical: r.verticals ?? '·',
    people: String(r.people), pasted: String(r.pasted), sent: String(r.sent),
  })), [
    { key: 'id', label: 'ID', width: 28 },
    { key: 'name', label: 'FIRM', width: 34 },
    { key: 'domain', label: 'DOMAIN', width: 24 },
    { key: 'vertical', label: 'THESIS', width: 26 },
    { key: 'people', label: 'PPL', width: 4, align: 'right' },
    { key: 'pasted', label: 'PASTED', width: 6, align: 'right' },
    { key: 'sent', label: 'SENT', width: 4, align: 'right' },
  ]));
}

// Pages a firm puts an address on, most likely first. Contact pages carry role
// addresses; press releases carry PERSONAL ones, which are the only kind that
// reveals a pattern.
const ADDRESS_PATHS = [
  '/contact', '/contact-us', '/contactus', '/about/contact', '/about-us/contact',
  '/team', '/who-we-are', '/people', '/about', '/about-us',
];

// info@ tells you the domain accepts mail and nothing about how it names people.
const ROLE_LOCALS = new Set([
  'info', 'press', 'media', 'contact', 'hello', 'hi', 'careers', 'jobs',
  'recruiting', 'support', 'help', 'sales', 'admin', 'office', 'general',
  'enquiries', 'inquiries', 'legal', 'privacy', 'compliance', 'marketing',
  'newsletter', 'no-reply', 'noreply', 'donotreply', 'webmaster', 'ir',
  'investors', 'investorrelations', 'security', 'abuse', 'billing', 'accounts',
  'connect', 'team', 'reception', 'mail', 'email', 'firm', 'newbusiness',
  'businessdevelopment', 'partnerships', 'events', 'subscribe', 'rsvp', 'hr',
]);

/**
 * Cloudflare's email obfuscation, decoded.
 *
 * Not a nicety. On 2026-09-09 a press release DISPLAYED "jdoe@firm.com"
 * while the protected payload decoded to an address at an outside PR agency. Trusting the visible text would have "confirmed" the firm's address
 * pattern with an address that does not exist at the firm, and written a wrong
 * guess onto every colleague. Read the payload, never the label.
 */
function decodeCfEmail(hex) {
  if (!/^[0-9a-f]{4,}$/i.test(hex) || hex.length % 2) return null;
  const key = parseInt(hex.slice(0, 2), 16);
  let out = '';
  for (let i = 2; i < hex.length; i += 2) {
    out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  }
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(out) ? out.toLowerCase() : null;
}

/** Every address on one page at this domain, with the name written beside it. */
function addressesOnPage(html, text, domain) {
  const found = new Map();
  const at = domain.replace(/^www\./, '').toLowerCase();
  const add = (addr, name) => {
    if (!addr) return;
    const [local, host] = addr.toLowerCase().split('@');
    if (host !== at) return;                       // another firm's address
    if (!found.has(addr) || (name && !found.get(addr))) found.set(addr, name ?? null);
  };

  for (const m of html.matchAll(/data-cfemail="([0-9a-f]+)"/gi)) add(decodeCfEmail(m[1]));
  for (const m of html.matchAll(/email-protection#([0-9a-f]+)/gi)) add(decodeCfEmail(m[1]));

  // A name written within ~90 characters before the address is almost always
  // whose address it is: "Jane Doe, 1-555-010-0000, jdoe@firm.com".
  const NAME = /([A-Z][a-z]+(?:[- ][A-Z][a-z]+)?\s+[A-Z][a-z'’]+)/;
  for (const m of text.matchAll(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi)) {
    const before = text.slice(Math.max(0, m.index - 90), m.index);
    add(m[0], NAME.exec(before)?.[1] ?? null);
  }
  // A decoded address arrives with no text around it — Cloudflare replaced the
  // label — so proximity cannot name it. Work backwards instead: take every name
  // written anywhere on the page and ask which one GENERATES this local part
  // under some known pattern. "jdoe" plus a "Jane Doe" on the page is
  // flast, and the match is checkable rather than guessed. Ambiguity is left
  // unnamed: two names that both generate it name nobody.
  const onPage = [...new Set([...text.matchAll(
    /\b([A-Z][a-z]{1,15}(?:[- ][A-Z][a-z]{1,15})?)\s+([A-Z][a-z'’]{1,19})\b/g)]
    .map((m) => `${m[1]} ${m[2]}`))];
  for (const [addr, name] of found) {
    if (name) continue;
    const hits = onPage.filter((n) => inferPattern(n, addr));
    if (hits.length === 1) found.set(addr, hits[0]);
  }

  return [...found].map(([addr, name]) => ({ addr, name }));
}

/**
 * Find one real address at a firm, so the pattern can fill in everyone else.
 *
 * The binding constraint in this system is not who to write to, it is how to
 * reach them: 302 people on file, two addresses. Seven firms carry a live dated
 * trigger and not one has a reachable person. A global law firm ranks third with
 * twenty-five named people, a Global Chair and a CIO among them, and no way to
 * write to any of them.
 *
 * The work is mechanical — it was done by hand for one PE firm in twenty minutes,
 * reading their newsroom until a personal address appeared, then applying the
 * shape to everyone. This does that. It finds nothing at a firm that publishes
 * nothing, which is a true answer and common at large banks and law firms.
 */
async function addresses(db, cfg, args) {
  // --all runs every firm that has a rankable person and no address for anyone
  // there. One address unblocks the whole firm, so the unit of work is the firm.
  if (args.all) {
    const rows = db.prepare(`
      SELECT DISTINCT o.id, o.name FROM person_scores ps
        JOIN people p ON p.id = ps.person_id
        JOIN orgs o   ON o.id = ps.org_id
       WHERE ps.run_id = (SELECT MAX(run_id) FROM person_scores)
         AND ps.authority >= 0.5 AND o.domain IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM people q WHERE q.org_id = o.id
                          AND (q.email IS NOT NULL OR q.email_guess IS NOT NULL))
       ORDER BY o.name`).all();
    const limit = num(args.limit) ?? Infinity;
    const todo = rows.slice(0, limit);
    console.log(heading(`${todo.length} firm(s) with someone worth writing to and no way to`));
    let got = 0;
    for (const [i, r] of todo.entries()) {
      console.log(dim(`\n[${i + 1}/${todo.length}] ${r.name}`));
      await addresses(db, cfg, { ...args, all: false, org: r.id });
      const n = db.prepare(`SELECT COUNT(*) c FROM people
        WHERE org_id = ? AND email_guess IS NOT NULL`).get(r.id).c;
      if (n) got += 1;
    }
    console.log(heading(`${got} of ${todo.length} firm(s) now have addresses`));
    return;
  }
  const orgId = requireArg(args, 'org', 'addresses');
  const org = db.prepare('SELECT * FROM orgs WHERE id = ?').get(orgId);
  if (!org) throw new Error(`no org "${orgId}"`);
  if (!org.domain) throw new Error(`${org.name} has no domain on file; add one with add-org --domain`);
  const domain = String(org.domain).replace(/^https?:\/\//, '').replace(/\/$/, '');
  const base = `https://${domain}`;

  const { fetchPage, discoverNewsLinks, extractText, NEWS_PATHS } =
    await import('./sources/web.mjs');

  db.prepare('UPDATE orgs SET addresses_checked_at = ? WHERE id = ?').run(new Date().toISOString(), orgId);
  console.log(heading(`${org.name} — looking for one real address`));
  console.log(dim(`${base}, their own pages only, robots respected.\n`));

  const home = await fetchPage(base);
  if (!home.ok) console.log(dim(`  ${base} — ${home.status ?? 'unreachable'}`));
  const linked = home.ok ? discoverNewsLinks(home.html, home.url).map((l) => l.url) : [];
  const urls = [...new Set([
    base,
    ...ADDRESS_PATHS.map((x) => `${base}${x}`),
    ...linked,
    ...NEWS_PATHS.map((x) => `${base}${x}`),
  ])];

  const MAX = Number(args.pages && args.pages !== true ? args.pages : 14);
  const hits = [];
  let read = 0;
  for (const url of urls) {
    if (read >= MAX) break;
    const r = url === base && home.ok ? home : await fetchPage(url);
    if (!r.ok || !r.html) continue;
    read += 1;
    const text = r.text ?? extractText(r.html);
    for (const h of addressesOnPage(r.html, text, domain)) {
      hits.push({ ...h, url: r.url ?? url });
    }
  }

  // THE FIRM'S OWN SITE IS THE WRONG PLACE, and eight firms proved it: two law
  // firms, two investment firms and a hedge fund publish no address at all;
  // others publish only connect@ or HR@. Role addresses, all of them, which
  // reveal nothing about how a firm names people.
  //
  // PRESS RELEASES are where a personal address appears, because a media contact
  // has to be a person. The only personal address recovered that day came off
  // a wire release, not the firm's own site. So when the site yields no named
  // address, ask the news index for one. Costs a Tavily credit and is skipped
  // entirely when the site already answered.
  // USABLE, not merely named. "ClaimSolutions@insurer.com" picked up the
  // words "Claim Solutions" sitting beside it, which looks like a name, is not
  // one, and suppressed the press search that would have found a real address.
  // The test is whether a pattern can actually be DERIVED from it — that is the
  // only thing the address is wanted for, and role addresses cannot be enumerated.
  //
  // A KNOWN PERSON, not merely a name-shaped label. Added 2026-10-01: the same
  // failure as ClaimSolutions@, one level up. A contact page listing
  // "Auto Phone ... auto@" and "Claims Phone ... claims@" read as two people
  // called Auto and Claims, voted "first", and wrote russell@ and bryan@ onto
  // twelve executives. A blog's "Lender Support <lendersupport@>" voted
  // "firstlast" the same way. Every one of those guesses was made up, and a made-up address
  // bounces in silence. A label can generate its own address under SOME pattern
  // by construction, so the only test a label cannot pass is whether the name
  // belongs to someone already on file at this firm. Anyone else is printed
  // for the operator to confirm with --example, never applied automatically.
  const knownHere = new Set(db.prepare('SELECT name FROM people WHERE org_id = ?').all(orgId)
    .map((p) => nameParts(p.name)).filter(Boolean).map((p) => `${p.first} ${p.last}`));
  const isKnown = (name) => { const p = nameParts(name); return Boolean(p) && knownHere.has(`${p.first} ${p.last}`); };
  const named = () => hits.some((h) => h.name && isKnown(h.name) && inferPattern(h.name, h.addr));
  if (!named() && !args['no-press']) {
    const { searchNews, creditsUsed } = await import('./sources/tavily.mjs');
    const q = `"${org.name}" "media contact" OR "press contact" "@${domain}"`;
    console.log(dim(`  nothing named on their site — asking the news index:\n    ${q}`));
    const { results, error } = await searchNews(q, { maxResults: 6 });
    tavilySpent = creditsUsed();
    if (error) console.log(dim(`    ${error}`));
    for (const r of results ?? []) {
      const page = await fetchPage(r.url);
      if (!page.ok || !page.html) continue;
      read += 1;
      const text = page.text ?? extractText(page.html);
      for (const h of addressesOnPage(page.html, text, domain)) {
        hits.push({ ...h, url: page.url ?? r.url });
      }
    }
  }

  const seen = new Map();
  for (const h of hits) if (!seen.has(h.addr) || (h.name && !seen.get(h.addr).name)) seen.set(h.addr, h);
  const all = [...seen.values()];
  const role = all.filter((h) => ROLE_LOCALS.has(h.addr.split('@')[0]));
  const personal = all.filter((h) => !ROLE_LOCALS.has(h.addr.split('@')[0]));

  console.log(dim(`  ${read} page(s) read, ${all.length} address(es) at ${domain}\n`));
  if (!all.length) {
    console.log('None published. Common at large firms, and a true answer rather than a failure.');
    console.log(dim('  Supply one yourself and every name at the firm follows:\n' +
      `    npm run lead -- emails --org ${orgId} --example "Jane Doe:jdoe@${domain}"`));
    return;
  }

  if (role.length) {
    console.log(`${bold('Role addresses')} ${dim('— reach a person, reveal no pattern')}`);
    for (const h of role) console.log(`  ${h.addr.padEnd(34)} ${dim(truncate(h.url, 60))}`);
  }

  // A pattern needs a NAME beside an address. Vote across every pair found.
  const votes = new Map();
  const evidence = [];
  const unconfirmed = [];
  for (const h of personal) {
    if (!h.name) continue;
    if (!isKnown(h.name)) { if (inferPattern(h.name, h.addr)) unconfirmed.push(h); continue; }
    const id = inferPattern(h.name, h.addr);
    if (!id) continue;
    votes.set(id, (votes.get(id) ?? 0) + 1);
    evidence.push({ ...h, pattern: id });
  }

  if (personal.length) {
    console.log(`\n${bold('Personal addresses')}`);
    for (const h of personal) {
      console.log(`  ${h.addr.padEnd(34)} ${(h.name ?? dim('no name beside it')).padEnd(24)} ` +
        dim(truncate(h.url, 52)));
    }
  }

  if (unconfirmed.length) {
    console.log(`\n${bold('Named, but not anyone on file here')} ${dim('— may be a label, not a person; not applied')}`);
    for (const h of unconfirmed) {
      console.log(`  ${h.addr.padEnd(34)} ${String(h.name).replace(/\s+/g, ' ').padEnd(24)} ${dim(truncate(h.url, 52))}`);
    }
    console.log(dim('  If one of these IS a person at the firm, confirm it and the pattern follows:\n' +
      `    npm run lead -- emails --org ${orgId} --example "${String(unconfirmed[0].name).replace(/\s+/g, ' ')}:${unconfirmed[0].addr}"`));
  }

  if (!evidence.length) {
    console.log(`\n${bold('No pattern could be inferred.')} An address needs the NAME of someone ` +
      'on file at this firm beside it before it says how the firm builds addresses.');
    if (personal.length) {
      console.log(dim('  If you can name one of the above, that is enough:\n' +
        `    npm run lead -- emails --org ${orgId} --example "Their Name:${personal[0].addr}"`));
    }
    return;
  }

  const best = [...votes].sort((a, b) => b[1] - a[1])[0][0];
  console.log(`\n${bold(`Pattern: ${best}`)} ${dim(`from ${votes.get(best)} named address(es)`)}`);
  for (const e of evidence.filter((x) => x.pattern === best)) {
    console.log(`  ${e.name} <${e.addr}>  ${dim(truncate(e.url, 56))}`);
  }
  if (votes.size > 1) {
    console.log(dim(`  ${votes.size} patterns disagree (` +
      `${[...votes].map(([k, n]) => `${k}:${n}`).join(', ')}). Largest wins; check it before sending.`));
  }

  const ev = evidence.find((x) => x.pattern === best);
  if (args.dry) {
    console.log(dim('\nDry run: nothing written. Drop --dry to apply, or run\n' +
      `    npm run lead -- emails --org ${orgId} --example "${ev.name}:${ev.addr}"`));
    return;
  }
  console.log(dim('\nApplying it to everyone named at this firm...\n'));
  await emails(db, { org: orgId, example: `${ev.name}:${ev.addr}` });
  console.log(dim(`\nSource for the pattern: ${ev.url}`));
}

const DOMAIN_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['domain', 'confidence', 'note'],
  properties: {
    domain: { type: ['string', 'null'], description: 'Bare hostname, no scheme, no path. Null if not found.' },
    confidence: { type: 'string', enum: ['high', 'low'] },
    note: { type: ['string', 'null'] },
    // THE SEARCH IS ALREADY HAPPENING. This step web-searches to find a firm's
    // own site, and a result that identifies the firm very often states its
    // size in the same breath. Asking costs nothing extra and fills the field
    // that both size gates need and neither could evaluate for three quarters
    // of the book.
    headcount_est: { type: ['integer', 'null'],
      description: 'Approximate employees, IF a search result stated it. Null otherwise.' },
    headcount_url: { type: ['string', 'null'],
      description: 'The URL that stated the headcount. Required if headcount_est is given — '
        + 'a number without a source is an estimate, and this field is for retrieved facts.' },
  },
};

/**
 * Resolve a firm name to its own website.
 *
 * Discovery names firms out of news articles and the extractor withholds a
 * domain unless it is confident, on purpose: `enrich` reads whatever domain it
 * is handed, so a wrong one describes a different company and every later
 * decision about this firm is made from that company's site. The result is that
 * three quarters of a discovery run cannot be vetted at all — 36 of 49 after the
 * last one.
 *
 * This closes that gap without loosening the rule, by VERIFYING rather than
 * trusting. The model proposes a domain; this code then fetches it and checks
 * the page actually names the firm. A proposal that fails the check is discarded
 * and the firm keeps no domain, which is the same state it was already in.
 *
 * Note what is different from `news --promote`: that search is pinned to one
 * domain handed over by this code. This one cannot be — the domain is the thing
 * being looked for — so the bound here is the verification, not the scope.
 */
/**
 * ENUMERATE BY SIZE, THEN LOOK FOR THE TRIGGER — the inverse of every other
 * discovery path here, and the one that reaches institutions too small to
 * announce anything.
 *
 * Everywhere else a firm is found by its trigger and a gate then judges its
 * size from a number nobody retrieved. Four sweeps on 2026-09-22 showed that
 * cannot work for a bank in this band: national news, the banking trade press,
 * vendor marketing and award programmes all return the largest institutions,
 * because announcing needs a communications function. The FDIC publishes total
 * assets quarterly by regulation, so the size is free, exact, and available
 * before the first fetch.
 *
 * Writes no signals and no people. These are FIRMS WITH A SIZE AND NOTHING
 * ELSE: they carry no `kind`, so gate and rank skip them until vetted, exactly
 * like a news candidate. The trigger, if there is one, is found afterwards by
 * `vet` and `enrich` reading each bank's own pages — which is where the only
 * small-bank signal anyone found all day actually lived.
 */
/**
 * PUBLIC COMPANIES THAT JUST BOUGHT AN OPERATING COMPANY (2026-11-12), from the
 * 8-K a public company must file under Item 2.01 within four business days of
 * closing (src/sources/edgar.mjs). Both outside reviewers named EDGAR as a free
 * source never built. Filters, in order of cost:
 *   1. the search's own fields: 8-K (not /A), Item 2.01, a US state, not a
 *      bank, insurer, REIT, fund or blank-check company (SIC 6000-6799);
 *   2. revenue the company reported in its last 10-K, inside icp's band;
 *   3. a cheap reader on the Item 2.01 passage (prompts/read-acquisition.md):
 *      the filer must be the BUYER, of an OPERATING company.
 * Survivors are filed like FDIC banks: no `kind` until vetted, a source naming
 * the filing, and a capital_event signal dated to the closing with the filing
 * as its evidence. A firm already in the book gets the signal only.
 */
async function edgar(db, cfg, args) {
  const { acquisitionFilings, annualRevenue, itemText } = await import('./sources/edgar.mjs');
  const ua = cfg.sources?.sec_edgar?.user_agent;
  if (!cfg.sources?.sec_edgar?.enabled) throw new Error('sources.sec_edgar.enabled is false in config/runtime.yml');
  const days = num(args.days) ?? 4;
  const end = localDate();
  const start = localDate(new Date(Date.now() - days * 864e5));
  const floor = cfg.icp?.revenue_floor_usd ?? 5e7;
  const ceiling = cfg.icp?.revenue_ceiling_usd ?? 3e9;
  const targeting = loadTargetingSafe(cfg);

  const filings = await acquisitionFilings(ua, start, end);
  console.log(heading(`SEC 8-K Item 2.01 · ${start} to ${end}`));
  console.log(dim(`${filings.length} companies filed a completed acquisition or disposal.`));

  const usState = (s) => /^[A-Z]{2}$/.test(String(s ?? ''));
  const financial = (sic) => sic >= 6000 && sic <= 6799;
  const pass1 = filings.filter((f) => usState(f.state) && !financial(f.sic));
  const sized = [];
  for (const f of pass1) {
    const r = await annualRevenue(ua, f.cik);
    if (r && r.usd >= floor && r.usd <= ceiling) sized.push({ ...f, revenue: r });
    else console.log(dim(`  out of band: ${f.name} (${r ? `$${(r.usd / 1e6).toFixed(0)}M` : 'no revenue reported'})`));
  }
  console.log(dim(`${pass1.length} US and not financial; ${sized.length} inside $${floor / 1e6}M to $${ceiling / 1e9}bn revenue.`));

  const SCHEMA = { type: 'object', additionalProperties: false,
    required: ['role', 'operating_company', 'what', 'closed_on', 'claim'],
    properties: { role: { type: 'string', enum: ['acquirer', 'acquired', 'seller', 'other'] },
      operating_company: { type: 'boolean' }, what: { type: 'string' },
      closed_on: { type: 'string' }, claim: { type: 'string' } } };
  const runId = args.dry ? null : startRun(db, 'edgar', { model: cfg.models.cheap, notes: `${start}..${end}` });
  const key = (n) => String(n).toLowerCase()
    .replace(/\b(inc|corp|corporation|co|ltd|llc|plc|holdings?|group)\b/g, '').replace(/[^a-z0-9]/g, '');
  const seen = new Map(db.prepare('SELECT id, name FROM orgs').all().map((o) => [key(o.name), o.id]));
  const insEv = db.prepare(`INSERT INTO evidence (org_id, kind, claim, source_url, retrieved_at, provenance)
    VALUES (?, 'regulatory_filing', ?, ?, ?, 'retrieved')
    ON CONFLICT(org_id, kind, source_url, claim) DO UPDATE SET retrieved_at = excluded.retrieved_at
    RETURNING id`);
  const insSig = db.prepare(`INSERT INTO signals (org_id, trigger_id, detected_at, decays_at, weight, evidence_id)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(org_id, trigger_id, evidence_id) DO NOTHING`);
  const trig = cfg.triggers.find((t) => t.id === 'capital_event');
  const plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  let filed = 0, cost = 0;
  for (const f of sized) {
    const text = await itemText(ua, f.url);
    if (!text) continue;
    const r = await complete(db, runId, { model: cfg.models.cheap, maxTokens: 800, thinking: false, effort: 'low',
      schema: SCHEMA, system: promptBody('prompts/read-acquisition.md'),
      messages: [{ role: 'user', content: `Filer: ${f.name}\nFiled: ${f.filed}\n\n${text}` }] });
    cost += r.cost_usd ?? 0;
    const d = r.data;
    const keep = d?.role === 'acquirer' && d.operating_company;
    console.log(`  ${keep ? bold('FILE') : dim('skip')} ${f.name} · $${(f.revenue.usd / 1e6).toFixed(0)}M · ${d?.role ?? '?'}`
      + `${d?.operating_company ? '' : ', not an operating company'} · ${d?.what ?? ''}`);
    if (!keep || args.dry) continue;
    const id = seen.get(key(f.name)) ?? addOrg(db, cfg, targeting, {
      name: f.name, id: slugify(f.name), revenue: String(f.revenue.usd), hq: f.location ?? f.state,
      source: `SEC 8-K Item 2.01, filed ${f.filed}`, quiet: true });
    seen.set(key(f.name), id);
    const at = /^\d{4}-\d{2}-\d{2}$/.test(d.closed_on) ? d.closed_on : f.filed;
    const ev = insEv.get(id, d.claim, f.url, new Date().toISOString());
    insSig.run(id, 'capital_event', at, plus(at, trig?.decay_days ?? 365), trig?.weight ?? 1, ev.id);
    filed += 1;
  }
  if (runId) finishRun(db, runId, { cost_usd: cost });
  console.log(dim(`\n${filed} acquisition(s) filed${args.dry ? ' (DRY RUN, nothing written)' : ''} · reader $${cost.toFixed(3)}. `
    + 'New firms carry no `kind` until vetted: npm run lead -- vet --candidates'));
  if (!args['no-appointments']) await edgarAppointments(db, cfg, args, { ua, start, end, floor, ceiling, targeting, seen, key, usState, financial });
}

/**
 * NEW OFFICERS, from 8-K Item 5.02 (added 2026-11-18). The operator asked to
 * boost the 8-K source after it rated 3 or better more often than any
 * firm-first route but one. A public company names a new principal executive,
 * financial or operating officer within four business days, and the filing
 * names the person and the date. Which titles count is one business's call,
 * so it is config: sources.sec_edgar.appointment_titles, a pattern; unset,
 * every officer. Interim and acting officers are left out: they hold a chair,
 * they do not set its priorities. Each person is stored with the filing as
 * their evidence, and the judge reads it like any other.
 */
async function edgarAppointments(db, cfg, args, { ua, start, end, floor, ceiling, targeting, seen, key, usState, financial }) {
  const { appointmentFilings, annualRevenue, itemText } = await import('./sources/edgar.mjs');
  const titles = cfg.sources?.sec_edgar?.appointment_titles;
  const wanted = titles ? new RegExp(titles, 'i') : null;
  const apps = (await appointmentFilings(ua, start, end, { max: 500 })).filter((f) => usState(f.state) && !financial(f.sic));
  console.log(heading(`SEC 8-K Item 5.02 · ${start} to ${end}`));
  const inBand = [];
  for (const f of apps) {
    const r = await annualRevenue(ua, f.cik);
    if (r && r.usd >= floor && r.usd <= ceiling) inBand.push({ ...f, revenue: r });
  }
  console.log(dim(`${apps.length} US, non-financial companies filed officer changes; ${inBand.length} inside the revenue band.`));
  const SCHEMA = { type: 'object', additionalProperties: false, required: ['appointed'],
    properties: { appointed: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['name', 'title', 'interim', 'from_outside', 'effective_on', 'claim'],
      properties: { name: { type: 'string' }, title: { type: 'string' }, interim: { type: 'boolean' },
        from_outside: { type: 'boolean' }, effective_on: { type: 'string' }, claim: { type: 'string' } } } } } };
  const runId = args.dry ? null : startRun(db, 'edgar-appointments', { model: cfg.models.cheap, notes: `${start}..${end}` });
  const insEv = db.prepare(`INSERT INTO evidence (org_id, person_id, kind, claim, source_url, retrieved_at, provenance)
    VALUES (?, ?, 'regulatory_filing', ?, ?, ?, 'retrieved') ON CONFLICT(org_id, kind, source_url, claim) DO NOTHING`);
  let named = 0, cost = 0;
  for (const f of inBand) {
    const text = await itemText(ua, f.url, { item: '5.02' });
    if (!text) continue;
    // 4000, not 1200 (2026-12-01): a filing naming several officers, each with
    // a claim, ran past 1200 and came back cut off mid-string, which failed the
    // morning step twice. And one unreadable filing is skipped, not fatal.
    let r;
    try {
      r = await complete(db, runId, { model: cfg.models.cheap, maxTokens: 4000, thinking: false, effort: 'low',
        schema: SCHEMA, system: promptBody('prompts/read-appointment.md'),
        messages: [{ role: 'user', content: `Filer: ${f.name}\nFiled: ${f.filed}\n\n${text}` }] });
    } catch (e) {
      console.log(dim(`  skipped ${f.name}: ${String(e.message).slice(0, 120)}`));
      continue;
    }
    cost += r.cost_usd ?? 0;
    const keep = (r.data?.appointed ?? []).filter((a) => a.name?.trim() && !a.interim && (!wanted || wanted.test(a.title ?? '')));
    for (const a of keep) {
      console.log(`  ${bold('NAME')} ${a.name} · ${a.title} · ${f.name} · $${(f.revenue.usd / 1e6).toFixed(0)}M${a.from_outside ? ' · from outside' : ''}`);
    }
    if (!keep.length || args.dry) continue;
    const orgId = seen.get(key(f.name)) ?? addOrg(db, cfg, targeting, {
      name: f.name, id: slugify(f.name), revenue: String(f.revenue.usd), hq: f.location ?? f.state,
      source: `SEC 8-K Item 5.02, filed ${f.filed}`, quiet: true });
    seen.set(key(f.name), orgId);
    for (const a of keep) {
      const known = samePersonOnFile(db, { name: a.name, title: a.title, orgId });
      const pid = known?.sameOrg ? known.id : slugify(a.name);
      if (!known?.sameOrg) {
        // The same slug already used by someone elsewhere: leave it, rather than file two people as one.
        if (db.prepare('SELECT 1 FROM people WHERE id = ?').get(pid)) continue;
        db.prepare('INSERT INTO people (id, org_id, name, title, notes) VALUES (?, ?, ?, ?, ?)')
          .run(pid, orgId, a.name.trim(), a.title.trim(), `Named in an SEC 8-K (Item 5.02), filed ${f.filed}: ${f.url}`);
      }
      insEv.run(orgId, pid, a.claim, f.url, new Date().toISOString());
      named += 1;
    }
  }
  if (runId) finishRun(db, runId, { cost_usd: cost });
  console.log(dim(`\n${named} officer(s) named${args.dry ? ' (DRY RUN, nothing written)' : ''} · reader $${cost.toFixed(3)}.`));
}

/**
 * TEAMS THAT JUST WON A RESEARCH AWARD (2026-12-07), from NSF's award API and
 * USAspending (src/sources/awards.mjs). A grant or research contract is money
 * that must be spent on a deadline, usually by a small team. Config, not code,
 * says what counts (sources.awards in runtime.yml): the keywords, the dollar
 * floors, and a plain statement of scope the reader checks the work against.
 * Filters, in order of cost:
 *   1. the APIs' own fields: started within --days, above the floor, US;
 *   2. an award already on file is not read again;
 *   3. a cheap reader (prompts/read-award.md): in scope, not classified, not a
 *      large prime, and not one investigator's grant that pays for students.
 * Survivors: the recipient is filed (no `kind` until vetted, as SEC firms are),
 * with a contract_award_won signal dated to the start and the award as its
 * evidence; an NSF award's principal investigator is filed as the person.
 */
async function awards(db, cfg, args) {
  const { nsfAwards, usaspendingAwards } = await import('./sources/awards.mjs');
  const c = cfg.sources?.awards;
  if (!c?.enabled) throw new Error('sources.awards.enabled is false or missing in config/runtime.yml');
  if (!c.scope || !(c.keywords ?? []).length) throw new Error('sources.awards needs scope and keywords in config/runtime.yml');
  const days = num(args.days) ?? 7;
  const limit = num(args.limit) ?? 40;
  const since = localDate(new Date(Date.now() - days * 864e5));
  const floorUni = c.min_usd_university ?? 1e6;
  const floorAny = Math.min(floorUni, c.min_usd_business ?? 25e4);
  const skip = c.exclude ? new RegExp(c.exclude, 'i') : null;

  // USAspending lags: agencies report an award weeks after it starts (Defense
  // about 90 days, by policy), and a
  // contract's description is a line, so topic words rarely match it. It gets
  // a longer lookback and its own terms (SBIR, STTR); NSF has the abstracts.
  const usaSince = new Date(Date.now() - (num(args['usa-days']) ?? c.usaspending_days ?? 150) * 864e5).toISOString().slice(0, 10);
  const pulls = [...c.keywords.map((k) => [nsfAwards, k, since]),
    ...(c.usaspending_keywords ?? ['SBIR', 'STTR']).map((k) => [usaspendingAwards, k, usaSince])];
  const found = new Map();
  for (const [fetcher, k, from] of pulls) {
    try {
      for (const a of await fetcher(k, from, { minUsd: floorAny })) if (!found.has(a.id)) found.set(a.id, a);
    } catch (e) { console.log(dim(`  ${fetcher.name} "${k}": ${String(e.message).slice(0, 100)}`)); }
  }
  // A university's award under its floor is dropped before anyone reads it.
  const uni = /universit|college|regents|institute of technology|research institute|higher education|observatory|research foundation|board of trustees|\bsuny\b/i;
  const onFile = new Set(db.prepare(`SELECT source_url FROM evidence WHERE kind = 'contract_award'`).all().map((r) => r.source_url));
  const fresh = [...found.values()].filter((a) => /^[A-Z]{2}$/.test(String(a.state ?? ''))
    && !onFile.has(a.url) && !(skip && skip.test(`${a.recipient} ${a.title} ${a.text}`))
    && !(uni.test(a.recipient) && a.usd < floorUni))
    .sort((x, y) => y.usd - x.usd);
  console.log(heading(`Research awards started ${since} or later`));
  console.log(dim(`${found.size} award(s) matched the keywords; ${fresh.length} new, US and not excluded; reading up to ${limit}.`));

  const SCHEMA = { type: 'object', additionalProperties: false,
    required: ['recipient_type', 'in_scope', 'team_scale', 'clearance_likely', 'what', 'claim'],
    properties: { recipient_type: { type: 'string', enum: ['small_business', 'university', 'large_firm', 'nonprofit', 'government', 'other'] },
      in_scope: { type: 'boolean' }, team_scale: { type: 'string', enum: ['center', 'project', 'single_pi', 'unclear'] },
      clearance_likely: { type: 'boolean' }, what: { type: 'string' }, claim: { type: 'string' } } };
  const runId = args.dry ? null : startRun(db, 'awards', { model: cfg.models.cheap, notes: `${since}.., ${fresh.length} new` });
  const targeting = loadTargetingSafe(cfg);
  const insEv = db.prepare(`INSERT INTO evidence (org_id, person_id, kind, claim, source_url, retrieved_at, provenance)
    VALUES (?, ?, 'contract_award', ?, ?, ?, 'retrieved')
    ON CONFLICT(org_id, kind, source_url, claim) DO UPDATE SET retrieved_at = excluded.retrieved_at RETURNING id`);
  const insSig = db.prepare(`INSERT INTO signals (org_id, trigger_id, detected_at, decays_at, weight, evidence_id)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(org_id, trigger_id, evidence_id) DO NOTHING`);
  const trig = cfg.triggers.find((t) => t.id === 'contract_award_won');
  const plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  // The APIs shout ("UNIVERSITY OF X", "ACME LLC"); file names as people write them.
  const SMALL = new Set(['of', 'at', 'and', 'the', 'for', 'in', 'on']);
  const titleCase = (s) => String(s).toLowerCase().replace(/[a-z][a-z']*/g, (w, i) =>
    (i > 0 && SMALL.has(w) ? w : ['llc', 'suny', 'usa'].includes(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)));
  let filed = 0, people = 0, cost = 0;
  for (const a of fresh.slice(0, limit)) {
    let r;
    try {
      r = await complete(db, runId, { model: cfg.models.cheap, maxTokens: 800, thinking: false, effort: 'low',
        schema: SCHEMA, system: promptBody('prompts/read-award.md'),
        messages: [{ role: 'user', content: `Operator's scope: ${c.scope}\n\nRecipient: ${a.recipient}\nFunder: ${a.agency}`
          + `\nProgram: ${a.program ?? ''}\nAmount: $${Math.round(a.usd).toLocaleString('en-US')}\nStart: ${a.start ?? ''}  End: ${a.end ?? ''}`
          + `\nTitle: ${a.title}\n\n${String(a.text).slice(0, 5000)}` }] });
    } catch (e) { console.log(dim(`  skipped ${a.recipient}: ${String(e.message).slice(0, 100)}`)); continue; }
    cost += r.cost_usd ?? 0;
    const d = r.data ?? {};
    // A nonprofit research institute carries a university's overhead, so it gets its floor too.
    const floor = ['university', 'nonprofit'].includes(d.recipient_type) ? floorUni : floorAny;
    const why = !d.in_scope ? 'out of scope' : d.clearance_likely ? 'clearance' : d.recipient_type === 'large_firm' ? 'large firm'
      : d.recipient_type === 'government' ? 'government'
      : d.team_scale === 'single_pi' && ['university', 'nonprofit'].includes(d.recipient_type) ? 'one investigator'
      : a.usd < floor ? 'under the floor' : null;
    console.log(`  ${why ? dim('skip') : bold('FILE')} ${titleCase(a.recipient)} · $${(a.usd / 1e6).toFixed(2)}M · ${a.source}`
      + ` · ${d.recipient_type ?? '?'}/${d.team_scale ?? '?'}${why ? ` · ${why}` : ''} · ${d.what ?? ''}`);
    if (why || args.dry) continue;
    // AT A UNIVERSITY OR INSTITUTE THE BUYER IS THE FUNDED GROUP, not the
    // institution (2026-12-07): filed under the whole university, the size
    // gate killed an investigator for the university's 20,000 staff, and vet
    // filed its president, its board and its Nobel laureates. The group is
    // the investigator's, sized by its award, and carries the institution's name.
    const groupOf = a.pi?.name && ['university', 'nonprofit'].includes(d.recipient_type);
    const name = groupOf ? `${a.pi.name.trim()} group, ${titleCase(a.recipient)}` : titleCase(a.recipient);
    const orgId = (groupOf ? null : orgIdFor(db, name, null)) ?? addOrg(db, cfg, targeting, {
      name, id: slugify(name), hq: [a.city && titleCase(a.city), a.state].filter(Boolean).join(', '),
      // The reader has already said what the recipient is, and every kept one
      // is a buyer of the work: without a kind, rank skips the org and its
      // investigator gets no card, and vet could not settle one for a
      // university or a six-person firm on the first run (2026-12-07).
      kind: 'end_client',
      source: `Federal award: ${a.source} ${a.id}, started ${a.start}`, quiet: true });
    // A FUNDED TEAM DOES THE WORK ITSELF (2026-12-07). The award pays its own
    // researchers to do the in-scope work, so the firm counts as staffed and
    // routes to the hourly pitch (hands on the funded work), not the fixed-price
    // build that assumes nobody in-house; drafts refused "no OFFER" without it.
    db.prepare(`UPDATE orgs SET staffs_capability = ? WHERE id = ?
                  AND (staffs_capability IS NULL OR TRIM(staffs_capability) = '')`)
      .run(`a federally funded research team doing the funded work itself (${a.source} ${a.id})`, orgId);
    let pid = null;
    if (a.pi?.name) {
      const known = samePersonOnFile(db, { name: a.pi.name, title: 'Principal Investigator', orgId });
      pid = known?.sameOrg ? known.id : slugify(a.pi.name);
      if (!known?.sameOrg) {
        if (db.prepare('SELECT 1 FROM people WHERE id = ?').get(pid)) pid = null;
        else {
          db.prepare('INSERT INTO people (id, org_id, name, title, email, notes) VALUES (?, ?, ?, ?, ?, ?)')
            .run(pid, orgId, a.pi.name.trim(), `Principal Investigator, ${truncate(String(a.title), 90)}`,
              a.pi.email || null, `Named as PI on ${a.source} award ${a.id}, started ${a.start}: ${a.url}`);
          people += 1;
        }
      }
    }
    const ev = insEv.get(orgId, pid, d.claim, a.url, new Date().toISOString());
    // THE ABSTRACT TOO (2026-12-07). The one-line claim names the topic and not
    // the aims, so a note could say only "your award" while the abstract said
    // what the team will build, test and benchmark: the very piece a note offers
    // to help with. Kept word for word, under the same source URL.
    // An NSF grant found through USAspending carries only its terse description
    // there; NSF's own API has the abstract (agency code 049 in the award id).
    const nsfId = String(a.url ?? '').match(/ASST_NON_(\d+)_049/)?.[1];
    if (nsfId && String(a.text ?? '').length < 400) {
      try {
        const r = await fetch(`https://api.nsf.gov/services/v1/awards/${nsfId}.json?printFields=abstractText`);
        a.text = (await r.json())?.response?.award?.[0]?.abstractText ?? a.text;
      } catch { /* keep the short description */ }
    }
    const abstract = String(a.text ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (abstract.length > 200) {
      insEv.get(orgId, pid, `Award abstract (${a.source} ${a.id}): ${truncate(abstract, 2400)}`, a.url, new Date().toISOString());
    }
    const at = /^\d{4}-\d{2}-\d{2}$/.test(a.start ?? '') ? a.start : localDate();
    insSig.run(orgId, 'contract_award_won', at, plus(at, trig?.decay_days ?? 180), trig?.weight ?? 3, ev.id);
    filed += 1;
  }
  if (runId) finishRun(db, runId, { cost_usd: cost });
  console.log(dim(`\n${filed} award(s) filed, ${people} investigator(s) added${args.dry ? ' (DRY RUN, nothing written)' : ''} · reader $${cost.toFixed(3)}.`));
}

/**
 * AWARD FIRMS WITH NO WEBSITE, PLACED FROM THEIR SAM.GOV REGISTRATION
 * (2026-12-07, src/sources/sam.mjs). Every federal awardee registers there,
 * stating its website and naming its business points of contact. A firm the
 * award feed filed with no domain gets the registered one, so vet can read its
 * site, and each named contact is filed as a person with the registration as
 * evidence. The key allows few calls a day: each call is counted in `runs`
 * (stage 'sam'), and the day's calls stop at sources.sam.daily_calls.
 */
async function sam(db, cfg, args) {
  const { samEntity } = await import('./sources/sam.mjs');
  const cap = num(args.limit) ?? cfg.sources?.sam?.daily_calls ?? 10;
  const today = localDate();
  const used = db.prepare(`SELECT COALESCE(SUM(n_in), 0) n FROM runs WHERE stage = 'sam' AND started_at >= ?`).get(today).n;
  const left = Math.max(0, cap - used);
  const todo = db.prepare(`SELECT id, name, hq FROM orgs WHERE source LIKE 'Federal award:%' AND name NOT LIKE '% group, %'
    AND (domain IS NULL OR TRIM(domain) = '') AND id NOT IN (SELECT org_id FROM evidence WHERE kind = 'registration')
    ORDER BY first_seen DESC`).all();
  console.log(heading('SAM.gov registrations for award firms with no website'));
  console.log(dim(`${todo.length} firm(s) waiting; ${used} of ${cap} calls used today, so up to ${left} now.`));
  if (!left || !todo.length) return;
  const runId = args.dry ? null : startRun(db, 'sam', { model: 'none', notes: today });
  const insEv = db.prepare(`INSERT INTO evidence (org_id, person_id, kind, claim, source_url, retrieved_at, provenance)
    VALUES (?, ?, 'registration', ?, ?, ?, 'retrieved') ON CONFLICT(org_id, kind, source_url, claim) DO NOTHING`);
  let calls = 0, placed = 0, named = 0;
  try {
    for (const o of todo.slice(0, left)) {
      const state = String(o.hq ?? '').match(/\b([A-Z]{2})$/)?.[1] ?? null;
      calls += 1;
      const e = await samEntity(process.env.SAM_API_KEY, o.name, state);
      if (!e) {
        console.log(dim(`  none  ${o.name}: no active registration under that name`));
        if (!args.dry) insEv.run(o.id, null, 'No active SAM.gov registration found under this name.', `https://sam.gov/search/?keywords=${encodeURIComponent(o.name)}`, new Date().toISOString());
        continue;
      }
      console.log(`  ${bold('found')} ${o.name} · ${e.domain ?? 'no website stated'} · ${e.people.map((p) => `${p.name}${p.title ? ` (${p.title})` : ''}`).join(', ') || 'no contacts named'}`);
      if (args.dry) continue;
      if (e.domain) { db.prepare('UPDATE orgs SET domain = ? WHERE id = ?').run(e.domain, o.id); placed += 1; }
      insEv.run(o.id, null, `${e.legalName} is registered in SAM.gov (UEI ${e.uei})${e.domain ? ` with website ${e.domain}` : ''}.`, e.url, new Date().toISOString());
      for (const p of e.people) {
        const known = samePersonOnFile(db, { name: p.name, title: p.title ?? '', orgId: o.id });
        if (known?.sameOrg) continue;
        const pid = slugify(p.name);
        if (db.prepare('SELECT 1 FROM people WHERE id = ?').get(pid)) continue;
        db.prepare('INSERT INTO people (id, org_id, name, title, notes) VALUES (?, ?, ?, ?, ?)')
          .run(pid, o.id, p.name, p.title, `Named as a business point of contact in ${e.legalName}'s SAM.gov registration: ${e.url}`);
        insEv.run(o.id, pid, `${p.name} is named as a business point of contact${p.title ? `, ${p.title},` : ''} in ${e.legalName}'s SAM.gov registration.`, e.url, new Date().toISOString());
        named += 1;
      }
    }
  } catch (err) {
    console.log(bold(`  stopped: ${err.message}`));
  } finally {
    if (runId) { db.prepare('UPDATE runs SET n_in = ? WHERE id = ?').run(calls, runId); finishRun(db, runId, { cost_usd: 0 }); }
  }
  console.log(dim(`\n${calls} call(s) · ${placed} website(s) found · ${named} contact(s) filed${args.dry ? ' (DRY RUN, nothing written)' : ''}. New sites are vetted next.`));
}

async function banks(db, cfg, args) {
  const { banksInBand } = await import('./sources/fdic.mjs');
  const state = args.state && args.state !== true ? String(args.state) : null;
  const bn = (v, dflt) => (num(v) != null ? num(v) * 1e9 : dflt);
  // Defaults come from the thesis rather than from here, so the band this
  // enumerates and the band the money gate accepts cannot drift apart.
  const targeting = loadTargetingSafe(cfg);
  // --thesis names the banking thesis the banks are filed under; it is one
  // business's id, so it comes from the command line, not from here.
  const thesisId = args.thesis && args.thesis !== true ? String(args.thesis) : null;
  if (!thesisId) throw new Error('banks needs --thesis <id>: the sectors.yml thesis to file the banks under.');
  const thesis = (targeting.verticals ?? []).find((v) => v.id === thesisId);
  if (!thesis) throw new Error(`no thesis "${thesisId}" in sectors.yml`);
  const min = bn(args.min, thesis?.money?.aum_floor_usd ?? 2e9);
  // The ceiling is the headcount ceiling expressed in assets: community and
  // regional banks run four to six million dollars of assets per employee, so
  // 5,000 people is roughly $25bn. Stated here because the gate cannot express
  // it — it has a headcount ceiling and the FDIC does not publish headcount.
  const max = bn(args.max, 25e9);

  const { banks: found, error, total } = await banksInBand(state, min, max);
  if (error) throw new Error(error);

  console.log(heading(`FDIC BankFind · ${state ?? 'all states'} · ` +
    `$${(min / 1e9).toFixed(1)}bn to $${(max / 1e9).toFixed(0)}bn`));
  console.log(dim(`${total} active insured institution(s) in the band. Assets are a quarterly ` +
    'regulatory filing, so this is a register and not a search: nothing here was found ' +
    'because it announced something.\n'));

  const seen = new Map(db.prepare('SELECT id, name FROM orgs').all()
    .map((o) => [String(o.name).toLowerCase().replace(/[^a-z0-9]/g, ''), o.id]));
  let added = 0, already = 0;
  for (const b of found) {
    const key = String(b.name).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (seen.has(key)) { already += 1; continue; }
    if (args.dry) { added += 1; continue; }
    addOrg(db, cfg, targeting, {
      name: b.name, id: slugify(b.name), domain: b.domain ?? undefined,
      vertical: thesisId,
      aum: b.assets_usd, hq: [b.city, b.state].filter(Boolean).join(', '),
      source: `FDIC BankFind, assets as of ${b.as_of ?? 'latest filing'}`,
      quiet: true,
    });
    added += 1;
  }
  const show = found.slice(0, 12);
  for (const b of show) {
    console.log(dim(`  ${String(b.name).slice(0, 34).padEnd(35)}` +
      `$${(b.assets_usd / 1e9).toFixed(1).padStart(5)}bn  ` +
      `${String(b.domain ?? '—').padEnd(26)}${b.offices ?? '?'} offices`));
  }
  if (found.length > show.length) console.log(dim(`  … and ${found.length - show.length} more`));
  console.log(dim(`\n${added} added${args.dry ? ' (DRY RUN, nothing written)' : ''}, ` +
    `${already} already in the book. They carry no \`kind\`, so gate and rank skip them ` +
    'until vetted — the size is known and the trigger is not.'));
  if (added && !args.dry) {
    console.log(dim('Next: npm run lead -- vet --candidates   (reads each bank\'s own pages, ' +
      'which is where a small bank\'s AI news actually lives)'));
  }
}

/**
 * THE REGISTER'S OWN TRIGGERS, for banks already in the book. `banks` enumerates
 * by size and writes no signals, and the 45 it filed carried one trigger between
 * them a fortnight later: a bank this size announces nothing. Its call report is
 * the one thing it must publish, every quarter, so two reasons to write are read
 * from that instead.
 *
 *   efficiency_lagging_peers   worst quarter of national peers its size, this
 *                              quarter AND worse than the median a year ago. The
 *                              second half keeps out a one-quarter spike from
 *                              merger costs, which is not pressure, only noise.
 *   crossed_ten_billion_assets  under $10bn four quarters ago, over it now.
 *
 * Peers are national size bands, not states: investors and examiners compare a
 * bank with banks its size. A bank is matched to the book by name AND state,
 * because one bank name can belong to several banks in different states.
 *
 * No model calls. The claim states figures and their source; whether it is a
 * reason to write, and what a note says about it, is the judge's and the
 * drafter's call. It is the operator's reason, never the reader's own facts
 * recited back to them.
 */
async function bankEfficiency(db, cfg, args) {
  const { quarterFinancials, yearEarlier, financialsUrl } = await import('./sources/fdic.mjs');
  const BANDS = [[1e9, 3e9], [3e9, 10e9], [10e9, 50e9]];
  const lo = BANDS[0][0], hi = BANDS.at(-1)[1];
  const now = await quarterFinancials(lo, hi, {
    repdte: args.quarter && args.quarter !== true ? String(args.quarter) : null });
  if (now.error) throw new Error(now.error);
  // A year ago over a wider band: a bank that grew past a floor is still in it.
  const then = await quarterFinancials(lo / 2, hi, { repdte: yearEarlier(now.repdte) });
  if (then.error) throw new Error(then.error);
  const prev = new Map(then.rows.map((r) => [r.cert, r]));

  // Ratios above 150 or at zero are de novo banks and broken quarters, where
  // revenue is near nothing; they would set the quartile, not sit in it.
  const sane = (e) => e != null && e > 0 && e < 150;
  const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(p * (s.length - 1))]; };
  const bandOf = (usd) => BANDS.find(([a, b]) => usd >= a && usd < b) ?? null;
  const stats = new Map();
  for (const band of BANDS) {
    const cur = now.rows.filter((r) => bandOf(r.assets_usd) === band && sane(r.efficiency)).map((r) => r.efficiency);
    const old = then.rows.filter((r) => bandOf(r.assets_usd) === band && sane(r.efficiency)).map((r) => r.efficiency);
    stats.set(band, { n: cur.length, q3: pct(cur, 0.75), median: pct(cur, 0.5), oldMedian: pct(old, 0.5) });
  }

  const key = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const byKey = new Map(now.rows.map((r) => [`${key(r.name)}|${key(r.state)}`, r]));
  const state = args.state && args.state !== true ? String(args.state) : null;
  const orgs = db.prepare(`SELECT id, name, hq FROM orgs WHERE hq IS NOT NULL
      AND (? IS NULL OR lower(hq) LIKE '%' || lower(?))`).all(state, state);

  const qDate = `${now.repdte.slice(0, 4)}-${now.repdte.slice(4, 6)}-${now.repdte.slice(6)}`;
  const decay = (id) => cfg.triggers.find((t) => t.id === id)?.decay_days ?? 120;
  const plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  const bn = (usd) => `$${(usd / 1e9).toFixed(1)}bn`;
  const insEv = db.prepare(`INSERT INTO evidence (org_id, kind, claim, source_url, retrieved_at, provenance)
    VALUES (?, 'regulatory_filing', ?, ?, ?, 'retrieved')
    ON CONFLICT(org_id, kind, source_url, claim) DO UPDATE SET retrieved_at = excluded.retrieved_at
    RETURNING id`);
  const insSig = db.prepare(`INSERT INTO signals (org_id, trigger_id, detected_at, decays_at, weight, evidence_id)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(org_id, trigger_id, evidence_id) DO NOTHING`);
  const weight = (id) => cfg.triggers.find((t) => t.id === id)?.weight ?? 1;
  const runId = args.dry ? null : startRun(db, 'bank-efficiency', { notes: `FDIC call reports, ${qDate}` });
  const stamp = new Date().toISOString();

  const out = [];
  let matched = 0, fired = 0;
  for (const o of orgs) {
    const st = String(o.hq).split(',').at(-1).trim();
    const r = byKey.get(`${key(o.name)}|${key(st)}`);
    if (!r) continue;
    matched += 1;
    const band = bandOf(r.assets_usd);
    const s = band && stats.get(band);
    const p = prev.get(r.cert);
    const lags = s && sane(r.efficiency) && r.efficiency >= s.q3
      && p && sane(p.efficiency) && p.efficiency >= s.oldMedian;
    const crossed = p?.assets_usd != null && p.assets_usd < 10e9 && r.assets_usd >= 10e9;
    const write = (trigger, claim) => {
      fired += 1;
      if (args.dry) return;
      const ev = insEv.get(o.id, claim, financialsUrl(r.cert), stamp);
      insSig.run(o.id, trigger, qDate, plus(qDate, decay(trigger)), weight(trigger), ev.id);
    };
    if (lags) {
      write('efficiency_lagging_peers',
        `FDIC call report for ${qDate}: efficiency ratio ${r.efficiency.toFixed(1)}% ` +
        `(noninterest expense per dollar of revenue; higher is worse), in the worst quarter of ` +
        `${s.n} US banks with ${bn(band[0])} to ${bn(band[1])} in assets, whose median is ` +
        `${s.median.toFixed(1)}%. A year earlier it was ${p.efficiency.toFixed(1)}% against a ` +
        `median of ${s.oldMedian.toFixed(1)}%. Total assets ${bn(r.assets_usd)}.`);
    }
    if (crossed) {
      write('crossed_ten_billion_assets',
        `FDIC call report for ${qDate}: total assets ${bn(r.assets_usd)}, up from ` +
        `${bn(p.assets_usd)} four quarters earlier, crossing $10bn.`);
    }
    out.push({ name: o.name, st, assets: r.assets_usd, eff: r.efficiency, q3: s?.q3,
      ago: p?.efficiency, lags, crossed });
  }
  if (runId) finishRun(db, runId, { cost_usd: 0, n_in: matched, n_out: fired });

  console.log(heading(`FDIC call reports · ${qDate} · ${now.rows.length} US banks, ` +
    `${bn(lo)} to ${bn(hi)}`));
  for (const band of BANDS) {
    const s = stats.get(band);
    console.log(dim(`  ${bn(band[0])}–${bn(band[1])}: ${s.n} banks, median ${s.median.toFixed(1)}%, ` +
      `worst quarter from ${s.q3.toFixed(1)}%`));
  }
  console.log(dim(`\n${orgs.length} firm(s) in the book with a location${state ? ` in ${state}` : ''}; ` +
    `${matched} matched to a filing by name and state.\n`));
  out.sort((a, b) => (b.eff ?? 0) - (a.eff ?? 0));
  for (const x of out) {
    const flag = [x.lags && 'LAGGING', x.crossed && 'CROSSED $10BN'].filter(Boolean).join(' ');
    console.log(`  ${String(x.name).slice(0, 34).padEnd(35)}${bn(x.assets).padStart(8)}  ` +
      `${x.eff?.toFixed(1).padStart(5) ?? '    ?'}%  yr ago ${x.ago?.toFixed(1).padStart(5) ?? '    ?'}%  ` +
      (flag ? bold(flag) : ''));
  }
  console.log(dim(`\n${fired} signal(s) ${args.dry ? 'would be written (DRY RUN)' : 'written'}. ` +
    'A quarter is filed once, so a rerun writes nothing new until the next one.'));
}

async function domains(db, cfg, args) {
  const rows = db.prepare(`
    SELECT o.id, o.name,
           (SELECT claim FROM evidence e WHERE e.org_id = o.id AND e.kind = 'news_event'
             ORDER BY e.retrieved_at DESC LIMIT 1) AS why
      FROM orgs o
     -- AN EXPLICIT --org OVERRIDES THE UNVETTED FILTER. The kind-IS-NULL test
     -- is what makes this a sweep over candidates news --discover left behind,
     -- and it is right for the sweep. It is wrong when the operator names one
     -- firm: on 2026-09-23 a vetted end_client with no domain could not be
     -- reached by this command at all, because the filter meant for the sweep
     -- also governed the targeted call. An empty string counts as no domain too.
     WHERE (o.domain IS NULL OR TRIM(o.domain) = '')
       AND (? IS NOT NULL OR o.kind IS NULL)
       AND (? IS NULL OR o.id = ?)
     ORDER BY o.name`)
    .all(args.org && args.org !== true ? String(args.org) : (args.orgs && args.orgs !== true ? 'list' : null),
         args.org && args.org !== true ? String(args.org) : null,
         args.org && args.org !== true ? String(args.org) : null)
    // --orgs a,b,c: several named firms in one run, so in batch mode their
    // searches go out as one batch (bio.mjs does this for the paste list).
    .filter((r) => !(args.orgs && args.orgs !== true) || String(args.orgs).split(',').includes(r.id));

  if (!rows.length) { console.log('Every unvetted candidate already has a domain.'); return; }
  const limit = num(args.limit) ?? Infinity;
  const todo = rows.slice(0, limit);

  console.log(heading(`${todo.length} firm(s) with no domain`));
  console.log(dim('One search each, then the page is fetched and checked for the firm\'s name. ' +
    `About four cents a firm.${args.dry ? ' Dry run: nothing written.' : ''}\n`));

  const { fetchPage, extractText } = await import('./sources/web.mjs');
  const system = readFileSync(resolve(ROOT, 'prompts/find-domain.md'), 'utf8');
  const runId = startRun(db, 'domains', { model: cfg.models.default });
  const upd = db.prepare('UPDATE orgs SET domain = ? WHERE id = ?');
  // Written separately from the domain because it is a different KIND of fact
  // with a different provenance, and because a headcount without a URL is not a
  // retrieved one — it is the model's recollection, and it is stored under the
  // weaker label rather than being quietly upgraded by proximity to a search.
  const updHc = db.prepare(`UPDATE orgs SET
      headcount_est    = COALESCE(@hc, headcount_est),
      headcount_source = CASE
        WHEN @hc IS NULL THEN headcount_source
        WHEN headcount_source = 'page' THEN 'page'
        ELSE @src END
    WHERE id = @id`);
  const norm = (t) => String(t).toLowerCase().replace(/[^a-z0-9]/g, '');
  let cost = 0;
  const found = [], rejected = [], missed = [], unreachable = [];

  const ask = (r) => complete(db, runId, {
    model: cfg.models.default, effort: 'low', maxTokens: 3000,
    schema: DOMAIN_SCHEMA, system,
    tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 2 }],
    messages: [{ role: 'user', content:
      `FIRM: ${r.name}\n${r.why ? `KNOWN FOR: ${r.why}\n` : ''}\nWhat is this firm's own website?` }],
  }).catch((error) => ({ error }));
  // In batch mode every question goes out at once, as one batch at half price;
  // the answers are then checked and written one by one, as before.
  const answers = batchMode() ? await Promise.all(todo.map(ask)) : null;
  for (const [i, r] of todo.entries()) {
    process.stdout.write(dim(`  [${i + 1}/${todo.length}] ${r.name.slice(0, 30).padEnd(31)}`));
    const res = answers ? answers[i] : await ask(r);
    if (res.error) { missed.push(r); console.log(dim(`failed: ${String(res.error.message).slice(0, 60)}`)); continue; }
    cost += res.cost_usd ?? 0;
    const d = (res.data?.domain ?? '').replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');

    if (!d || res.data?.confidence !== 'high') { missed.push(r); console.log(dim('not found')); continue; }

    // VERIFY. A schema field is a claim; fetching the page is the check. The
    // firm's name has to appear on its own homepage. Try www as well, the same
    // fallback `enrich` uses — the first run rejected tcs.com, novabiomedical.com
    // and deepki.com, all plainly right, for want of it.
    let page = await fetchPage(`https://${d}`);
    if (!page.ok) page = await fetchPage(`https://www.${d}`);
    const text = page.ok && page.html ? (page.text ?? extractText(page.html)) : '';
    const words = r.name.split(/\s+/).filter((w) => w.length > 3).map(norm);
    const hit = words.length
      ? words.some((w) => norm(text).includes(w))
      : norm(text).includes(norm(r.name));

    // A site that refuses the fetcher is NOT a wrong domain, and treating the two
    // the same throws away correct answers — which is the error this check exists
    // to prevent, pointed the other way. Unreachable is reported for a human, not
    // rejected and not written.
    if (!page.ok) {
      unreachable.push({ ...r, d });
      console.log(dim(`${d} — could not load, left for you to confirm`));
      continue;
    }
    if (!hit) {
      rejected.push({ ...r, d, why: 'page never names the firm' });
      console.log(dim(`${d} — rejected, name not on the page`));
      continue;
    }
    found.push({ ...r, d });
    console.log(`${bold(d)}`);
    if (!args.dry) {
      upd.run(d, r.id);
      const hc = Number.isFinite(res.data?.headcount_est) ? res.data.headcount_est : null;
      // A URL makes it retrieved; its absence makes it recalled. The model is
      // not asked to judge which — the presence of the citation decides.
      if (hc) updHc.run({ hc, src: res.data?.headcount_url ? 'search' : 'estimate', id: r.id });
    }
  }

  console.log(heading(`${found.length} resolved · ${unreachable.length} unverifiable · ` +
    `${rejected.length} rejected · ${missed.length} not found`));
  if (unreachable.length) {
    console.log(`${bold('Found but unverifiable')} — the site refused the fetcher, which says ` +
      'nothing about whether the domain is right. Confirm by eye and set it:');
    for (const x of unreachable) {
      console.log(dim(`  npm run lead -- add-org --id ${x.id} --name "${x.name}" --domain ${x.d}`));
    }
  }
  if (rejected.length) {
    console.log(`\n${bold('Rejected')} — the page loaded and never names the firm:`);
    for (const x of rejected) console.log(dim(`  ${x.name} -> ${x.d}`));
  }
  console.log(dim(`\n$${cost.toFixed(4)} including searches.` +
    (found.length && !args.dry ? ` Next: npm run lead -- vet --candidates` : '')));
  finishRun(db, runId, { cost_usd: cost, n_in: todo.length, n_out: found.length });
}

async function main() {
  const { cmd, args } = parseArgs(process.argv.slice(2));
  const cfg = loadConfig();
  const targeting = loadTargeting(cfg);
  const db = openDb();
  const runId = startRun(db, 'lead', { notes: process.argv.slice(2).join(' ') });

  try {
    switch (cmd) {
      // THE VERBS BELOW CHANGE WHAT A CARD SHOWS, so the cards get rebuilt
      // afterwards. Without it the operator pastes a profile at the command
      // line, opens the dashboard, and reads the card as it was before --
      // "i dont see the latest note in the card". The browser path already did
      // this because the server rebuilds after every action; the CLI path
      // writes the same tables and did not.
      case 'add-org':    addOrg(db, cfg, targeting, args); break;
      case 'add-person': addPerson(db, args); break;
      case 'move':       move(db, args); break;
      case 'paste':      await paste(db, cfg, args); break;
      case 'locations':  locations(db, cfg, args); break;
      case 'extract':    await reextract(db, cfg, args); break;
      case 'verdict':    verdict(db, args); break;
      case 'vet':        await vet(db, cfg, args); break;
      case 'emails':     await emails(db, args); break;
      case 'addresses': await addresses(db, cfg, args); break;
      case 'banks':     await banks(db, cfg, args); break;
      case 'edgar':     await edgar(db, cfg, args); break;
      case 'awards':    await awards(db, cfg, args); break;
      case 'sam':       await sam(db, cfg, args); break;
      case 'bank-efficiency': await bankEfficiency(db, cfg, args); break;
      case 'domains':   await domains(db, cfg, args); break;
      case 'sent':       sent(db, cfg, args); break;
      case 'unsend':     unsend(db, args); break;
      case 'merge':      merge(db, args); break;
      case 'merge-org':  mergeOrg(db, args); break;
      case 'accepted':   accepted(db, args); break;
      case 'paste-ask':  pasteAsk(db, args); break;
      case 'paste-hold': pasteHold(db, args); break;
      case 'write-queue': writeQueue(db, args); break;
      case 'reply':      reply(db, args); break;
      case 'list': case undefined: list(db, args); break;
      default:
        throw new Error(`unknown command "${cmd}". ` +
          'Try: vet | add-org | add-person | paste | domains | addresses | emails | sent | reply | list');
    }
    // Rebuild only for the verbs that alter a card. `vet`, `domains` and the
    // sweeps are bulk stages the operator runs deliberately and follows with
    // rank; rebuilding mid-sweep would be noise.
    // Not after paste, sent or reply (2026-12-07): those change cards, and the
    // pages read changed cards live from the inbox server.
    if (['move', 'unsend', 'add-person', 'paste-ask', 'paste-hold', 'write-queue'].includes(cmd)
        && !args['no-dash']) {
      try {
        const { execFileSync } = await import('node:child_process');
        execFileSync('npm', ['run', 'dash', '--silent'], { cwd: ROOT, encoding: 'utf8' });
      } catch { console.log(dim('  (dashboards not rebuilt; run `npm run dash`)')); }
    }
  } finally {
    finishRun(db, runId, { tavily_credits: tavilySpent });
    db.close();
  }
}

try {
  await main();
} catch (err) {
  // A usage error is the normal case here, not a crash. Print it plainly.
  console.error(err.message ?? err);
  process.exit(1);
}
