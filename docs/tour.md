# One sponsor, screen by screen

What does a sale look like from your side of the desk? Here is one, in eleven screens, from the day a website first writes to a sponsor to the day that sponsor books again. The website, its sponsors and its readers are made up. The screens aren't: each picture is of a real server with these records in it, taken by a script.

The website is The Daily Loaf, which writes about bread. It has two places for an ad, at the top of the page and in the article. Millbrook Flour buys a quarter of the views in the article for two weeks, for $350. Rye & Sons and Copper Kettle have bookings too, and the website's own ad shows where nothing is sold.

The story is told in its order. The pictures were all taken on one day, the tenth of the booking, so the dates in the first ones are later than they would have been.

[The tour on the website](https://webmultipliers.github.io/emdash-flight-server/tour) is the shorter one, and tells what each side sees of a booking. The names are the same there, but it is another month with other bookings, so the numbers differ.

To do the same with your hands, [open the playground](https://webmultipliers.github.io/emdash-flight-server/playground/), or start a server with [From nothing to a sold ad](start.md).

## 1. A prospect

It starts before anything is sold. A reader works at the mill, so the owner of The Daily Loaf writes down who to pitch, what to offer them and when to follow up. The server never writes to a prospect: they didn't ask to be here, and they are deleted a year after the last touch.

![The prospect Millbrook Flour: planned, a follow-up in a few days, the package to offer and a note](tour/tour-prospect.png)

More in [Selling to sponsors](selling.md#write-a-proposal).

## 2. The proposal

**Write them a proposal** makes a page of its own, at an address only the mill gets: the place, the share, the days and the price, with the day it holds until. It is written once and never changes, and it names no other sponsor.

![The proposal for Millbrook Flour: a quarter of the article, 25% of the views, two weeks, $350](tour/tour-proposal.png)

More in [Write a proposal](selling.md#write-a-proposal).

## 3. The media kit

Whoever opens the server's address without signing in gets this. It is made from the server's records, so it is never out of date: what the website says about itself, the packages and their prices, and a place to type an ad and see it as a reader would. What is typed there stays in the browser.

![The media kit of The Daily Loaf: its pitch, a form that shows an ad as it is typed, and a package for $350](tour/tour-media-kit.png)

More in [Selling to sponsors](selling.md#the-media-kit).

## 4. The page for sponsors

A sponsor nobody pitched starts here: they choose the package and a first day, write their ad and send it, without an account. A request is no booking yet. Someone at the website reads it first, and booking it makes a draft. The mill said yes on the phone, so the owner pressed **Make them a sponsor** and booked it.

![The page for sponsors: the package, the first day and the form for the ad](tour/tour-packages.png)

More in [What happens to a request](bookings.md#what-happens-to-a-request).

## 5. The Overview

This is what the owner sees after signing in, ten days into the booking: what is live, what ends soon, what was counted on each day, and how much of Cloudflare's free plan the day used. The mill's flight is one of five.

![The Overview: five flights are live, three end within 14 days, and a chart of what was served and seen each day](tour/tour-overview.png)

More in [The admin](admin.md).

## 6. The order

An order is what was agreed: who, which days, what price. Its flights put the ad in a place. At the bottom, the server checks its own work, and here it found something. The mill was sold 25% of the views in the article and got 22.1%, because on one day its order was paused by mistake.

![The order of Millbrook Flour: authorized, $350, nothing owed, one live flight, and "Less than sold" because its order was paused for a day](tour/tour-order.png)

That check looks only at days that are over, and names the reason: a pause, a competitor on the same page, a goal that was reached. The order's other tabs hold the money, the sponsor's links and every change. More in [Running a booking](bookings.md#did-they-get-what-they-bought).

## 7. Test a request

Why did a reader get this ad and not another? The owner can ask for an ad as a page would, without anything being counted. Here a reader on a phone opens an article: Copper Kettle shows 30% of the time, the mill 25%, and the website's own ad has the 45% nobody bought.

![Test a request: three flights could show in the article, with 45%, 30% and 25% of the time](tour/tour-test.png)

More in [When it doesn't show](admin.md#if-it-doesnt-show).

A flight that can't show has its reason in the last column: not on these pages, not at this hour, a competitor is on the page, or the reader didn't let another company in. [The playground](https://webmultipliers.github.io/emdash-flight-server/playground/#hard) plays those cases reader by reader.

## 8. The sponsor's own page

The mill has a private address for its booking, and needs no account. The page says where the booking stands, that it is paid, and where the invoice is. Then come the results, and under them the ad, which the mill approves or asks to change. The owner wrote the invoice and recorded the bank transfer on the order's Money tab. The server never touches money: it keeps the record.

![The page of the mill's booking: running, paid, invoice LOAF-0001, less than sold because the booking was paused for a day, a bar for each day, and the ad with a button to approve it](tour/tour-booking.png)

More in [Taking payments](payments.md) and [Invoices, shares and your books](accounting.md).

## 9. The results to pass on

A second link shows only the results, so the mill can send it to its owner. It begins with whether they got what they bought, in words that name nobody else, then each day as a bar, then the same numbers in a table. The day without a bar is the day of the pause. It holds no price and no way to change anything.

![The results of Millbrook Flour: less than sold, a bar for each of eight days and a gap, and a table of served, seen and clicks](tour/tour-results.png)

More in [What the sponsor sees](bookings.md#what-the-sponsor-sees).

## 10. Credit, and the renewal

For the day that was lost, the order's screen suggested $26.32: the part of the price for the views the mill didn't get. The owner gave it as credit, with a reason the mill reads on its page. Credit is no money. It is only ever used on the sponsor's next order.

That next order is one form on the same screen: **Renew it, or make up for a problem** makes a draft for the two weeks after these, which holds its days until someone authorizes it. With the credit used on it, $323.68 is left to pay. The list above says what the ad still waits for, and the mill sees the same list.

![The renewal of the mill's order: a draft for the next two weeks, $350 with $323.68 to come, and what the ad still needs](tour/tour-renewal.png)

More in [Credit for a sponsor](payments.md#credit-for-a-sponsor) and [Let a sponsor renew first](bookings.md#let-a-sponsor-renew-first).

## 11. Reports

What every placement was asked and what became of each request: sold, the website's own ads, or nothing. The other tabs have what orders are worth, what each month earned, the invoices, and what partners are due. A sponsor's results come out as a file, a closed month as a journal for QuickBooks or Xero, and the whole server as one backup.

![Reports: 40,688 served, a chart of each day, and for each placement how much was sold and how much went to house ads](tour/tour-reports.png)

More in [Invoices, shares and your books](accounting.md) and [Backups](backup.md).

## How the records hang together

Everything above is a few kinds of record, and each names the ones it needs. A prospect gets a proposal, and becomes a sponsor. A request asks for a package, and booking it makes an order. An order has flights, which put a creative in a placement of a site, and it can have posts or episodes. Payments, credit and invoices belong to the order. Each flight's counts of a day are all that is kept about readers, and the reports, the check of what was sold and the sponsor's results are read from them.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/records-dark.png">
  <img src="graphics/records.png" alt="The records as boxes with arrows: prospect, proposal, request, package and discount code; sponsor, order, payments and credit, invoices; creative, flight, placement and site; counts of a day, reports and files, sold and got, and the sponsor’s results." width="720">
</picture>

What holds them to their rules is in [What can never happen](never.md).

## How the pictures are made

`scripts/tour.mjs` types these records into a new server through its admin, as a person would, and takes each picture. Only the nine days that are over are written into the database directly, with the pause on one of them, because no server counts anything for yesterday.

## What next

- [Take the tour](https://webmultipliers.github.io/emdash-flight-server/tour) for the same kind of sale from the sponsor's side.
- [Open the playground](https://webmultipliers.github.io/emdash-flight-server/playground/) and book an ad yourself.
- [From nothing to a sold ad](start.md) is where your own begins.
