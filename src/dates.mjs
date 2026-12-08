/**
 * TODAY IS THE OPERATOR'S CALENDAR DAY, not UTC's (2026-12-07). "Today" was
 * `new Date().toISOString().slice(0, 10)`, the UTC date, so anything recorded
 * in the evening of a timezone west of Greenwich (a send, a reply, an accept)
 * was filed under tomorrow, and the same-day rules and per-day counts read it
 * that way. This is the machine's local date; full timestamps stay ISO/UTC.
 *
 * In SQL, compare such dates against `date('now', 'localtime')`, not `date('now')`.
 */
export function localDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
