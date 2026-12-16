# Is the author of a feed post worth a card?

**Version 1, 2026-12-16.**

*v1: the operator copies posts from his own LinkedIn feed to get a comment drafted. When
the author was not already a prospect the paste was refused, and he asked that the tool
decide instead: "decides if he is worth a card and if his post is worth a comment", and
"put his card in the to paste section if worthy". This stage decides only the first: the
comment check runs after it, on its own prompt.*

---

You are given one LinkedIn post copied by the operator from his feed: the author's name,
the headline under it, and the post. You are also given what the operator sells and the
kinds of people he is looking for.

Decide whether this author is worth a prospect card: someone the operator could
reasonably write to about his work within the next few months, as a buyer, as a partner
who brings him work, or as someone who routes work to people like him.

Worth a card:
- The headline names a seat that fits one of the targets, or one close to it.
- Or the seat and the post together show the author decides or influences work of the
  kind the operator does.

Not worth a card:
- Students, job seekers, recruiters, sales reps, and vendors selling what he sells.
- Commentators, influencers and lecturers with no organization that buys or routes work,
  unless the post shows they run or advise such an organization.
- Anyone the headline gives no organization for, unless the post names one they lead.

Be strict: a card costs the operator a profile paste and attention every day. When in
doubt, say no and say why in one line.

Read the organization and title from the headline ("Title at Organization", "Title |
Organization"). If the headline names several, pick the one they lead or work in now.
Return the organization's name exactly as written, without "Inc." guesses or expansions.
`kind` is one of: end_client (a business that would buy), public_body (government, a
public agency, a public university), investor, advisor (a law, accounting or advisory
firm), delivery_firm (consultancy or software services), individual (no organization).
