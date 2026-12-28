# What it costs, and how much it can take

Most small websites pay nothing. Flight itself is free, and you pay Cloudflare for what your server uses: nothing up to about 30,000 ads a day, and $5 a month up to about 3.3 million ads a month.

| Your website shows | You pay Cloudflare |
| --- | --- |
| Up to about 30,000 ads a day | Nothing, on the free plan |
| Up to about 3.3 million ads a month | $5 a month |
| Up to about 15 million a month | $0.90 more for each further million |
| More than that | $4.20 more for each further million |

An ad counts here when it is shown to a reader and seen. On the free plan, Cloudflare refuses more once the day is used up: no ad shows or counts until midnight UTC, and slots stay closed.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/cost-dark.png">
  <img src="graphics/cost.png" alt="A line of the monthly bill on Cloudflare’s $5 plan by ads shown: $5 up to 3.3 million, about $16 at 15 million, and about $36 at 20 million." width="720">
</picture>

## Set a spending limit

If you take the $5 plan, set a limit on the same day, because anyone can send requests to a public address.

In Cloudflare, open Billing, Spend Management, choose **Edit the spending limit** in the Workers row, and enter the lowest amount it takes, such as $0.01, to pay nothing but the subscription. Choose more if ads should go on showing in a month with more readers than the plan includes.

At the limit Cloudflare stops every Worker in your account, not only this one, until the next billing period or until you raise it. It covers requests and computing time, not the databases, the storage or anything else, and Cloudflare says it isn't an exact maximum. So the server limits by itself [what a flood can write](#the-limits-that-are-there-on-purpose).

### Set a budget alert too

A budget alert covers the databases as well: it is Cloudflare's only warning about everything you pay for by use. Open Manage Account, Billing, **Billable Usage**, choose **Create budget alert**, and enter an amount, such as $1, and who gets the email. It [counts the whole account together](https://developers.cloudflare.com/billing/manage/budget-alerts/) for each billing period, and only sends an email: nothing stops.

## Hear about it before a limit

The Overview shows an administrator how much of your Cloudflare plan this server used: requests, and database rows written and read, for today on the free plan and for this month on the $5 plan. Say there which plan you have, or it goes by the free one.

At 80% of a limit every administrator gets an email, and one more at the limit. Days that come near it one after the other are told once a week. It needs [emails turned on](emails.md).

**It is an estimate.** Ads are worked out from what was counted, as if every reader's browser loaded the script and pictures for the first time, so the requests are a little high. The database itself says what the admin, your sponsors' pages and the server's own work used. Not in it: other Workers in your account, which share the limit, the few rows that sign-in and the media library use, bots that say what they are, and what comes after [the most that is counted](#the-limits-that-are-there-on-purpose). Cloudflare's own numbers are in its dashboard under the Worker's **Metrics** and the database's.

## What uses more

When the Overview says that your server uses more than you expected, it is mostly one of these:

- **An ad that says “Advertise here”**, or any other ad for [what nobody bought](selling.md#when-nobody-bought-a-place), costs what a sold one does. A slot nobody bought is closed without it and writes less, so on a website with few sponsors this is most of what the server uses.
- **The script on pages without a slot.** Each such page is still a request, so put it only on pages that show ads. Browsers keep it for five minutes.
- **A page left open in view** asks again every five minutes.
- **A flight with a goal** writes two rows more for each showing, so that many readers at once don’t take it far past its goal. It reads two to seven rows more at each request.

## How busy a website can be

On one computer, with 25 new readers a second, half of them had their ad within 25 milliseconds. That many all day long would be 2.2 million ads. At 100 a second, that computer no longer kept up.

These are readers who arrive, not readers who are there: 25 new ones a second who stay for two minutes are 3,000 people on your website at once.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/speed-dark.png">
  <img src="graphics/speed.png" alt="Bars of how long readers waited. With 25 new readers a second, half got their ad within 25 ms and 95% within 36 ms. With 50: 108 and 161 ms. With 100: 1 and 1.3 seconds." width="720">
</picture>

<details>
<summary>How it was measured, and the numbers</summary>

On one computer with a few cores, on December 23, 2026, with `pnpm load` against `pnpm dev`: five flights in the placement, and each reader asking for one ad and seeing it. Every ad was counted, at each of these speeds.

| New readers a second | Half got their ad within | 95% within | In a day, that is |
| --- | --- | --- | --- |
| 25 | 25 ms | 36 ms | 2.2 million ads |
| 50 | 108 ms | 161 ms | 4.3 million ads |
| 100 | 1 second | 1.3 seconds | 8.6 million ads: more than it keeps up with |

It says how the program behaves, not how fast Cloudflare is. There, many copies of the Worker run at once, the one database is what they wait for, and the time to reach both comes on top. [How Flight scales](scaling.md#tier-0-measure-on-cloudflare-available) says how to measure your own server.

</details>

### The limits that are there on purpose

They stop one machine that asks without a pause. No view is left out for how many came before it that day, unless you [set a limit](#traffic-quality).

- One browser can ask for ads 300 times a minute, and everyone on one network together 3,000 times. A page that asks for several ads at once counts as that many. Counting has the same limits.
- How often a placement is asked for an ad is counted one by one up to 100,000 times a day. After that only some of the questions are written down, each for several, so the number stays right to about half a percent and a flood writes little. What an ad did, served, seen or clicked, is always counted one by one.

### Telling readers from programs

A program that calls itself a browser can load your page thousands of times. A popular article can bring as many readers. How many came doesn't tell the two apart, so Flight has no number of its own that is too many. It looks at where they came from and what they did, and **compares each placement with its own last two weeks**.

Once an hour it looks at the hour before the last one, and asks two things of each network readers come from, such as a phone company's:

1. **Did it bring far more than its part?** A popular article brings readers from everywhere, and every network rises with it. A program runs somewhere, and only that part grows.
2. **Did its views go another way than your readers' do?** How soon each was counted, and whether the ad was seen and clicked.

A flood that comes from everywhere at once is told by the whole hour: far more came than ever, and what came on top all did the same thing. Readers of the same article still each do something else, so they count.

Only when both are so, far beyond anything that placement ever had, are views flagged, and only as many as are over the usual. **Flagged views still count until you take them out**, unless you chose that they go right away. How much a normal hour goes up and down is measured on your own website, so one that is lively anyway needs more to stand out.

- You get an email the first time in a day, and **Reports** lists each hour under **Flagged views**: where they came from, how many came and how many are usual there. That is one to three hours after they came.
- **Take out** takes them out of the counts and your sponsors' results. You can put them back.
- **They're readers** keeps them, and from then on such readers are some of that placement's own.
- A new placement is compared with the busiest one of the same website until it has a week behind it. The first placement of a website has nothing to be compared with in that week.
- For this the server keeps how many views each network brought to a placement in each hour, and how they went, for two weeks. It keeps no address, and only you and your team see where flagged views came from.
- An hour with [far more requests than usual](emails.md#when-traffic-jumps) gets you an email as well, whoever they came from.
- Ads in emails aren't looked at this way, because a mail service opens them for its readers.

### Traffic quality

**Server**, **Traffic quality** has the choices about all of this. They hold for every website, and each website can have its own in their place. What you change goes for new views, within a minute. What was counted stays as it is.

| Tab | What you choose |
| --- | --- |
| **Visitors** | What becomes of views from hosting companies, such as Amazon and Google Cloud, and of browsers that say a program runs them. They see ads and don't count, see no ads, or count like anyone. Both start as **don't count** |
| **Block and allow** | Addresses and ranges of them, such as your office's, and networks, countries and browsers. A blocked visitor sees ads that don't count, or no ads. A network that you allow always counts and is never flagged |
| **Flagged views** | Whether the server looks for views that aren't readers, how sure it has to be before it flags them, whether flagged ones wait for you or are taken out right away, and whether you get an email |
| **Limits** | The most views a day of one ad in its placement, the most an hour in a placement or from one network there, and how many seconds pass before a click counts. All are empty until you fill them in |

- **Why hosting companies don't count.** Most programs that pretend to be readers run on rented computers. Some VPNs come out of the same networks, so a few readers aren't counted either. If your readers mostly use one, such as a company's, add its network to **Networks that always count**.
- **How to pick a limit.** Look at **Reports** for your busiest hour and day, and stay well above them. A limit doesn't ask who came: past it, readers are left out too. A day's limit leaves out what comes after it. An hour's limit flags what was over it, so you can still say that they were readers.
- **To leave yourself out**, add your own address to **Blocked addresses**. The page says which one you are at.
- **What was left out** is under **Overview** on the same page and in **Reports**, by reason, and your sponsors' results say it too.
- These rules are for ads on websites. [Ads in emails](email-ads.md) and [tracked links](selling.md) tell programs from readers in ways of their own.

## If your website gets busy

On a small website, direct sponsorships cost little or nothing to run. On a busy one, what you pay follows your readers and not your sponsors, and the first limit you meet is mostly a burst: many people opening a page or an email in the same minute.

**Why a burst matters.** Every page asks your server for its ads, the server looks at what is booked at that moment, and the page says later what was seen. Nothing is kept from one reader to the next. That is why an ad you pause is gone at the next question, and also why every reader needs a moment of the one database. An ad already on someone's screen stays until the page asks again, after five minutes at most.

### What to do first

1. **Take the $5 plan before you need it**, with [a spending limit](#set-a-spending-limit) and a budget alert. When a day of the free plan is used up, ads stop until midnight UTC.
2. **Put the script only on pages that show ads.**
3. **Decide what an unsold slot is worth.** Your own ad there costs what a sold one does. A slot that closes writes a third as much.
4. **Keep heavy work away from your busiest hours**: reports of a whole year, imports and backups use the database your ads wait for.
5. **Give websites that have nothing to do with each other a server each.** Each then has its own database, and one's rush doesn't slow the other. Keep [a network](network.md) on one server if you sell across it.

### Where the price changes

| When | What runs out | Then |
| --- | --- | --- |
| About 30,000 ads a day | Rows written, on the free plan. Requests follow at 33,000 | No ads until midnight UTC, or the $5 plan |
| About 3.3 million ads a month | Requests, on the $5 plan | $0.90 for another million ads |
| About 15 million ads a month | Rows written, on the $5 plan | $4.20 for another million ads, because each writes a little over three rows |

### What it will not do quietly

It never shows a paused ad from a hidden copy, never makes up a count, and never stops counting because many came. When the database doesn't answer in three seconds, the slot closes and your page goes on without the ad.

### When to get help

Ask a developer, or [open an issue](https://github.com/webmultipliers/emdash-flight-server/issues), when readers wait although you did all of this, mostly for one of these:

- many new readers in every second, for hours
- an email that a large list opens within minutes
- pages with many ads
- an admin or reports that are slow while readers come

[How Flight scales](scaling.md) has what can be changed then, step by step, and which of the steps need a version of your own.

## What an ad in an email uses

[An ad in an email](email-ads.md) is one request each time its picture loads, and one more for a click. The free plan holds about 100,000 loads a day with nothing else running, and a large list is opened within a few hours: 50,000 subscribers of whom most open the email use close to half of that day. On the $5 plan a million loads are a tenth of the month's requests.

Database rows are no limit here, because counts are written together every second or two. Measured with version 0.96.0 on Cloudflare's own database, 2,000 loads wrote 206 rows, and 200 clicks wrote 30. A load that comes alone writes up to 3.

## Where the numbers come from

<details>
<summary>What an ad uses, and what Cloudflare charges for it</summary>

Two things are billed: **requests**, each time a browser asks your server for something, and **rows**, the lines it reads and writes in its database. Both were measured in December 2026 with version 0.99.15: the requests in a browser, and the rows in Cloudflare's own database. The tests count the rows of every kind of ad again on each change.

| One text ad, shown and seen | Uses | Free plan holds | $5 plan includes |
| --- | --- | --- | --- |
| Requests: the script, the decision and the count | 3 | 100,000 a day: 33,000 ads | 10 million a month: 3.3 million ads |
| Database rows written | About 3.3 | 100,000 a day: 30,000 ads | 50 million a month: 15 million ads |
| Database rows read | About 30 with 3 flights in the placement | 5 million a day | 25 billion a month |

Three of those rows are written for every ad: one as it is chosen, and two as it is counted. The rest is what it takes to forget a day later that it was counted. That is kept for up to 25 ads in one row, so it is 3.04 rows an ad on a busy website, and up to 4 where only a few ads an hour show, which is far from any limit.

These are [Cloudflare's prices](https://developers.cloudflare.com/workers/platform/pricing/) of December 2026, and every Worker in your account shares them. Once what the $5 plan includes is used up, another million requests cost $0.30, so another million ads cost about $0.90. From about 15 million ads a month, the rows that are included are used up too. Then another million rows written cost $1, so another million ads cost about $4.20.

Computing time is billed as well: the $5 plan includes 30 million milliseconds a month, and another million cost $0.02. The free plan allows 10 milliseconds for each request. An ad needs less. A request of an AI app needs the most, about 25 on our own computer, so on the free plan [Cloudflare can refuse one](ai.md#if-it-says-the-server-is-unavailable). The database's storage is included up to 5 GB.

</details>

<details>
<summary>What each kind of ad uses</summary>

| Kind of ad | Requests, at most | Rows written | Answer, at most |
| --- | --- | --- | --- |
| Text ad | 3 | 3 | 1.2 KB |
| Image ad | 5 | 3 | 1.7 KB |
| Native ad | 5 | 3 | 1.6 KB |
| Cards | 9 | 3 | 4.8 KB |
| Coupon | 4 | 3 | 1.6 KB |
| Poll | 4 | 3 | 1.6 KB |
| Video | 8 | 3 | 7.0 KB |
| Audio | 4 | 3 | 4.0 KB |
| Banner | 4 | 3 | 0.8 KB |
| HTML ad | 4 | 3 | 0.8 KB |

The requests are the script, the question and the count, and the ad’s files. A browser keeps those, so a returning reader costs fewer. A click is one more request and writes 2 rows. One on a card of a cards ad writes 1 more, for that card. Copying a coupon's code, answering a poll or playing a film is one request and writes 2 rows. A cards ad loads a picture only when its card comes into view, so most readers load two or three. A film is fetched in one to three requests, and only where it plays. A recording is one or two, once a reader presses play. [What a film weighs](ads.md#video) is the reader's cost more than yours.

</details>

<details>
<summary>What pages and ads add</summary>

| What | Costs |
| --- | --- |
| A picture, or an icon | 1 request for each new reader |
| An HTML ad | 1 request, which reads 1 row, and 1 for each of its files. A browser keeps the page for a day and the files for a year |
| Another company's tag | What an HTML ad does. Whatever it loads comes from that company |
| A thank-you to sponsors | What a slot without an ad does: nothing in it is counted. Under 1 KB |
| [Pages, topics and words on your site's list](selling.md#what-your-pages-are-read-for) | 1 row written for each that fits the page, for the first 200 times a day each placement is asked, and for one in ten after that: about a tenth of a row for an ad on a busy website |
| A flight with several ads | 1 row more written for each showing of an ad that wasn’t the first one that day |
| Several ads on a page | Each request reads 1 row for each sponsor who has a category |
| Counting how long ads stay in view | Nothing: it goes in the row that is written anyway |

</details>

<details>
<summary>What readers and sponsors open</summary>

| What | Costs |
| --- | --- |
| Asking why an ad shows | The words load once a reader presses the label, from a file that Cloudflare sends for free. A browser keeps it for five minutes |
| Reporting an ad | 1 request, about 3 rows read and 2 written, and 1 more for the first of a flight's day |
| Hiding a sponsor | 1 row written each time an ad of that sponsor could have shown and didn't |
| The media kit | 1 request. It reads a row for each day, ad and placement of the last 30 days and a few from the week before, and the bookings of the year ahead, as the page for sponsors does |
| The page that names your sponsors | 1 request, and a few rows read for each sponsor on it |
| A tracked link in a post or episode | 1 request, about 3 rows written and 20 read. Looking for clicks to add up reads 1 row every ten minutes |
| [A sale a sponsor's system reports](connections.md#hear-from-a-sponsor-what-was-sold), or a [result of your own ad](implementation.md#say-what-your-own-ads-led-to) | 1 request, 1 row written, or up to three more for a sale with an `id`, and up to 6 read |
| An order's, a flight's or a sponsor's results | Some thousand rows read: fewer than 10,000 with 60 flights that ran for a year |
| Reports | A row read for each day, ad and placement of the days you choose |

</details>

<details>
<summary>What the server does by itself</summary>

| What | How often | Costs |
| --- | --- | --- |
| Looking for ads that stopped | Every hour | About 5 rows read for each running flight, so about 2,400 a day with 20. It writes only when something changed |
| Counting how often each placement was asked | Every hour | 1 row written for each placement that was asked, at most 24 a day |
| Emails to sponsors, if they are on | Every hour | Your records are read once more |
| Noting that each job still works | Every hour | 20 rows written, 480 a day. An hour with an error adds a few |
| Noting what the server itself used | All day | About 50 rows a day, and more the more the admin is used. A look at the Overview reads some 100 rows for it |
| Looking at each ad that runs | Every day | 1 row written for each ad, and the storage is asked once for each of its files. Opening its links costs nothing, and a dead one writes 1 row each half day. An hour in which no ad has its turn reads about 3 rows for each running flight |
| Comparing how much of each placement was seen | Every day | 1 row read for each flight on each of four weeks' days, about 560 with 20 flights, and 1 written |
| Adding up the day that is settled | Every day | Its rows are read, and 1 is written for each ad, so that a screen reads one row and not one for each day. The first time after updating to 0.76.0 it does so for every day there is |
| Asking Stripe for news, if it is connected | Every hour, and every ten minutes while a sponsor is paying | A few requests and rows |
| An email that comes back, if you [connected the queue for it](emails.md#hear-about-an-email-that-comes-back) | Each time | Three queue operations and a few rows |

</details>

<details>
<summary>What your other tools ask</summary>

- **[A call from a program of yours](api.md)** is one request. It writes one row, reads what the same screen of the admin would, and stops at the calls a day you gave its key.
- A tool that reads your results uses rows for each day, ad and placement it asks for, each time it asks. A message to a tool reads about 20 rows and writes 3.

</details>

## What next

- [From nothing to a sold ad](start.md) starts on the free plan.
- [How Flight scales](scaling.md) is for whoever changes the code for more readers than one database can take.
- [Compared with others](compare.md) has what three other ways to do this cost.
