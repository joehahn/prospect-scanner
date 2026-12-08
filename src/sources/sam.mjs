/**
 * SAM.gov entity registry: a federal awardee's website and named contacts.
 *
 * WHY (2026-12-07). The research-award feed finds small businesses by their
 * award, and an award record carries no web address. Sixteen of the first
 * twenty could not be placed by search, so vet could not find their people.
 * Every federal awardee must register in SAM.gov, and the registration states
 * the firm's website and names its business points of contact, often the
 * founder or CEO.
 *
 * ONE ENDPOINT: api.sam.gov/entity-information/v3/entities, with a personal
 * API key (SAM_API_KEY in .env; it expires every 90 days). A key with no role
 * at a registered entity is allowed 10 requests a day, so callers count their
 * calls (runs.stage = 'sam') and stop at sources.sam.daily_calls.
 */
const BASE = 'https://api.sam.gov/entity-information/v3/entities';
const LEGAL = /\b(inc|incorporated|llc|l\.l\.c|corp|corporation|co|ltd|company|pllc|lp)\b\.?/gi;
// Registrations are often typed in capitals; a name written that way is recased.
const proper = (s) => { const t = String(s).trim().replace(/\s+/g, ' ');
  return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s'-])([a-z])/g, (m, a, b) => a + b.toUpperCase())
    .replace(/\b(Ceo|Cto|Coo|Cfo|Cio|Vp|Pi)\b/g, (w) => w.toUpperCase()) : t; };
const key = (s) => String(s ?? '').toLowerCase().replace(LEGAL, '').replace(/[^a-z0-9]/g, '');

/**
 * The active registration whose legal name matches `name`, or null. Throws on
 * an expired or refused key, so the caller says so rather than passing silently.
 */
export async function samEntity(apiKey, name, state) {
  if (!apiKey) throw new Error('SAM_API_KEY is not set in .env');
  const q = String(name).replace(LEGAL, '').replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim();
  const url = `${BASE}?api_key=${encodeURIComponent(apiKey)}&legalBusinessName=${encodeURIComponent(q)}`
    + `&registrationStatus=A&includeSections=entityRegistration,coreData,pointsOfContact`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (res.status === 401 || res.status === 403) throw new Error(`SAM.gov refused the key (${res.status}): it may have expired; renew it at sam.gov > Workspace > Profile > Account Details`);
  if (res.status === 429) throw new Error('SAM.gov daily request limit reached');
  if (!res.ok) throw new Error(`SAM.gov ${res.status}`);
  const d = await res.json();
  const rows = d?.entityData ?? [];
  const want = key(name);
  const exact = rows.filter((e) => key(e.entityRegistration?.legalBusinessName) === want);
  const pick = (exact.length > 1 && state ? exact.find((e) => e.coreData?.physicalAddress?.stateOrProvinceCode === state) : null)
    ?? exact[0] ?? (rows.length === 1 ? rows[0] : null);
  if (!pick) return null;
  const poc = pick.pointsOfContact ?? {};
  const people = ['electronicBusinessPOC', 'governmentBusinessPOC', 'pastPerformancePOC']
    .map((k) => poc[k]).filter((p) => p?.firstName && p?.lastName)
    .map((p) => ({ name: proper(`${p.firstName} ${p.lastName}`), title: p.title ? proper(p.title) : null }))
    .filter((p, i, all) => all.findIndex((q) => q.name === p.name) === i);
  const site = pick.coreData?.entityInformation?.entityURL;
  return {
    uei: pick.entityRegistration?.ueiSAM ?? null,
    legalName: pick.entityRegistration?.legalBusinessName ?? null,
    domain: site ? String(site).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '') : null,
    city: pick.coreData?.physicalAddress?.city ?? null,
    state: pick.coreData?.physicalAddress?.stateOrProvinceCode ?? null,
    people,
    url: `https://sam.gov/entity/${pick.entityRegistration?.ueiSAM}/coreData`,
  };
}
