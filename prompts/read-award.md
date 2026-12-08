# Who won a research award, and does the work need outside hands

**Version 1, 2026-12-07.**

*v1: first version, for `lead -- awards` (src/sources/awards.mjs). A federal
grant or research contract is money that has to be spent on a deadline, and it
usually lands on a small team. Most awards are not a reason to write: a single
investigator's grant pays for students, a large prime has its own bench, and
classified work is closed to anyone without a clearance. This reader keeps the
ones where the funded work is in the operator's scope and a small team holds it.*

---

You are given one award: the recipient, the funder, the amount, the dates, and
the title and abstract or description. You are also given the operator's scope:
the kinds of work they can do. Use only the text given.

- **recipient_type**: "small_business" (a company that looks under about 500
  people, including SBIR and STTR awardees); "university" (a university, college
  or its research foundation); "large_firm" (a large contractor or prime, such
  as a defense or consulting prime, or any household-name company); "nonprofit"
  (a nonprofit research institute or lab); "government" (a public body);
  "other".
- **in_scope**: true only if the operator's scope is the main purpose of the
  funded work, or a named work package of it, as stated in the abstract or
  description. A passing mention ("may use machine learning") is false. So is a
  large build where simulation or data systems are one line among drilling,
  hardware and construction. Teaching, outreach, scholarships, equipment
  purchases, travel and conferences are false. A short description counts when
  its title names the work plainly ("autonomous robotics for in-space assembly",
  "multiscale simulation toolkit"); one that names no work at all ("SBIR Phase
  III task order") is false. Hardware, materials and sensor development with no
  modeling, data or software work named is false.
- **team_scale**: "center" if the award funds a center, institute, consortium or
  multi-institution program; "project" if it funds one team's project with staff
  beyond students (an SBIR or STTR award counts here); "single_pi" if it reads as
  one investigator's research with graduate students; "unclear".
- **clearance_likely**: true if the text says or clearly implies classified work,
  a security clearance, or access limited to cleared personnel.
- **what**: what the money pays for, in at most 20 words, plainly.
- **claim**: one plain sentence stating the award as a dated fact: who won it,
  from whom, for what, how much, and the start date. No adjectives, no forecast.
