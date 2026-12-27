# What it costs, and how much it can take

It is free to try, and $5 a month is enough for about 3.3 million ads. The software itself costs nothing: you pay Cloudflare, for what your server uses.

An ad here means one ad that is shown to a reader and seen. In short:

| Your website shows | You pay Cloudflare |
| --- | --- |
| Up to about 30,000 ads a day | Nothing, on the free plan |
| Up to about 3.3 million ads a month | $5 a month |
| Up to about 15 million a month | $0.90 more for each further million |
| More than that | $4.20 more for each further million |

If you take the $5 plan, [set a spending limit](#set-a-spending-limit) on the same day. The rest of this page is where these numbers come from, for when you want to check them.

## What an ad uses

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/cost-dark.png">
  <img src="graphics/cost.png" alt="A line of the monthly bill on Cloudflare’s $5 plan by ads shown: $5 up to 3.3 million, about $16 at 15 million, and about $36 at 20 million." width="720">
</picture>

Two things are billed: **requests**, each time a browser asks your server for something, and **rows**, the lines it reads and writes in its database. These were measured in December 2026 with version 0.99.15: the requests in a browser, and the rows in Cloudflare's own database. The tests count the rows of every kind of ad again on each change.

| One text ad, shown and seen | Uses | Free plan holds | $5 plan includes |
| --- | --- | --- | --- |
| Requests: the script, the decision and the count | 3 | 100,000 a day: 33,000 ads | 10 million a month: 3.3 million ads |
| Database rows written | About 3.3 | 100,000 a day: 30,000 ads | 50 million a month: 15 million ads |
| Database rows read | About 30 with 3 flights in the placement | 5 million a day | 25 billion a month |

Three of those rows are written for every ad: one as it is chosen, and two as it is counted. The rest is what it takes to forget a day later that it was counted. That is kept for up to 25 ads in one row, so it is 3.04 rows an ad on a busy website, and up to 4 where only a few ads an hour show, which is far from any limit.

So the free plan runs out at about 30,000 ads a day, and the $5 plan's included use at about 3.3 million a month. These are [Cloudflare's prices](https://developers.cloudflare.com/workers/platform/pricing/) of December 2026, and every Worker in your account shares them. After that:

- **On the free plan**, Cloudflare refuses more until midnight UTC. No ad shows or counts until then, and slots stay closed.
- **On the $5 plan**, another million requests cost $0.30, so another million ads cost about $0.90. From about 15 million ads a month, the rows that are included are used up too. Then another million rows written cost $1, so another million ads cost about $4.20.

Computing time is billed as well, and hasn't been measured on Cloudflare: the $5 plan includes 30 million milliseconds a month, and another million cost $0.02. The free plan allows 10 milliseconds for each request. An ad needs less. A request of an AI app needs the most, about 25 on our own computer, so on the free plan [Cloudflare can refuse one](ai.md#if-it-says-the-server-is-unavailable). The database's storage is included up to 5 GB.

## Set a spending limit

Nobody wants a surprise on a bill. On the $5 plan, set a limit, because anyone can send requests to a public address. In Cloudflare, open Billing, Spend Management, choose **Edit the spending limit** in the Workers row, and enter the lowest amount it takes, such as $0.01, to pay nothing but the subscription. It counts what comes on top of what the plan includes. Choose more if ads should go on showing on a month with more readers than that. At the limit Cloudflare stops every Worker in your account, not only this one, until the next billing period or until you raise it. It covers requests and computing time, not the databases, the storage or anything else, and Cloudflare says it isn't an exact maximum. So the server limits by itself what a flood can write: see [the limits](#how-busy-a-website-can-be).

### Set a budget alert too

The limit says nothing about the databases. A budget alert does. It is the only warning of Cloudflare's that covers everything you pay for by use. Open Manage Account, Billing, **Billable Usage**, choose **Create budget alert**, and enter an amount, such as $1, and who gets the email. It [counts the whole account together](https://developers.cloudflare.com/billing/manage/budget-alerts/) for each billing period, and only sends an email: nothing stops.

## Hear about it before a limit

The Overview shows an administrator how much of your Cloudflare plan this server used: requests, and database rows written and read, for today on the free plan and for this month on the $5 plan. Say there which plan you have. Until you do, the free one is meant.

At 80% of a limit every administrator gets an email, and one more at the limit. Days that come near it one after the other are told once a week. It needs [emails turned on](emails.md).

**It is an estimate.** Ads are worked out from what was counted, as if every reader's browser loaded the script and pictures for the first time, so the requests are a little high. The database itself says what the admin, your sponsors' pages and the server's own work used. Not in it: other Workers in your account, which share the limit, the few rows that sign-in and the media library use, bots that say what they are, and what comes after [the most that is counted](#how-busy-a-website-can-be). Cloudflare's own numbers are in its dashboard under the Worker's **Metrics** and the database's.

Keep the spending limit and the budget alert beside it on the $5 plan: they are about the whole account.

## What each kind of ad uses

For one showing that a reader sees, with everything it loads for the first time. What it is made of is in one list in the code, and the tests write each kind down in Cloudflare’s own database to count its rows.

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

## What an ad in an email uses

[An ad in an email](email-ads.md) is one request for its picture, and one more for a click. Its counts are written together every second or two, so the busier an email, the less each load writes. Measured with version 0.96.0 on Cloudflare's own database: 2,000 loads wrote 206 rows, and 200 clicks wrote 30. A load that comes alone writes up to 3.

So on the free plan the requests run out first, at about 100,000 loads a day with nothing else running. A send to a large list is opened within a few hours: 50,000 subscribers of whom most open it use close to half of that day. On the $5 plan a million loads are a tenth of the month's requests.

## What uses more

Most of this is small. Look here when the Overview says that your server uses more than you expected.

### Your pages and the ads on them

- A page that loads the script without showing an ad is still a request, so put the script only on pages with a slot. Browsers keep it for five minutes.
- **An ad that says “Advertise here”** costs what any ad does: 3 requests and a little over 3 rows written each time it is shown and seen. A slot nobody bought is closed without it and writes less, so on a website with few sponsors this ad is most of what the server uses.
- **[What a place shows when nobody bought it](selling.md#when-nobody-bought-a-place)** is chosen in the request that asks for an ad, so choosing costs nothing more. A house ad or an affiliate's ad costs what any ad does. Another company's tag costs this server what an HTML ad does: whatever it loads comes from that company. A thank-you to sponsors is under 1 KB and costs what a slot without an ad does, because nothing in it is counted.
- **Pages, topics and words on your site's list** are counted with the question, for [the part of your traffic each had](selling.md#what-your-pages-are-read-for). On a page that fits, that writes one row more for each of them, for the first 200 times a day each placement is asked, and for one in ten after that: about a tenth of a row for an ad on a busy website. Nothing is written for a page that fits none.
- A picture is one more request for each new reader, and an icon another. A page left open in view asks again every five minutes.
- An HTML ad is one more request, which reads one row, and another for each of its files. A reader's browser keeps the page for a day and the files for a year.
- A flight with several ads writes one row more for each showing of an ad that wasn’t the first one that day.
- With several ads on a page, each request also reads one row for each sponsor who has a category.
- A flight with a goal reads at least two rows more at each request, and up to about seven: what it did in all, and its last few days. Each of its showings also writes two rows more: one as it is decided, and one as it is served, so that many readers at once don’t take it past its goal.
- Counting how long ads stay in view adds nothing: the seconds come with the message that says an ad was seen, and go in the row that is written anyway.

### What readers and sponsors open

- Where readers can ask why they see an ad, nothing is added until one presses the label: then the words load, kept by their browser for five minutes. Those words are a file, which Cloudflare sends for free. A report is one more request, reads about 3 rows and writes 2, and 1 more for the first of a flight's day. A reader who hid a sponsor costs nothing more, except 1 row written each time an ad of that sponsor could have shown and didn't.
- A look at the media kit is one request, and reads as much as the page for sponsors: a row for each day, ad and placement of the last 30 days and a few from the week before, and the bookings of the year ahead.
- A look at a site's page that names its sponsors is one request, and reads a few rows for each sponsor you chose to name.
- A click on a tracked link in a post or episode is one request, writes about 3 rows and reads about 20. Looking for clicks to add up reads one row every ten minutes.
- **[A sale a sponsor's system reports](connections.md#hear-from-a-sponsor-what-was-sold)** and a [result of your own ad](implementation.md#say-what-your-own-ads-led-to) are one request each, and write one row, or up to three more for a sale with an `id`. They read up to six. An ad costs what it did.
- A look at an order, a flight or a sponsor’s results reads some thousand rows: fewer than 10,000 each with 60 flights that ran for a year. Reports reads a row for each day, ad and placement of the days you choose.

### What the server does by itself

- Once an hour the server looks for ads that stopped. It reads about 5 rows for each running flight, and writes only when something changed. With 20 flights that is about 2,400 rows a day. It also writes one row for each placement that was asked for an ad in that hour, at most 24 a day for each. With emails to sponsors on, it reads your records once more each hour.
- Once a day it looks at each ad that runs. That writes 1 row for each ad, and asks the storage once for each of its pictures and files. It also opens each of its links, which costs nothing, and writes 1 row more each half day while one is dead. An hour in which no ad has its turn reads about 3 rows for each running flight.
- Once a day it compares how much of each placement was seen with its last four weeks. That reads 1 row for each flight on each of those days, so about 560 rows with 20 flights, and writes 1.
- Every hour it also writes down that each thing it does by itself still works: 20 rows an hour, 480 a day. An hour with an error adds a few. What it used itself is about 50 rows a day more, and grows with how much the admin is used. A look at the Overview reads some 100 rows for it.
- Once a day the server adds up what each ad did on the day that is settled, so that a screen reads one row for it and not one for each day it ran. That reads the rows of that day and writes one for each ad. The first time after updating to 0.76.0 it does so for every day there is.
- With Stripe connected, the server asks it for news once an hour, and every ten minutes while a sponsor is paying. That is a few requests and database rows each time.
- An email that comes back, where you [connected the queue for it](emails.md#hear-about-an-email-that-comes-back), is three queue operations and a few rows.

### Your other tools

- **[A call from a program of yours](api.md)** is one request. It writes one row, reads what the same screen of the admin would, and stops at the calls a day you gave its key. An ad costs what it did.
- A tool that reads your results uses rows for each day, ad and placement it asks for, each time it asks. A message to a tool reads about 20 rows and writes 3.

## How busy a website can be

**This was measured on one computer, not on Cloudflare**, so take it as a sign and not as a promise. It was on December 23, 2026 with `pnpm load`: `pnpm dev` on a computer with a few cores, five flights in the placement, and each reader asking for one ad and seeing it.

| New readers a second | Half got their ad within | 95% within | In a day, that is |
| --- | --- | --- | --- |
| 25 | 25 ms | 36 ms | 2.2 million ads |
| 50 | 108 ms | 161 ms | 4.3 million ads |
| 100 | 1 second | 1.3 seconds | 8.6 million ads: more than it keeps up with |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/speed-dark.png">
  <img src="graphics/speed.png" alt="Bars of how long readers waited. With 25 new readers a second, half got their ad within 25 ms and 95% within 36 ms. With 50: 108 and 161 ms. With 100: 1 and 1.3 seconds." width="720">
</picture>

Every ad was counted, at each of these. The time to reach Cloudflare comes on top. A server on Cloudflare hasn't been measured this way. There, many copies of the Worker run at once, and the one database is what they wait for.

### The limits that are there on purpose

They keep a flood of requests from running up your bill or your counts.

- One browser can ask for ads 300 times a minute, and everyone on one network together 3,000 times. A page that asks for several ads at once counts as that many. Counting has the same limits.
- An ad counts 20,000 times a day in one placement, of each kind, unless you raise that on the site's screen.
- How often a placement is asked for an ad is counted up to five times that in a day, so 100,000 times. After that ads still show, and nothing more is written for the question. **Reports** says so where it happened, because the numbers there are then too low.

## What next

- [From nothing to a sold ad](start.md) starts on the free plan.
- [Compared with others](compare.md) has what three other ways to do this cost.
