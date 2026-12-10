/**
 * Federal research awards: who just won money that must be spent on research.
 *
 * WHY (2026-12-07). A grant or research contract is a budget with a deadline,
 * usually landing on a small team: a principal investigator with students, or
 * a small business on an SBIR or STTR award. More work funded than hands to do
 * it is the staffed-team shape. The award is published by the FUNDER, so a
 * five-person firm appears in it on the same terms as a large one, with the
 * start date and the amount on the record.
 *
 * TWO PUBLIC APIS, NO KEY:
 *   api.nsf.gov/services/v1/awards.json   NSF awards, naming the PI
 *   api.usaspending.gov/api/v2/search/spending_by_award/   every federal grant
 *       and contract, naming the recipient but not the people
 * Both are published for machine use. Requests are spaced 500ms apart.
 */
const SPACING_MS = 500;
import { localDate } from '../dates.mjs';
let last = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, init = {}) {
  const wait = last + SPACING_MS - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
  const res = await fetch(url, { ...init, headers: { Accept: 'application/json', ...(init.headers ?? {}) } });
  if (!res.ok) throw new Error(`${res.status} for ${url.slice(0, 120)}`);
  return res.json();
}

const mdy = (iso) => { const [y, m, d] = iso.split('-'); return `${m}/${d}/${y}`; };
const isoFromMdy = (s) => { const m = String(s ?? '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? `${m[3]}-${m[1]}-${m[2]}` : null; };
// NSF sometimes stores a PI's name in capitals; a name written that way is recased.
const properName = (s) => {
  const t = String(s).trim().replace(/\s+/g, ' ');
  return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s'-])([a-z])/g, (m, a, b) => a + b.toUpperCase()) : t;
};

/**
 * NSF awards made since `since` (YYYY-MM-DD) matching one keyword, with an
 * estimated total at or above `minUsd`. One row per award.
 */
export async function nsfAwards(keyword, since, { minUsd = 0, max = 200 } = {}) {
  const fields = 'id,title,awardeeName,awardeeCity,awardeeStateCode,piFirstName,piLastName,piEmail,'
    + 'estimatedTotalAmt,fundsObligatedAmt,startDate,expDate,date,fundProgramName,abstractText';
  const out = [];
  for (let offset = 1; offset <= max; offset += 25) {
    const url = `https://api.nsf.gov/services/v1/awards.json?keyword=${encodeURIComponent(`"${keyword}"`)}`
      + `&dateStart=${mdy(since)}&printFields=${fields}&rpp=25&offset=${offset}`;
    const d = await getJson(url);
    const rows = d?.response?.award ?? [];
    for (const a of rows) {
      const usd = Number(a.estimatedTotalAmt ?? a.fundsObligatedAmt ?? 0);
      if (usd < minUsd) continue;
      out.push({
        source: 'NSF', id: `NSF-${a.id}`, title: a.title, recipient: a.awardeeName,
        state: a.awardeeStateCode ?? null, city: a.awardeeCity ?? null, usd,
        start: isoFromMdy(a.startDate), end: isoFromMdy(a.expDate), agency: 'NSF',
        program: a.fundProgramName ?? null, text: a.abstractText ?? '',
        pi: a.piFirstName && a.piLastName ? { name: properName(`${a.piFirstName} ${a.piLastName}`), email: a.piEmail ?? null } : null,
        url: `https://www.nsf.gov/awardsearch/showAward?AWD_ID=${a.id}`,
      });
    }
    if (rows.length < 25) break;
  }
  return out;
}

const GRANTS = ['02', '03', '04', '05'];
const CONTRACTS = ['A', 'B', 'C', 'D'];

/**
 * USAspending awards with an action since `since` that STARTED on or after it
 * (an action date alone also catches modifications to old awards), matching
 * one keyword, at or above `minUsd`. Grants to any recipient; contracts only
 * to small businesses, since the large primes hold their own benches.
 */
// PAGES (2026-12-10). One page of 100, sorted by amount, was filled by old
// awards with recent modifications once the lookback grew to cover Defense,
// which publishes its contracts about 90 days late.
export async function usaspendingAwards(keyword, since, { minUsd = 0, limit = 100, pages = 5 } = {}) {
  const today = localDate();
  const out = [];
  for (const [codes, extra] of [[GRANTS, {}], [CONTRACTS, { recipient_type_names: ['small_business'] }]]) {
   for (let page = 1; page <= pages; page++) {
    const body = {
      filters: { time_period: [{ start_date: since, end_date: today }], award_type_codes: codes,
        keywords: [keyword], award_amounts: [{ lower_bound: minUsd }], ...extra },
      fields: ['Award ID', 'Recipient Name', 'Award Amount', 'Description', 'Start Date', 'End Date',
        'Awarding Agency', 'Awarding Sub Agency', 'Place of Performance State Code', 'generated_internal_id'],
      limit, page, sort: 'Award Amount', order: 'desc',
    };
    const d = await getJson('https://api.usaspending.gov/api/v2/search/spending_by_award/',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    for (const r of d?.results ?? []) {
      if (!r['Start Date'] || r['Start Date'] < since) continue;
      out.push({
        source: 'USAspending', id: `USA-${r.generated_internal_id}`, title: r.Description ?? '',
        recipient: r['Recipient Name'], state: r['Place of Performance State Code'] ?? null, city: null,
        usd: Number(r['Award Amount'] ?? 0), start: r['Start Date'], end: r['End Date'] ?? null,
        agency: [r['Awarding Agency'], r['Awarding Sub Agency']].filter(Boolean).join(' / '),
        program: codes === GRANTS ? 'grant' : 'contract', text: r.Description ?? '', pi: null,
        url: `https://www.usaspending.gov/award/${encodeURIComponent(r.generated_internal_id)}`,
      });
    }
    if (!d?.page_metadata?.hasNext) break;
   }
  }
  return out;
}
