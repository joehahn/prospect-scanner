// A speaker the agenda page does not name must never reach the book.
//
// `npm run conferences` reads agenda pages with a model instead of selectors,
// and a model can return a plausible name that is not on the page. This checks
// the guard that drops those, and that it tolerates the differences real pages
// have (case, accents, extra spacing, punctuation) without letting a near-miss
// through.
const R = decodeURIComponent(new URL('../', import.meta.url).pathname);
const { verifiedSpeakers, allowedCountries, inOperatorCountries, staleAgendaYear, schedulePageOf } = await import(R + 'src/conferences.mjs');

let fail = 0;
const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}`); if (!ok) fail++; };

const page = `Speakers  JANE  DOE  VP Operations, Acme Freight
  Session: What our AI pilot taught us.  José Álvarez-Ruiz, Director of Data, Norte Logistics`;
const s = (name, firm = 'Acme Freight', title = 'VP Operations') => ({ name, firm, title, session: '' });

check(verifiedSpeakers([s('Jane Doe')], page).length === 1, 'a name on the page is kept, whatever the case and spacing');
check(verifiedSpeakers([s('Jose Alvarez-Ruiz', 'Norte Logistics', 'Director of Data')], page).length === 1,
  'accents and punctuation do not matter');
check(verifiedSpeakers([s('John Smith')], page).length === 0, 'a name not on the page is dropped');
check(verifiedSpeakers([s('Jane Doe', '')], page).length === 0, 'a speaker without a firm is dropped');
check(verifiedSpeakers([s('Jane Doe', 'Acme Freight', '')], page).length === 0, 'a speaker without a title is dropped');
check(verifiedSpeakers([s('Jane Do')], 'Speakers: Jane Doerr, VP').length === 0,
  'a name that is only the start of another name is dropped');

// Where the event is, against the business's countries plus any a target adds.
const allowed = allowedCountries({ where: { countries: ['US'] }, targets: [{ where: { countries: ['Qatar'] } }] });
check(inOperatorCountries('United States', allowed) && inOperatorCountries('USA', allowed), 'the home country passes by name or abbreviation');
check(inOperatorCountries('Qatar', allowed), "a country one target adds passes");
check(!inOperatorCountries('Germany', allowed), 'a country no one works in is left out');
check(inOperatorCountries('', allowed) && inOperatorCountries('Online', allowed), 'unstated or online is let through');
check(inOperatorCountries('United States and United Kingdom', allowed), 'an event in several countries passes if one is ours');
check(!inOperatorCountries('Germany, Austria', allowed), 'an event only in others does not');
const kinded = allowedCountries({ where: { countries: ['US'] }, targets: [
  { where: { kinds: ['delivery_firm'], countries: ['India'] } }, { reach: ['Canada'] }] });
check(!inOperatorCountries('India', kinded), "a kind-limited target's country opens no event: speakers are every kind of firm");
check(inOperatorCountries('Canada', kinded), "a target's reach still opens events there");

// Last year's agenda under next year's header: past talks, not upcoming ones.
check(staleAgendaYear({ title: 'Summit 2026 | Agenda' }, 2027) === 2026, "an agenda titled with last year's edition is stale");
check(staleAgendaYear({ title: 'Summit 2027 | Agenda' }, 2027) === null, 'an agenda titled with the event year is current');
{
  const page = { url: 'https://summit.example.com/2026/speakerlist',
    html: '<a href="/2026/benefits">x</a><a href="https://other.example.org/agenda">y</a><a href="/2026/schedule-of-events">z</a>' };
  check(schedulePageOf(page) === 'https://summit.example.com/2026/schedule-of-events', "a speaker list's own schedule page is found");
  check(schedulePageOf({ url: page.url, html: '<a href="https://other.example.org/agenda">y</a>' }) === null, "another site's agenda is not this event's");
  check(schedulePageOf({ url: 'https://s.example.com/agenda', html: '<a href="/agenda/">self</a>' }) === null, 'the page itself is not its own schedule');
}
check(staleAgendaYear({ title: 'Agenda', text: 'see the 2025 agenda' }, 2026) === null, 'an archive link in the body is not the page');
check(staleAgendaYear({ title: 'Summit 2026' }, null) === null, 'no event year, no verdict');

if (fail) { console.log(`\n${fail} failed`); process.exit(1); }
console.log('\nall passed');
