# What can never happen

A server like this makes promises that are easy to say and hard to keep: that two competitors never share a page, that a showing counts once, that nobody reads another website's records. Each line here is such a promise, with the test that tries to break it. The words in quotes are the test's own name, so you can find it in the file.

"Never" means this: the tests run on every change before it is released, and a change that breaks one isn't released. It is no proof in the mathematical sense. What only tests have tried so far, and no person on a real website, is listed at the end.

## Which ad a reader gets

| Never | The test that tries |
| --- | --- |
| Two sponsors of one category show on a page together | "two sponsors of one category never show on a page together, however it asks" in [rivals.test.ts](../tests/rivals.test.ts) |
| Anyone shows beside an order that bought the whole page | "nobody shows beside a whole page's order, even where it has no flight or asks later" in [rivals.test.ts](../tests/rivals.test.ts) |
| A booking gets another part than it was sold, whatever else is booked | "whatever is booked, every reader gets an ad, and the week comes out as it was sold" in [playground.test.ts](../tests/playground.test.ts) |
| The playground decides differently from a server | "a server with the playground's records gives every reader the same chances, for the same reasons" in [playground.test.ts](../tests/playground.test.ts) |
| A reader of an email gets another ad each time they open it, or a changed share moves more readers than it needs | "a reader always gets the same ad, and each ad its part of the readers" and "when an ad comes, only as many readers as it needs get it" in [settle.test.ts](../tests/settle.test.ts) |
| A reader sees a sponsor they hid, or the server keeps who hid whom | "a hidden sponsor's ad doesn't show, and the other one does" and "nothing kept says who asked" in [hidden.test.ts](../tests/hidden.test.ts) |
| Another company's code reaches a reader who didn't let that company in | "a tag shows where nobody bought, only to readers who let the company in, and the next step has the rest" in [consent.test.ts](../tests/consent.test.ts) |
| One reader who leaves early costs another their ad | "an ad on a page is chosen after another reader left at any moment" in [leaving.test.ts](../tests/leaving.test.ts) |

## What is counted

| Never | The test that tries |
| --- | --- |
| A showing counts twice, however often and in whatever order it is told | "repeats and events out of order count once" in [count.test.ts](../tests/count.test.ts), and on Cloudflare's own database in [workerd.test.ts](../tests/workerd.test.ts) |
| A made-up token, another website or an old token counts | "a made-up token, another website and an old token count nothing" in [count.test.ts](../tests/count.test.ts) |
| A flood of requests runs up the counts | "a flood stops at the day's ceiling" in [count.test.ts](../tests/count.test.ts) |
| A click after midnight lands on the wrong day | "a click after midnight counts on the day of its showing" in [count.test.ts](../tests/count.test.ts) |
| A kind of ad costs more database rows than [Costs and limits](costs.md) says | "no kind of ad writes more rows for a showing than it says" in [workerd.test.ts](../tests/workerd.test.ts) |
| Trying a change on a past day changes anything | "trying writes nothing, and only a day that is over can be tried" in [trial.test.ts](../tests/trial.test.ts) |

Besides the tests, `pnpm proof` runs against a started server on every change: it counts 1,000 showings, pauses an order while traffic runs, and fails on one wrong count or one ad after the pause.

## What is stored

| Never | The test that tries |
| --- | --- |
| An update drops, renames or rewrites what a server has stored | "no change to the database drops, renames or rewrites what is stored" in [schema.test.ts](../tests/schema.test.ts) |
| A table is forgotten in a backup, or a restored server differs from the one that was saved | "every table is in a backup, or left out on purpose" and "a server is the same again from its backup" in [backup.test.ts](../tests/backup.test.ts) |
| A new record gets the number of a deleted one | "a deleted record's number is never given out again, here or after a restore" in [backup.test.ts](../tests/backup.test.ts) |
| Records that leave for Revive come back different without a word | "what leaves for Revive comes back the same, or the list says what doesn't" in [leave.test.ts](../tests/leave.test.ts) |
| A screen reads every record to show a few | "with 10,000 of each, every one is found, opened and changed, and no screen reads them all" in [scale.test.ts](../tests/scale.test.ts) |

## Money

| Never | The test that tries |
| --- | --- |
| Credit is used twice, or more than there is | "credit can't be used twice, and never more than there is or is owed" in [credits.test.ts](../tests/credits.test.ts) |
| An invoice number is skipped or given twice, also when two people bill at once | "two at once bill a part once, and the numbers of a site have no gaps" in [invoices.test.ts](../tests/invoices.test.ts) |
| An invoice changes after it was written | "one never changes with its order, its sponsor or its site" in [invoices.test.ts](../tests/invoices.test.ts) |
| A month that was closed is written again | "a price is spread over its days, and a closed month stays as it was" in [earned.test.ts](../tests/earned.test.ts) |

## Who sees what

| Never | The test that tries |
| --- | --- |
| Someone who works on one website sees or changes another's records | "nobody sees anything of a site they don't work on" and "nobody changes anything of a site they don't work on" in [staff.test.ts](../tests/staff.test.ts) |
| A program with a key for one website reaches another | "a key for one site reads and changes nothing of another" in [api.test.ts](../tests/api.test.ts) |
| A sponsor's account opens a booking it isn't linked to | "an account opens nothing it isn't linked to, on any page and with any form" in [accounts.test.ts](../tests/accounts.test.ts) |
| A sponsor learns that someone else made an offer, how many did, or how high | "nobody can learn from their pages that there is another offer, how many, or how high" in [offers.test.ts](../tests/offers.test.ts) |
| A sponsor's HTML ad acts as the server it is sent from | "an ad's page can't be the server's own page, whatever it loads" in [html.test.ts](../tests/html.test.ts) |
| A picture a stranger sent is public before someone books it, or is taken for what its name says | "a picture is private until it is booked, and then it is the library's" and "a file is what its own bytes say" in [pictures.test.ts](../tests/pictures.test.ts) |

## What this doesn't show

A test is as good as what it thought of. These are the rules someone wrote down and a machine checks, not every way a server can be wrong. Some things only a person can try: a real payment through Stripe, a real import into QuickBooks, an email in a real inbox. Those are one list, [issue 27](https://github.com/webmultipliers/emdash-flight-server/issues/27), and nothing on it is claimed here.

To run all of it yourself: `pnpm test`, and `pnpm proof` against `pnpm dev`.
