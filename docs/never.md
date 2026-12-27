# What can never happen

Before you trust a program with your sponsors and their money, you want to know what it won't do to them. In Flight, two competitors never share a page. A showing counts once. Nobody reads another website's records. Each line on this page is such a promise, with why it matters and, in brackets, the file of tests that tries to break it. Those run on every change, and a change that breaks one isn't released.

## Which ad a reader gets

- **Two sponsors of one category never show on a page together.** A flour mill didn't pay to stand beside another flour mill. ([rivals](../tests/rivals.test.ts))
- **Nobody ever shows beside an order that bought the whole page.** Who bought the page alone gets it alone. ([rivals](../tests/rivals.test.ts))
- **A booking never gets another part than it was sold, whatever else is booked.** 25% sold is 25% of the views, give or take what chance does. ([playground](../tests/playground.test.ts))
- **The playground never decides differently from a server.** What you try there is what you would get. ([playground](../tests/playground.test.ts))
- **A reader of an email never gets another ad just because they open it again, and a changed share never moves more readers than it needs.** A sponsor's picture shouldn't turn into another's while the email lies in the inbox. ([settle](../tests/settle.test.ts))
- **A reader never sees a sponsor they hid, and the server never keeps who hid whom.** Someone who said no to a sponsor was heard, and nobody wrote down who it was. ([hidden](../tests/hidden.test.ts))
- **Another company's code never reaches a reader who didn't let that company in.** Where such ads wait for consent, saying no is enough to keep it away. ([consent](../tests/consent.test.ts))
- **One reader who leaves early never costs another their ad.** Readers come and go in the same second, and each gets an answer. ([leaving](../tests/leaving.test.ts))

## What is counted

- **A showing never counts twice, however often and in whatever order it is told.** Your sponsor pays for what happened, not for what was said twice. ([count](../tests/count.test.ts), [workerd](../tests/workerd.test.ts))
- **A made-up token, another website or an old token never counts.** A view has to come from an ad your server really chose. ([count](../tests/count.test.ts))
- **A flood of requests never runs up the counts past the day's ceiling.** One bad night can't fill a month's report. ([count](../tests/count.test.ts))
- **A click after midnight never lands on the wrong day.** The numbers of a day add up, also at its edge. ([count](../tests/count.test.ts))
- **A kind of ad never costs more database rows than [Costs and limits](costs.md) says.** The costs page has to stay true when the code changes. ([workerd](../tests/workerd.test.ts))
- **Trying a change on a past day never changes anything.** You can ask "what if" without touching what was. ([trial](../tests/trial.test.ts))

## What is stored

- **An update never drops, renames or rewrites what a server has stored.** Your records outlive every version. ([schema](../tests/schema.test.ts))
- **No table is ever forgotten in a backup, and a restored server never differs from the one that was saved.** A backup is only worth something when it brings your server back. It lists [what isn't in it](backup.md#what-isnt-in-it). ([backup](../tests/backup.test.ts))
- **A new record never gets the number of a deleted one.** Order 36 is one order, for good. ([backup](../tests/backup.test.ts))
- **Records that leave for Revive never come back different without a word.** You can leave, and know what you take along. ([leave](../tests/leave.test.ts))
- **A screen never reads every record to show a few.** The admin stays quick when you have thousands of records. ([scale](../tests/scale.test.ts))

## Money

- **Credit is never used twice, and never more than there is.** Credit is a promise to a sponsor, and counts once. ([credits](../tests/credits.test.ts))
- **An invoice number is never skipped or given twice, also when two people bill at once.** A tax office asks where number 14 went. ([invoices](../tests/invoices.test.ts))
- **An invoice never changes after it was written.** What you sent is what stays in your books. ([invoices](../tests/invoices.test.ts))
- **A month that was closed is never written again.** What you told your bookkeeper in March is still so in June. ([earned](../tests/earned.test.ts))

## Who sees what

- **Someone who works on one website never sees or changes another's records.** A colleague sees their own website's business, and no other. ([staff](../tests/staff.test.ts))
- **A program with a key for one website never reaches another.** The same goes for a program. ([api](../tests/api.test.ts))
- **A sponsor's account never opens a booking it isn't linked to.** Sponsors see what is theirs. ([accounts](../tests/accounts.test.ts))
- **A sponsor never learns that someone else made an offer, how many did, or how high.** A sealed offer stays sealed. ([offers](../tests/offers.test.ts))
- **A sponsor's HTML ad never acts as the server it is sent from.** An ad someone sent you can't pretend to be your server. ([html](../tests/html.test.ts))
- **A picture a stranger sent is never public before someone books it, and never taken for what its name says.** What a stranger uploads isn't on the web until you say so. ([pictures](../tests/pictures.test.ts))

## Run them yourself

`pnpm test` runs all of these. `pnpm proof`, against `pnpm dev`, counts 1,000 showings and pauses an order while readers come. It fails on one wrong count or one ad after the pause, and also runs on every change.

<details>
<summary>The tests by name</summary>

- [rivals.test.ts](../tests/rivals.test.ts): "two sponsors of one category never show on a page together, however it asks", "nobody shows beside a whole page's order, even where it has no flight or asks later".
- [playground.test.ts](../tests/playground.test.ts): "whatever is booked, every reader gets an ad, and the week comes out as it was sold", "a server with the playground's records gives every reader the same chances, for the same reasons".
- [settle.test.ts](../tests/settle.test.ts): "a reader always gets the same ad, and each ad its part of the readers", "when an ad comes, only as many readers as it needs get it".
- [hidden.test.ts](../tests/hidden.test.ts): "a hidden sponsor's ad doesn't show, and the other one does", "nothing kept says who asked".
- [consent.test.ts](../tests/consent.test.ts): "a tag shows where nobody bought, only to readers who let the company in, and the next step has the rest".
- [leaving.test.ts](../tests/leaving.test.ts): "an ad on a page is chosen after another reader left at any moment".
- [count.test.ts](../tests/count.test.ts): "repeats and events out of order count once", "a made-up token, another website and an old token count nothing", "a flood stops at the day's ceiling", "a click after midnight counts on the day of its showing".
- [workerd.test.ts](../tests/workerd.test.ts): "no kind of ad writes more rows for a showing than it says".
- [trial.test.ts](../tests/trial.test.ts): "trying writes nothing, and only a day that is over can be tried".
- [schema.test.ts](../tests/schema.test.ts): "no change to the database drops, renames or rewrites what is stored".
- [backup.test.ts](../tests/backup.test.ts): "every table is in a backup, or left out on purpose", "a server is the same again from its backup", "a deleted record's number is never given out again, here or after a restore".
- [leave.test.ts](../tests/leave.test.ts): "what leaves for Revive comes back the same, or the list says what doesn't".
- [scale.test.ts](../tests/scale.test.ts): "with 10,000 of each, every one is found, opened and changed, and no screen reads them all".
- [credits.test.ts](../tests/credits.test.ts): "credit can't be used twice, and never more than there is or is owed".
- [invoices.test.ts](../tests/invoices.test.ts): "two at once bill a part once, and the numbers of a site have no gaps", "one never changes with its order, its sponsor or its site".
- [earned.test.ts](../tests/earned.test.ts): "a price is spread over its days, and a closed month stays as it was".
- [staff.test.ts](../tests/staff.test.ts): "nobody sees anything of a site they don't work on", "nobody changes anything of a site they don't work on".
- [api.test.ts](../tests/api.test.ts): "a key for one site reads and changes nothing of another".
- [accounts.test.ts](../tests/accounts.test.ts): "an account opens nothing it isn't linked to, on any page and with any form".
- [offers.test.ts](../tests/offers.test.ts): "nobody can learn from their pages that there is another offer, how many, or how high".
- [html.test.ts](../tests/html.test.ts): "an ad's page can't be the server's own page, whatever it loads".
- [pictures.test.ts](../tests/pictures.test.ts): "a picture is private until it is booked, and then it is the library's", "a file is what its own bytes say".

</details>

## What next

- [The playground](https://webmultipliers.github.io/emdash-flight-server/playground/#hard) plays the hard cases, such as two competitors on one page.
- [What the server keeps](privacy.md) is the same kind of page about people.
