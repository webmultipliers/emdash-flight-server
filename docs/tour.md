# A tour in six screens

One booking, from the page where a sponsor first hears of it to the page where they see what they got. The website, its sponsors and its readers are made up. The screens aren't: each picture is of a real server with these records in it, taken by a script.

The website is The Daily Loaf, which writes about bread. It has two places for an ad, at the top of the page and in the article. Millbrook Flour buys a quarter of the views in the article for two weeks, for $350. Rye & Sons and Copper Kettle have bookings too, and the website's own ad shows where nothing is sold.

To do the same with your hands, [open the playground](https://webmultipliers.github.io/emdash-flight-server/playground/), or start a server with [From nothing to a sold ad](start.md).

## 1. The media kit

Whoever opens the server's address without signing in gets this. It is made from the server's records, so it is never out of date: what the website says about itself, the packages and their prices, and a place to type an ad and see it as a reader would. What is typed there stays in the browser.

![The media kit of The Daily Loaf: its pitch, a form that shows an ad as it is typed, and a package for $350](tour/tour-media-kit.png)

More in [Selling to sponsors](selling.md#the-media-kit).

## 2. The page for sponsors

The mill chooses the package and a first day, writes its ad and sends it. It needs no account. A request is no booking yet: someone at the website reads it first, and booking it makes a draft.

![The page for sponsors: the package, the days that are free and the form](tour/tour-packages.png)

More in [Selling to sponsors](selling.md).

## 3. The Overview

This is what the website's owner sees after signing in, ten days into the booking: what is live, what ends soon, and what was counted on each day. The mill's flight is one of five.

![The Overview: five flights are live, three end within 14 days, and a chart of what was served and seen each day](tour/tour-overview.png)

More in [The admin](admin.md).

## 4. The order

An order is what was agreed: who, which days, what price. Its flights put the ad in a place. At the bottom, the server checks its own work. The mill was sold 25% of the views in the article, 25% was its part, and it got 25%.

![The order of Millbrook Flour: authorized, $350, one live flight, and "As sold" for the share it was sold](tour/tour-order.png)

That check looks at days that are over, and gives the reason when a booking got less, such as a competitor on the same page. More in [Running a booking](bookings.md#did-they-get-what-they-bought).

## 5. Test a request

Why did a reader get this ad and not another? The owner can ask for an ad as a page would, without anything being counted. Here a reader on a phone opens an article: Copper Kettle shows 30% of the time, the mill 25%, and the website's own ad has the 45% nobody bought.

![Test a request: three flights could show in the article, with 45%, 30% and 25% of the time](tour/tour-test.png)

A flight that can't show has its reason in the last column: not on these pages, not at this hour, a competitor is on the page, or the reader didn't let another company in. [The playground](https://webmultipliers.github.io/emdash-flight-server/playground/#hard) plays those cases reader by reader.

## 6. The sponsor's results

The mill has a private link to this page and can pass it on. It begins with whether they got what they bought, then each day as a bar, then the same numbers in a table. It holds no price and names no other sponsor.

![The results of Millbrook Flour: as sold, a bar for each of nine days, and a table of served, seen and clicks](tour/tour-results.png)

More in [Running a booking](bookings.md).

## How the pictures are made

`scripts/tour.mjs` types these records into a new server through its admin, as a person would, and takes each picture. Only the nine days that are over are written into the database directly, because no server counts anything for yesterday.
