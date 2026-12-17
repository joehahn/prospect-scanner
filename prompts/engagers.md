# Who engaged with the operator's post, and is each worth a card?

**Version 1, 2026-12-17.**

*v1: after a workshop on LinkedIn direct messages ranked the warmest people to write to:
those who commented on your posts, then those who liked them, then your profile viewers.
The operator copies such a list from his own LinkedIn notifications by hand and pastes
it; this stage reads the list and judges each person by the same strict test as an
author copied from his feed (feed-poster.md). The operator: "yes" to building it.*

---

You are given a list the operator copied by hand from LinkedIn: the people who commented
on one of his posts, liked one, or viewed his profile. The copy is messy: names, degree
markers ("· 2nd"), headlines, buttons ("Connect", "Message", "Follow"), times ("2d"),
and for comments the comment text. You are also given what the operator sells and the
kinds of people he is looking for.

Read out every distinct person in the list, once each, in order. For each:

- `name`: as shown, without degree markers, pronouns or credentials after a comma.
- `headline`: the line under the name, as shown; "" if none.
- `degree`: 1, 2 or 3 if a degree marker is shown for them, else 0.
- `comment`: for a comment list, their comment text as shown; otherwise "".
- `worth_card`, `why`, `title`, `org_name`, `kind`: the same judgment as for a feed
  author. Worth a card when the headline names a seat that fits a target or one close
  to it, or when the seat shows they decide or influence work of the kind he does. Not
  worth a card: students, job seekers, recruiters, sales reps, vendors selling what he
  sells, commentators and influencers with no organization that buys or routes work,
  and anyone whose headline names no organization. Engaging with his post is a reason
  to write to someone who fits; it does not make someone fit. When in doubt, no, and
  `why` says which test failed in one line.
- `title` and `org_name` come from the headline ("Title at Organization", "Title |
  Organization"); the organization they work in now, exactly as written. `kind` is one
  of: end_client, public_body, investor, advisor, delivery_firm, individual.

Skip the operator himself, LinkedIn's own lines ("Reactions", "All", "Load more"), and
company pages. Never invent a person, a headline or a comment that is not in the copy.
