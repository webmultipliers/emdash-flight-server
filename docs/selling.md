# Selling to sponsors

A sponsor wants to know what they can have, what it costs and when it is free. With Flight, your website can have a page that answers all three. They pick a package there, write their ad and send it to you, without an account. Nothing runs until you say so.

For a sponsor you agreed with some other way, [book the ad yourself](admin.md#book-an-ad-yourself).

## Open the page

1. Under **Inventory**, **Packages**, add what you offer: which places for an ad, for how many days, at what price. The admin calls such a place a placement. With more than one website, a package can have places [on several, or on all of them](network.md#sell-a-package-for-several-websites). It can be [in your emails too](email-ads.md#sell-both-in-one-package).
2. Under **Inventory**, **Web**, open your website. Under **Settings**, **Selling**, turn on **Page for sponsors** and save.
3. Link to the page from your website. Its address is `/<site>/sponsor`, and it is on the same screen. Or show it [inside a page of yours](#put-it-in-a-page-of-your-website).

On the same screen you can choose a **Logo**, a **Color** for the buttons, and the terms a sponsor accepts before sending. What they agreed to is kept word for word, for you and on their private page.

When somebody shares a link to one of your public pages, in a chat or on a social network, it shows the page's title, the first words of what the page says, and a picture. Choose that picture under **Picture that shows where a link to its public pages is shared**: a PNG or JPEG of 1200 by 630 pixels. Without one, your logo is shown. Private pages of sponsors show no picture.

### Put it in a page of your website

The page for sponsors can sit inside a page you already have, such as “Advertise with us”. On the website’s screen, under **For sponsors**, copy the code under **Or put it in a page of your website**, and paste it where you want the page to be. WordPress takes it in a Custom HTML block.

It works on the domains the site has in Flight, and on no other website. Once a sponsor sends the form, their private page opens in the whole window.

### The media kit

A media kit is what a sponsor reads before they ask. Yours opens together with the page, at the server's own address. It has your packages and when they are free, what an ad needs, and an ad to try in place on a computer and a phone, or in an email. What a sponsor writes there goes along to the form. What your placements did lately is in it only for packages where you turned that on.

With several sites, `/?site=<site>` is the address of each, or give each [an address of its own](own-domain.md#several-websites). While you are signed in, `/media-kit` shows what visitors see, and sites that aren't open yet.

### See what comes of them

The website’s screen, under **For sponsors**, says for the last 30 days how often your media kit and your page for sponsors were opened, how often somebody began the form, and how many requests came. If many open the page and few begin, look at the price or at what the package promises. If many begin and few send, the form asks for something they don’t have yet.

These are totals. Someone who comes twice counts twice, and so do you when you open the page. Bots that say what they are don’t count.

### Speak your sponsors’ language

Under the site’s **Settings**, **Selling**, choose the **Language of what sponsors read**: English, Spanish or Arabic. Everything Flight says to that site’s sponsors is then in it: the media kit, the request form, their private pages, proposals, insertion orders, invoices, results and emails, with days, numbers and prices written as that language writes them. Pages in Arabic run from right to left.

- **Your own words stay as you write them**: the names of packages and placements, terms, notes, emails you changed, and the label over the ads.
- **What was agreed stays as it was read.** A proposal that is out, an accepted insertion order and an invoice keep the language they were written in.
- **The admin stays in English**, and so do the files sponsors download.
- With several websites on one server, each has its own language.

## What a sponsor sends you

### A sponsor sees their ad on your website first

The form has a button, **See it on the website**. It opens a page of your site in a new window, with the sponsor's own words and picture in the place they chose. A second button shows it on a phone's width. Nothing is counted, booked or kept.

- **Only they can see it.** What they typed stays in their own browser, so the same link shows no ad to anyone else. It stops working after half an hour, or when the form is closed.
- **It opens your home page.** If your ads aren't there, write the address of a page that has them, such as an article, under **Page they see it on** in the site's settings, **Selling**. A package for some pages only opens one of those. On a page without a place for the ad, a line says so, and the ad shows once the sponsor goes on to a page that has one.
- **To turn it off**, turn off **Sponsors see their ad in place while they type it** there. Links that are open then stop working too.

<details>
<summary>If the preview stays empty</summary>

If a page of your site cuts itself off from the window that opened it (a `Cross-Origin-Opener-Policy` of `same-origin`), it can't show the ad and says so. If it has a content security policy, pictures need `blob:` in its `img-src`.

</details>

### One picture in every size

A package can have places of different sizes, such as a wide banner over the page and a tall one beside it. Few sponsors have a picture for each. So turn on **Let sponsors send a picture** on the package.

1. The sponsor chooses one picture in the form. A photo from a phone works.
2. They press on what must stay in view, and see every size as it will be. A logo or a picture with words fits better whole, with a color beside it.
3. They send it. You get each size, and see them all under the request.
4. You book it. Each size becomes an ad of its own, in the placements that have room for it. Where a placement takes several sizes, readers get the one their page has room for.

A size that would look soft says so. Someone who has finished banners chooses them all at once instead, one file of up to 2 MB for each size. That is also how it works without JavaScript.

**To use it again.** The sponsor's private page keeps the whole picture, the words of their ads that ran, and any logo they add, up to 30 pictures. **Sponsor … again** opens the form with them. Such a request says whose private page it came from. You see their pictures on the sponsor's screen, under **Pictures they keep**, and can copy one to your media library for an ad you make yourself.

## What you can still sell

### What is free

Under **Inventory**, **Availability** is a calendar of what you can still sell. It opens on this month. The arrows go to the next ones, and **Quarter** shows three months at once, week by week. It reads like a Gantt chart: a row for each placement, the days from left to right, and a bar for each booking.

Each placement says in words what is left, such as "Free: all of it Mar 1 to Mar 9; 30% Mar 10 to Mar 31". Press a day to see who has it, who holds it and whose last day it is.

**To move a booking, drag its bar** to other days, or press it and choose its first and last day, which is how it works on a phone. A hold moves at once. A booking that was promised to its sponsor asks first, because their order page will show the new days. The order's days go along with its flight. If the order has other flights, change its days on the order first.

When ads are for some pages only, a placement's number is for the page where the most is sold, so other pages can have more left. Sponsors without a share of their own share the rest, so they don't take any of the number. House ads aren't on the calendar: they fill what is free.

<details>
<summary>What the colors and bars mean</summary>

- **The blocks over the days** are what is left. Green is free, and the greener the more: "All free", "30% free". Gray is sold out. Stripes along the bottom are the part that is on hold. In a quarter it is the fullest day of each week. Days that are over are hatched, and a blue line is today.
- **A bar is a booking** over its days, with its sponsor and its share. A sponsor has the same color in every row. A dashed bar is on hold, a gray one is paused, and a bar without a round end goes on before or after what is shown. A bar that says **Kept** is no booking: its days wait for a sponsor who [can renew first](bookings.md#let-a-sponsor-renew-first). A bar that goes on says its last day, and a diamond on a dashed bar is the day its hold runs out. Press it to open the order.
- **Press a day in the row at the top** to see it for every placement at once.
- **Sponsored posts and podcast episodes** have a row too.
- **Under the calendar** is what ends between today and the last day shown, and what is on hold, with the day each hold ends. The sponsors whose booking ends are the ones to ask about renewing.

</details>

### When the days are taken

The page for sponsors has a waiting list under the form, while some days of a package can't be chosen. Someone picks what they want and a first day, and leaves an email address. They write no ad, and nothing is booked.

1. **The days come free**, because a booking ends early, is cancelled or its hold runs out. The server looks once an hour, by the same rules as the page.
2. **You get one email**, and the **Overview** says so. Under **Sales**, **Requests**, the **Waiting list** names who asked first and their address.
3. **You write to them**, with the link to your page, and press **I offered it**. Nobody holds the days for them: whoever asks first gets them.
4. **If the days are still free three days later**, the next one who wanted them gets a turn, and you one more email.

If the days are taken again before you wrote, the task goes away by itself. An address deletes itself 90 days after you offered the days, or after the first day they wanted, and **Remove from the waiting list** does it at once. A list holds 500, and one sender can send ten forms a day.

### Try a change before you sell it

Before you sell one more booking, you can see what it would have done to the others. **Testing**, **Bookings** takes a day of the last 30 that is over, with the bookings you had then, and splits it again with one change:

- a new booking, with a share of the views or a part of what is left, or
- another share for one you have, or the day without it. One that is still to come is tried as if it ran that day.

You see each sponsor's part as it was and as it would have been, and about how many views that is.

**Keep it as a new flight** opens the form with the share filled in. Nothing is kept until you save it there.

It looks back and forecasts nothing. For a booking on some pages or for some readers only, it says the most it could have had, because requests are counted by placement and not by page. Sponsors who are never [on one page together](admin.md#sales) are split as if they were.

## What to charge

### Find a first price

Open a package that sells a share of the views. Under **A price from the last 30 days** is a sum, one step on each line:

1. How often a page asked for an ad in its placements.
2. The package's share of that.
3. The same for the days the package runs.
4. How many of the ads served there were seen.
5. What that is worth at your rate.

You name the rate: under **Settings**, **Price rules**, **What 1,000 seen ads are worth to you**, type an amount and save. Two numbers help you find it. An ad network's own report says what it pays you for 1,000 views, which is the least a sponsor should bring. And each order you had with a price says on its screen what it came to **per 1,000 seen**.

Type the price you want, and the screen says what it comes to for 1,000 seen, so you can compare packages. The sum isn't there for a package without a share, for some pages only, for a post alone, or until its placements were in use for 30 days. The screen says which.

### What the past says about a price

A placement's screen shows its last 30 days beside **the usual one**: the median of the website's placements, each number by itself. It helps when you talk about price. It needs three placements that have each been in use for 30 days.

A package that sells a share of the views, which its form calls the share of voice, says what that share would have been: "From May 1 to May 30, 25% would have been about 2,500 of the 10,000 times a page asked for an ad." Sponsors see it only when you turn on **Show sponsors the last 30 days** in the package, and what it said when they sent their request is kept in their summary.

A package for one page, topic or word of your list says it about those pages, as an estimate. It needs seven whole days since you listed that page.

Don't sell it as a promise. The line isn't there when its share can't be known: for a package without a share of its own, for several pages at once, because one page can be more than one of them, or with a placement in use for less than 30 days.

### What your pages are read for

**Reports** says under **What the pages were about** how much of each placement's traffic went to each page, topic and word of your site's list, such as "Bread, about 12%". So you see what is worth offering by itself. A page can have several topics, so the parts can add up to more than 100%.

It is an estimate. Each day the first 200 times a placement is asked for an ad are all looked at, and one in ten after that, which counts for ten. With a few thousand a day it is mostly within a few percent of the real number. A page counts from the day after you list it.

The site's screen says beside each one whether it was found in the last 30 days. **Not found** after two weeks mostly means that no page says it that way: check the spelling, or read a page's tags there.

### Prices that depend on the days

A package has one price, and can have rules that change it:

- **Months that cost more or less**, such as `December +25%, July -20%`. They count for the days in that month: a package with 10 of its 30 days in December costs a third of those 25% more.
- **Days with little left**, such as `last 50% +10%, last 25% +20%`: a day with half or less still free costs 10% more, and one with a quarter or less 20% more. Each day counts for the smallest part it fits in. How much is free is what your bookings leave on the package's own pages, in the placement with the least. Drafts count as taken while they hold their days. A package that sells all the views never costs more this way, because its days are free or taken.
- **Percent off for asking early**, when the first day is as many days ahead as you say.
- **Percent off for taking all of it together**, for a package with more than one placement, or with a post too. Its price is then what the parts cost one by one.

The page for sponsors says these rules with the package. Once a sponsor chooses a first day, it shows the price for their days with each step, such as "December, 25% more for 10 of 30 days: +$25.00". Nobody can send a request at a price they haven't seen: if it is another one, the form shows it and asks them to send again.

The price and its steps are kept with the request, on the sponsor's private page and in their summary. Changing a package later, or booking more on those days, changes only what new requests are quoted.

### Give someone a discount code

A code gives a partner a better price without a package of their own.

1. Under **Inventory**, **Discounts**, press **Add a discount code**.
2. Choose the site, and write the code as a sponsor types it, such as `SPRING10`: 4 to 24 letters, digits and dashes. Capitals and spaces don't matter. **Who it is for** is a note that only you see.
3. Say what it takes off: a percentage, or an amount. An amount works for packages in the same currency.
4. Tick packages if it isn't for all of them, and set a last day or a number of times if it should stop by itself.

The form for sponsors has a field for a code while the site has one that is on. A package on several websites takes the codes of its own website. The price for their days changes before they send, with the code as the last step. It isn't taken off a package whose price you agree on.

Where a package [says what each part costs](#what-each-part-costs), the code is for the ad space only, and an amount never takes off more than that costs. Turn on **Take it from posts and episodes too** for a code that is for everything.

**It is used once a request is sent.** If you decline the request, or delete it without an answer, that use is free again. A booked one counts for good, also after you delete its request. Turn a code off to stop it at once: requests already sent keep their price.

A code that is wrong, over, used up or for another package says only that it doesn't work. A sender can try ten in a minute, so choose a longer one than `SAVE` when it takes off much.

### Take offers for a place several sponsors want

When several sponsors want the same place, such as the whole page in December, you can take offers and choose.

1. Open the package and set **Take offers until** to the last day. A price in the package is the least anyone can offer. Leave it empty to take any.
2. On the page for sponsors, the package says "Offers from $300.00", or "Make an offer". A sponsor sends their first day, their share of the views up to the package's own, and their price, with their ad as usual. A smaller share can fit on days when the full one doesn't.
3. After the last day the package leaves the page. **Deals** and your Monday email say that it is time to choose. You can choose sooner too.
4. Open one of the offers under **Sales**, **Requests**. It lists the others beside it, with their price, share and days. In the one you want, the others that wait for the same package can be turned down with it: the ones that want some of the same days on the same pages are ticked already. Press **Make it a draft booking**.

The others get the same plain no as any declined request, without a reason. If your site sends [emails to sponsors](emails.md), they get that by email too.

**Nobody learns about another offer**, how many there are, who made them or how high they are. A sponsor who wants to change theirs sends a new one.

An offer names its own price, so months, days with little left, asking early and discount codes change nothing. To sell the package at its price again, empty the day.

## When you write to a sponsor first

### Keep a list of who to pitch

Keep who you want to write to under **Sales**, **Prospects**, so that you still know in February whom you meant to ask about March.

1. Press **Add a prospect**. Only the name is needed. Say where you know them from, what you want to offer, and the day it could start. A **package** fills in a proposal and an order later. **Stage** says how far you got: new, contacted, proposed or lost.
2. Set **Follow up on**. When that day comes, the Overview and **Deals** say so, and your Monday email lists everyone to follow up with that week.
3. After you write or talk to them, open them and use **I was in touch today**: what came of it goes on top of your notes, and you choose the next day. Someone new is then **Contacted**.
4. **Write them a proposal** opens the package's form with their name and the day in it. Once it is written, they are **Proposed**.
5. When they say yes, press **Make them a sponsor**. Their contacts and your notes move to the sponsor, they leave the list, and the form for their first order opens with the days filled in, and the price too unless it depends on the days. If a sponsor of that name is there already, they get what is new.

When it comes to nothing, mark them as **Lost**. They leave your deals and your follow-ups, and stay in the list under **Lost**, so that you can try again later.

You can search the list for a name, for words in your notes, or for a month, such as `March`.

**The server never writes to a prospect.** You do, from your own mailbox. Each one is deleted a year after your last touch or the follow-up you planned. Delete one sooner on its own screen.

### Move deals along on a board

**Sales**, **Deals** opens on a board with a column for each stage: Prospect, Contacted, Proposed, Asked, Held, Booked, Running and Ended. Each card says who it is, what they want, what it is worth, its days, and what waits for you. Over each column is what its cards come to in money.

Drag a card to another stage, or press **Move** on it and choose where it goes. On a phone, hold the card for a moment to pick it up, and take it to the edge of the screen for the stages beside it. One stage shows at a time there: swipe to the next, or press its name at the top.

On a computer, an empty stage is closed to a strip, which still takes a card. The arrow in a stage's head closes or opens it, and your browser remembers that. An orange line marks what waits for you now, and a grey one what is planned.

| From | You can move it to |
| --- | --- |
| Prospect, Contacted, Proposed | Each other, **Held**, which makes them a sponsor and opens the form for their first order, or **Lost**. Those two ask you first |
| Asked | **Held** or **Lost**: their request opens, to book or decline it |
| Held | **Booked**, which authorizes the order, or **Lost**, which cancels it. Both ask you first |
| Booked, Running | Nowhere: the days move them |
| Ended | **Held**: the order opens, to renew it |

A card also moves by itself when you do the same thing somewhere else, so the board is never out of date.

### Write a proposal

1. Open what you want to offer: a **package**, or an **order** that is still a draft, for something no package has. An order needs a flight or a mention first.
2. Under **Proposals**, open **Write a proposal**. Say who it is for and until when it holds. For a package, choose the first day too, and a price if it isn't the package's own.
3. Add a note if you like. It stands above the offer. You can also say what the placements did in the last 30 days.
4. Press **Make the proposal**, and copy its link. To send it on paper or as a PDF, open the link and print the page.

The page says the places, the share, the days, the price and your terms, and names no other sponsor. **It stays as you sent it**: a price you change later changes only new proposals. After its last day it says that it is over, and still shows what was offered.

**They can say yes on the page.**

- **From a package**, they add their ad there. What they accept comes to you under **Sales**, **Requests**, at the price and on the days you offered, and you book it like any other request.
- **From a draft order**, they accept your terms and go on to their private page. You hear of it by email, and authorize the order.
- **Where the price is to be agreed**, or the days were taken since, the page says where to write to you instead: the site's **Address their replies go to**.

A proposal alone books nothing. One from a package holds no days, and the screen tells you if they are taken already. One from an order says until when the order holds its days.

Whoever has the link can read the price. **Replace its link** or **Turn its link off** stops the one you sent. **Sales**, **Deals** lists the proposals you made, without their links. People who can only read don't see the links at all. One is deleted a year after it ended.

### Have a sponsor accept an insertion order

Some sponsors can't pay without a document for their finance department. An insertion order is that document: one booking on one page. It has both businesses, the places, the share, the days, the price, when to pay and your terms. If you wrote [what each line costs](payments.md#what-each-line-costs), it says that too.

1. Write how to pay and how to cancel in the terms under **Inventory**, **Web**, if you haven't. Everyone who accepts a document accepts those.
2. Open the order. It needs a price, or to be complimentary, and a flight or a mention.
3. Under **For the sponsor**, open **Ask the sponsor to accept one**. Write both businesses as the document should name them, such as name, address and tax number. The next order starts with what you wrote here.
4. Press **Ask for their acceptance**, and send the sponsor the **order link**.

The sponsor reads it on their booking page and types their name. You get an email, and **the exact words are kept** with the name and the time. They can print it, and you can open it on the order's screen.

**If you change the order's days, places, share or price**, what each line costs, or when it is paid, the page asks the sponsor to accept a new one. It has the next number, such as 12-2, and the old one stays as it was. Send them the link again, because nobody is emailed by itself. Another ad, a new name for a placement or a pause asks for nothing.

A missing acceptance stops nothing: the ad runs when you approve the order (set it to **Authorized**). It is a record of what was agreed, not a certified signature, and nobody checks who types the name. If you need more than that, ask someone who knows the law where you are.

Each accepted document has a **fingerprint** of its exact words (SHA-256), with a link to them, so anyone can check that no letter changed.

## More than ad space

### Sell a post together with ad space

A package can have a sponsored post or a podcast episode in it, beside its placements, or alone.

1. Open the package and choose **Post or episode in it**. For a post alone, tick no placement and choose the site.
2. In the form, sponsors write what it should be about. You make it with them, on your own website.
3. When you book the request, the draft has the post as a line of its own, with a tracked link to put in it. Its day is the first day of the booking, and you can change it.

Clicks on that link are an estimate. The sponsor's results show them beside what the ad did, and never add the two.

#### What each part costs

A post takes work and ad space doesn't, so a discount on both can cost you more than you meant. Write what the post costs, and the ad space is the rest of the price. Sponsors see each part's price.

Then every price rule and every discount code changes only the ad space. With a post for $400 and ad space for $100, a code of 10% takes off $10. The booking has the post at $400 and the ad at $90, so [credit, months and shares](payments.md#what-each-line-costs) are right from the start. Ad space in several placements is divided evenly between them. You can change that on the order. In a package with one price, rules and codes change all of it.

### Give an ad away or trade it

Not every ad is paid with money. The admin calls such an order **Comp or barter**: comp is an ad you gave free, and barter one you traded.

1. On the order, choose the kind **Comp or barter**.
2. **What it would have cost** is the value you state for it. **What you got for it** makes it a trade, such as "Two mentions in their newsletter". Leave that empty for an ad you gave free. **What that is worth to you** is your own estimate.
3. Under **Finances**, choose the days, such as a whole year, and open **Orders**.

Cash, trades and what you gave free have lines of their own, and each currency too. They are never added together. Under them is what you got for each trade, and how many orders have no price or value.

An order that is paid can also have a part that is traded or free, such as a paid ad and a post for a mention. See [pay for one part and trade for another](payments.md#pay-for-one-part-and-trade-for-another).

The sponsor reads what you get in return only on a proposal or an insertion order made from the order. The values are for you. What a trade means for your tax depends on where you are, so ask someone who knows.

### Sell a political ad

In the EU, whoever publishes a political ad has to say on it that it is one, who is behind it and where to read more ([Regulation (EU) 2024/900](https://eur-lex.europa.eu/eli/reg/2024/900/oj), Articles 11 and 12). That counts when the ad is shown in the EU, wherever you and the sponsor are. It is about ads by or for a party, a candidate or another political actor, and about any ad made to influence an election, a vote or a law. Some countries, and some websites and companies, don't allow such ads at all. Before you take one, ask someone who knows the law where you are.

1. On the order, under **Settings**, **Political ad**, turn on **It is a political ad**, and save.
2. The order opens on **Notice**. Fill in what only you and the sponsor know: who they are, where the money is from, how the amount was worked out, what vote or law the ad is about, and where readers report a problem with it. The days, the price, the places and the counts come from the order.
3. Press **Save the notice**.

Each ad of the order then has the label **Political advertisement**, the sponsor's name and a link to the **Transparency notice**, a public page. The page has a version for programs too, as JSON.

**While something is missing in the notice, its ads don't run**, and the order and its flights say what it is. Everyone can read what you write there, so write nothing that isn't meant for them. Correct it as soon as something changes: the page always shows the newest words.

- **Readers' places.** In the EU, a political ad may be aimed at readers by personal data only with their explicit consent to just that. A reader's place comes from their IP address, and this server doesn't ask for such consent. So the **Notice** screen warns you when one of the order's flights is for some countries, regions or cities, or on the reader's own clock.
- **Posts and episodes.** You write those yourself, so the label and the link in them are yours to add.
- **How long.** The notice stays for seven years after the order's last day, and is then deleted. **Remove personal details** of its sponsor deletes it at once, so save a copy first if your law asks you to keep it.

Checking who the sponsor is, and whether you may show the ad, stays with you.

## When nobody bought a place

Each placement has an order of steps for views that stay unsold. Choose them on its screen, under **Settings**, **When nothing is sold**. The first step that has something to show is the one that shows, and every sponsor gets the part they bought before any of them.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/filling-dark.png">
  <img src="graphics/filling.png" alt="A bar with 40% and 25% sold, and 35% that nobody bought. The rest goes to the first step that has something: house ads, then a thank-you to sponsors, then nothing." width="720">
</picture>

| Step | What shows | How it is counted |
| --- | --- | --- |
| **House ads** | Your own ads, such as **Advertise here** or a course of yours | Served, seen and clicked, like any ad |
| **An affiliate's ad** | An ad with your affiliate link. Make it as a flight in a house order, and choose **Affiliate** as its tier | Served, seen and clicked here. What you earn is in the affiliate program's own reports |
| **Another company's tag** | A tag of an ad network or another ad server, for what is left only. Paste it as an HTML ad, make it a flight in a house order, and choose **Another company's tag** as its tier | Served, seen and clicked here, apart from everything else. What you earn, and how it counts, is in that company's own reports |
| **A thank-you to sponsors** | One line with the names of sponsors who have an ad on the website now, each with a link to their website | Only how often it was the answer. It is no ad of anyone's, so nothing in it is counted |
| **Nothing** | The slot closes | How often nothing showed |

Until you change it, a placement shows house ads and then nothing.

- **A thank-you names only sponsors you name to readers.** Turn that on on each sponsor's screen. It never names one beside a competitor's ad, or while another sponsor has the whole page. If nobody is left to name, the next step has its turn.
- **When no step has anything**, sponsors with a share have the whole place.
- **A house ad in a placement without that step doesn't show**, and its flight says so.
- **An affiliate's ad is an ad**, so it has your label like every other one. Many programs and countries also want you to say that you earn from it: put that in its words.
- **Another company's tag changes something for your readers.** That company learns the IP address and browser of whoever gets it. So it is off until you choose it in a placement, and the placement's screen says what it means, with words for your privacy policy. It waits until your site's consent tool says that the reader let the company in, and never loads for a browser that sends Global Privacy Control. [Consent](consent.md) says how that works.
- **One press turns such tags off everywhere:** **Turn off other companies' tags everywhere**, on the Placements screen while any placement has one. Only an administrator can.

**Testing**, **Ads** shows each step, which one fills the rest, and why the others don't.

**Reports**, **Placements** then says for the days you choose how often each placement was asked for an ad, and how that splits: sold, your own ads, another company's tags, a thank-you, or nothing. Below it, sold ads and your own are side by side with how often they were served, seen and clicked. Ads that were traded or given free count as sold, and have a row of their own.

### Advertise here

A place nobody bought is seen by the readers most likely to buy it. Once the page is open and has a package, each placement, under **Inventory**, **Placements**, has a button under **When nothing is sold**: **Show “Advertise here”**. It puts an ad there with your website's name, a line of words and a link to the page.

- **It fills only what nobody bought.** It is a house ad, so every sponsor keeps the part they were sold. A sponsor who bought 40% and had all of the views until now has their 40% from then on, and this ad the rest. **Testing**, **Ads** shows who gets what.
- **The words are yours.** Press **Open it** and change them like any ad's.
- **It has no last day.** To stop it, open its flight and turn it off.
- **When you turn the page for sponsors off**, the ad stops by itself, and the Overview says why. It is back when the page is.

A placement that takes only pictures needs a picture of your own that says so. Its screen has a button that starts one with the link filled in. On Cloudflare the ad [costs what any other does](costs.md#what-uses-more).

## Tell readers who your sponsors are

A website can have a page that says who sponsors it, how a sponsor's message is labeled and what is counted. It is off until you turn it on.

1. Under **Inventory**, **Web**, open your website. Under **Settings**, **Selling**, turn on **Page that names its sponsors** and save. Its address is then under **For sponsors**, such as `https://sponsors.example.com/your-site/sponsors`. Link to it from your privacy policy or your footer.
2. For each sponsor who agrees to be named, open them under **Sales**, **Sponsors**, turn on **Name them to readers** and save.

The page lists a sponsor under **Sponsors now** while an ad of theirs runs on the website, and for 30 days after a post or episode of theirs. Afterwards they are under **Earlier sponsors**, if their ad was ever shown. It has their name and a link to their website, and nothing about what they bought. The page says that there can be sponsors it doesn't name.

## Give the pages your own styles

Somebody who knows CSS can write it into **Your own styles**, on the site's screen under **Settings**, **Selling**. It is on every page that sponsors of this website see: the media kit, the form, their private pages, proposals and invoices. The guide, the admin and the ads themselves stay as they are.

```css
:root { --brand: #0a4d3c; --over: #fff; }
body { background: #fbf8f1; color: #1c1c1c; color-scheme: light; font-family: Georgia, serif; }
h1 { font-size: 2.5rem; }
button, .button { border-radius: 2rem; }
```

<details>
<summary>What you can count on, and what is refused</summary>

- **These names stay**: `--brand` is the color of buttons and `--over` of the words on them, `--line` of thin lines, `--quiet` of small print and `--wrong` of mistakes. `.box` is a framed part, `.button` a link that looks like a button, and `.logo` your logo. Any other class can change with an update, so prefer plain elements such as `h1`, `p` and `table`.
- **It can load nothing.** A private page's address is its only key, and a picture or font from elsewhere would tell it to someone. So `url()`, `@import`, `@font-face` and backslashes are refused when you save, and the pages wouldn't load them either. Use fonts that devices have.
- **When a page can't be read**, turn off **Use your own styles**. Your CSS stays in the form, and the pages are as they were without it.
- **Pages follow the reader's light or dark setting.** If you set a background, set the color of the words too, and `color-scheme`, as above.

</details>

## What next

- [Running a booking](bookings.md) goes on from here: the request, the ad, the results and the renewal.
- [Taking payments](payments.md) is how the money gets into your own Stripe account.
- [The tour](https://www.serveflight.com/tour/) shows the page, the request and the agreement as a sponsor sees them.
