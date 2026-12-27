# What can never happen

Before you trust a program with your sponsors and their money, you want to know what it won't do to them. Two competitors never share a page here. A showing counts once. Nobody reads another website's records. Each line on this page is such a promise, with why it matters and the test that tries to break it. The words in quotes are the test's own name, so you can find it in the file.

"Never" means this: the tests run on every change before it is released, and a change that breaks one isn't released. It is no proof in the mathematical sense. What only tests have tried so far, and no person on a real website, is listed at the end.

## Which ad a reader gets

- **Two sponsors of one category never show on a page together.** A flour mill didn't pay to stand beside another flour mill. The test: "two sponsors of one category never show on a page together, however it asks" in [rivals.test.ts](../tests/rivals.test.ts).
- **Nobody ever shows beside an order that bought the whole page.** Who bought the page alone gets it alone. The test: "nobody shows beside a whole page's order, even where it has no flight or asks later" in [rivals.test.ts](../tests/rivals.test.ts).
- **A booking never gets another part than it was sold, whatever else is booked.** 25% sold is 25% of the views, give or take what chance does. The test: "whatever is booked, every reader gets an ad, and the week comes out as it was sold" in [playground.test.ts](../tests/playground.test.ts).
- **The playground never decides differently from a server.** What you try there is what you would get. The test: "a server with the playground's records gives every reader the same chances, for the same reasons" in [playground.test.ts](../tests/playground.test.ts).
- **A reader of an email never gets another ad just because they open it again, and a changed share never moves more readers than it needs.** A sponsor's picture shouldn't turn into another's while the email lies in the inbox. The test: "a reader always gets the same ad, and each ad its part of the readers" and "when an ad comes, only as many readers as it needs get it" in [settle.test.ts](../tests/settle.test.ts).
- **A reader never sees a sponsor they hid, and the server never keeps who hid whom.** Someone who said no to a sponsor was heard, and nobody wrote down who it was. The test: "a hidden sponsor's ad doesn't show, and the other one does" and "nothing kept says who asked" in [hidden.test.ts](../tests/hidden.test.ts).
- **Another company's code never reaches a reader who didn't let that company in.** Where such ads wait for consent, saying no is enough to keep it away. The test: "a tag shows where nobody bought, only to readers who let the company in, and the next step has the rest" in [consent.test.ts](../tests/consent.test.ts).
- **One reader who leaves early never costs another their ad.** Readers come and go in the same second, and each gets an answer. The test: "an ad on a page is chosen after another reader left at any moment" in [leaving.test.ts](../tests/leaving.test.ts).

## What is counted

- **A showing never counts twice, however often and in whatever order it is told.** Your sponsor pays for what happened, not for what was said twice. The test: "repeats and events out of order count once" in [count.test.ts](../tests/count.test.ts), and on Cloudflare's own database in [workerd.test.ts](../tests/workerd.test.ts).
- **A made-up token, another website or an old token never counts.** A view has to come from an ad your server really chose. The test: "a made-up token, another website and an old token count nothing" in [count.test.ts](../tests/count.test.ts).
- **A flood of requests never runs up the counts past the day's ceiling.** One bad night can't fill a month's report. The test: "a flood stops at the day's ceiling" in [count.test.ts](../tests/count.test.ts).
- **A click after midnight never lands on the wrong day.** The numbers of a day add up, also at its edge. The test: "a click after midnight counts on the day of its showing" in [count.test.ts](../tests/count.test.ts).
- **A kind of ad never costs more database rows than [Costs and limits](costs.md) says.** The costs page has to stay true when the code changes. The test: "no kind of ad writes more rows for a showing than it says" in [workerd.test.ts](../tests/workerd.test.ts).
- **Trying a change on a past day never changes anything.** You can ask "what if" without touching what was. The test: "trying writes nothing, and only a day that is over can be tried" in [trial.test.ts](../tests/trial.test.ts).

Besides the tests, `pnpm proof` runs against a started server on every change: it counts 1,000 showings, pauses an order while traffic runs, and fails on one wrong count or one ad after the pause.

## What is stored

- **An update never drops, renames or rewrites what a server has stored.** Your records outlive every version. The test: "no change to the database drops, renames or rewrites what is stored" in [schema.test.ts](../tests/schema.test.ts).
- **No table is ever forgotten in a backup, and a restored server never differs from the one that was saved.** A backup is only worth something when it brings your server back. It lists [what isn't in it](backup.md#what-isnt-in-it). The test: "every table is in a backup, or left out on purpose" and "a server is the same again from its backup" in [backup.test.ts](../tests/backup.test.ts).
- **A new record never gets the number of a deleted one.** Order 36 is one order, for good. The test: "a deleted record's number is never given out again, here or after a restore" in [backup.test.ts](../tests/backup.test.ts).
- **Records that leave for Revive never come back different without a word.** You can leave, and know what you take along. The test: "what leaves for Revive comes back the same, or the list says what doesn't" in [leave.test.ts](../tests/leave.test.ts).
- **A screen never reads every record to show a few.** The admin stays quick when you have thousands of records. The test: "with 10,000 of each, every one is found, opened and changed, and no screen reads them all" in [scale.test.ts](../tests/scale.test.ts).

## Money

- **Credit is never used twice, and never more than there is.** Credit is a promise to a sponsor, and counts once. The test: "credit can't be used twice, and never more than there is or is owed" in [credits.test.ts](../tests/credits.test.ts).
- **An invoice number is never skipped or given twice, also when two people bill at once.** A tax office asks where number 14 went. The test: "two at once bill a part once, and the numbers of a site have no gaps" in [invoices.test.ts](../tests/invoices.test.ts).
- **An invoice never changes after it was written.** What you sent is what stays in your books. The test: "one never changes with its order, its sponsor or its site" in [invoices.test.ts](../tests/invoices.test.ts).
- **A month that was closed is never written again.** What you told your bookkeeper in March is still so in June. The test: "a price is spread over its days, and a closed month stays as it was" in [earned.test.ts](../tests/earned.test.ts).

## Who sees what

- **Someone who works on one website never sees or changes another's records.** A colleague sees their own website's business, and no other. The test: "nobody sees anything of a site they don't work on" and "nobody changes anything of a site they don't work on" in [staff.test.ts](../tests/staff.test.ts).
- **A program with a key for one website never reaches another.** The same goes for a program. The test: "a key for one site reads and changes nothing of another" in [api.test.ts](../tests/api.test.ts).
- **A sponsor's account never opens a booking it isn't linked to.** Sponsors see what is theirs. The test: "an account opens nothing it isn't linked to, on any page and with any form" in [accounts.test.ts](../tests/accounts.test.ts).
- **A sponsor never learns that someone else made an offer, how many did, or how high.** A sealed offer stays sealed. The test: "nobody can learn from their pages that there is another offer, how many, or how high" in [offers.test.ts](../tests/offers.test.ts).
- **A sponsor's HTML ad never acts as the server it is sent from.** An ad someone sent you can't pretend to be your server. The test: "an ad's page can't be the server's own page, whatever it loads" in [html.test.ts](../tests/html.test.ts).
- **A picture a stranger sent is never public before someone books it, and never taken for what its name says.** What a stranger uploads isn't on the web until you say so. The test: "a picture is private until it is booked, and then it is the library's" and "a file is what its own bytes say" in [pictures.test.ts](../tests/pictures.test.ts).

## What this doesn't show

A test is as good as what it thought of. These are the rules someone wrote down and a machine checks, not every way a server can be wrong. Some things only a person can try: a real payment through Stripe, a real import into QuickBooks, an email in a real inbox. [What hasn't been proven yet](../README.md#what-hasnt-been-proven-yet) names them, and [issue 27](https://github.com/webmultipliers/emdash-flight-server/issues/27) has the steps to try each. Nothing on that list is claimed here.

To run all of it yourself: `pnpm test`, and `pnpm proof` against `pnpm dev`.

## What next

- [The playground](https://webmultipliers.github.io/emdash-flight-server/playground/#hard) plays the hard cases, such as two competitors on one page.
- [What the server keeps](privacy.md) is the same kind of page about people.
