// What is wrong with the text about to be recorded as sent: the note the
// operator actually pasted, after his own edits, not the draft.
//
// WHY (2026-11-12). Every check in this project ran on the DRAFT, and nothing
// on what went out. An outside review of the sent history found, and the
// database confirms:
//   - a note sent with the drafter's internal NOTES section in it ("My read on
//     whether to send... Expect a polite reply at best");
//   - a note to one county CIO naming another county;
//   - "HiHi", "fit possibly fit", "I take can take" from hand edits.
// The operator pastes and sends by hand, so recording is the one moment the
// system sees the final text. No model: these are plain patterns, measured
// against the sent history before they were turned on (test/send-check.test.mjs).
//
// A finding refuses the record with the reason; `--checked` records anyway.

const INTERNAL = [
  [/^\s*(NOTES|STORYLINE|DRAFT|OFFER|SUBJECT)\s*$/m, 'contains a section heading from the drafter\'s output'],
  [/^\s*-{4,}\s*$/m, 'contains a divider line from the drafter\'s output'],
  [/\bmy (honest )?read on (whether|sending)\b/i, 'contains the drafter\'s private read on sending'],
  [/\b(STORYLINE|Storyline|DO NOT SAY)\b/, 'contains the drafter\'s internal vocabulary'],
  [/\bv\d{2}\b(?![\d.])/, 'mentions a prompt version number (like v38)'],
];

const STOP = new Set(['that', 'had', 'is', 'very', 'so', 'bye', 'no', 'yes', 'ha', 'hey', 'really', 'many', 'long', 'far']);

/** Places a note names as a county, city, town or state. */
function placesNamed(text) {
  const out = new Set();
  for (const m of text.matchAll(/\b(?:County|City|Town|State) of ([A-Z][a-z]+(?: [A-Z][a-z]+)?)/g)) out.add(m[1]);
  for (const m of text.matchAll(/\b([A-Z][a-z]+(?: [A-Z][a-z]+)?) County\b/g)) out.add(m[1]);
  return [...out];
}

/**
 * Problems with a note about to be recorded as sent, as plain sentences.
 * @param text      the note as pasted
 * @param person    { name } of the recipient
 * @param orgName   the recipient's firm on file
 */
// A PLACE THEIR OWN RECORDS NAME (2026-12-30: a note to a county association's
// officer named the county whose chatbot his post announced, and the check
// refused it as the wrong county). `sourced` is the text of the person's stored
// evidence; a place found there is theirs to mention.
export function sendProblems(text, { person = null, orgName = null, aliases = [], sourced = '' } = {}) {
  const t = String(text ?? '');
  const out = [];
  for (const [re, why] of INTERNAL) if (re.test(t)) out.push(`It ${why}.`);

  for (const m of t.matchAll(/\b([A-Za-z]+)\s+\1\b/gi)) {
    if (!STOP.has(m[1].toLowerCase())) out.push(`"${m[0]}": a word typed twice.`);
  }
  for (const m of t.matchAll(/\b([A-Z][a-z]{1,})\1\b/g)) out.push(`"${m[0]}": a word typed twice.`);

  if (orgName) {
    const org = String(orgName).toLowerCase();
    for (const place of placesNamed(t)) {
      if (!org.includes(place.toLowerCase()) && !String(sourced).toLowerCase().includes(place.toLowerCase())) {
        out.push(`It names "${place}" as a county, city or state, and the firm on file is ${orgName}.`);
      }
    }
  }

  if (person?.name) {
    const greet = t.match(/^\s*(?:Hi|Hello|Dear|Hey)\s+(?:(?:Dr|Mr|Mrs|Ms|Prof)\.?\s+)?([A-Z][\w'-]+)/);
    if (greet) {
      const parts = String(person.name).toLowerCase().replace(/[^a-z\s'-]/g, ' ').split(/\s+/).filter(Boolean);
      const g = greet[1].toLowerCase();
      // A NAME THEY GO BY, quoted in their own sourced records (a CFO's filing
      // gave his first name with a nickname in quotes, 2026-12-20), is their
      // name: the drafter greeted him as his filing does, and the check refused
      // the note it had written.
      const known = aliases.map((a) => String(a).toLowerCase());
      if (!known.includes(g) && !parts.some((p) => p === g || p.startsWith(g) || g.startsWith(p))) {
        out.push(`It greets "${greet[1]}", and the card is ${person.name}.`);
      }
    }
  }
  return [...new Set(out)];
}

/**
 * Names a person goes by, as their own records quote them: a quoted word after
 * a part of their name ("Harold “Hal” Q. Ostrander", "Robert 'Bob' Lee").
 */
export function quotedAliases(texts, name) {
  const first = String(name ?? '').split(/\s+/).filter(Boolean)
    .map((w) => w.replace(/[^\p{L}'-]/gu, '')).filter(Boolean);
  const out = new Set();
  for (const t of texts) {
    for (const w of first) {
      const re = new RegExp(`\\b${w}\\s+["“'‘(]([A-Z][a-z]+)["”'’)]`, 'g');
      for (const m of String(t ?? '').matchAll(re)) out.add(m[1]);
    }
  }
  return [...out];
}

/**
 * THE NAME ON THEIR OWN PROFILE (2026-12-29: a CFO filed under his full first name
 * goes by a short form of it on LinkedIn, the drafter greeted him as his profile does,
 * and the check refused the note). The first name on a profile the operator
 * pasted, taken from the line LinkedIn puts the connection degree under or
 * beside ("Pat Lee · 2nd", or "Pat Lee" then "· 2nd"), counts as a name
 * they go by when its last word matches the card's last name.
 */
export function profileFirstNames(bodies, name) {
  const last = String(name ?? '').split(/\s+/).filter(Boolean).at(-1)?.toLowerCase().replace(/[^a-z'-]/g, '');
  if (!last) return [];
  const out = new Set();
  for (const b of bodies) {
    const lines = String(b ?? '').replace(/\r/g, '').split('\n').map((l) => l.trim());
    lines.forEach((l, i) => {
      const inline = l.match(/^(.+?)\s*·\s*(1st|2nd|3rd)\b/);
      // Above the degree line there may be a pronoun line ("She/Her") first.
      const cands = inline ? [inline[1]] : /^·\s*(1st|2nd|3rd)\b/.test(l) ? lines.slice(Math.max(0, i - 4), i).reverse() : [];
      for (const full of cands) {
        const words = full.replace(/\(.*?\)/g, '').split(/\s+/).filter((w) => /^[A-Z][a-z'-]+$/.test(w));
        if (words.length >= 2 && words.at(-1).toLowerCase() === last) { out.add(words[0]); break; }
      }
    });
  }
  return [...out];
}

