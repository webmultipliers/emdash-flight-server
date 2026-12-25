# Selling to sponsors

A website can have a page where sponsors pick a package, write their ad and send it to you. They need no account, though you can [give them one](#let-a-sponsor-or-an-agency-sign-in), and nothing runs until you say so. It is off until you turn it on.

## Open the page

1. Under **Sales**, **Packages**, add what you offer: which placements, for how many days, at what price.
2. Under **Inventory**, **Sites**, open your website. Under **Settings**, **Selling**, turn on **Page for sponsors** and save.
3. Link to the page from your website. Its address is `/<site>/sponsor`, and it is on the same screen.

There you can also choose a **Logo**, a **Color** for the buttons, and the terms a sponsor accepts before sending. What they agreed to is kept word for word, for you and on their private page.

To go further, give those pages [styles of your own](#give-the-pages-your-own-styles).

The steps on the Overview do the same until something is sold, with one button that opens the page.

## Give the pages your own styles

Under **Selling**, below the color, **Your own styles** takes CSS. It is on every page that sponsors of this website see: the media kit, the form, their private pages, proposals and invoices. The guide, the admin and the ads themselves stay as they are.

```css
:root { --brand: #0a4d3c; --over: #fff; }
body { background: #fbf8f1; color: #1c1c1c; color-scheme: light; font-family: Georgia, serif; }
h1 { font-size: 2.5rem; }
button, .button { border-radius: 2rem; }
```

- **These names stay**: `--brand` is the color of buttons and `--over` of the words on them, `--line` of thin lines, `--quiet` of small print and `--wrong` of mistakes. `.box` is a framed part, `.button` a link that looks like a button, and `.logo` your logo. Any other class can change with an update, so prefer plain elements such as `h1`, `p` and `table`.
- **It can load nothing.** A private page's address is its only key, and a picture or font from elsewhere would tell it to someone. So `url()`, `@import`, `@font-face` and backslashes are refused when you save, and the pages wouldn't load them either. Use fonts that devices have.
- **When a page can't be read**, turn off **Use your own styles**. Your CSS stays in the form, and the pages are as they were without it.
- **Pages follow the reader's light or dark setting.** If you set a background, set the color of the words too, and `color-scheme`, as above.

## Speak your sponsors’ language

Under the site’s **Settings**, **Selling**, choose the **Language of what sponsors read**: English, Spanish or Arabic. Everything Flight says to that site’s sponsors is then in it: the media kit, the request form, their private pages, proposals, insertion orders, invoices, results and emails, with days, numbers and prices written as that language writes them. Pages in Arabic run from right to left.

- **Your own words stay as you write them**: the names of packages and placements, terms, notes and emails you changed. So does the label over the ads, such as “Sponsored”, which is under **Settings** too.
- **What was agreed stays as it was read.** A proposal that is out, an accepted insertion order and an invoice keep the language they were written in.
- **The admin stays in English**, and so do the files sponsors download.
- With several websites on one server, each has its own language. In a sponsor’s account, which can hold orders of several, each order is in the language of its website, and the list of them follows the sponsor’s browser.

The translations were written by an AI, Claude, and no native speaker has read them yet. Have someone who speaks the language open your pages before you send them out, above all the insertion order and invoices. [Say what reads wrong](https://github.com/webmultipliers/emdash-flight-server/issues), and it is put right for everyone.

## A sponsor sees their ad on your website first

The form has a button, **See it on the website**. It opens a page of your site in a new window, with the words and the picture a sponsor typed in the place of the package they chose. A second button shows it on a phone's width. The ad says that it is a preview, and nothing is counted, booked or kept.

- **Only they can see it.** What they typed never goes to the server and isn't in the link. The window with the form hands it to the window it opened, inside their own browser. The same link in another browser, or passed on to someone else, shows no ad. It stops working after half an hour, or when the form is closed.
- **It opens your home page.** If your ads aren't there, write the address of a page that has them, such as an article, under **Page they see it on** in the site's settings, **Selling**. A package for some pages only opens one of those. On a page without a place for the ad, a line says so, and the ad shows once the sponsor goes on to a page that has one.
- **To turn it off**, turn off **Sponsors see their ad in place while they type it** there. Links that are open then stop working too.

If a page of your site cuts itself off from the window that opened it (a `Cross-Origin-Opener-Policy` of `same-origin`), it can't show the ad and says so. If it has a content security policy, pictures need `blob:` in its `img-src`.

## Advertise here

A place nobody bought is seen by the readers most likely to buy it. Once the page is open and has a package, each placement, under **Inventory**, **Placements**, has a button under **When nothing is sold**: **Show “Advertise here”**. It puts an ad there with your website's name, a line of words and a link to the page.

- **It fills only what nobody bought.** It is a house ad, so every sponsor keeps the part they were sold. If you sold one sponsor 40% of the views and nobody has the rest, they had all of them until now. From then on they have their 40%, and this ad has the rest. **Test a request**, under **Delivery**, shows who gets what.
- **The words are yours.** Press **Open it** and change them like any ad's. It promises no price, no number of readers and no free days, so nothing in it goes out of date.
- **It is there once**, however often you press. It has no last day. To stop it, open its flight and turn it off.
- **When you turn the page for sponsors off**, the ad stops by itself, and the Overview says why. It is back when the page is.
- **It isn't sold space.** No report counts it as something you sold.

A placement that takes only pictures needs a picture of your own that says so. Its screen has a button that starts one with the link filled in. The ad costs what any ad does on Cloudflare, in a place that would be empty without it: [what that adds up to](costs.md#what-uses-more).

## When nobody bought a place

Each placement has an order of steps for the times nobody bought. Choose them on its screen, under **Settings**, **When nothing is sold**. The first step that has something to show is the one that shows, and every sponsor gets the part they bought before any of them.

| Step | What shows | How it is counted |
| --- | --- | --- |
| **House ads** | Your own ads, such as **Advertise here** or a course of yours | Served, seen and clicked, like any ad |
| **An affiliate's ad** | An ad with your affiliate link. Make it as a flight in a house order, and choose **Affiliate** as its tier | Served, seen and clicked here. What you earn is in the affiliate program's own reports |
| **Another company's tag** | A tag of an ad network or another ad server, for what is left only. Paste it as an HTML ad, make it a flight in a house order, and choose **Another company's tag** as its tier | Served, seen and clicked here, apart from everything else. What you earn, and how it counts, is in that company's own reports |
| **A thank-you to sponsors** | One line with the names of sponsors who have an ad on the website now, each with a link to their website | Only how often it was the answer. It is no ad of anyone's, so nothing in it is counted |
| **Nothing** | The slot closes | How often nothing showed |

Until you change it, a placement shows house ads and then nothing, as it always did.

- **A thank-you names only sponsors you name to readers.** Turn that on on each sponsor's screen. It never names one beside a competitor's ad, or while another sponsor has the whole page. If nobody is left to name, the next step has its turn.
- **When no step has anything**, sponsors with a share have the whole place, as before.
- **A house ad in a placement without that step doesn't show**, and its flight says so.
- **An affiliate's ad is an ad**, so it has your label like every other one. Many programs and countries also want you to say that you earn from it: put that in its words.

- **Another company's tag changes something for your readers.** That company learns the IP address and browser of whoever gets it. So it is off until you choose it in a placement, and the placement's screen says what it means, with words for your privacy policy. It waits until your site's consent tool says that the reader let the company in, and never loads for a browser that sends Global Privacy Control. Until then the next step has its turn. [Consent](consent.md) says how that works.
- **One press turns such tags off everywhere:** **Turn off other companies' tags everywhere**, on the Placements screen while any placement has one. Only an administrator can.

**Test a request**, under **Delivery**, shows each step, which one fills the rest, and why the others don't.

**Reports**, **Placements** then says for the days you choose how often each placement was asked for an ad, and how that splits: sold, your own ads, another company's tags, a thank-you, or nothing. Below it, sold ads and your own are side by side with how often they were served, seen and clicked. Ads that were traded or given free count as sold, and have a row of their own. It says what was, and puts no price on what wasn't sold.

## The media kit

Turning the page on also opens a media kit at the server's own address. It has your packages and when they are free, what an ad needs, and an ad to try in place on a computer and a phone. What a sponsor writes there goes along to the form. It says what your placements did lately only for packages where you turned that on.

With several sites, `/?site=<site>` is the address of each, or give each [an address of its own](own-domain.md#several-websites). While you are signed in, `/media-kit` shows what visitors see, and sites that aren't open yet.

## What is free

**Inventory**, **Availability** is a calendar of what you can still sell. It opens on this month. The arrows go to the next ones, and **Quarter** shows three months at once, week by week. It reads like a Gantt chart: a row for each placement, the days from left to right, and a bar for each booking.

- **Each placement says what is free**, such as "Free: all of it Mar 1 to Mar 9; 30% Mar 10 to Mar 31", and in a few words beside its name, such as "30% to 100% free".
- **The blocks over its days say the same.** Green is free, and the greener the more: "All free", "30% free". Gray is sold out. Stripes along the bottom are the part that is on hold. In a quarter it is the fullest day of each week. Days that are over are hatched, and a blue line is today.
- **A bar is a booking** over its days, with its sponsor and its share. A sponsor has the same color in every row. A dashed bar is on hold, a gray one is paused, and a bar without a round end goes on before or after what is shown. A bar that says **Kept** is no booking: its days wait for a sponsor who [can renew first](#let-a-sponsor-renew-first). A bar that goes on says its last day, and a diamond on a dashed bar is the day its hold runs out. Press it to open the order.
- **Press a day** to see who has it, who holds it and whose last day it is. Press it in the row at the top to see that for everything at once.
- **Each [channel](#sell-a-podcast-a-video-or-anything-else-by-the-date) has a row**, with a block on each of its dates that says how many spots are free. Posts and other things without a channel share a row.
- **Under the calendar** is what ends between today and the last day shown, and what is on hold, with the day each hold ends. The sponsors whose booking ends are the ones to ask about renewing.
- **To move a booking, drag its bar** to other days, or press it and choose its first and last day, which is how it works on a phone. A hold moves at once. A booking that was promised to its sponsor asks first, because their order page will show the new days. The order's days go along with its flight. If the order has other flights, change its days on the order first.

When ads are for some pages only, a placement's number is for the page where the most is sold, so other pages can have more left. Sponsors without a share of their own share the rest, so they don't take any of the number. House ads aren't on the calendar: they fill what is free. It only looks at bookings and never guesses how many views there will be.

## Tell readers who your sponsors are

A website can have a page that says who sponsors it, how a sponsor's message is labeled and what is counted. It is off until you turn it on.

1. Under **Inventory**, **Sites**, open your website. Under **Settings**, **Selling**, turn on **Page that names its sponsors** and save. Its address is then under **For sponsors**, such as `https://ads.example.com/your-site/sponsors`. Link to it from your privacy policy or your footer.
2. For each sponsor who agrees to be named, open them under **Sales**, **Sponsors**, turn on **Name them to readers** and save.

The page lists a sponsor under **Sponsors now** while an ad of theirs runs on the website, and for 30 days after a post or episode of theirs. Afterwards they are under **Earlier sponsors**, if their ad was ever shown. It has their name and a link to their website, and nothing about what they bought. A sponsor you didn't choose isn't on it, and the page says that there can be others. House ads name nobody.

## What your pages are read for

**Reports** says under **What the pages were about** which part of each placement's traffic each page, topic and word of your site's list had, such as "Bread, about 12%". It shows what is worth offering by itself. A page can have several topics, so the parts can add up to more than 100%.

It is an estimate. Each day the first 200 times a placement is asked for an ad are all looked at, and one in ten after that, which counts for ten. With a few thousand a day it is mostly within a few percent of the real number. A page counts from the day after you list it.

The site's screen says beside each one whether it was found in the last 30 days. **Not found** after two weeks mostly means that no page says it that way: check the spelling, or read a page's tags there.

## What the past says about a price

A placement's screen shows its last 30 days beside **the usual one**: the median of the website's placements, each number by itself. It helps when you talk about price. It needs three placements that have each been in use for 30 days.

A package with a share of voice says what that share would have been: "From December 12, 2026 to January 10, 2027, 25% would have been about 2,500 of the 10,000 times a page asked for an ad." When the package is for another number of days, it says that too, so nobody takes 30 days for 7. You see it on the package's screen. Sponsors see it only when you turn on **Show sponsors the last 30 days** in the package, and what it said when they sent their request is kept in their summary.

A package for one page, topic or word of your list says it about those pages: "The pages it is for asked for an ad about 1,200 times, and 25% of that would have been about 300. This is an estimate." It needs seven whole days since you listed that page.

It never says what is to come, so don't sell it as a promise. The line isn't there when its share can't be known: for a package without a share of its own, for several pages at once, because one page can be more than one of them, or with a placement in use for less than 30 days.

## Try a change before you sell it

What would another 25% have done to everyone else? **Try a change**, under **Delivery**, takes a day of the last 30 that is over, with the bookings you had then, and splits it again with one change:

- a new booking, with a share of voice or a part of what is left, or
- another share for one you have, or the day without it. One that is still to come is tried as if it ran that day.

You see each sponsor's part as it was and as it would have been, and about how many views that is. Sell more than 100%, and you see how much less everyone gets.

Nothing is saved, counted or sent. **Keep it as a new flight** opens the form with the share filled in, and it is kept when you save it there. Put it in a draft order, and nothing runs until you authorize that.

It looks at days that have been, and is no forecast: the next month can have more readers or fewer. For a booking on some pages or for some readers only, it says the most it could have had, because requests are counted by placement and not by page. Sponsors who are never [on one page together](admin.md#sales) are split as if they were.

## Find a first price

Open a package that has a share of voice. Under **A price from the last 30 days** is a sum, one step on each line:

1. How often a page asked for an ad in its placements.
2. The package's share of that.
3. The same for the days the package runs.
4. How many of the ads served there were seen.
5. What that is worth at your rate.

The rate is yours to name: under **Settings**, **Price rules**, **What 1,000 seen ads are worth to you**, type an amount and save. Two numbers help you find it. An ad network's own report says what it pays you for 1,000 views, which is the least a sponsor should bring. And each order you had with a price says on its screen what it came to **per 1,000 seen**.

The suggestion changes nothing. Type the price you want, and the screen says what it comes to for 1,000 seen, so you can compare packages. It is what happened, not a promise of what will. There is no sum for a package without a share, for some pages only, for a post alone, or until its placements were in use for 30 days. The screen says which.

## Prices that depend on the days

A package has one price, and can have rules that change it:

- **Months that cost more or less**, such as `December +25%, July -20%`. They count for the days in that month: a package with 10 of its 30 days in December costs a third of those 25% more.
- **Days with little left**, such as `last 50% +10%, last 25% +20%`: a day with half or less still free costs 10% more, and one with a quarter or less 20% more. Each day counts for the smallest part it fits in. How much is free is what your bookings leave on the package's own pages, in the placement with the least. Drafts count as taken while they hold their days. A package that sells all the views never costs more this way, because its days are free or taken.
- **Percent off for asking early**, when the first day is as many days ahead as you say.
- **Percent off for taking all of it together**, for a package with more than one placement, or with a post too. Its price is then what the parts cost one by one.

The page for sponsors says these rules with the package. Once a sponsor chooses a first day, it shows the price for their days with each step, such as "December, 25% more for 10 of 30 days: +$25.00". Nobody can send a request at a price they haven't seen: if it is another one, the form shows it and asks them to send again.

The price and its steps are kept with the request, on the sponsor's private page and in their summary. Changing a package later, or booking more on those days, changes only what new requests are quoted.

## Sell a post together with ad space

A package can have a sponsored post or a podcast episode in it, beside its placements, or alone.

1. Open the package and, under **Podcast, posts and other dates**, choose what it is. For a post alone, tick no placement and choose the site.
2. In the form, sponsors write what it should be about. You make it with them, on your own website.
3. When you book the request, the draft has the post as a line of its own, with a tracked link to put in it. Its day is the first day of the booking, and you can change it.

Clicks on that link are an estimate. The sponsor's results show them beside what the ad did, and never add the two.

### Sell a podcast, a video or anything else by the date

What you sell by the date is a **channel**: a podcast, a video show, posts on a social account, a community, an event or a page in print. It has dates, and each date has room for some sponsors. The calendar shows which are free, and a package can have some of them.

1. Under **Inventory**, **Channels**, press **Add** and choose what it is. Give it the name your sponsors know.
2. Tick the days of the week it is out on, or write its dates, one on a line. A date can have its own number of sponsors, such as `2027-03-01 2`, and `2027-03-08 0` is a week without one. Do both for a weekly show with a break.
3. Say how many sponsors one date has room for.
4. Open a package and, under **Podcast, posts and other dates**, write how many of its dates are part of it. One package can have ad space on your website, four episodes and a video.

A sponsor who picks a first day gets the next free dates from there on, and reads which ones before asking. They can only choose first days with enough free dates among the package's days. When you book the request, the draft has a line for each date, with a tracked link of its own. A draft holds its dates as long as it holds its days.

Each line's screen says where its link goes and how to say that it is sponsored, for what it is. When it is out, write there how many people your own tool says it reached. The sponsor sees the website, the podcast and the video on one results page, each apart: clicks on the links are an estimate, and what you typed is named as yours.

You can book a date that is full, or one the channel isn't out on. The channel, the line and the request say so, because you may have agreed on it. **Channels** shows every date of the next 90 days with who is on it.

**What it doesn't do:** it puts nothing into your episode, video or post, and places no order with a social network. You make those, and the server keeps the dates, the links and the numbers. Renewing an order moves each line to the next free date of its channel.

### What each part costs

A post takes work and ad space doesn't, so a discount on both can cost you more than you meant. Write what the post costs, and the ad space is the rest of the price. Sponsors see each part's price.

Then every price rule and every discount code changes only the ad space. With a post for $400 and ad space for $100, a code of 10% takes off $10. The booking has the post at $400 and the ad at $90, so [credit, months and shares](payments.md#what-each-line-costs) are right from the start. Ad space in several placements is divided evenly between them. You can change that on the order.

A package with one price works as before: rules and codes change all of it.

## Give someone a discount code

A code gives a partner a better price without a package of their own.

1. Under **Sales**, **Discount codes**, press **Add a discount code**.
2. Choose the site, and write the code as a sponsor types it, such as `SPRING10`. Capitals and spaces don't matter. **Who it is for** is a note that only you see.
3. Say what it takes off: a percentage, or an amount. An amount works for packages in the same currency.
4. Tick packages if it isn't for all of them, and set a last day or a number of times if it should stop by itself.

The form for sponsors has a field for a code while the site has one that is on. The price for their days changes before they send, with the code as the last step. It isn't taken off a package whose price you agree on.

Where a package [says what each part costs](#what-each-part-costs), the code is for the ad space only, and an amount never takes off more than that costs. Turn on **Take it from posts and episodes too** for a code that is for everything.

**It is used once a request is sent.** If you decline the request, or delete it without an answer, that use is free again. A booked one counts for good, also after you delete its request. Turn a code off to stop it at once: requests already sent keep their price.

A code that is wrong, over, used up or for another package says only that it doesn't work, so nobody learns which ones there are. A sender can try ten in a minute. Still, choose a longer one than `SAVE` when it takes off much.

## Take offers for a place several sponsors want

Usually the first who asks gets the days. For the one place everybody wants, such as the whole page in December, you can take offers instead and choose.

1. Open the package and set **Take offers until** to the last day. A price in the package is the least anyone can offer. Leave it empty to take any.
2. On the page for sponsors, the package says "Offers from $300.00", or "Make an offer". A sponsor sends their first day, their share of the views up to the package's own, and their price, with their ad as usual. A smaller share can fit on days when the full one doesn't.
3. After the last day the package leaves the page. **Deals** and your Monday email say that it is time to choose. You can choose sooner too.
4. Open one of the offers under **Sales**, **Requests**. It lists the others beside it, with their price, share and days. In the one you want, the others that wait for the same package can be turned down with it: the ones that want some of the same days on the same pages are ticked already. Press **Make it a draft booking**.

The one you chose is an ordinary draft from then on. The others get the same plain no as any declined request, without a reason. If your site sends [emails to sponsors](emails.md), they get that by email too.

**Nobody learns about another offer.** No page, email or message to a sponsor says that there are others, how many, who made them or how high they are. A sponsor who wants to change theirs sends a new one.

An offer names its own price, so months, days with little left, asking early and discount codes change nothing. It is a choice you make between sponsors, and no ad is ever sold by the view to whoever pays the most. To sell the package at its price again, empty the day.

## Keep a list of who to pitch

Before there is a request or an order, there is somebody you want to write to. Keep them under **Sales**, **Prospects**, so that you know who you meant to ask about the March slot.

1. Press **Add a prospect**. Only the name is needed. Say where you know them from, what you want to offer, and the day it could start. A **package** fills in a proposal and an order later.
2. Set **Follow up on**. When that day comes, the Overview and **Deals** say so, and your Monday email lists everyone to follow up with that week.
3. After you write or talk to them, open them and use **I was in touch today**: what came of it goes on top of your notes, and you choose the next day.
4. **Write them a proposal** opens the package's form with their name and the day in it.
5. When they say yes, press **Make them a sponsor**. Their contacts and your notes move to the sponsor, they leave the list, and the form for their first order opens with the days filled in, and the price too unless it depends on the days. If a sponsor of that name is there already, they get what is new.

You can search the list for a name, for words in your notes, or for a month, such as `March`.

**The server never writes to a prospect.** You do, from your own mailbox. They didn't ask to be here, so each one is deleted a year after your last touch or the follow-up you planned. Delete one sooner on its own screen.

## Write a proposal

When you ask a sponsor yourself, send them one page with everything on it, instead of writing it in an email.

1. Open what you want to offer: a **package**, or an **order** that is still a draft, for something no package has. An order needs a flight or a mention first.
2. Under **Proposals**, open **Write a proposal**. Say who it is for and until when it holds. For a package, choose the first day too, and a price if it isn't the package's own.
3. Add a note if you like. It stands above the offer. You can also say what the placements did in the last 30 days.
4. Press **Make the proposal**, and copy its link. To send it on paper or as a PDF, open the link and print the page.

The page says the places, the share, the days, the price and your terms, and names no other sponsor. **It stays as you sent it**: a price you change later changes only new proposals. After its last day it says that it is over, and still shows what was offered.

A proposal books nothing. One from a package holds no days, and the screen tells you if they are taken already. One from an order says until when the order holds its days. The page also says where to answer: the site's **Address their replies go to**. Without one, the page asks them to answer the way it reached them.

Whoever has the link can read the price. **Replace its link** or **Turn its link off** stops the one you sent. **Sales**, **Deals** lists the proposals you made, without their links. People who can only read don't see the links at all. One is deleted a year after it ended.

## Have a sponsor accept an insertion order

An insertion order is one booking on one page, for a finance department: both businesses, the places, the share, the days, the price, when to pay and your terms. If you wrote [what each line costs](payments.md#what-each-line-costs), it says that too.

1. Write how to pay and how to cancel in the terms under **Inventory**, **Sites**, if you haven't. Everyone who accepts a document accepts those.
2. Open the order. It needs a price, or to be complimentary, and a flight or a mention.
3. Under **For the sponsor**, open **Ask the sponsor to accept one**. Write both businesses as the document should name them, such as name, address and tax number. The next order starts with what you wrote here.
4. Press **Ask for their acceptance**, and send the sponsor the **order link**.

The sponsor reads it on their booking page and types their name. You get an email, and **the exact words are kept** with the name and the time. They can print it, and you can open it on the order's screen.

**If you change the order's days, places, share or price**, what each line costs, or when it is paid, the page asks the sponsor to accept a new one. It has the next number, such as 12-2, and the old one stays as it was. Send them the link again, because nobody is emailed by itself. Another ad, a new name for a placement or a pause asks for nothing.

A missing acceptance stops nothing: the ad runs when you authorize the order. It is a record of what was agreed, not a certified signature, and nobody checks who types the name. If you need more than that, ask someone who knows the law where you are.

Each accepted document has a **fingerprint**, the SHA-256 of its exact words. The page links to those words, so anyone can work it out again and see that no letter changed.

## Sell a political ad

In the EU, whoever publishes a political ad has to say on it that it is one, who is behind it and where to read more ([Regulation (EU) 2024/900](https://eur-lex.europa.eu/eli/reg/2024/900/oj), Articles 11 and 12). That counts when the ad is shown in the EU, wherever you and the sponsor are. It is about ads by or for a party, a candidate or another political actor, and about any ad made to influence an election, a vote or a law. Some countries, and some websites and companies, don't allow such ads at all. Before you take one, ask someone who knows the law where you are.

1. On the order, under **Settings**, **Political ad**, turn on **It is a political ad**, and save.
2. The order opens on **Notice**. Fill in what only you and the sponsor know: who they are, where the money is from, how the amount was worked out, what vote or law the ad is about, and where readers report a problem with it. The days, the price, the places and the counts come from the order.
3. Press **Save the notice**.

Each ad of the order then has the label **Political advertisement**, the sponsor's name and a link to the **Transparency notice**, a public page. The page has a version for programs too, as JSON.

**While something is missing in the notice, its ads don't run**, and the order and its flights say what it is. Everyone can read what you write there, so write nothing that isn't meant for them. Correct it as soon as something changes: the page always shows the newest words.

- **Readers' places.** In the EU, a political ad may be aimed at readers by personal data only with their explicit consent to just that. A reader's place comes from their IP address, and this server doesn't ask for such consent. So the **Notice** screen warns you when one of the order's flights is for some countries, regions or cities, or on the reader's own clock.
- **Posts and episodes.** You write those yourself, so the label and the link in them are yours to add.
- **How long.** The notice stays for seven years after the order's last day, and is then deleted. **Remove personal details** of its sponsor deletes it at once, so save a copy first if your law asks you to keep it.

This gives you the label and the page. It doesn't check who the sponsor is, whether you may show the ad, or whether what you wrote is true and enough.

## Give an ad away or trade it

Not every ad is paid with money. An order of the kind **Comp or barter** can say what it was worth, so that a yearly report is honest about what was money and what wasn't.

1. On the order, choose the kind **Comp or barter**.
2. **What it would have cost** is the value you state for it. **What you got for it** makes it a trade, such as "Two mentions in their newsletter". Leave that empty for an ad you gave free. **What that is worth to you** is your own estimate.
3. Under **Reports**, choose the days, such as a whole year, and open **Money**.

Cash, trades and what you gave free have lines of their own, and each currency too. They are never added together. Under them is what you got for each trade. An order without a price or a value is counted on a line that says so, and never as 0.

An order that is paid can also have a part that is traded or free, such as a paid ad and a post for a mention. See [pay for one part and trade for another](payments.md#pay-for-one-part-and-trade-for-another).

The sponsor reads what you get in return only on a proposal or an insertion order made from the order. The values are for you. What a trade means for your tax depends on where you are, so ask someone who knows.

## What happens to a request

1. **A sponsor sends it**, with a package, a first day and an ad. A package can take a picture too, for an image ad or a banner, and [one is enough for every size](#one-picture-in-every-size). They can't ask for days when the package's share of voice is already sold.
2. **It waits under Requests.** Its picture stays private until you book it. A request holds no days.
3. **You answer.** Press **Make it a draft booking**, and the sponsor, the ad, the order and its flights are made as a draft. It holds its days for 14 days, unless you choose otherwise. Or decline it. Then it is deleted after 90 days.
4. **They approve their ad** on their private page, or ask for a change, in up to three versions. A change waits for you on the ad's screen and never goes live by itself. A missing yes stops nothing. See [versions of an ad, and the talk about it](#versions-of-an-ad-and-the-talk-about-it). Both of you see [what the ad still needs](#what-an-ad-still-needs).
5. **They pay**, once you [connected Stripe](payments.md) or gave the order a **Payment link** to where you take payment, such as PayPal.
6. **You set the order to Authorized**, and the ad runs on its days. A package can also go live by itself [once it is paid](payments.md#goes-live-once-it-is-paid).

[Emails](emails.md) can tell you about new requests, and sponsors about each step.

## What an ad still needs

Until an ad shows, the order's screen and the sponsor's page have the same short list: the words, the picture, the sponsor's yes and the payment. Each is done or missing, and says what is missing in plain words.

Give the order a last day for its ad under **Ad needed by**. The sponsor sees how many days are left. If your site [emails its sponsors](emails.md#emails-to-sponsors), they are reminded once, three days before, of what is still missing. When the day is over and something is missing, you get an email, and it waits for you under **Sales**, **Deals**. **Nothing is cancelled**, and a missing yes never stops an ad.

### Weak spots, and whether the link works

An ad's screen and a new request have a part called **Worth a look**. It is advice, and stops nothing:

- words so long that a phone can cut them off, several words in capitals, repeated punctuation, and a link that only says "Click here";
- a picture with the wrong shape or too few pixels, and one without a description, or with one that says nothing;
- in an HTML ad, text whose color is too close to its background. Colors are compared only with the backgrounds in the ad's own code, or with white where it has none;
- the ad's link. The server opens it once when you look at a new or changed ad, and says when it is broken or leads to another website. Many websites turn robots away. Then it says that it couldn't tell, and you open the link yourself. **Open the link again** looks once more.

What wasn't looked at is said too, such as the words inside a picture. The sponsor sees the weak spots above the button that approves the ad.

### What the server looks at each day

An ad can break while it runs. So once a day the server looks at each ad that runs, or begins tomorrow:

- **Are its pictures, films and files still there?** One that is gone is named on the flight, on the ad's own screen and on the Overview under **Needs attention**. Upload it again, or choose another.
- **Do its links still open?** A page that is gone, a website that nothing answers at, and one that shows an error count as a failed try. After the first one the server tries again every half day. After three in a row, so after a day, the link is called dead. A website that turns robots away or is slow never is, because nobody can tell from here. Then the flight says nothing, and you still have to [look yourself](#weak-spots-and-whether-the-link-works).

If the page is there after all, press **The link works** on the ad's screen. The server then leaves that link alone for 30 days.

**An ad with a dead link goes on**, because the server could be wrong about what a sponsor paid for. To have it paused instead, turn on **Pause an ad while its link is dead** in the site's settings, under **Ads on the site**. Then only that ad stops: its order goes on, and so do the other ads of its flight, which take its turns. It comes back by itself when the page answers or the link is changed, and at once when you press **The link works**. A card that leads nowhere pauses nothing.

Every administrator gets [one email](emails.md#what-administrators-get) when something is found, and one more when it is put right.

### When readers stop clicking an ad

An ad that ran for weeks is often seen past. Its screen says so when readers click it far less than in its own first two weeks: it names both numbers, and has a button to add another ad. Several ads of one flight take turns, so the sponsor gets as much as before.

The server compares the last two weeks with the first two, from the day the ad's words or picture were last changed, and only in places that had the ad both times. It says nothing about an ad that was clicked fewer than 40 times in its first two weeks, or where the difference could be chance. Most ads are clicked too seldom to tell. Nothing is changed, and nobody is emailed.

## One picture in every size

A package can have placements of different sizes, such as a wide banner over the page and a tall one beside it. For that, turn on **Let sponsors send a picture** on the package.

1. The sponsor chooses one picture in the form. A photo from a phone works.
2. They press on what must stay in view, and see every size as it will be. A logo or a picture with words fits better whole, with a color beside it.
3. They send it. You get each size, and see them all under the request.
4. You book it. Each size becomes an ad of its own, in the placements that have room for it. Where a placement takes several sizes, readers get the one their page has room for.

The picture is cut in the sponsor's browser, and only the sizes and the whole picture are sent, made smaller if it is large. A size that would look soft says so. Someone who has finished banners chooses them all at once instead, one file of up to 2 MB for each size. That is also how it works without JavaScript.

**To use it again.** The sponsor's private page keeps the whole picture, the words of their ads that ran, and any logo they add, up to 30 pictures. **Sponsor … again** opens the form with them. Such a request says whose private page it came from. You see their pictures on the sponsor's screen, under **Pictures they keep**, and can copy one to your media library for an ad you make yourself.

## Versions of an ad, and the talk about it

A sponsor who can't choose sends up to three versions of their ad at once. On the ad's screen, under **Delivery**, **Creatives**, they stand beside the ad as it is.

1. **See them side by side on the website** opens each one on a page of your website, as on a phone or on a computer. Nothing there is counted. Some websites don't let themselves be shown inside another page. Then open each version in a tab.
2. Tick what runs: one version, or several that take turns. The ad as it is can go on beside them. With nothing ticked, it stays as it is.
3. Write a note if you like, and press **Use what is ticked**.

The first version you use goes in the ad itself. Every other one becomes a creative of its own, and takes turns with it wherever that order shows the ad, as often as the ad does. How often each shows is on the [flight's screen](admin.md). The sponsor gets no more views than before, and their page says which versions you used.

**Under each ad, you and the sponsor write to each other.** On the ad's screen it is the tab **Talk with the sponsor**, and on their page it is under the ad. What was asked, approved, used and changed is in the same place, in the order it happened. They never see who of you wrote something. You get an email when they write. They get one if your website [emails its sponsors](emails.md#emails-to-sponsors). Neither says what was written, only that there is something new.

## Changes while an ad runs

A sponsor who wants more of the views, or a week off, doesn't have to write to you. On a package, under **Changes while it runs**, turn on **Let sponsors ask for changes**. The private page of an order booked from it, also one from before, then has **Change this booking** while the order is authorized. It is off until you turn it on.

| They ask for | What it costs | Made without you |
| --- | --- | --- |
| **More of the views** | The same rate, for the days after today | Up to the **most share** you set, once it is paid through Stripe |
| **Less of the views** | The same rate for the days after today, back as [credit](payments.md#credit-for-a-sponsor) | Down to the **least share** you set, at once |
| **A break** of some days | Nothing. The booking ends as many days later | Up to the **days of break** you set, in all |
| **Another picture** for an image ad or a banner | Nothing | Never. It waits for you |

The page shows the price or the new days before anything happens. Someone with 40% of the views for 31 days at $1,250.50 who wants 60% with 21 days left pays $423.56: the price of half as much again, for 21 of 31 days.

**Nobody loses a part of what they were sold.** The server asks the same rules that choose each ad whether there is room, and asks again at the moment it makes the change. If there isn't, the change waits for you, and the sponsor only reads that you will answer. When the room goes while they pay, nothing is made. You get an email that says so. Make it anyway, or leave it and refund that payment in Stripe. Until you make it, that money doesn't count toward the order.

Everything else waits for you: more or less than you allow, an order without a price or a last day, one that is also for a post or an episode unless you said [what each line costs](payments.md#what-each-line-costs), or one with a payment link of its own. You get an email, and it is on the Overview and under **Deals**. On the order's screen you see what it adds to the price, can type another amount, and are told if another booking is in the way. Your answer and your note are on their page.

Good to know:

- A share can only be changed here where all of the order's flights have the same one. An order that runs until a number of views can't take a break.
- Less of the views never lowers the price of the order. The credit pays what is still open on it first, and the rest is theirs for another booking.
- What you add without a payment is due with the next part, or two weeks later.
- A break makes two flights out of one: before it and after it. Renewing the order copies the break too, and the price as it is then, so look at both on the draft.
- An [insertion order](#have-a-sponsor-accept-an-insertion-order) that was accepted asks for a yes again when the price, what each line costs, the days or the share changed.
- One change waits at a time, a new one takes its place, and a sponsor can ask ten times a day.

## When the days are taken

The page for sponsors has a waiting list under the form, while some days of a package can't be chosen. Someone picks what they want and a first day, and leaves an email address. They write no ad, and nothing is booked.

1. **The days come free**, because a booking ends early, is cancelled or its hold runs out. The server looks once an hour, by the same rules as the page.
2. **You get one email**, and the **Overview** says so. Under **Sales**, **Requests**, the **Waiting list** names who asked first and their address.
3. **You write to them**, with the link to your page, and press **I offered it**. Nobody holds the days for them: whoever asks first gets them.
4. **If the days are still free three days later**, the next one who wanted them gets a turn, and you one more email.

If the days are taken again before you wrote, the task goes away by itself. Nothing is sent to anyone on the list unless you write to them. An address deletes itself 90 days after you offered the days, or after the first day they wanted, and **Remove from the waiting list** does it at once. A list holds 500, and one sender can send ten forms a day.

## Let a sponsor renew first

A sponsor who did well with you should hear about the next weeks before anyone else does. Give a package, or an order, a number of **days to renew first**. It is 0, which is none, until you do.

1. **While the ad runs**, the days after it are kept: as many as the order has, in the same placements and with the same share. The page for sponsors shows them as on hold, and never says for whom or why.
2. **Two weeks before the last day**, or halfway if the order is short, the sponsor's days to answer begin. You get an email that says until when. The sponsor sees it on their booking page, and gets an email too where [emails to sponsors](emails.md#emails-to-sponsors) are on.
3. **If they go on**, renew the order on its screen. The renewal has those days then, and holds them like any draft.
4. **If they don't answer**, the days are offered to everyone the day after, and you get one more email. The last day to answer is never later than the order's own, so a week's package leaves three days, whatever you set. The page for sponsors says the real number.

The days are on hold on the Availability screen as well, where you can still book them for someone else: it warns you and stops nothing. It never changes which ad shows. An order without a last day keeps nothing.

A package's days go into each order booked from it, and into the summary of what the sponsor agreed to. Changing the package later doesn't change them. On an order you can change them at any time.

## What a sponsor sees

Each order has two private links, also one you booked yourself. Whoever has a link can open it.

- **The booking page** shows where it stands, the ad, what is owed and the results. The link a sponsor got with their request becomes this one.
- **The results page** has only the numbers and the ad, so they can pass it on.

Neither shows a problem or another sponsor, and neither shows a share unless you turn that on for the order, [as below](#did-they-get-what-they-bought). On the order's screen, under **For the sponsor**, you can copy either link, replace it or turn it off.

## Let a sponsor or an agency sign in

The two private links are enough for most sponsors. Someone who comes back often, or an agency that looks after several sponsors, can have an **account** instead: one sign-in that shows every booking, ad and result of the sponsors you link to it. You decide who gets one. Nobody can make an account by themselves, and it never opens the admin.

1. Under **Sales**, **Accounts**, press **Add an account**. Give it a name, choose the first sponsor and what they can do for them:
   - **Everything on the booking’s page**: approve ads, pay, ask for changes and all else that the booking page has.
   - **Results only**: the numbers and the ad.
2. Link more sponsors on the account's screen, each with its own choice.
3. Press **Make a link** and send it to them. It works once and for three days, and is shown to you only now. With it, they make a **passkey**: their device keeps it and asks for their face, their finger or their code. There is no password.
4. Later they sign in at `/account` on your server's address. You get an email when a link is used.

**Send a link only to an address or a number you know is theirs.** Whoever opens it gets into the account.

**When you get that email and it wasn't them**, turn the account off.

**A draft you still work on** isn't in the account until its sponsor has something to do: it came from their request, runs once it is paid, or has an insertion order to accept. Someone who only sees results never sees a draft.

**When someone loses their passkey**, make a new link on the account's screen. Be sure that it is them who asks: call them, or write to an address you already had. Once the link is used, their earlier passkeys stop working and they are signed out everywhere else. If the device was stolen, turn the account off and on first: that ends its passkeys at once. There is no other way back in, by email or otherwise. They can prevent it by adding a second passkey on another device.

**When your server moves to another address**, passkeys made at the old one don't work there. Each account's screen says so. Make everyone a new link. [Your own domain](own-domain.md#move-a-server-that-already-runs) has the rest of a move.

**To take access away**, unlink one sponsor, or turn the account off. Both work from their next click. Turning it off also ends its passkeys for good, so do that at once when you think someone else got in. To let its owner back in, turn it on and make a new link. Private links, such as those for results and invoices or of a request they sent, are separate and go on working: replace those on the order.

An account nobody signed in to for a year is deleted. The sponsors and their orders stay.

## Did they get what they bought?

The screen of an order and of a flight says so under **Did it get what it was sold?**, and **Sold and served** on the Reports screen says it for every booking on the days you choose. It compares two numbers:

- **Its part**: the share of the views it was sold, as it was on each day. If you changed the share, the days before keep the old one.
- **It got**: how much of what its placement was asked for it really had.

| Result | What it means |
| --- | --- |
| As sold | The two are as close as chance allows. Every view is drawn, so they are never exactly the same. |
| More than sold | Nobody else took the rest, so it had that too. |
| Less than sold | **Why** says what happened: a pause, a goal that was reached, more than 100% sold, a competitor on the page. |
| Can't be told | It is only for some pages, devices, places or readers, and requests are counted by placement, not by page. |
| Too few views yet | Under 50 requests, chance says more than any share. |

Only days that are over count, up to a year back. For a flight with hours of its own, its part is an estimate, because no two hours are as busy. Days when nobody asked for an ad are named, and don't count against the share. It never says how many views to expect.

**To show it to the sponsor**, turn on **Its results page shows the part of the views it was sold and got** on the order. Both of their pages then have the same numbers, with the reasons in words that name nobody else. It is off until you do.

## What came of the clicks

Clicks say who was interested, not who bought. Two things can stand beside them, on the order, the ad, **Reports** under **What came of it**, and the sponsor's pages:

- **Sales the sponsor reports.** Turn it on under **For the sponsor** on their order, and their shop can tell your server when something was sold. [How it works](connections.md#hear-from-a-sponsor-what-was-sold).
- **What your own ads led to**, such as sign-ups on the page behind them. [How to say so](implementation.md#say-what-your-own-ads-led-to).

Each says who reported it. Neither is matched to a reader or a click, and neither changes what is counted, priced or owed.

## Add numbers of your own

You know things the server can't count, such as how many people read the article an ad was in. On the order, under **For the sponsor**, open **Numbers of your own** and say what the number is, for which days, and where it is from, such as "Page views of the article, from our analytics".

The sponsor's results show it under **What (your website) says**, apart from what the server counted. It is in no total, share, price or credit, and in **Did they get what they bought?** neither. It says what has been, so days to come aren't taken. The order's **Changes** say when one was added, changed or removed.

## Show others how an ad did

An order that is over can have a public page: what was sold, on how many of its days the ad ran, and whether it got its share. It has no price and no other sponsor. Show it to someone who wonders what an ad with you is worth.

1. On the order, under **For the sponsor**, open **Public page of its results**, read what it would say and press **Ask the sponsor**.
2. Send them the order link. Their page asks them, shows the whole page as anyone would read it, and takes their yes with their name typed. Only they can agree.
3. You get an email when they do. The same place on the order has the link then.

The page names the sponsor only while **Name them to readers** is on in the sponsor's settings. Otherwise it says "A sponsor". What it says is kept as they read it and doesn't change later. Either of you takes it down with one press, and another one needs another yes. An order that began more than a year ago can't have one, because what each day was like is known for a year.
