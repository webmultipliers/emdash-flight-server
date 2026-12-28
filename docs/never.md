# What can never happen

Your sponsors trust you with their money and their name, so you need to know what Flight will never do to them. These are its promises. A test tries to break each one on every change to the program, and a change that breaks one isn't released.

## Which ad a reader gets

- **Two sponsors of one category never show on a page together, or in one email.** A flour mill didn't pay to stand beside another flour mill.
- **Nobody ever shows beside an order that bought the whole page or email.** Who bought it alone gets it alone.
- **A booking never gets another part than it was sold, whatever else is booked.** A sponsor who bought a quarter of the views gets a quarter, give or take what chance does.
- **A booking for your entire network never takes a place somebody bought.** On a website you add later, it goes only where there is room.
- **An ad in an email never changes just because a reader opens it again.** A sponsor's picture shouldn't turn into another's while the email lies in the inbox.
- **A reader never sees a sponsor they hid.** The server doesn't keep who hid whom, either.
- **Another company's code never reaches a reader who didn't let that company in.** Where such ads wait for consent, saying no is enough to keep it away.
- **One reader who leaves early never costs another their ad.** Readers come and go in the same second, and each gets theirs.

## What is counted

- **A showing never counts twice.** Your sponsor pays for what happened, not for a page that reported it again.
- **A made-up view never counts.** It has to come from an ad your server really chose, on your website, and lately.
- **A view is never left out for being one too many**, unless you set a limit yourself. So your best day counts to its last reader.
- **What was counted never leaves the counts by itself.** Views that [don't look like your readers](traffic.md#what-looks-odd-is-flagged) are flagged, and only you take them out, or choose that such views always go.
- **A click after midnight never lands on the wrong day.** It counts on the day the ad was shown, so each day adds up.
- **Trying a change on a past day never changes anything.** You can ask "what if" without touching what was.

## What is stored

- **An update never drops, renames or rewrites what a server has stored.** Your records outlive every version.
- **No table is ever forgotten in a backup, and a restored server never differs from the one that was saved.** What is left out on purpose [is listed](backup.md#what-isnt-in-it).
- **A new record never gets the number of a deleted one.** Order 36 is one order, for good.
- **Records you take to Revive Adserver are never changed without a word.** You can leave, and know what you take along.

## Money

- **Credit is never used twice, and never more than there is.** What you promised a sponsor counts once.
- **An invoice number is never skipped or given twice.** A tax office asks where number 14 went.
- **An invoice never changes after it was written.** What you sent is what stays in your books.
- **A month that was closed is never written again.** What you told your bookkeeper in March is still so in June.

## Who sees what

- **Someone who works on one website never sees or changes another's records.** You can let a colleague in without showing them everything.
- **Someone who works on some websites never sells or changes what is on others too.** A package for all of them is for someone who works on all of them.
- **A program with a key for one website never reaches another.** It works there and nowhere else.
- **A sponsor's account never opens a booking it isn't linked to.** Sponsors see only what is theirs.
- **A sponsor never learns that someone else made an offer, how many did, or how high.** A sealed offer stays sealed.
- **A sponsor's HTML ad never acts as the server it is sent from.** An ad someone sent you can't pretend to be your server.
- **A picture a stranger sent is never public before you book it.** The server also looks at what the file is, and not at what its name says.

## Run them yourself

`pnpm test` runs all of the tests behind this page. `pnpm proof`, against `pnpm dev`, counts 1,000 showings and pauses an order while readers come, and fails on one wrong count or one ad after the pause.

<details>
<summary>The tests by name</summary>

- [rivals.test.ts](../tests/rivals.test.ts): "two sponsors of one category never show on a page together, however it asks", "nobody shows beside a whole page's order, even where it has no flight or asks later".
- [letter.test.ts](../tests/letter.test.ts): "the pictures and links of an email never give a reader two competitors, in whatever order they ask", "an order with the whole email leaves nothing for others where it shows".
- [playground.test.ts](../tests/playground.test.ts): "whatever is booked, every reader gets an ad, and the week comes out as it was sold".
- [settle.test.ts](../tests/settle.test.ts): "a reader always gets the same ad, and each ad its part of the readers", "when an ad comes, only as many readers as it needs get it".
- [hidden.test.ts](../tests/hidden.test.ts): "a hidden sponsor's ad doesn't show, and the other one does", "nothing kept says who asked".
- [consent.test.ts](../tests/consent.test.ts): "a tag shows where nobody bought, only to readers who let the company in, and the next step has the rest".
- [leaving.test.ts](../tests/leaving.test.ts): "an ad on a page is chosen after another reader left at any moment".
- [count.test.ts](../tests/count.test.ts): "repeats and events out of order count once", "a made-up token, another website and an old token count nothing", "no view is dropped for being one too many, and what isn't counted is still told", "a click after midnight counts on the day of its showing".
- [judged.test.ts](../tests/judged.test.ts): "what one network brings out of proportion is flagged and counts until the operator takes it out", "the operator gets one email and a list in Reports, and can take them out and put them back".
- [rules.test.ts](../tests/rules.test.ts): "past the most views a day an ad still shows, and nothing about those views counts", "whoever is left out sees ads that don't count, or none".
- [trial.test.ts](../tests/trial.test.ts): "trying writes nothing, and only a day that is over can be tried".
- [schema.test.ts](../tests/schema.test.ts): "no change to the database drops, renames or rewrites what is stored".
- [backup.test.ts](../tests/backup.test.ts): "every table is in a backup, or left out on purpose", "a server is the same again from its backup", "a deleted record's number is never given out again, here or after a restore".
- [leave.test.ts](../tests/leave.test.ts): "what leaves for Revive comes back the same, or the list says what doesn't".
- [credits.test.ts](../tests/credits.test.ts): "credit can't be used twice, and never more than there is or is owed".
- [invoices.test.ts](../tests/invoices.test.ts): "two at once bill a part once, and the numbers of a site have no gaps", "one never changes with its order, its sponsor or its site".
- [earned.test.ts](../tests/earned.test.ts): "a price is spread over its days, and a closed month stays as it was".
- [staff.test.ts](../tests/staff.test.ts): "nobody sees anything of a site they don't work on", "nobody changes anything of a site they don't work on".
- [network.test.ts](../tests/network.test.ts): "nothing that was sold there gives way to it, and it goes there once the days are free", "someone who works on some of the websites can't sell, book or change what reaches the others".
- [api.test.ts](../tests/api.test.ts): "a key for one site reads and changes nothing of another".
- [accounts.test.ts](../tests/accounts.test.ts): "an account opens nothing it isn't linked to, on any page and with any form".
- [offers.test.ts](../tests/offers.test.ts): "nobody can learn from their pages that there is another offer, how many, or how high".
- [html.test.ts](../tests/html.test.ts): "an ad's page can't be the server's own page, whatever it loads".
- [pictures.test.ts](../tests/pictures.test.ts): "a picture is private until it is booked, and then it is the library's", "a file is what its own bytes say".

</details>

## What next

- [The playground](https://webmultipliers.github.io/emdash-flight-server/playground/#hard) plays the hard cases, such as two competitors on one page.
- [What the server keeps](privacy.md) says what it knows about readers and sponsors.
