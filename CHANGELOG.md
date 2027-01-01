# Changelog

What each version changes for someone who runs a server, the newest first. Where there is something to do after updating, such as switching **Agent access** off and on for an AI app, the version says so. [Updating](docs/updating.md) says how a server gets one.

| Released (UTC) | Versions |
| --- | --- |
| January 1, 2027 | 0.113.0 and later |
| December 31, 2026 | 0.112.0 |
| December 28, 2026 | 0.103.0 to 0.111.1 |
| December 27, 2026 | 0.101.1 to 0.102.2 |
| December 26, 2026 | 0.99.9 to 0.101.0 |
| December 25, 2026 | 0.59.0 to 0.99.8 |
| December 24, 2026 | 0.29.0 to 0.58.0 |
| December 23, 2026 | 0.7.0 to 0.28.0 |
| December 22, 2026 | 0.4.0 to 0.6.0 |

The exact time of each is on [the list of releases](https://github.com/webmultipliers/emdash-flight-server/releases).

**Some of what older versions added is gone again.** Selling places in a newsletter with an ad to paste, from 0.20.0 on, was taken out in 0.84.0. Ads in emails came back another way in 0.96.0, [as a picture the server chooses](docs/email-ads.md). The page **Channels** of 0.94.0 was taken out in 0.95.0. The import from a WordPress plugin was taken out in 0.34.0.

## 0.113.0

**Your deals are on a board, and you move each one to its next stage.** Switch **Agent access** off and on once under **Plugins** after this update, because tools changed.

- **Sales**, **Deals** opens on a board: a column for each stage from Prospect to Ended, with what its deals come to in money. Each card says who it is, its price and days, and what waits for you. Drag it to its next stage, or press **Move** on it. On a phone, hold it for a moment to pick it up. Empty stages are closed to a strip, and you can close others. [Move deals along on a board](docs/selling.md#move-deals-along-on-a-board)
- **Moving a card does what the stage means.** To **Booked** authorizes the draft order, to **Held** makes a prospect a sponsor or opens a request to book, and to **Lost** cancels the order. What puts ads live, gives days away or takes a deal off the board asks you first. Running and ended follow from the days.
- **A prospect has a stage**: new, contacted, proposed or lost. Writing down that you were in touch, or writing them a proposal, moves them on by itself. A lost one leaves your deals and your follow-ups and stays in the list. [Keep a list of who to pitch](docs/selling.md#keep-a-list-of-who-to-pitch)
- **Going back:** an older version doesn't know the stages of prospects, so it shows lost ones among the others. They come back with the next update.

## 0.112.0

**A sponsor can say yes by themselves: to your proposal, and to the same again.** Switch **Agent access** off and on once under **Plugins** after this update, because tools changed.

- **A proposal has a button to accept it.** For a package, the sponsor adds their ad, and it comes to you as a request at the price and on the days you offered. For a draft order, they accept your terms and go on to their private page. You book or authorize it as before: nothing runs by itself. Proposals you sent before this update keep the address to write to. [Write a proposal](docs/selling.md#write-a-proposal)
- **Near the end of an order, a sponsor can press “Book it again” on their page.** That makes the renewal as a draft, for the days after it at the same price, if nobody else has them, and you get an email. [Let a sponsor renew first](docs/bookings.md#let-a-sponsor-renew-first)
- **You see what comes of your pages for sponsors**: on a website's screen, under **For sponsors**, how often the media kit and the page were opened in the last 30 days, how often somebody began the form, and how many requests came. They are totals, and say nothing about who. AI apps read them with `get`. [See what comes of them](docs/selling.md#see-what-comes-of-them)
- **The page for sponsors can sit inside a page of your own website.** The same screen has the code to paste. Only the site's own domains can show it, and private pages can't be shown that way. [Put it in a page of your website](docs/selling.md#put-it-in-a-page-of-your-website)
- **Going back:** an older version shows a proposal without its button. What was accepted stays, as a request or a draft order.

## 0.111.1

**The two channels are called Web and Email in the menu.** Under **Inventory**, **Sites** is now **Web** and **Emails** is now **Email**, and so are the titles of their screens. Their addresses stay, so bookmarks go on working. There is nothing to do.

## 0.111.0

**AI apps and the API know emails as you do: as a channel of their own beside your websites.** Switch **Agent access** off and on once under **Plugins** after this update, because tools changed. A key for the API needs nothing.

- **An email is a kind of record**, `emails`, that can be listed, read, found and, by an AI app, added and changed. The overview names websites and emails apart, and each placement's channel.
- **`test_request` tests an email**: what part of its readers gets each ad now, who gets nothing, and where a click leads.
- **`website_code` and `get` say whether an email works**: the tag for each service, when each picture was first loaded, and which code wasn't filled in.
- **`book` takes an ad for each channel** in one booking, where a package is on websites and in emails. A package's `email_price` can be read and changed too.
- An email asked for with the kind `sites` is sent to `emails`.

The guides and the website now say "email" where they mean any email you send.

## 0.110.0

**One email follows the rules one page does.** Until now each placement of an email chose its ad alone, so two competitors could end up in one email.

- **Two sponsors who sell the same kind of thing never show to one reader of an email.** What they sell is on each sponsor's screen, as for websites. The placement where someone has the largest share of voice chooses first, and in the others whoever competes with that ad steps aside for that reader only.
- **An order with the whole page has the whole email too.** Where it shows, no other sponsor does, in any placement of that email.
- **Each link still fits its picture**, though every picture and every link asks for itself. An email that was sent already keeps to it when your bookings change.
- **A booking says when a competitor is in the same email** on the same days, because then one of the two gets less than it was sold. **Testing**, **Ads** says what part of your readers each one really gets.

Nothing changes for an email with one placement, or whose sponsors don't compete.

## 0.109.0

**Setting up an email takes three steps, and the server says when it works.**

- **Setup** on an email's screen, under **Inventory**, **Emails**, goes from a place for the ad to its code to a test you send yourself. Choose the service you send with, and only its code is there, for every placement at once. A placement's own screen has the same.
- **It tells when the picture was first loaded**, for each placement, so you know that the code is in your email. When the code for the email or for the reader wasn't filled in, it says which, and what that means for your readers.
- **Testing**, **Ads** has a tab for email. It shows each picture your readers get now, the part of them who get it, where a click on it really goes, and why your other bookings stay out. Nothing is counted.

## 0.108.0

**One package can be on your website and in your emails.** A sponsor asks for it once, for one price, and gets one booking and one invoice.

- **Choosing its places** shows websites and emails in two lists, with one tick for every email. A package for the entire network, which is websites only, can have emails beside it.
- **A sponsor sends an ad for each.** On your page for sponsors they write or choose the ad for the website as before, and a picture for the emails, which they cut to size there. Booking the request puts each ad where it belongs.
- **Its part in emails can have a price**, under **Price** on the package. An order booked from it starts with a price for each part, so what a thousand cost is said for the website and for emails too.
- **The media kit** has a heading for packages on the website, in emails and in both. An ad to try can be looked at in an email. Where a sponsor reads a list of places, the ones in emails say so.
- A sponsor who sees their booking reads its websites and its emails apart.

Packages you have already don't change. An AI app reads the price of the part in emails, and which ad a request brought for them. Setting that price is in the admin for now.

## 0.107.0

**Your emails have a place of their own.** Until now a place for an ad in an email was one of the places on a website, so you needed a website to sell one, and nothing said which email it was in. Now an email is something you have, as a website is.

- **Inventory** has **Emails**. Add each email you send, whether that is a newsletter, a digest or an announcement. Its screen has its placements, the code to paste, what they did, and its settings.
- **No website is needed.** [An email is sold with one of your websites](docs/email-ads.md#with-your-website-or-on-its-own), and then has its terms, invoices, time zone and page for sponsors, or it is sold on its own and has all of that itself.
- **Adding a placement** in an email asks only what an email needs: a name, a size, and what shows when nobody bought it. **Placements** has a tab for the web and one for email.
- **What is written to your sponsors** moved from **Sales**, **Emails** to **Sales**, **Outbox**, so that the two aren't mixed up. Its address is the same.
- **For placements in emails you have already**, the server makes an email for each website that had some, sold with that website, with all bookings and results. Rename it as you like. The code in your emails keeps working, and nothing has to be pasted again. In the links of those ads, `utm_source` is now the email's own key and no longer the website's.
- An AI app reads placements in emails as before, and adds one with the email's ID as its `site_id`. An email itself is added in the admin for now.

## 0.106.0

**Results keep websites and emails apart.** An email only says that its picture was loaded, never that someone saw it. Those loads were counted among the ads served, which made the numbers of both wrong.

- **Reports** has a tab for the web and one for email when you use both. Emails have loads, loaded ahead, clicks, and clicks by software. The Overview and every list have loads beside served, in a column of their own.
- **What a thousand cost** is said for each channel by itself. Before, the loads of an email pushed down the rate of an order that is on a website too. An order on both for one price has no rate now, until [its flights have prices](docs/payments.md#what-each-line-costs).
- **Sponsors** see what their ad did on the website and in emails under two headings, and the file you send them has a table for each.
- **The media kit** no longer calls loads in an email times a page asked for an ad, or says that nobody saw them.
- **No false alarms from an email.** Two days without a load were reported as a page that stopped asking for ads. [An email is now compared with its own rhythm](docs/email-ads.md#when-an-email-goes-quiet), and you hear of a booking that is about to end without having been in any.
- An ad on a page and one in an email are no longer said to compete for the same page.
- **In the results file for a spreadsheet**, two columns are new, `channel` and `loads`. In rows of an email, `served` and `seen` are empty now. The tool `report` answers with `in_emails` beside `total`.

## 0.105.0

**The admin’s menu has one-word names and a new order.** Every address stays the same, so what you bookmarked still opens, and pages you hid or moved stay that way.

- **[A new page, Finances](docs/admin.md#finances).** What orders are worth, what each month earned, your invoices, shares for other people and the files for your accounting program were tabs under **Reports**, behind the ad results. **Reports** now has the ad results only, and opens faster.
- **Two new folders.** [**Testing**](docs/admin.md#testing) has the two pages that try something without a reader seeing it, and [**AI**](docs/admin.md#ai) has what lets an AI app in and what it asked for.
- **Server** is now called **Admin**, and what was changed is there too.
- These pages moved or have a shorter or clearer name:

| Before | Now |
| --- | --- |
| Test a request | **Testing**, Ads |
| Try a change | **Testing**, Bookings |
| AI | **AI**, Apps |
| AI requests | **AI**, Activity |
| Packages, Discount codes | **Inventory**, Packages and Discounts |
| Activity | **Admin**, History |
| Traffic quality | **Admin**, Traffic |
| People | **Admin**, Team |
| Connections | **Admin**, Integrations |
| Version | **Admin**, Updates |

- People who aren’t administrators no longer have **Traffic** and the pages under **AI** in their menu, which they couldn’t open.

## 0.104.1

**Traffic quality has a guide of its own.**

- [The new guide](docs/traffic.md) says what never counts, how views that look odd are found and flagged, what to do about them, and which choices you have, with pictures. It was a part of Costs and limits before. The other guides and your server's own lead there.
- In **Reports**, the list under **Flagged views** fits on a laptop's screen: the button **They’re readers** was cut off at its edge.

## 0.104.0

**The daily limit on counts is gone, and you choose what counts.** Flight tells readers from programs by where they come from and what they do, and no longer by how many came.

- If an AI app works on your server, open **Plugins** and turn **Agent access** off and on again once this version runs: it has two new tools, `set_aside` and `traffic_quality`. Ads, the admin and the API go on without it.
- **[A new page, Traffic quality](docs/traffic.md), under Server.** It has whose views count, whom to block (addresses, networks, countries and browsers), networks that always count, limits by the day and the hour, how soon a click counts, and what becomes of flagged views. One set is for every website, and each can have its own. No limit is set until you set one.
- **Views from hosting companies don’t count any more**, such as Amazon and Google Cloud, where most programs that pretend to be readers run. Nor do browsers that say a program runs them. Both still see ads, and **Reports** says how many were left out. So your numbers can be a little lower than before, and a few readers with a VPN aren’t counted. The new page lets either of them count again.
- **A reader’s view counts, however many came before it.** Until now an ad stopped counting at 20,000 views a day in a placement, unless you raised that on the site’s screen. That field is gone. Tracked links, ads in emails, answers to polls and the results of your own ads have no such limit any more either.
- **[What doesn’t look like your readers is flagged](docs/traffic.md#what-looks-odd-is-flagged).** Once an hour the server compares each placement with its own last two weeks: which networks its readers came from, how soon their views were counted, and whether the ad was seen and clicked. Views are flagged only when one network, or the hosting companies together, brought far more than its part **and** they went another way than your readers’ do.
- **A flood from everywhere at once is told too**: far more views than ever, which all do the same thing. Readers of a popular article each do something else, so they aren’t flagged.
- **Flagged views count until you decide**, unless you choose otherwise on the new page. You get one email, and **Reports** lists each hour under **Flagged views**, with where they came from, how many came and how many are usual. **Take out** takes them out of the counts and your sponsors’ results. **They’re readers** keeps them, and the placement knows such readers from then on. What a sponsor sees says how many were left out.
- A new placement is compared with the busiest one of the same website until it has a week behind it.
- **Reports** no longer says that a placement’s numbers are too low on a busy day. How often it was asked for an ad is counted past 100,000 a day too, to about half a percent.
- **Going back:** an older version stops counting at the daily limit again, and doesn’t list what was flagged.

## 0.103.4

- **Pressing days that are kept for a sponsor to renew**, on the calendar under **Availability**, opens the order they belong to. It did nothing before.

## 0.103.3

- **The admin and the pages of your sponsors open faster.** A screen used to ask the database one question, wait, and ask the next. Now it asks together what doesn’t depend on each other. An order’s screen waits about 12 times instead of 33, the reports 10 instead of 24, the Overview 7 instead of 16, and a sponsor’s page of their booking 7 instead of 19. They look and say the same.
- **Flights**, **Reports**, the **Overview** and an order’s screen no longer read the same records twice.

## 0.103.2

- **Ads are chosen with less reading.** A flight without a last day of its own, whose order is over, cost the database six rows each time its placement was asked, and now costs two. Every flight that runs costs one less. Which ads show doesn’t change.
- **[How Flight scales](docs/scaling.md#tier-0-measure-on-cloudflare-available)** has every step of a load test at Cloudflare, on a server you throw away afterwards.

## 0.103.1

- **The guide in your server** says how one package can be on several websites or on all of them, with pictures. The guides to requests, results and promises say it too.

## 0.103.0

A package or a booking can be for one website, for some of them, or for the entire network.

- If an AI app works on your server, open **Plugins** and turn **Agent access** off and on again once this version runs: its tools know the new choices. Ads, the admin and the API go on without it.
- **A package can have placements on several websites**, or be for **The entire network**, which is every placement that takes its kind of ad. It has one price, and sponsors find it on the page of each website it is on. They ask for it once and get one booking, one page and one invoice.
- **Bookings for the entire network grow with it.** When you add a website or a placement, the ones that run get a flight there within the hour, for the days they have left, where there is room. The sponsor pays nothing more, and you get an email about it. A flight you delete there doesn’t come back.
- **You choose what the network is**: a placement has a switch, **Part of your network**, which is on. Places in emails are never part of it.
- **Book it all in one form** has **The entire network** too.
- **Placements are picked by website**: tick a website for all of its placements, or open it for some. A long list has a search and **Show chosen**. When you add a flight, its placements are listed under their websites too.
- **Results by website**: an order that is on several says what each did, for you and for the sponsor. Its emails, proposal, insertion order and invoice name every website.
- **People with a job on some websites** can’t sell or change what is on others too.
- Everything you have stays as it is: packages keep their placements, and no booking grows by itself.
- **Going back:** an older version shows and counts all bookings as before, but doesn’t put them on new placements, and shows packages for the entire network without any.

[Running a network of websites](docs/network.md) has all of it.

## 0.102.2

- **An HTML ad whose page begins with many comments**, as some ad tools write them, opens at once. Before, it could take so long that the ad didn’t show.

## 0.102.1

A new guide, [Running a network of websites](docs/network.md), says how one server runs the ads on several: what they share, what each has of its own, and how to book one sponsor on all of them. Nothing in how a server works changed.

## 0.102.0

A link to your media kit or your page for sponsors now shows a picture and a few words when somebody shares it, in a chat or on a social network.

- If an AI app works on your server, open **Plugins** and turn **Agent access** off and on again once this version runs: its tools know the new picture. Ads, the admin and the API go on without it.
- **Choose the picture** on the site's screen, under **Settings**, **Selling**: 1200 by 630 pixels, as a PNG or JPEG. Without one, your logo is shown.
- **The words are your own**: the page's title, and what your page for sponsors says first. The page that names your sponsors and the public results of an order have a title and the picture too.
- **Private pages show no picture**: a sponsor's order, proposal and invoice stay as they were.

## 0.101.11

The guides you look things up in are shorter, and begin with what you came to do. Nothing in how a server works changed.

- **[Emails](docs/emails.md)** says in a sentence when you get one, with every kind in a list that opens.
- **This list** no longer repeats in each version that there is nothing to do.

## 0.101.10

The guides that help you decide are shorter, and begin with what you came to do.

- **[What it costs](docs/costs.md)** starts with the answer, and how the numbers were worked out is at the end, folded.
- **[What can never happen](docs/never.md)** has the promises alone, with the tests behind them in one list.
- **What the server keeps about sponsors**, what the calendar's colors mean and the finer points of a running booking open where you look for them.

## 0.101.9

The first pages someone reads about Flight are shorter and in plain words.

- **Setting up a server** begins with the steps to install it. What Flight can't do is in the guide it belongs to, and [Compared with others](docs/compare.md) has the most important of it.
- **On the project's website**, the tour, the playground, the page about AI apps and the list of guides say each thing once.

## 0.101.8

The guides and their pictures no longer say that their examples are made up.

- **On the project's website**, the home page says in plain words what Flight does for you, and is about half as long. The tour, the playground and the page about AI apps say less around what they show.

## 0.101.7

The product is called Flight now: an ad server built with EmDash and Cloudflare. Before, it was called EmDash Flight Server.

- **You see the new name** at the top of the admin and the guide, on the start page of a server that sells nothing yet, and on the app when you install it.
- **Emails come from "Flight"**, unless you gave them [a name of your own](docs/emails.md).
- **Every address stays**: the repository, the website, your Worker, and what your AI app connects to.

## 0.101.6

Each guide says which program it is about, so that a page or an answer that quotes it can.

- **Flight** is the name the guides use for the program.
- **[Compared with others](docs/compare.md)** names it in its table too, where it said "This server".
- **On the project's website**, the guides have titles that say what they are for and the day each last changed, and each can be read as plain Markdown. The website works better with a keyboard and a screen reader, and its larger pictures load faster on a phone.

## 0.101.5

The guides say each thing once.

- **Costs** names what uses the most, and keeps every small cost in tables that open.
- **What can never happen** gives each promise once, with the names of the tests in a list at the end.
- **Updating** says at the top what happens each time, whichever way you choose.

## 0.101.4

The guides are shorter: they say how each thing works, and what it doesn't do.

## 0.101.3

Every guide now starts with what you came to do, and explains the admin's own words where they first come up.

- **The guide to the admin** begins with the words you meet on every screen, and has a heading for each way to book an ad by hand.
- **Costs** begins with a short table: what you pay for how many ads. What uses more is sorted by who causes it.
- **Emails** sorts what you are told about: requests, ads, money and the server.
- **Ads without the script** has a whole example, from the question to the count.
- **Backing up** says how to try a backup once before you need it.
- **What changed**, this page, says when versions came out and what was taken out again.

## 0.101.2

Three guides are easier to find your way in: **From nothing to a sold ad**, **Selling to sponsors** and **For developers**. Each starts with what you came to do and goes on in the order you need it, and explains the admin's own words where they first come up.

## 0.101.1

The guides are easier to start with.

- **Payments, emails and setting up** say at the top of their guides what was only tried in tests: a payment with real money, sending through Cloudflare, and installing from brand-new accounts.
- **The example of a third-party tag is right.** In a server's own guide it showed a link to GitHub where `{{url}}` belongs. If you copied a tag from there, put `{{url}}` back.
- **"No cookies" says whose:** the server sets none for your readers. The people who sign in to it do get one.
- **The tour of one sponsor** is now called "One sponsor, screen by screen", because the project's website has another tour, with other numbers.

## 0.101.0

You can read what every AI app asked your server for, and not only what it changed.

- **AI requests** is a new screen under **Server**, for administrators. It lists each tool an app called: what was sent, by whom, from which app and IP address, when, how long it took and what came of it. Questions that only read something are in it too, and so are pictures and EmDash's own tools.
- **One that never got its answer is in it.** A request is written down before it is answered, so one that stops partway says **No answer**.
- **Contact details, letters, contracts, files and secrets are left out.** The screen says where something was, and never what it said. Each request is kept for 180 days, and [Privacy](docs/privacy.md#the-people-who-run-it) says so.
- **It starts with what EmDash already kept:** calls to Flight's tools from before this version, without what was sent or which app asked.
- **Going back:** an older version doesn't show the screen and writes nothing to it.

## 0.100.3

AI apps get their answers again when they ask for several things at once, ads in emails are no longer reported as “Seen 0”, and you hear when an update turns your AI app’s tools off.

- **Put right:** an AI app could be told “Service Unavailable”, most of all when it called several tools together. Each of its requests took about 250 milliseconds of computing, because EmDash checked your consent to the tools once for every tool. It checks once now, and a request takes about a tenth of that. Cloudflare’s free plan allows 10 milliseconds, so it can still refuse one now and then. [What to do then](docs/ai.md#if-it-says-the-server-is-unavailable).
- **What fails in the admin or for an AI app is counted**, on the Overview, in the email about many failures and in what an AI app reads about your server. Until now only ads, sponsors’ pages and the API were. What Cloudflare stops itself, the server can’t see: its dashboard counts that.
- **Put right:** for an ad in an email, a sponsor’s results email, account and results file said that nobody saw it. Nothing in an email can be counted as seen, so they now say how often its picture was loaded and clicked, apart from what the ad did on the website. What a package says it did lately does the same, and a loaded picture no longer pulls down the share that was seen.
- **A price can’t be suggested for a placement in an email**, and the package says why. It used to say that too few people saw it.
- **The `results` file for spreadsheets has one more column at the end**, `in_email`, with `yes` or `no`.
- **An update that changes a tool turns your AI app’s tools off until you allow them again.** The Overview now says so, with a button to the switch, and administrators get one email.

## 0.100.2

Your server works with any AI app that speaks MCP, and now says so.

- **The Claude screen is the AI screen**, under **Server**. It says how to connect any app. Whatever is connected stays connected.
- **[Running it with AI](docs/ai.md)** says where to add your server in Claude, ChatGPT, Codex, Cursor, VS Code and Mistral, what an app has to be able to do, and which ones have been tried.

## 0.100.1

What Claude can do on your server, explained.

- **[Running it with Claude](docs/ai.md)** says what you can ask for, how to teach Claude the way you work, and how it stays yours. It also says that the server itself has no AI in it.
- **[A conversation](https://www.serveflight.com/ai/)** on the project's website shows a made-up server being run by asking, with what its tools really answered.
- **The Claude screen** names the place in Claude where connectors are now.

## 0.100.0

Claude, or another app you connect, can now do nearly everything you can do in the admin.

- If Claude works on your server, open **Plugins** and turn **Agent access** off and on again once this version runs: it has 63 tools now, up from 25. Ads, the admin and the API go on without it.
- **It reads what the screens say:** where each deal stands, what an ad still needs, who changed what, whether the server's own jobs still work, and these guides. It can find any record by a few words, and check the script on a page of your website.
- **It sells with you.** It says what a package costs from a day on, books from a package, writes proposals, asks for an order to be accepted, follows prospects, and tells you whose turn it is on the waiting list.
- **It looks after ads:** the files of an HTML ad, links, coupons, "Advertise here" ads, notes, templates, words to a sponsor under their ad, and moving a booking to other days.
- **It keeps more of the money:** prices split into parts, payments typed by mistake, your own numbers on an order's results, and files for QuickBooks Online and Xero.
- **It can say what it would do first.** Saving, deleting and changing many records have a dry run that writes nothing. When someone changed a record since Claude read it, its change isn't saved over theirs.
- **Put right:** Claude couldn't see or set the post of a package, and read a post's price in cents beside other amounts in dollars.
- **[The API](docs/api.md)** has most of these as calls too, for keys that may use them. A key you made gets the new calls of what you let it do.
- **What stays with you** is in [Running it with Claude](docs/ai.md#what-it-leaves-to-you): who can sign in, keys and Stripe, what other people are due, and what can't be undone.

## 0.99.15

What was left of the review: failures you hear of, questions before typed words are lost, and proof that going back works.

- **You hear of it when answers fail.** When your server can't answer readers, sponsors or other programs, for example because its database is down, the Overview says how often in the last day. If it happens a lot, you get one email, and another when it is over.
- **A changed form asks before you leave it by any link in the admin,** and not only with the Back button. Closing the tab asks too.
- **An emptied number field is empty.** Before, emptying a number, such as a goal, and saving could keep the old one.
- **A list shows the search it really has.** A saved view, or going back, puts its search in the box.
- **Claude and other programs** get switches as yes or no and lists as lists. A change to one field of a package no longer turns off **Let sponsors ask for changes**.
- **A long report of Google Ad Manager** is imported in about a sixth of the time.
- **The guides** say right what a text ad reads and what the server's own jobs write in its database, and which job may change discount codes.
- **Going back is tried:** a server that ran this version was started with 0.92.0, the oldest one it can go back to, and showed, counted and earned the same.

## 0.99.14

Fewer database reads, the Back button, and limits that keep it that way.

- **Back, Forward and Reload work in the admin.** Each screen, record and list has an address of its own, which you can keep or send to a colleague. If you changed something in a record's form and go back or open another screen from it, it asks first.
- **Saving waits only a moment for Stripe.** When Stripe is slow, what you saved stays saved, and the server closes old pages for paying by itself a little later.
- **A sponsor is found by name without reading all of them,** which keeps a request quick with thousands of sponsors.
- **Pages with several placements** are read for their words and tags once, not once for each placement.

## 0.99.13

Safer updates and imports, and money that no longer depends on how a sentence is worded.

- **Security:** Updates that install by themselves now come only from releases that this project's own workflow made after its checks passed, and that GitHub has locked. [Updating](docs/updating.md#by-itself) says what that does and doesn't guard against.
- **What a change moved is kept as data** beside its sentence in the change log. What orders earned, and whether a booking got its share, are read from that. Older lines are read as before.
- **Prices in a spreadsheet:** 0.750 is read as three quarters, not as 750. In a currency with three decimals, such as the Kuwaiti dinar, a price that can be read two ways is left out, and the import says so.
- **An import file of nothing but empty lines** is refused at once. Before, the server ran out of time.
- **Bookings with hours of their own** say **As sold (estimate)**, because anything from half to one and a half times their part counts as that.
- The admin's pages for backups, imports, templates and HTML ads now tell the browser to load and run nothing but their own.

## 0.99.12

Things that could stop halfway or happen twice when the database is busy for a moment.

- **What changes several things at once is done whole or not at all:** using a sponsor's versions of an ad, moving a booking on the calendar together with its order, making a sponsor of a prospect, and using a sponsor's new picture.
- **An email to a sponsor isn't sent twice.** If the server can't write down that one was sent, it asks you under **Emails** whether to send it again, and emails you about it.
- **A sponsor's shop can report a sale safely more than once.** With an `id` of its own in the message, a repeat within a week counts once. [Other tools](docs/connections.md) says how. Without one, nothing changes.
- **Going back:** In an older version, a sale that is reported twice with the same `id` counts twice.

## 0.99.11

Money that got lost at the edges, and what day it is on each website, after the same review.

- **Money that came in beyond an order's price is shown.** If you lower the price of an order after its sponsor paid, its screen says how much more came in than the price, so that you can give it back or as credit. A price can't go below the credit that was used on the order: put the credit back first.
- **Credit that you put back can be used again,** also when its last day was over in the meantime. It comes back without a last day.
- **A cancelled order earns no more than came in for it.** Before, the days it ran counted as earned even if nobody paid. If you closed a month with such an order, the difference is in the month that is open now, with its reason.
- **One payment that can't be written down no longer holds up the others.** The server tries it again for a day, and then emails you what to look up in Stripe.
- **Each website has its own day.** With websites in several time zones, an order could show as late or over by the clock of another one. A credit ends once its last day is over on all of them.
- **Files for your accounting program for one website,** if you have several with books of their own. The files of all of them are as they were. [The guide](docs/accounting.md) says how they fit together.

## 0.99.10

What readers get and what is counted, after a review of everything.

- **Security:** The server does less work for messages that can't be true. Nobody could read or change anything with them.
- **A goal is no longer passed by a rush of readers.** A page says a moment later that its ad was served, and those who asked in between weren't counted yet. Now each ad that was chosen takes a place of the goal until it is served, or for five minutes if it never is. A showing of a flight with a goal writes two database rows more. Every other ad costs what it did.
- **Counts of ads in emails aren't lost when the database is busy.** What it refuses is written with the next ones.
- **An HTML ad's click counts only once the reader pressed something on the page.** The ad says itself that it was clicked, so take HTML ads only from companies you trust to count. [The guide](docs/implementation.md) says so too.
- **Addresses without a website** ask the database for the script once a minute, and not each time.

## 0.99.9

- **The guides have charts and drawings.** Your server's own guide now shows how a booking goes, how one ad is chosen, what the server keeps of a reader, where the money goes, how an update installs, what fills the places nobody bought, and every kind of ad, for light and dark screens.
- **What more than 15 million ads a month cost is said right.** [Costs and limits](docs/costs.md) said that another million always costs about $0.90. From about 15 million a month on Cloudflare's $5 plan, it is about $4.20, because the database rows that are included are used up. An ad costs what it did.

## 0.99.8

- **The tour follows one sponsor from the first word to the renewal.** [It](docs/tour.md) now has eleven screens: the prospect, the proposal, the booking, a day that was paused by mistake and what the server said about it, the sponsor's own page with the payment and the invoice, the credit, the renewal and the reports. A drawing at the end shows how the records hang together.
- **What can never happen.** [A new guide](docs/never.md) lists the promises a server keeps, such as that two competitors never share a page and a showing counts once, each with the test that tries to break it. Nothing else changes in a server.

## 0.99.7

- **A tour in six screens.** [A new guide](docs/tour.md) follows one made-up booking through a real server: the media kit, the page for sponsors, the Overview, the order, Test a request and the sponsor's results. It is on the project's website and in each server's guide. Nothing else changes in a server.

## 0.99.6

- **A sponsor's results begin with whether they got what they bought.** Where an order shows the share it was sold and got, that answer is now the first thing on the sponsor's pages, before the numbers. It still names nobody else.
- **Each day is a bar in a chart.** Above the table of days, a sponsor sees how often their ad was served on each day, and in the same bar how often it was seen. The table under it has the same numbers, and a day without a count is a gap. It needs no script, and prints.

## 0.99.5

- **The playground has four harder days.** After the made-up week, it now shows two competitors who are never on one page, a sponsor with a whole page, an ad that stops at a goal, and readers who don't let another company in. Each is decided by the server's own rules on a page with two places for an ad, reader by reader, and checked by the server's own audit, in the words for the website and for the sponsor. Nothing changes in a server.

## 0.99.4

- **An ad no longer waits for a reader who left.** The first reader after a server started, or after a pause in the traffic, fetches a few things that the next ones use too. If that reader left at just that moment, the ones after them could get no ad, or an email without its picture, until Cloudflare started the server anew. Now each gets an answer. Whether this ever happened on a running server isn't known. An ad costs what it did.

## 0.99.3

Fixes from a second check of everything, end to end. An ad costs what it did.

- **Security:** What people with a job in the admin and programs with a key can read is held to what [the guide](docs/admin.md) says. Nobody outside could use the gaps. Update if either works on your server.
- **One ad that fails stops only itself.** On a page with several ads, one that couldn't be drawn kept the others from ever being asked for. A countdown in a link's text or a business name did it, and works now.
- **A late no takes an ad away.** Where a consent tool answered after another company's ad was there already, the ad stayed. [What counts as a yes](docs/consent.md) says when a tool should answer.
- **Ads are counted and asked for more exactly.** A slot that left the page before its ad arrived counts nothing. A page whose text keeps changing asks once for a word, and not at each change.
- **Pages never send their full address**, whatever your website's own rule is. The script to paste says so too. If you paste it anew, you have both, but you don't need to.
- **The box behind an ad's label** says that the ad was chosen without a profile of the reader. "Chosen for this page" wasn't true of an ad for a city or an hour.
- **An amount such as 12,50 is read as twelve and a half**, and no longer as 1,250. One that can be read two ways isn't taken.
- **Payments aren't lost when you connect another Stripe account** or make a server from a backup: what was paid on a page of the account before is found, or you are told. A prepaid order doesn't start by itself while a part of its deposit went back. When a partner's share of a package ends, the shares of its placements count again.
- **Claude and other programs can't do the same thing twice.** Credit and invoices are refused when the same is sent again within ten minutes, as payments were.
- **Removing personal details finds more of them:** what a mail service said about an email, and the sponsor's earlier names on invoices and agreements.
- **Emails keep their reason while they wait**, however long ago it was, and one message to another tool that can't be written no longer holds up the rest.
- **A whole-page ad and a competitor's thank-you** no longer show on one page.
- **What strangers can make the server write in a day has an end** for counts, emails and tracked links too.
- **Saving is quick with many orders.** With 600 that run, each save took four seconds longer than it had to.
- **A save always says what became of it**, also when you pressed something else meanwhile.
- **What an update has to fill in is tried again** until it is done.
- **The Backup screen counts films**, and says how much of a file can be records.
- **Dates on sponsors' pages are your website's**, and no longer a day off far from Greenwich. One button is translated now.
- **Updates install by themselves again** where only Claude's tools changed, and for a copy that has another name.
- **Going back:** The buttons go back to 0.92.0 at the oldest. Versions before that show a political ad without its label, and an ad for one language to everyone.

## 0.99.2

The two longest guides are two pages each now. Nothing else changes, and an ad costs what it did.

- [Running a booking](docs/bookings.md) goes from a sponsor's request to their results: getting the ad ready, changes while it runs, renewing, accounts for sponsors, and whether they got what they bought. [Selling to sponsors](docs/selling.md) keeps your page for them, prices and offers.
- [Ads without the script](docs/client.md) is for whoever writes an app or a client of their own. [For developers](docs/implementation.md) keeps what a website needs.

## 0.99.1

Three fixes, and the guides were checked against the code. An ad costs what it did.

- **Your sponsors in the guide opens again.** That page of your server's own guide answered that there was no such page. Because the guide is at `/guide`, a website can no longer get the key `guide`.
- **An email's code is no longer kept as it came.** A placement in an email remembered each email by the code your email service writes. It now keeps a scrambled name made from it, as the guides said, and scrambles the ones it had when it updates.
- **Wide tables stay on the page** when you read the guide on a phone. The page moved sideways with them.
- **The guides are corrected and filled in.** Among them: only banners show in an email, not image ads, and [The admin](docs/admin.md#book-an-ad-yourself) now says how to book an ad yourself.
- **Going back:** An older version starts each email that is already sent anew, so some of its readers can get another sponsor's ad.

## 0.99.0

Bookings come from Google Ad Manager too, and yours can go to Revive. An ad costs what it did.

- **Bring your bookings from Google Ad Manager.** Export a report as CSV and choose it under **Server**, **Backup**. Its advertisers, orders, line items and creatives become sponsors, orders, flights and ads, and you say which placement each ad unit is. Pictures and targeting aren't in a report, so they don't come.
- **Bring your sponsors from Paved**, from its list of sponsorships in a spreadsheet. The bookings are places in newsletters, so they stay out, and each is named.
- **Leave for Revive Adserver.** The same screen makes a file for the database of a new Revive, with your sites, placements, sponsors, orders, and ads that are text or a picture. You read first what doesn't go along. Every campaign in it is paused or over.
- **Why something doesn’t come** is there to read whole, on a phone too. Long reasons were cut off.
- As before, nothing goes live by an import, and it can be undone. [The guide](docs/importing.md) has the steps for each.

## 0.98.0

- **Let your own programs work here.** A program of yours can now look up what is free, book an ad as a draft and read its results: a booking form, a script for a whole season, a report your team gets each morning. Under **Server**, **Connections**, **Let a program work here** gives it a key. You choose what the key may do, from reading only to selling, on which websites, and how many calls a day it has. It gets no contact details unless you turn them on. A key can be replaced or taken back at once, and the log of changes names it. Your server describes its own calls, with your websites and placements in it. [How to write one](docs/api.md).
- An ad costs what it did. A call from a program is one request and writes one row besides what it changes.
- **Going back:** An older version doesn't answer programs. Their keys stay, and work again once you are back on this version or a later one.

## 0.97.0

- **Results for ads in emails, in the right words.** An order's, a flight's and an email placement's screen now say under **In emails** how often the picture was loaded, how many of those loads came from a mail program that fetches pictures whether or not an email is read, how many had no reader's code, and how many clicks looked automatic.
- A sponsor's results page says the same for their order, and no longer works out a part that was "seen" from pictures in emails, which are never counted as seen. For an order that only runs in emails it says how often its picture was clicked.
- The button that shows an ad on your website while a sponsor types it leaves out placements in emails, which have no page.
- The public gallery of every kind of ad shows one in a made-up email too.
- An ad costs what it did.

## 0.96.0

- **Ads in your emails.** A placement can now be **In an email**: a newsletter, or any email you send with a service. You paste one tag into your template, a link around a picture, and each time an email is opened this server answers with the ad that is due, by the same bookings, shares and days as on your website. Nothing is pasted that stays as it was. The placement's screen has the tag for Mailchimp, Buttondown, beehiiv and Ghost. [Ads in your emails](docs/email-ads.md) says how, and what it can't do. Kit and Substack don't work yet.
- A reader gets the same ad each time they open an email, and a click opens the ad they saw, also after a booking ended or a share changed while the email was still being opened. When a share changes, only as many readers change ad as it takes.
- A picture that an email loads is counted as an impression, and never as seen: Apple Mail loads pictures whether an email is read or not, and nothing can tell. Clicks that look automatic are counted beside the clicks.
- An ad on a website costs what it did. An ad in an email is one request, and about a tenth of a database row when an email is opened by many at once. The server keeps a scrambled name for a reader whose ad changed, for 30 days: [Privacy](docs/privacy.md#readers-of-your-emails) has the words for your policy.
- If Claude works on your server, open **Plugins** and turn **Agent access** off and on again: its tools know the new place for an ad.
- **Going back:** Ads in emails don't show in an older version: their pictures are broken there until you come back.

## 0.95.0

- **Channels are gone again.** Version 0.94.0 added a page **Channels** to sell a podcast, videos, social posts, events and print by the date. It is taken out: selling those well needs research first. Packages no longer have dates in a channel, and the calendar shows only your website. Sponsored posts and podcast episodes work as they did before 0.94.0, each as a line of an order with a tracked link.
- If you made channels in 0.94.0, look at your packages and orders. A package that had dates in one now sells without them, and lines for a video, a social post, a community post, an event or a print ad are now sponsored posts.
- If Claude works on your server, open **Plugins** and turn **Agent access** off and on again: its tools no longer know channels.

## 0.94.0

- **Sell your podcast, videos and social posts by the date.** The new page **Channels**, under **Inventory**, takes whatever you sell by the date: a podcast, a video show, posts on a social account, a community, events or print. Say when it is out and how many sponsors one date has room for. A package can have some of its dates beside ad space, a sponsor gets the next free ones and reads which before asking, and one order and one results page cover all of it. The calendar shows which dates are free, and a date with too many sponsors says so.
- An ad costs what it did.
- If Claude works on your server, open **Plugins** and turn **Agent access** off and on again: its tools know channels.
- **Going back:** An older version would sell such a package without its dates.

## 0.93.0

- **Your sponsors read their own language.** Under a site’s **Settings**, **Selling**, choose English, Spanish or Arabic. The media kit, the request form, private pages, proposals, insertion orders, invoices, results and emails are then in it, with its dates, numbers and prices, and Arabic runs from right to left. Your own words stay as you write them, and the admin stays in English. The translations were written by an AI: have someone who speaks the language read your pages first. [What changes and what doesn’t](docs/selling.md#speak-your-sponsors-language).
- An ad costs what it did.
- If Claude works on your server, open **Plugins** and turn **Agent access** off and on again: its tools know the language of a site.
- **Going back:** An older version shows those pages and emails in English.

## 0.92.0

- **Political ads say who is behind them.** Mark an order as political, and its ads carry the label "Political advertisement", name the sponsor and link to a public notice: who paid, how much, what it is about and how readers are chosen. The order has a form for it, which says what is missing, and its ads don't run before the notice is complete. It follows what EU law asks since October 2025, and doesn't make an ad lawful by itself. [How to sell one](docs/selling.md#sell-a-political-ad).
- **Try a change on a day that is over.** **Try a change**, under **Delivery**, shows how a past day would have been split with another share for a flight, or with one booking more. It uses the requests that day really had, changes nothing, and promises nothing about days to come. [How to use it](docs/selling.md#try-a-change-before-you-sell-it).
- **Install the admin as an app.** On a phone or a computer, your browser can put it beside your other apps, in a window of its own. People who work here now stay signed in for 30 days. [How to](docs/admin.md#on-your-phone-or-as-an-app).
- An ad costs what it did.
- If Claude works on your server, open **Plugins** and turn **Agent access** off and on again: its tools know political ads.
- **Going back:** An older version shows a political ad without its label and notice. Pause those orders first.

## 0.91.0

- **Your own styles on the pages sponsors see.** A site takes CSS under **Settings**, **Selling**, for its media kit, form, private pages, proposals and invoices. It can load nothing from elsewhere, so nobody else learns a private page's address, and one switch turns it off when a page can't be read. [What to write](docs/selling.md#give-the-pages-your-own-styles).
- **Each website can have its own address.** With several websites on one server, sponsors of one see `sponsors.one.com` and sponsors of the other `sponsors.two.com`: in their emails, on every page and in each link the admin gives you. The address itself is that website's media kit. Links that are out already go on working, and the admin stays where it is. [How to set it up](docs/own-domain.md#several-websites).
- An ad costs what it did.
- If Claude works on your server, open **Plugins** and turn **Agent access** off and on again: its tools know the new fields.
- **Going back:** An older version shows those pages without your styles, and its new links have the main address. A website's own address goes on opening them.

## 0.90.0

- **See what everyone changed, in one place.** The new page **Activity** lists every change to a record: who, when, and what it was before and after. Choose a person or a kind of record, and open a record from its line. [How to use it](docs/admin.md#who-did-what-and-notes-to-a-colleague).
- **Leave a note for a colleague.** Every record has notes under **Notes and changes**, which no sponsor sees. A note can be for one person: they get an email that it waits, and it is on their **Overview** until they press **Done**. The email has a link and not the note's words. [How notes work](docs/admin.md#who-did-what-and-notes-to-a-colleague).
- **Start from what worked before.** Save a package, an ad, a site's terms or an email's words as a template, and start the next one from it. It fills in the form, and nothing exists until you save. A new package also offers three common ones while you have none of your own, with the price left to you. [How templates work](docs/admin.md#templates).
- **Take templates to another server.** Download one or all of them as a file. On the other server, each waits until an administrator has read what it says, where it leads and what its code loads.
- An ad costs what it did.
- **Going back:** An older version shows no notes and no templates. They are there again when you update.

## 0.89.0

- **Find any record from the keyboard.** Press `/` on any screen, type a part of a name or a number, and press Enter. The same window adds records and opens every page. `N` adds to the list you are on, and `U` goes back to it. The keys can be turned off. [All of them](docs/admin.md#find-anything-without-the-mouse).
- **Save a list the way you use it.** **Views**, beside **Columns**, keeps the search, the tab, the site, the sorting and the columns under a name, for you or for everyone who works on the server. [How views work](docs/admin.md#lists).
- **Change up to 100 records at once.** Tick them in a list and press **Change them**: move orders or flights by some days, set their last day, pause or resume, turn on or off, add a tag, or archive what is over. You see what each one is now and would be, and why some can't change, before anything is saved. Each gets its own line under **Changes**, and what a colleague changed meanwhile is left alone. [How to](docs/admin.md#change-many-at-once).
- **Tags, and fields of your own.** Sponsors, orders and creatives take tags such as "spring" and fields such as "Account manager: Ada". Lists can show both as columns, search them, and show only one tag. Sponsors never see them. [How to](docs/admin.md#tags-and-fields-of-your-own).
- If Claude works on your server, open **Plugins** and turn **Agent access** off and on again: its tools now know tags.
- **Going back:** An older version shows no saved views, tags or own fields. They are there again when you update.

## 0.88.0

- **Add numbers of your own to a sponsor's results.** You know things the server can't count, such as how many people read the article an ad was in. On the order, under **For the sponsor**, say what the number is, for which days and where it is from. The sponsor sees it apart from what was counted, with your website's name on it. It changes no total, share or price. [How to add one](docs/bookings.md#add-numbers-of-your-own).
- **Show others how an ad did.** An order that is over can have a public page: what was sold, on how many of its days the ad ran, and whether it got its share. It has no price and no other sponsor. You ask, and only the sponsor can agree, on their private page, after reading exactly what it says. Either of you takes it down with one press. [How it works](docs/bookings.md#show-others-how-an-ad-did).
- **Members can see no ads.** Say so on the page, with `<meta name="flight-ads" content="off">` or `flight.setConfig( { ads: false } )`. The script then asks for nothing and leaves no gaps, and the server isn't told who is a member. There are lines ready for [WordPress](docs/wordpress.md#show-members-no-ads) and [Ghost](docs/ghost-and-emdash.md#ghost). [What the script does](docs/implementation.md#show-members-no-ads).
- Connected tools can read your own numbers in the new file `figures`. An ad costs what it did.
- **Going back:** An older version shows none of your own numbers, its public pages don't open, and members see ads again.

## 0.87.0

- **A sponsor's own system can say what was sold.** Turn it on for an order under **For the sponsor**. The sponsor's page then has an address, a secret and an example for their shop. Results show the sales beside the clicks, on your screens and theirs, and say that the sponsor reported them. Only a total for each day is kept, nothing about who bought, and no sale is matched to a reader. [How it works](docs/connections.md#hear-from-a-sponsor-what-was-sold).
- **See what your own ads led to.** List results such as sign-ups in the site's settings, and call `flight.reached( 'signup' )` on the page your house ad opens. The ad then shows sign-ups beside its clicks. It counts only on the page the link opened, and nothing about the reader is sent. [How to say so](docs/implementation.md#say-what-your-own-ads-led-to).
- Connected tools can read both, in the new file `outcomes`. An ad costs what it did.
- The CSV file `links` has its column `reached` again, which was missing since 0.84.0.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating.
- **Going back:** An older version doesn't show these numbers and doesn't take new ones. Those already counted stay.

## 0.86.0

- **A flight can be for pages with a word on them.** Put `word:sourdough` on your site's list, and choose it on a flight. The reader's browser looks for the word in the page's title and text. The server hears only which words of your list were found. [How words are found](docs/implementation.md#ads-for-some-pages-only).
- **Your pages' own tags are topics now.** Most websites already say what an article is about, for search engines. List `topic:cooking`, and every page with the tag "Cooking" has it, with nothing to add to the page. The site's screen reads the tags of a page you name and offers them. A topic the page sets itself still wins.
- **A flight can be for more kinds of readers:** the language of the page, how the reader came (a search engine, a social network, another website, another of your pages), a region or city, hours on the reader's own clock, and readers whose browser asks for less data, or never them. [Who a flight can be for](docs/implementation.md#who-a-flight-can-be-for). Each is in **Test a request**, and nothing about a reader is kept. A city is often wrong, so prefer regions.
- **Reports say what your pages are read for.** Under **What the pages were about** is the part of each placement's traffic that each page, topic and word of your list had. A package for one of them can say what its share of the last 30 days came to. It is an estimate, from the day after you list it, and costs about a tenth of a database row for an ad on a busy website. [How it is counted](docs/selling.md#what-your-pages-are-read-for).
- What is used to choose an ad is in [one table of the privacy guide](docs/privacy.md), with words for your own policy.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating.
- **Going back:** An older version doesn't know these limits, so a flight that has one shows to everyone.

## 0.85.0

- **You hear about an ad whose picture or files are gone.** Once a day the server looks whether the pictures, films and files of the ads that run are still there. A missing one is named on the flight, on the ad and under **Needs attention**, and every administrator gets one email, and one more when it is put right. Nothing is paused. [What is looked at](docs/bookings.md#what-the-server-looks-at-each-day). An ad costs what it did: the look reads each running ad once a day and asks the storage once for each of its files.
- **You hear about an ad that leads to a dead page.** The same look opens the ad's links. When a page is gone on every try for a day, you get one email and the flight says why. A website that only turns robots away is never called dead. The ad goes on, unless you turn on **Pause an ad while its link is dead** in the site's settings: it is off until you do. Then the ad stops, never its order, and it comes back when the page answers or when you press **The link works**.
- **You hear about it when ads are served and nobody sees them any more.** A new theme can hide or cover a slot. Once a day the part of a placement's ads that was seen is compared with its own last four weeks. When it falls to under half, you get one email with both numbers and the day it began, and one more when it is right again. Nothing is said about a placement with few showings, and nothing is paused. [How it is compared](docs/emails.md#when-ads-are-no-longer-seen).
- **An ad's screen says when readers click it far less than at first.** Many have seen it often after some weeks. With both numbers in front of you, you can suggest another ad to the sponsor while there is time. It is said only where there were enough clicks to tell, and emails nobody. [When it is said](docs/bookings.md#when-readers-stop-clicking-an-ad).
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating.
- **Going back:** An older version pauses no ad for its link, so one that is paused for that shows again.

## 0.84.0

- **Newsletters are gone from this server.** What it had for them was an ad to paste into an issue: the same for every reader, and fixed once the issue was sent. That is no ad serving, so it is removed whole, until the server can answer an email with an ad when it is opened. Nothing replaces it yet.
- Gone with it: the **Newsletters** page, issues and their spots, the block to paste, newsletter spots in packages, requests and orders, their rows on the calendar, and what each kind of ad would be in an email.
- Newsletters, issues and spots you entered are no longer shown or in a backup. Nothing is kept for them.
- **Sponsored posts and podcast episodes stay**, with their tracked links, prices and clicks.
- The `links` file for other tools has `reached` where it had `sent` and `opened`.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating.

## 0.83.0

- **You hear about an email to a sponsor that comes back.** The **Emails** screen shows it as **Came back** with the reason, such as an address that doesn't exist, the administrators are told once, and you can send it again to another address. It takes a queue in Cloudflare that you add once: [how to add it](docs/emails.md#hear-about-an-email-that-comes-back). Without one everything works as before.
- **The free plan carries about 30,000 ads a day, where it was 25,000.** An ad writes a little over 3 database rows instead of 4, because what the server remembers of counted ads is kept for up to 25 of them in one row. Each showing still counts once. [What an ad uses](docs/costs.md#where-the-numbers-come-from).
- **Going back:** An ad that was counted within the last day could be counted once more after you go back to an older version, if its page is still open.

## 0.82.0

- **You hear about it before a Cloudflare limit stops your ads.** The Overview shows how much of your plan this server used, for today or this month, and what used the most. At 80% of a limit every administrator gets an email, and one more at the limit. It is an estimate, and other Workers in your account aren't in it. Say on the Overview which plan you have: until then the free one is meant. [What is in it](docs/costs.md#hear-about-it-before-a-limit). An ad costs what it did.
- **A server with its own domain keeps to it.** Emails, and the scripts and links you copy from the admin, now have the address in EmDash's **Site URL**, also when someone opens the admin at the old `workers.dev` address. There the Overview says that the server has moved. Without a Site URL nothing changes. [Using your own domain](docs/own-domain.md).
- **GitHub can check once a day that your server answers.** Put its address in `updates.json`, and you get an issue in your repository when it doesn't answer, or still runs an older version a day after a merge. It closes by itself. Without an address nothing is asked. [How to turn it on](docs/updating.md#hear-about-it-when-your-server-stops).
- **Reports say how many showings came from hosting companies.** Most programs that pretend to be readers run on rented computers. Under **How this is counted** you now read how many of the served ads went to such networks at least, and so do sponsors, in their file, emails and results page. They stay counted, because VPNs and offices use the same networks. It starts with the update: earlier days say nothing. Which network a reader has is stored nowhere, and an ad costs what it did.

## 0.81.1

- **A newsletter spot says what an email can really carry.** An email holds words, pictures and links, and nothing in it can be pressed or played. A text ad, an image ad, a native ad and a banner go in as they are. For any other kind, the screen of a newsletter spot now says what is left of it before you paste it, such as a poll that nobody can answer. It also says that what you paste is the same for every reader, and can't be changed or stopped once the issue is sent.
- The guide to the kinds of ad says the same, and no longer reads as if every kind had a newsletter version.
- Nothing about what is pasted has changed.

## 0.81.0

- **Sponsors can see their ad on your website before they ask for it.** The form on your page for sponsors has a button, **See it on the website**, that opens your site with their words and picture in the place they chose, also on a phone's width. Only the browser that typed the ad can see it: what they typed goes from one window to the other and never to the server. Nothing is counted, booked or kept. [How it works](docs/selling.md#a-sponsor-sees-their-ad-on-your-website-first).
- **It is on for every site with a page for sponsors, and opens your home page.** If your ads aren't there, choose a page that has them, such as an article: **Page they see it on**, in the site's settings under **Selling**. To turn it off, use the switch beside it.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating.
- **Going back:** The button isn't there in an older version.

## 0.80.0

- **More places for an ad**, under **Where it goes** in a placement's settings. [How they behave](docs/implementation.md#between-items-at-the-edge-of-the-window-and-as-a-reader-leaves), and what search engines think of the last two.
  - **Between the items of a list**, after every few of them, up to five times. You can choose the list by clicking on your page.
  - **At the edge of the window**, along the bottom or in the corner. Readers can close it. It goes above what your page keeps there, never over it, and takes a third of a phone's screen at most.
  - **As a reader leaves**, once, on computers only and for house ads only.
- **A closed ad stays closed** until the reader closes the tab, on your other pages too. Their browser remembers it, and the server is never told. [Privacy](docs/privacy.md#your-readers) has the words.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating.
- **Going back:** An older version shows no ads in these places.

## 0.79.0

- **Video ads.** A short film with a first picture and captions, up to 5 MB, in the browser's own player. A reader starts it. If you turn on **Videos begin by themselves** in a placement, it starts without sound once it is in view, but not for readers who asked for less motion or less data. The placement's screen says what a film weighs there.
- **Audio ads.** A short recording that only a reader starts, with every word that is said. A newsletter shows the words.
- **How often each was played**, and how often to the end, is on the creative's screen and on the sponsor's results page.
- Films and recordings come from the media library. One that an ad uses can't be deleted or replaced there, and a backup has it.
- If a page of yours has a content security policy, [allow the server in `media-src`](docs/implementation.md#html-ads) before you show videos there.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating.
- **Going back:** Video and audio ads don't show in an older version.

## 0.78.0

- **A new kind of ad: cards.** Two to six pictures to go through, each with a few words and its own link. The reader moves them, by touch, with the keyboard or with two small buttons, and they never move by themselves. The results say how often each card was pressed. A newsletter gets the first one.
- **Coupons.** An offer with a code to copy, and the day it ends, after which the ad stops by itself. Copies are counted. What was redeemed is typed by the sponsor or by you, and the results say who typed it.
- **Native ads.** A sponsored item for a list of articles that takes on the look of your page. It can’t lose its label.
- **Polls and quizzes.** One question, two to five answers, and then how others answered. Readers can only choose, and only totals are kept.
- **An ad can say something else from a day on, and count down to one.** Text ads and image ads take up to five changes, each with its day. Write `{countdown}` in the words and readers see "in 12 days", "tomorrow", "today", and after that the words you chose for it. The preview shows any day, and the report says what the ad said on each.
- **[The kinds of ad](docs/ads.md)** is a new page: what each is good for, what it needs, and what you see of it afterwards. Tick a new kind in a placement's settings before you book it there.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating. It can write the new kinds of ad too.
- **Going back:** Ads of the new kinds don't show in an older version, and one that changes on set days shows its first words there, with `{countdown}` as it is written.

## 0.77.0

- **An ad can have another picture for dark pages.** A black logo with nothing behind it is gone on a dark page. An image ad and a banner now take a second picture, **Image for dark pages**, and the script shows it where the page behind the ad is really dark. A page that stays light keeps the first one, whatever the reader's device is set to. When your page changes from light to dark, the ad changes with it. Newsletters keep the first picture. [For developers](docs/implementation.md#dark-pages) has the details.
- **Every kind of ad says what it uses.** [Costs and limits](docs/costs.md#where-the-numbers-come-from) has a table with the requests, rows and bytes of each.
- **The playground shows every kind of ad**, on a light page and on a dark one, with the way it looks in a newsletter.
- **Every kind of ad is checked for people who use a keyboard or a screen reader**, on a light page and on a dark one, before each release.
- **If you use Claude with this server,** switch Flight's **Agent access** off and on again under Plugins. A tool changed, which turns them all off.
- **Going back:** an older version shows an ad's first picture on dark pages too.

## 0.76.1

- **A picture an ad uses stays, whatever EmDash changes.** Flight looks through EmDash's own function before a picture is deleted. If a newer EmDash no longer had that function, any picture could have been deleted without a word. Now none can be until Flight is brought in line, and a message says so. Nothing changes for you today.
- **A picture an ad uses can't be swapped under it.** The media library can put another file in a picture's place. A running ad then changed without a line in its changes and without its sponsor's yes, and readers who had seen the old one kept it. Now the library refuses and names the ads. Upload the new picture and choose it in the ad instead.

## 0.76.0

- **The screens of orders, flights and sponsors read far less.** With 60 flights that ran for a year, a look at one order read 120,000 rows of the database, so 40 looks used up a day of Cloudflare's free plan. Now it reads about 8,000, and a sponsor's results page 6,000 instead of 25,000. Every number stays the same. The server adds up each day that is over, once, and the first time it does so for all of them.
- **A flight with a goal no longer costs more the longer it runs.** Each question for an ad read a row for every day the flight had run.
- **The first ad after a quiet time comes sooner.** A server that just started asked its database four times before it answered. Now it asks twice.
- **The hourly work is spread over the hour.** Everything began in the same minute, which Cloudflare's free plan can stop when it takes long. Each job now has a minute of its own.
- **The small print of an ad loads without a request.** The words behind an ad's label, and the script that chooses a spot, are now files that Cloudflare sends for free.

## 0.75.0

- **A flood of requests can write only so much.** Cloudflare's spending limit covers requests, not databases, and each question for an ad wrote a row without end. Now a placement's questions are counted up to five times the site's daily limit, so 100,000 a day unless you changed it. After that ads still show, and Reports says which numbers are too low. A page that asks for 20 ads at once also counts as 20 against the limit for each sender. If you have the $5 plan, read [the new advice on the spending limit](docs/costs.md#set-a-spending-limit).
- **An order or a site can be deleted, and an import undone.** Cloudflare's database refused all three, because it joins fewer queries at once than the one the tests used. The tests now also run on Cloudflare's own database.
- **A list can be searched for a long link.** More than 50 characters gave an error.
- **Every ad on a large page is counted.** When dozens of flights were left out on one page because a reader hid their sponsor, nothing was written down for that page.
- **A list of ads says what each ad did itself.** For a flight with several ads, the first one had the numbers of all of them, and the others had none.
- **An update of Cloudflare's can't move the amounts you stored.** How many decimals each currency has came from its runtime, which can change. Now it is written down in the server. No amount changes with this version.
- **The Backup screen says how big your backup is**, and warns you when it is too big to make a server from, before you need it.

## 0.74.0

- **An ad on a page nobody sees isn't counted as served.** A browser can load a page ahead, or open it in a background tab. The script now asks for no ad there until someone looks at the page. Expect somewhat fewer served views from now on, most of all where a page sets `load` to `now`. What was seen and clicked doesn't change.
- **Hiding a sponsor holds from the moment it is pressed.** It was kept only once the reader closed the small print, so whoever left the page first saw that sponsor again.
- **A count sent as the reader leaves the page is finished**, also when their browser is gone before the server answers.
- **Readers are asked only about companies whose code can show on that website.** With more than one site, the script also named the companies of the other sites' ads to your consent tool.
- **An ad that had today's part of its goal still leaves when its hours end**, when a competitor comes onto the page, and when the reader takes their yes back. It stayed for as long as the page was open.
- **Test a request says what really happens** where the site or placement is turned off, or where the site asks for no ad until the reader says yes. It said that an ad would show.

## 0.73.0

- **Security:** Someone who works on only some of your sites could change two things that another site also uses. If nobody is limited to some sites under **People**, this doesn't concern you.
- **You hear of it when something the server does by itself stops**, such as looking for ads that aren't running, asking Stripe for payments, writing emails or deleting what is old. Until now that was only in the Worker's log. After two hours the Overview says what stopped and why, and you get one email, and one more when it works again.
- **One part that fails doesn't stop the others.** What is deleted every hour went one after another, so one failure left the rest undone. The weekly email is also tried again on the same day when it fails.
- **What a check of an ad's link found is deleted after a month**, as the privacy page says. It stayed until somebody looked at an ad with a new link.
- **Screens read less from the database.** Almost every one added up all that was ever left out of the counts. Now only the Overview and the guide do, and only for the last 30 days, so that number is smaller than before.

## 0.72.0

- **Money for a change that isn't made stays apart from the order.** When a sponsor paid to change a running ad and you left it as it was, the refund made the order owe less than its price. Now such a payment counts for nothing until its change is made: a $1,250 order owes $1,250 before, during and after. The order, **Earned by month** and the files for your accounting program say where that money is. Earlier payments are put right too, where one payment and one change fit each other.
- **A payment you record twice counts once.** Two quick presses recorded two, and could set an order that goes live once it is paid to live at half its price. The second is refused now, with what you typed still there.
- **A hold that ended stays ended.** A payment from a bank account, sent before the hold ended and heard of later, brought it back for two weeks, and the ad ran on days that may have been sold again. Now the order stays a draft and you get an email.
- **No refund or dispute from Stripe is passed over.** One could get lost when the server heard of it before its payment, or when a lot happened in Stripe at once. A dispute you lost and then won gives its money back to the order. Two disputes about one payment are told apart, with one email for each turn. If the server couldn't ask Stripe for a month, you get an email with the days to compare.
- **An open page to pay closes when what is owed changes**, such as when you record a payment, use credit or cancel the order. It could be paid for up to two hours before.
- **Two competitors with equal shares both show in apps that change pages in place.** The script still named the ads of pages that were gone, so whichever came first kept the other away. Nothing changes on your website.
- **Payments for other tools have one more column**, `apart`: whether it was paid for a change that isn't made.
- **Going back:** a server can't go back to a version before this one, because an older one would count money for a change that isn't made toward the order.

## 0.71.0

- **By hand:** If your updates install by themselves, merge this one yourself. An older version can't always install it while releases come every day. The ones after it install by themselves again.
- **Updates install by themselves again when releases come often.** Each new release took the turn of the one before it, so with one every day none was ever installed, security fixes included. Now what was proposed is installed first, and only then is something newer proposed.
- **A withdrawn version is offered to nobody.** Copies that don't update by themselves were still offered it. If it was offered already, that is closed with the reason.
- **A version you took back stays away**, also when the Version screen brought it, and so does everything before it that you didn't have. The next release is offered as usual.

## 0.70.0

- **Every other long page is shorter too.** On a phone, Deals was four screens and opens on what waits for you, in less than one. A creative is in tabs: the ad, the talk with its sponsor, where it runs, and its settings.
- **Reports starts with the numbers.** Each day, what sold ads and your own did, and how things are counted are one press away. The dates stand side by side on a phone.
- **Lists show 25 at a time**, not 50.
- **Sponsors see less at once.** The page of a booking has results, the ad and what to do about it, and the small print, writing to you and using an ad again are a press away. On paper, all of the small print is there. The form for a request asks about a post only when the package has one.
- **The guide lists at most ten flights for each placement**, and with several websites each is a line to open.
- **Every passkey works now.** About 1 in 256 was kept wrong when it was made, for sponsors and for people who run the server, and never signed anyone in. The fault is in a package that EmDash uses. One made before stays broken: give that sponsor a new link, or let that person make a new passkey.

## 0.69.0

- **Long screens are in tabs.** An order was one page of up to six phone screens. Now it opens on its flights and what its ad still needs, with **Money**, **For the sponsor**, **Settings** and **Changes** beside it. A website, a placement, a package, a sponsor and a flight work the same way.
- **Forms show what most people fill in.** The other parts are closed, and each says what is set in it. Everything that was there still is, and what you type stays while you look at another tab.
- **Archiving and deleting are under Changes**, last on every record, away from what you use each day.

## 0.68.0

- **One order can be part paid and part traded.** A sponsor pays $100 for the ad and mentions you in return for the post: that is one order now, with one page for them. Open the order, and under **What each line costs** say for each line whether it is paid, traded or given free. What a traded line would have cost is yours to state, and is never a part of the order's price. [How it works](docs/payments.md#pay-for-one-part-and-trade-for-another).
- **Money goes by what is paid.** What the order owes, its invoices, suggested credit, what each month earned, effective rates and shares for other people leave the rest out. Reports has such an order under cash and under trades, each with its own part, and never a sum of the two.
- **The sponsor reads which part is a trade**: on the page of their booking, and on a proposal or an insertion order together with what you get for it. The value you state is only for you. Whoever accepted an insertion order is asked again when a line of it becomes a trade.
- **Orders for other tools have two more columns**, `traded` and `given_free`.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating. It can say how a line is paid too.
- **Going back:** a server can't go back to a version before this one, because an older one would take what a traded line would have cost for money.

## 0.67.1

- **Three packages this server is made with are newer**, because their older versions have known problems. Only one of the three is in a running server, in EmDash's WordPress import, which only an administrator can open. Readers and sponsors never reached it, and your ads, records and pages stay as they are.

## 0.67.0

- **Ads with another company's code can wait until the reader agrees.** An HTML ad that loads a tag, a tracker or a font from another company shows only once your website's own consent tool says that the reader let that company in. Until then the next ad shows, and no page waits. The script reads the two standards of the industry, TCF and GPP, and Global Privacy Control. For any other tool, one line on your page passes the answer on. [Consent](docs/consent.md) says how, with lines to paste for common tools.
- **It is off for the sites you have, and on for a site you add.** While such ads are live on a site where nobody has chosen, the Overview says so. Turn it on under **Consent** on the site's screen. A sponsor whose ad then shows less often reads why in their results.
- **Another company's tag can have what nobody bought**, as one of a placement's steps, after everything you sold. It is off until you choose it in a placement, which says what it changes for your readers and has words for your privacy policy. Reports count it apart, and one press turns such tags off everywhere. [How it works](docs/selling.md#when-nobody-bought-a-place).
- **Tags get the reader's choice.** `${GDPR}`, `${GDPR_CONSENT_755}`, `${GPP_STRING}` and `${GPP_SID}` in an HTML ad are filled in on the reader's page, and never reach your server.
- **No ad before a yes, if you want that.** A switch on the site's screen keeps the script from asking for any ad until the reader agreed. It is off unless you turn it on.
- **Test a request** can play a reader who said no, and a sponsor's audit names consent where that is why an ad showed less.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating. It can read and set these too.
- **Going back:** An older version shows ads with other companies' code without waiting for consent. It shows no tag of another company as a step, and fills in nothing a tag asks about consent.

## 0.66.0

- **You decide what a place shows when nobody bought it.** Each placement has steps, in your order: house ads, an affiliate's ad, a thank-you to sponsors, or nothing. The first that has something shows, and every sponsor keeps the part they bought. Until you change it, a placement does what it did. [How it works](docs/selling.md#when-nobody-bought-a-place).
- **A thank-you to sponsors** is one line with the names of those who have an ad on the website now, if you name them to readers. It costs what an empty slot does.
- **Reports say what became of every request**, for each placement: sold, your own ads, a thank-you, or nothing. Sold ads and your own are side by side, and trades and ads given free are named apart from paid ones.
- **Test a request** shows which step fills a place, and why the others don't.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating. It can read and set these too.
- **Going back:** An older version shows house ads wherever nothing is sold, and no affiliate's ad or thank-you.

## 0.65.0

- **Sell a post and ad space in one package.** A package can have a sponsored post or a podcast episode in it, beside its placements and a newsletter, or alone. Sponsors write what it should be about, and booking makes the post's line and its tracked link in the same draft. [How it works](docs/selling.md#sell-a-post-together-with-ad-space).
- **A discount leaves the post's price alone.** Say on the package what the post costs, and what its newsletter spots cost. Discount codes and price rules then change only the ad space: 10% off a $400 post with $100 of ad space takes off $10. A code can be for everything, if you turn that on. The booking gets a price for each line by itself.
- A package with one price works as it did, and requests already sent keep theirs.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating. It can read and set these too.
- **Going back:** From this version on, the buttons don't go back to an older one. It would book a request for a post without the post, and take a discount off its price.

## 0.64.0

- **Bring your bookings from a spreadsheet.** Save it as CSV and choose it under **Backup**. You say which column is which, or fill in the example, which needs no choosing. You see every sponsor, order and flight it would become, and each row that doesn't come and why, before anything is imported. Everything comes as a draft that holds its days, nobody is emailed, and it can be undone. [Importing](docs/importing.md).
- A day that can be read two ways, such as 03/04, is asked about once for the whole file. A placement you don't have can be made, or matched to one of yours.

## 0.63.0

- **Ads after a paragraph work on more themes.** Some themes, such as Ghost's own, lay an article out on a grid so that pictures can be wider than the text. An ad for "after paragraph 3" didn't show there, and now it does, in the same column as the text. Text in real columns still gets none.
- **A guide for Ghost, and for websites made with EmDash**: where the script goes, how to sell ads by tag, and where the ad can go. Each was tried on a new installation. [Ghost and EmDash](docs/ghost-and-emdash.md).
- **What is different here**, and when Sponsy, Broadstreet or Revive Adserver is the better choice: [Compared with others](docs/compare.md).
- **Going back:** An older version shows no ad after a paragraph on such a theme.

## 0.62.0

- **From a first ad to a first sale.** Once your first ad has shown, the Overview goes on: make a package, open your page for sponsors with one button, and share its address. Each step says what it makes public first. You can hide the steps at any point and bring them back, and a server that has sold something or has been asked to never sees them. [How it goes](docs/start.md#5-sell-a-first-package).
- **“Advertise here”, with one press.** Once your page for sponsors is open, a placement’s screen has a button that puts an ad there with a link to that page. It fills only what nobody bought, and it stops by itself while the page is off. [How it works](docs/selling.md#advertise-here).
- A house ad of your own that links to your page for sponsors on this server also stops while that page is off, and says so. Before, it sent readers to a page that isn’t there.
- **Going back:** An older version shows an “Advertise here” ad also while the page it leads to is off.

## 0.61.0

- **Sponsors read what each line costs.** Once the prices of an order's lines add up, its sponsor sees them on their booking's page with the total under them, such as $400 for a post and $100 for an ad. A proposal, an insertion order or an invoice you make from then on says so too. An invoice for one part of the price lists all of the lines. What a view cost is never said. [How it works](docs/payments.md#what-each-line-costs).
- **A new price asks for a new yes.** If a sponsor accepted an insertion order and you then write or change what its lines cost, their page asks them to accept a new one. If you wrote such prices in 0.60.0 on an order that was accepted, that happens now. An order with one price asks nobody again.
- Papers that were sent, written or accepted keep their words.
- **Going back:** An older version shows sponsors the total alone, and orders accepted with prices for their lines ask for a new acceptance.

## 0.60.0

- **A price for each line of an order.** When a deal is for more than one thing, such as a sponsored post for $400 and ad space for $100, open **What each line costs** on the order and say so. The prices count once they add up to the order's price, and the screen says what is missing until then. An order with one price works as it did.
- **Credit is for the ad alone.** If that ad got half the views it was sold, the order's screen now suggests $50, half of what the ad costs, and not a part of the post. When an order holds a post, a newsletter or an episode and nobody said what each line costs, no amount is suggested, because nobody can know it.
- **Each line is earned when it happens.** A flight's price is spread over its own days, and a post, an episode or a newsletter is earned on its day. Months that are closed stay as they are: prices you set for an order that has already begun become corrections in the month that is open.
- **Shares go by the line.** Somebody with 20% of a placement gets 20% of what the ad in it costs. Shares of a package stay a part of the whole price. Effective rates count the ad's price alone.
- **Changes keep the prices adding up.** When a sponsor takes more of the views or a break, or you renew an order, its lines follow. An order with a post in it can now be changed by its sponsor too, once its ad has a price.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating. It can read and set these prices.
- **Going back:** From this version on, the buttons don't go back to an older one. It would close a month without looking at these prices, and a closed month never changes.

## 0.59.0

- **An email when traffic jumps.** When pages ask for a placement’s ads far more often than in the last seven days, administrators get one email with both numbers. It can be a popular article, or a program that calls itself a browser, so nothing is paused or left out of the counts by itself. A placement that is new or has little traffic never sets it off. It needs [emails turned on](docs/emails.md#when-traffic-jumps).
- Every change to this software is now tried on a running server before it is released: 1,000 ads have to count exactly, and a pause has to work at once.

## 0.58.0

- **Sponsors and agencies can sign in.** Under **Sales**, **Accounts**, give someone one sign-in for one sponsor or several. It shows every booking, ad and result of those sponsors in one place, and what waits for them. For each sponsor you choose whether they can do everything on the booking’s page or only see results. It is optional: private links go on working for everyone, and there is no page to sign in on until you add an account. [How it works](docs/bookings.md#let-a-sponsor-or-an-agency-sign-in).
- **With a passkey, and nothing else.** You make a link that works once, for three days, and they make a passkey with it. Someone who lost theirs gets a new link from you, which replaces all their earlier ones. You are emailed whenever a link is used. If your server moves to another address, make each account a new link.
- These accounts never open the admin. Only administrators can add or change them.
- **Remove personal details** deletes the account of someone who was only there for that sponsor. A backup holds accounts without what lets anyone in. [What is kept](docs/privacy.md#your-sponsors).
- **Going back:** Nobody can sign in as a sponsor in an older version. Private links work as before.

## 0.57.0

- **Sponsors change a running order themselves.** Turn it on for a package, and the private page of its orders has **Change this booking**: more or less of the views, a break that moves the end, or another picture. They see the price for the days that are left first. More is made once it is paid through Stripe, and less becomes credit. You say on the package how far that goes without you. It is off until you turn it on. [How it works](docs/bookings.md#changes-while-an-ad-runs).
- **Nobody loses what they were sold.** Whether there is room is asked again at the moment a change is made. If there isn't, or it is more than you allow, it waits for you on the order's screen, with the price it would have. Another picture always waits for you.
- You get an email for each change, made or waiting. A site that emails its sponsors tells them when you have answered.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating. It can read and answer these changes, and set what a package allows.
- **Going back:** An older version doesn't show what sponsors asked to change, and a change someone paid for just before is not made. The payment is still counted on its order.

## 0.56.0

- **Several versions of an ad.** A sponsor can send up to three at once. You see them beside the ad as it is, side by side on your own website, as on a phone and on a computer. Use one, or let several take turns. Nothing goes live by itself, and the sponsor sees which ones you used. [How it works](docs/bookings.md#versions-of-an-ad-and-the-talk-about-it).
- **The talk about an ad stays with the ad.** You and the sponsor write to each other under it, and what was asked, approved, used and changed is in the same place on both sides. It takes the place of the one note that came with a change; earlier notes are still there. Each side is emailed that there is something new, never what it says. **Remove personal details** deletes all of it.
- **One good picture fills every size.** Under a request, a sponsor chooses one picture, presses on what must stay in view and sees it cut into every banner size the package needs. The cutting is done in their browser, so a large photo from a phone works too. Without JavaScript, they send a finished file for each size. Booking it puts each size in the placements that take it. [How it works](docs/selling.md#one-picture-in-every-size).
- **Packages with different banner sizes.** A package whose placements take different sizes now takes banners too, one for each. Before, all of its placements had to share a size. If such a package lets sponsors send a picture, its page offers banners after this update.
- **Sponsors use their pictures and words again.** What they sent with a booking is kept on their private page, with logos they add. **Sponsor … again** there opens the form with their name, pictures and earlier words. You see the pictures on the sponsor's screen, and can copy one to your media library. **Remove personal details** deletes them.
- An ad that is as its sponsor sent it no longer asks them to approve it.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating. It can use several versions and read the talk about an ad.
- **Going back:** An older version doesn't show what was written under an ad, and uses only one version of a change. Of a request you haven't booked, it keeps only the first size of the picture.

## 0.55.0

- **Emails go to the right person at the sponsor.** Behind a contact, write in square brackets what they look after: `[billing]`, `[ads]` or `[results]`. Payments and invoices, the ad, and results then go to them. Someone without brackets gets everything. Until you write any, only the first contact is emailed, as before. [How it works](docs/emails.md#send-each-email-to-the-right-person).
- **What an ad still needs.** Until it shows, the order's screen and the sponsor's page have the same list: the words, the picture, their yes and the payment. An order can have a last day for its ad, **Ad needed by**. The sponsor sees the days left and is reminded once, and you hear when the day is over. It cancels nothing and stops no ad.
- **Worth a look.** Before you or the sponsor approve an ad, weak spots are pointed out: words that can be cut off, a picture that will look soft, a description that says nothing, colors too close together in an HTML ad. It is advice, and says what it didn't look at.
- **Broken links are found before an ad runs.** When you look at a new or changed ad, the server opens its link once and says if it is broken or leads to another website. It opens only addresses on the public web and keeps nothing of the page. [What is kept](docs/privacy.md#your-sponsors).
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating. It can set the last day for an ad.
- **Going back:** An older version emails only the first contact of a sponsor, and shows no last day for an ad.

## 0.54.0

- **Invoices.** Under **Invoices** on an order, write one for its price or its next part. It gets the next number, never changes, and has a page the sponsor can open and print. A credit note corrects it. Write your business and how to pay you on your site's form first, and a sponsor's address on theirs. You type the tax in the price yourself: nothing here works it out.
- **Shares for other people.** Give a writer or whoever sold a package a percent of what a placement or package earns. **Reports**, **Shares** says what each is due of every month, and what stays with you. A closed month never changes. You pay them yourself, and only administrators see it.
- **Files for QuickBooks Online and Xero.** Name your accounts once, under **Reports**, **Earned by month**, and each month that is over has a journal to import, and its invoices if you like. They follow the columns each program asks for. Import one small month first.
- All three are in the new guide [Invoices, shares and your books](docs/accounting.md).
- A site that emails its sponsors also sends them each invoice you write. As with every email there, you can read it first.
- Connected tools can read one more file, `invoices`, and orders have one more column, `invoiced`.
- **Fixed:** A correction under **Earned by month** could say "#1 Order #1" for its order.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating. It can write invoices and credit notes.
- **Going back:** An older version shows no invoices, shares or accounting files, and doesn't take addresses out of invoices when you remove a sponsor's personal details. A month that closes while you run one has no shares.

## 0.53.0

- **Credit for a sponsor.** When a booking got fewer views than it was sold, you can owe its sponsor a part of the price, to use on another booking. The order's screen suggests the amount, from the days it fell short. Every part that is given, used, put back or ended has a line that says why, and the sponsor sees their balance on their private page. Credit is never money, so no report counts it as cash.
- **Orders paid in parts.** Under **Payments** on an order, **Take it in parts** makes a deposit and payments a month apart, and you can change each day and amount. The sponsor's page lists the parts and lets them pay the next one through Stripe. An order that goes live once it is paid still waits for the whole price, unless you turn on **The first part is enough to go live**. Your Stripe key stays as it is.
- **What you earned in each month.** **Reports** has a new tab, **Earned by month**: each price spread over its order's days, with the money that came in beside it. A month closes when it is over and never changes after that. A later change to one of its orders is a correction in the open month that says what was changed. Your earlier months are closed on the day you update, as your orders are then.
- **Follow up on late payments.** A site can choose on which days after a payment was due its sponsor is emailed, and after how many days you are told. Both are off until you choose them, and a late payment never stops an ad.
- An email about a payment is looked at once more right before it goes, so nobody is asked for money that arrived in the meantime, or that is on its way through Stripe.
- **Fixed:** A sponsor whose order ended more than two weeks ago wasn't emailed about a payment that was late.
- Connected tools can read two more files, `credits` and `earned`, and orders have three more columns: `credited`, `next_due` and `next_owed`.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating. It can give and use credit, and set parts and reminders.
- **Going back:** From this version on, the buttons don't go back to an older one. It would ask sponsors for the whole price of an order that credit covers or that is paid in parts.

## 0.52.0

- **Forms are easier to read.** A field has a short name over it, and what explains it is in small print under it, so two fields side by side stay in line. Nothing was renamed: **Last day (leave empty for no end)** is now **Last day**, with "Leave empty for no end." under it.
- **Long forms come in parts.** An order has **Days and pages**, **Price**, **Payment** and **For the sponsor**. A package and a site have parts of their own. A few fields moved to the part they belong to, such as **Goes live once it is paid** under **Payment**.
- **Links have a button that copies them**: the private links of an order, a request and a proposal, the pages for sponsors, and every other single line you copy.
- **Deals** has tabs: what is open, your proposals, and what ended lately. **Add a prospect** is at the top.
- The **Columns** button is only on lists and on tables with columns to choose from, no longer over a table of two rows.
- An order without a mention in a newsletter says so, instead of a title with nothing under it.
- **Fixed:** On the calendar, the dates from today on dropped to a second line.
- **Fixed:** A package without a newsletter showed "0" for it, instead of **None**.

## 0.51.0

- **What free and traded ads are worth.** An order of the kind **Comp or barter** can say what it would have cost, what you got for it, and what that is worth to you.
- **Three lines that are never added together.** **Reports**, **Money** shows cash, trades and what you gave free beside each other, each currency apart, and lists what you got for each trade. Choose a year for a yearly report.
- **Nothing is made up.** Orders without a price or a value have a line that says so, instead of a 0. That is every free order you made before, until you fill it in. If you had put an amount on one, it counts as its stated value.
- An insertion order for a trade says what you get in return, instead of "Free".
- Connected tools get two more columns for orders, `trade` and `trade_value`.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating, because it can fill these in too.
- **Going back:** An older version doesn't show what you got for a trade, and its insertion orders say "Free". What you wrote is there when you update again.

## 0.50.0

- **Take offers for a package.** For a place that several sponsors want, set **Take offers until** on its package. Sponsors send their days, their share and their price on the usual form, and you choose after that day. A price in the package is the least they can offer.
- **Compare them in one list.** Each offer's screen shows the others for the same package, with price, share and days. Choosing one makes the usual draft, and turns down the others you tick in the same step.
- **They are sealed.** No sponsor learns that there are other offers, how many, from whom or how high.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating, because it can set this up and answer offers too.
- **Going back:** An older version sells a package that takes offers at its lowest price, to whoever asks first. Turn such packages off before you go back.

## 0.49.0

- **Prospects: who you want to pitch.** Under **Sales**, **Prospects**, note a business, who to write to, what you want to offer and when it could start. Search for `March` to see who you were going to ask about that slot.
- **Follow-ups come to you.** The day you set shows on the Overview and on **Deals**, and your Monday email lists everyone to follow up with that week.
- **One press makes them a sponsor**, with their contacts and your notes, and opens the form for their first order, filled in from what you noted. Or write them a proposal from the same screen.
- The server never writes to a prospect, and deletes each one a year after your last touch or planned follow-up. **Remove personal details** on a sponsor removes a prospect of the same name or address too.
- **Fixed:** A message such as "Saved." goes away by itself after a few seconds. On a phone it stayed on top of the buttons of the next question.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating, because it can keep this list too.
- **Going back:** An older version doesn't show prospects, doesn't remind you of them and doesn't delete them after a year. They are there when you update again.

## 0.48.0

- **Insertion orders.** Give a sponsor's finance department the document it asks for: both businesses, the places, the share, the days, the price, when to pay and your terms. On an order with a price, open **Ask the sponsor to accept one** under **Insertion order**, and send them the order link.
- **The sponsor accepts it by typing their name** on their private page. You get an email, and the exact words are kept with the name, the time and a fingerprint of the words, for you and for them to print.
- **A changed order asks again.** If you change its days, places, share or price, the page asks for a new acceptance, and the old document stays as it was. Nothing pauses meanwhile.
- It is a record of what was said, not a certified signature, and the document says so. Your own terms are where to say how to pay and cancel: **Terms a sponsor accepts** on the site.
- An order with an accepted document can be archived, but not deleted. **Remove personal details** takes out the name and how their business was named, and keeps the rest.
- **Going back:** An older version doesn't show insertion orders or ask for them. The accepted ones are still there when you update again. Remove a sponsor's personal details in this version, because an older one leaves the names in them.

## 0.47.0

- **Proposals for a sponsor.** Send a prospect one page with the places, the share, the days, the price and your terms, instead of writing it by hand. Make it on a package's screen, or on the screen of an order that is a draft, under **Proposals**.
- **It has a private link**, which you can replace or turn off, and it prints well. Whoever has the link can read the price.
- **It stays as you sent it.** It says until when it holds, and changing the package, the order or your terms later changes nothing in it. After that day it says that it is over.
- For a package you can name a price of your own. You can also say what its placements did in the last 30 days. It names no other sponsor, and books and holds nothing by itself.
- **Sales**, **Deals** lists the proposals you made. One is deleted a year after it ended, or at once with **Delete it**.
- **Going back:** An older version has no proposals: the links you sent say that there is nothing there, until you update again.

## 0.46.0

- **A waiting list for days that are taken.** Where some days of a package can't be chosen, the page for sponsors has a short form: what they want, the first day and an email address. Nothing is booked, and they write no ad yet.
- **You hear of it when the days come free**, because a booking ended early, was cancelled or its hold ran out. You get one email, and the **Overview** and **Requests** name who asked first, with their address and the page to send them. Press **I offered it** once you wrote to them. If the days are still free three days later, the next one gets a turn.
- Nothing is sent to anyone on the list by itself, and nobody holds the days for them.
- An address deletes itself 90 days after you offered the days, or after the first day they wanted. You can remove one at any time, and **Remove personal details** on a sponsor takes theirs off too. [Privacy](docs/privacy.md) says what to tell people.
- **Going back:** An older version has no waiting list, and doesn't tell you when days come free or delete the addresses on it. Empty the list before you go back.

## 0.45.0

- **The last free part of a day can cost more.** In a package, write what days with little left cost, such as `last 50% +10%, last 25% +20%`. It is off until you do.
- **Sponsors see the price for exactly their days** before they send: a week that is nearly full costs more than one nobody has booked. The step that applied is kept with the request, such as "25% or less still free, 20% more for 3 of 7 days".
- How much is free comes from your bookings, on the package's own pages. Drafts and days kept for a renewal count as taken. For a package with only newsletter issues, it is the free spots of each issue. The page never says who has the rest.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating, because packages have a new field.
- **Going back:** An older version ignores this rule, and quotes every day at the same price.

## 0.44.0

- **Discount codes.** Under **Sales**, **Discount codes**, make a word such as `SPRING10` that takes a percentage or an amount off, for some packages or all of a site's. It can end on a day and work a set number of times. Give it to a partner instead of making a package for them.
- **On the page for sponsors** a field for a code appears once a site has one that is on. A sponsor sees the new price before sending, and the code is kept with the request and in the summary they can print.
- **It counts once a request is sent**, also when two sponsors send at the same moment, so it never works more often than you said. Decline a request, or delete one you didn't answer, and its use is free again.
- A code that is wrong, over or used up says only that it doesn't work, and a sender can try ten a minute.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating, because it can read and make codes too.
- **Going back:** An older version has no discount codes: nobody can use one there, and requests sent with one keep their price.

## 0.43.0

- **A first price for a package, with the sum.** A package's screen starts from the last 30 days: how often a page asked for an ad there, the package's share of that, its days, and how many of the ads were seen. Say what 1,000 seen ads are worth to you, and it suggests a price. If the package has a price already, it says what that comes to for 1,000 seen. It changes no price, and only you see it.
- **Prices that depend on the days.** A package can cost more or less in some months, such as `December +25%`, less for a sponsor who asks some days ahead, and less for taking several placements together. All of it is off until you set it.
- **Sponsors see the price for their days, and why.** Once they choose a first day, the form shows the price with each step. The server works it out again when the request comes in, and nobody can ask at a price they haven't seen. The steps are kept with the request and in the summary a sponsor can print.
- Requests and orders there already keep their price, whatever you change in a package.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating, because packages have new fields.
- **Going back:** An older version quotes every sponsor the package's plain price, without its months and discounts.

## 0.42.0

- **A sponsor can renew before their place is offered.** Give a package or an order a number of days to renew first, up to 14. The days after their ad are then kept for them, and nobody else can ask for those days until their time to answer is over. It is off until you set it.
- **How it goes.** Two weeks before their last day, or halfway for a short order, their time starts: you get an email with the day it ends, and so do they where emails to sponsors are on. If they don't renew, you get one more email and the days are free for everyone.
- The page for sponsors shows such days as on hold, and never says for whom or why. On the calendar they are a dashed bar that says **Kept**. What shows on your website never changes because of it.
- What a package promises here is in the summary a sponsor can print, and a later change to the package doesn't take it back.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating, because packages and orders have a new field.
- **Going back:** An older version offers the days after an order to everyone, whatever you set.

## 0.41.0

- **How long ads stay in view.** Under **Inventory**, **Sites**, turn on **Count how long ads stay in view**. Reports, the file for a sponsor and the page with a sponsor's results then say how many seconds an ad stayed in view on average, once it was seen. A showing counts up to 10 seconds, so one tab left open doesn't outweigh a day.
- **It is a total, as everything else.** The script says a whole number of seconds with the message that says an ad was seen. Nothing is added about the reader, and an ad costs what it did: no request and no row more.
- **What changes when you turn it on.** An ad that was seen is reported when it leaves view, after 10 seconds in view, on a click or when the page goes, instead of after one second. A browser that is closed at that very moment can lose it, so a site that counts time can count slightly fewer seen ads. That is why it is off until you turn it on: compare a week before and after, and turn it off again if you lose more than you like.
- The files other tools read have two more columns in `results`: `seconds` and `timed`.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating, because sites have a new field.
- **Going back:** An older version shows no time in view, and counts none.

## 0.40.0

- **A reader can stop seeing a sponsor.** On a site where **Readers can ask why they see an ad** is on, what opens behind an ad's label now has **Hide** with the sponsor's name. The reader gets another sponsor's ad in that place, or none, on every page of that website.
- **Their browser remembers it, and nobody else does.** The choice is kept in the reader's browser for your website, and the words they press say so. The server is told which sponsors to leave out with each question, never who asked. **Undo** takes it back at once, and any other ad's label offers to show them again.
- This is the one thing the script keeps on a reader's device, and only for a reader who pressed that button. It still sets no cookie. If your privacy policy says that nothing is stored on a reader's device, change it: `docs/privacy.md` has new words.
- **A sponsor's results say so.** Where a booking got less than it was sold on days when readers had hidden its sponsor, Reports names that as a reason, and the sponsor's own page says "Some readers chose not to see your ads" where you show them their share.
- **Test a request** has a new reason, for a flight whose sponsor the reader hid.
- A page can ask the script what is hidden and show everything again: `flight.hidden()` and `flight.unhide()`.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating, because two tools say more.
- **Going back:** Sponsors that readers hid show to them again in an older version.

## 0.39.0

- **Readers can ask why they see an ad.** Turn on **Readers can ask why they see an ad** on a site's screen, and the label of each ad gets a small "i" and can be pressed. It opens a small box over the ad that says who the message is from, and that it was chosen for the page and nothing about the reader is kept.
- **And report it.** **Report** offers four reasons: it is misleading, it is offensive, it doesn't work, it doesn't belong here. You get an email for the first report of a flight on a day, and the Overview and the flight's screen say how often each reason came in the last 30 days. A report changes nothing by itself, and there is no box to type in.
- Nothing is kept about who reported: only how often each ad was reported for each reason on a day. Each showing can be reported once.
- It is off for every site until you turn it on. Until a reader presses a label, a page loads nothing more, and an ad costs what it did.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating, because sites have a new field.

## 0.38.0

- **A website can tell its readers who sponsors it.** Under **Inventory**, **Sites**, turn on **Page that names its sponsors**. The page says who the sponsors are now and who they were, which label their messages carry, and what is counted when a reader sees one. Its address is on the site's screen: link to it from your privacy policy or footer.
- **You choose who is named.** A sponsor is on the page only once you turn on **Name them to readers** on their own screen, so ask them first. The page has their name and a link to their website, and nothing about what they bought. **Remove personal details** takes them off it.
- The page is off for every site until you turn it on, and nobody is named until you choose them.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating, because sites and sponsors have a new field.

## 0.37.0

- **Move a booking by dragging its bar** on the calendar under **Inventory**, **Availability**. It moves by whole days and keeps its length. Or press the bar, which also works on a phone and with a keyboard, and choose its first and last day.
- **A hold moves where you drop it.** A booking whose order is authorized, paused or over was promised to its sponsor, so the calendar first says what they will see change, and moves it once you press the button.
- **The order's days go along** where its flight leaves them, because a flight only shows on its order's days. An order with several flights isn't changed this way: the calendar says to change its days on the order first.
- A move is never saved over a change someone else made after you opened the calendar, and each move is in the change log with your name. People with the job **Sales** can move bookings on their sites.
- If the new days are in another booking's way, the message that it moved says so, in the words of the flight's own screen.

## 0.36.0

- **See whether a placement is better than your usual one.** A placement's screen shows its last 30 days beside the website's median placement: how often it was asked for an ad, how many it served, and the part that was seen and clicked. It takes three placements that have each been in use for 30 days.
- **A price has some context.** Where a package's last 30 days are shown, one line says what its share of them would have been, such as 25% of the 10,000 times a page asked for an ad. It is about days that have been, always with those days, and never a promise.
- **Sponsors see that line too** on your page for sponsors and in the media kit, for packages where **Show sponsors the last 30 days** is on. If you don't want it there, turn that off. A package without a share of its own, for some pages only or with a placement that is newer than 30 days has no such line, because it can't be known.
- What a request's package said about its past is kept with the request, in the summary the sponsor can print.

## 0.35.0

- **A calendar shows what you can still sell.** The Availability screen now opens on a month or a quarter, from today on. Each placement says what is free and when: in words, and as blocks over its days that are greener the more there is to sell. Its bookings are under that, each sponsor in a color of their own. Newsletter issues, posts and episodes are on the same calendar.
- **Press a day** to see who has it, who holds it and who it ends for. Press it at the top to see that for all placements at once.
- Under the calendar is what ends before the month or quarter is over, and what is on hold. Choose March, and you see what is free in March and what ends before then.
- What the screen said before is in the calendar now, so the tables with this month and the next are gone.
- The screen stays fast with thousands of bookings still to come.

## 0.34.0

- **Records are imported from Revive Adserver only.** The other import, from a WordPress plugin that is no longer in use, is gone. What you imported from it stays as it is, and can still be undone. Putting ads on a WordPress website works as before.

## 0.33.0

- **See whether each sponsor got what they bought.** An order's and a flight's screen now compare the share of the views that was sold with the share that was served, day by day, and say why they differ: a pause, a goal that was reached, more than 100% sold, a competitor on the page, a website nobody visited. The new tab **Sold and served** on the Reports screen has every booking at once.
- It reads what your server counted already, so it works for bookings from before this version too, and adds nothing to what an ad costs. It only looks back and never predicts views.
- **You can show it to the sponsor.** Turn it on for an order, and their results page has the same numbers. It is off everywhere until you do, and never names another sponsor. [How to read it](docs/bookings.md#did-they-get-what-they-bought).
- For a booking that is only for some pages, devices, countries or hours, it is an estimate, or says that it can't be told: requests are counted by placement, not by page.
- **Going back:** In an older version, orders and results pages no longer show the share that was sold and served.
- If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating, because orders have a new field and the report tells more.

## 0.32.0

- **You choose the version your server runs.** A new screen, **Version** under **Server**, shows what it runs, what is newer and what that changes, with buttons to update, to go back and to stay where you are. Nobody has to touch Cloudflare or revert anything in GitHub any more.
- **A button opens an issue in your GitHub repository, already filled in. Create it to confirm.** The change is merged with your own changes and tested, and only installs if the tests pass. The issue says how it went. This server still holds no key to your code.
- **Going back changes the software, never your records.** Orders and counts stay as they are. The server then stays on that version, also if updates install by themselves, until you choose another.
- The screen says before you go back when an older version has a security problem, or lacks something you may use.
- You can go back to 0.32.0 and later this way. An older version has no such screen, so for one of those [the way by hand](docs/updating.md#by-hand) is as it was.
- Installing by itself is chosen on the same screen. What was under **Updates** on the Backup screen is there now.
- `pnpm run update 0.33.0` makes a branch with one version, on your own computer.
- To get the buttons on a server made before this version, copy one file into your repository. GitHub doesn't let an update add it. The Version screen has the two links for it.

## 0.31.2

- **The documentation is easier to find your way in.** The README is short now, and each job has a page of its own: the admin and who can do what, selling to sponsors, emails, Claude, and costs and limits. The guide at your server's own address has them too.
- Where the admin says that emails are off, a button opens the steps to turn them on.
- The page about importing said that this server can't show HTML ads. It can since 0.27.0: an import leaves them out, and you add them by hand.

## 0.31.1

- The steps to a Stripe key, under **Connections** and in the guide, use the names of the buttons in Stripe, and the button there opens your list of keys.
- Nothing to do after updating. Claude's tools are as they were in 0.31.0.

## 0.31.0

- **Sponsors can pay through your own Stripe account.** Connect it under **Server**, **Connections**. A sponsor then finds a **Pay** button on their private page and pays on Stripe's page, by card or whatever else you turned on in Stripe. The money goes straight to you. This software takes no part of it and never sees a card.
- **An order says by itself that it is paid**, and you get an email. If a sponsor closes the page too early, the server finds the payment within about ten minutes. A bank payment that takes days shows as on its way, and its days are held until it arrives.
- **Goes live once it is paid** is a new choice on a package and an order. A draft with it is authorized by itself when all of it is paid, also when you record the payment by hand. It is off everywhere until you turn it on. If the hold on its days ended before the payment came, the order waits for you.
- **Refunds and disputes show on the order.** You make refunds in Stripe. A dispute emails you, and your ad goes on until you pause it.
- You connect with a restricted key, which can't send your money anywhere. The screen says which permissions it needs and tries them before it keeps the key. Try it all first with a key from a Stripe sandbox. [docs/payments.md](docs/payments.md) has the steps.
- An order's own **Payment link** goes on working, and is shown in place of the button.
- The payments file for other tools has two new columns at its end, `service` and `service_id`.
- Nothing changes until you connect Stripe. If Claude or another app uses this server, turn **Agent access** off and on again under **Plugins** after updating, because packages and orders have a new field.

## 0.30.0

- **Your server's own address explains it now.** It used to show only its name and a way to sign in.
- **Visitors see a media kit**, made from your records: what you offer and at what price, when it is free, what your placements did in the last 30 days, and what an ad needs. They can write an ad there, see it in place on a computer and a phone, and go on to your request form with it filled in.
- The media kit shows a website only if **Page for sponsors** is on for it, and nothing that page doesn't show. The numbers show only for packages that say what their placements did. **If that page is on already, your media kit is open after this update.** If it is off everywhere, visitors see what they saw before. **Media kit** in the guide shows it to you first.
- **When you are signed in, the same address is a guide to your own server.** It says what runs and what waits for you, has the code for each of your websites to copy, shows who gets each placement now and why, and explains your numbers. The documentation is in it too, with your address and keys in its examples.
- **Each sponsor has a section in the guide**: what they booked, where it shows and what it did, their ads, what is owed, who to write to, and the private links to send them.
- People with a job see what their job and websites let them see. Someone who only reads gets no private links.
- **Sponsors still need no account.** The media kit tells them to use their private link.
- The Overview and EmDash's **View site** open the guide.

## 0.29.0

- **The admin stays readable with a lot in it.** It was tried with 42 sponsors, 95 orders and 173 flights. The Overview was 20 screens long then. Now each of its lists shows the first six, with a button for all of them.
- **Every list is a real table now**, the way other ad servers have them. Click a column's head to sort by it. Search as you type, and choose a website. **Columns** shows the ones you want, and your browser remembers them.
- **Flights and Orders have views**, with how many are in each: flights that need attention, are live, coming up, drafts, paused or ended, and orders that are running, coming up, drafts, paused, owed to you or ended. Requests have them too. Going back to a list finds it as you left it.
- **About six columns show at first, each with one fact.** A flight says its name, status, placement, dates, progress and problem. An order says its name, status, price, payment, dates and what was served. Everything else is under **Columns**.
- **On a phone it is the same table**: the name stays in sight while you slide the rest sideways.
- The Overview counts a flight that runs with something wrong, such as one of its ads, as one that needs attention.
- States have colors: green runs, red needs you, blue waits for its time, gray is off or over. Numbers line up at the right, dates read "Jan 5, 2027", and money has its sign, such as $1,350.50.
- The first column of a list is the record's name, and it opens the record. It used to say "Open", with the name a second time beside it. A column that is empty in every row is left out.
- **A chart of what was served and seen each day** is on the Overview, in Reports and on a flight's screen.
- Reports and Availability have tabs, so what you came for isn't below a long list.
- Forms use the room there is: two fields side by side on a wide screen. **Save** is the button that stands out. Buttons that stop or delete something are red words now, and deleting still asks first.
- A site or placement whose name has no letters from A to Z, such as 日本の旅ガイド, can be saved without typing a key. It gets one like `site-2`.

## 0.28.0

- **The admin's menu is in order.** Its 19 pages are in four folders now: **Sales** (requests, deals, sponsors, packages, emails), **Delivery** (orders, flights, creatives, testing a request), **Inventory** (sites, placements, newsletters, availability) and **Server** (people, connections, Claude, backup). Overview and Reports are on their own. The folder you work in is open.
- The ad server comes first in the menu, no longer below EmDash's own pages under "Plugins". EmDash's dashboard isn't listed any more: the Overview takes its place, also when you click the name above the menu.
- **Users** isn't in the menu either. **Server**, **People** has a button that opens it.
- Every page keeps its address, so your bookmarks work. If you had changed the order of the menu yourself, yours stays inside the new folders. The pencil below the menu changes it.

## 0.27.0

- **HTML ads: ads with their own HTML, CSS and scripts**, as other ad servers take them. Add a creative, choose **HTML ad**, and paste its code or upload the .zip an agency, Google Web Designer or Adobe Animate made. Then tick **HTML ad** in the placements that may show one. [docs/implementation.md](docs/implementation.md#html-ads) says what an ad can do.
- The usual ways to write the link work: `clickTag`, Ad Manager's and Revive's macros, several links in one ad, or none, and then the whole ad is the link. The size comes from the ad if it says one. An ad without a size fits the slot's width.
- An HTML ad runs apart from your website, in a frame of its own. It can't read or change the page, or move it without a click.
- **Third-party tags and trackers work** as they do on other ad servers. Their companies learn the IP addresses of readers who get such an ad. The creative's screen names them, and [docs/privacy.md](docs/privacy.md#your-readers) says what to tell readers. Your other ads still load nothing from anyone else.
- It counts as served once it has loaded, and clicks count as for any ad. You can give it a picture for where it can't load, and for newsletters. Preview links, sponsors' pages and approvals show it, and backups hold it.
- Sponsors can't send HTML ads with a request. Only people who can change creatives add them.
- **After this update, switch Agent access off and on again** under Plugins, if Claude works with your server: its tools can save HTML ads now.
- If your website has a content security policy, add the server's address to `frame-src`.
- An HTML ad costs one more request than a text ad, and one for each of its files. Other ads cost what they did.

## 0.26.2

- **Pictures sponsors send lose what their camera wrote in them**, such as where and when a photo was taken. The picture itself stays as it was. That holds for one that waits now too, when you book its request. One that is in your media library already keeps it.
- The Overview says when emails to you are off or don't arrive, because then nobody is told that an ad stopped.
- Preview links work after you replace the key behind your counts. The ones you sent before stop after about a day, and the Backup screen says so.
- A payment or a renewal that can't be saved stays on its order's screen, with what you typed.
- A website that has a sponsored post or a podcast episode can't be deleted any more. Before, the post was left without a website.
- An order's currency can't change once a payment was recorded. Before, 250.50 dollars could turn into 25,050 yen.
- Removing one sponsor's personal details leaves a request alone that was booked for another sponsor from the same email address, such as an agency's.
- A report's total counts every row, also when there are more than it can show.
- A page that is left open for more than a day gets a new ad. What readers did with the old one wasn't counted any more.
- A request to the server that is too long is no longer read to its end, and the hourly look at the emails to sponsors reads only what it needs.
- An ad costs what it did.

## 0.26.1

- Claude can add a flight without giving its weight. It was refused before, although the weight is optional. It is 1, as on the Flights screen.
- An ad costs what it did.

## 0.26.0

- **Bring your records from another ad server.** Under **Backup**, choose a copy of Revive Adserver's database. You see every sponsor, ad, order and flight it would become, and what can't come and why, before anything is imported. [docs/importing.md](docs/importing.md) shows how to get the file.
- Nothing goes live by an import. Orders that were running come as drafts, and a flight that had a limit this server doesn't have comes turned off. No sponsor is emailed about an ad that came that way.
- **Undo this import** takes all of it back, until an ad of it was counted or something else uses one of its records.
- What the old server counted stays there, so keep its last reports.
- An ad costs what it did.

## 0.25.0

- **Connect a spreadsheet, a CRM or your bookkeeping.** The new **Connections** screen, for administrators, has two ways. A tool can get a message when a request arrives or an order changes, or read your results, orders, payments and requests at an address of its own. Neither can change anything. [docs/connections.md](docs/connections.md) shows how, with Google Sheets and Zapier.
- Messages are signed, so a tool can check that they are yours. One that can't be reached is told later, in order, for about two days. Then you get an email.
- Contact details stay out of both until you turn them on for a connection. [docs/privacy.md](docs/privacy.md) says what to add to your privacy policy then.
- Connections aren't in a backup, because their keys are secrets. A new server needs them set up again.
- An ad costs what it did. Without a connection, the server reads one table more each minute, which is empty.

## 0.24.0

- **Let someone sell without giving them the server.** The new **People** screen gives each person who signs in one of three jobs: read only, sell and book, or sell, book and manage placements. Each is for every site or for the ones you choose. Sites, the script, backups, Claude's access and People stay with administrators.
- Someone who works on some sites sees nothing of the others: no sponsor, order, price or number. What is used on two sites they see only their part of, and an administrator changes it.
- To add someone, invite them under Users as a Contributor, then choose their job under People. Until then they see nothing.
- The People screen keeps who changed a job, and when. Jobs aren't in a backup, because a new server has new people.
- Claude and other MCP clients still take an administrator. An ad costs what it did.
- Nothing changes for administrators. Anyone you had already invited in another role can now open Flight, and is told to ask you for a job.

## 0.23.0

- **No more limit of 1,000 records.** Lists come in pages of 50, with a search by name or number, and a screen reads only what it shows. Tested with 10,000 of each kind of record.
- **Archive what is over.** An order that is over, and its sponsor or ad once nothing of theirs runs, can leave your lists and forms with **Archive** on its screen. Reports still count it, its results page still works, and **Bring it back** undoes it. On the list of orders, one button archives everything that ended over a year ago and has nothing left to pay. Nothing is archived by itself.
- The Overview shows what was served in the last 30 days instead of since the beginning, and the list of placements shows what is booked. Reports has the numbers for any days.
- In a form, a list to choose from holds the newest 200. For an older sponsor or order, start from its own screen.
- An ad costs what it did, and the admin reads fewer rows on a server with many records.
- After updating: if you use Claude or another MCP client, open Plugins and switch Flight's Agent access off and on again, because there is a new tool to archive, and lists can be searched.

## 0.22.0

- **Aim an ad at countries.** On a flight, under its pages and devices, write the countries it is for. **Test a request** can try one, and booking warnings and free days take them into account. Cloudflare says which country a request comes from. The server uses it to choose the ad and never keeps it. [docs/privacy.md](docs/privacy.md) has new words for your privacy policy.
- **Set the daily limit yourself.** The most an ad counts in one placement in a day, to stop a flood, is on each site’s screen. It is 20,000 until you change it, as before.
- **Replace the key that signs your ads**, under Backup, if someone else may have seen your database. Ads on pages that are open still count, unless you choose to drop the old key at once.
- **A smaller script**: 5 KB for a reader to load instead of 10. A busy site’s readers also wait less for it.
- **Offices and mobile networks no longer share one limit.** Each browser can ask 300 times a minute, and one network 3,000 times. It was 300 for a whole network.
- The README says how busy a website the server kept up with in a test.
- An ad costs what it did.
- After updating: if you use Claude or another MCP client, open Plugins and switch Flight's Agent access off and on again, because there are new fields.

## 0.21.0

- **Get the ad for your newsletter, ready to paste.** Open a sponsor in an issue and copy their ad as HTML that mail programs can show, or as plain words.
- **See how many readers clicked.** The ad’s link goes through your server, which counts the click and opens the sponsor’s page. The links work without any setup. Mail filters open links too, so clicks that look automatic are shown beside the others. Both are estimates, and they show about twenty minutes later.
- Write down how many an issue was sent to and how many opened it, as your own tool says, and its sponsors see it. The time it goes out helps to tell mail filters from readers. Flight doesn’t track who opens your newsletter.
- **Sponsored posts and podcast episodes.** Add one to an order, with a tracked link for it. The last part of the link can be a word that is easy to say, such as `/go/acme`.
- **One results page for all of it.** A sponsor’s results page, the emails with results, Reports and the sponsor’s file show the website, the newsletter, the posts and the episodes, each on its own. An order with only a newsletter now gets results emails too, if you turned them on for it, the last one a week after its last issue.
- To tell readers from filters, the server keeps a scrambled form of the address and browser of someone who clicked, for about two hours at most. [docs/privacy.md](docs/privacy.md) has words for your privacy policy.
- A click is one request and writes about 3 rows. An ad on a website costs what it did.
- After updating: if you use Claude or another MCP client, open Plugins and switch Flight's Agent access off and on again, because the tools changed.

## 0.20.0

- **Sell spots in your newsletter.** Under the new **Newsletters**, add a newsletter, plan its issues in one step and say how many sponsors each takes. An issue shows what is sold, on hold and open, and says when it has more sponsors than spots or two that compete. You keep sending the newsletter with your own tool.
- **Sell the website and the newsletter together.** A package can have placements, a spot in some issues, or both, for one price. A sponsor sees the next issues with a free spot and gets those from their first day on. A draft holds the spots until its hold ends, as it holds its days.
- Renewing an order books as many of the next issues, and says so when too few are planned.
- **Availability** lists the coming issues with what is left in them.
- Nothing changes for an order without a newsletter, and an ad costs what it did.
- After updating: if you use Claude or another MCP client, open Plugins and switch Flight's Agent access off and on again, because there are new fields.

## 0.19.0

- **Keep competitors apart.** On a sponsor’s screen, say what they sell, such as web hosting. Two sponsors with a category in common never show on one page together. The placement where someone was sold the largest share of voice chooses first, and in the others their competitors step aside. A booking says when a competitor has the same days, because then one of the two gets less than it was sold.
- **Sell a whole page to one sponsor.** Turn on **The whole page** on a package or an order, and no other sponsor shows on a page with its ad, in any placement. With a share of voice, it has the whole page that often, and none of it the rest of the time. Sponsors can only pick days when all of the package’s placements are free, and booking makes all of its flights or none.
- Give such an order a flight in every placement those pages have. One that is left out stays empty there, house ads too, and the order’s screen names it.
- **Test a request** can say whose ad the page shows already, to see who steps aside for them.
- Nothing changes until you use them. After that, a request from a page with several ads reads one row more for each sponsor with a category. It writes nothing more.
- After updating: if you use Claude or another MCP client, open Plugins and switch Flight's Agent access off and on again, because there are new fields.

## 0.18.0

- **Sponsors can send pictures.** On your page for sponsors they can ask for an image ad or a banner, not only a text ad. Turn on **Let sponsors send a picture** on a package. It is off on the packages you have and on for a new one, and it works where all of the package’s placements take image ads, or banners of the same size.
- **A picture stays private until you book it.** Only you and its sender can open it, on the request and on their private page. Booking puts it in your media library and makes the ad. One you decline goes with its request, 90 days later, and one you delete goes within two hours.
- It takes PNG, JPEG, GIF and WebP up to 2 MB, one to a request, and checks what the file really is. A picture of the wrong size is refused with the size it should be.
- **A flood of requests keeps real ones out less easily.** With 100 waiting on a site, someone’s first request of the day still gets in, up to 500. Before, everyone had to wait.
- Backups have the pictures of requests that wait.
- After updating: if you use Claude or another MCP client, open Plugins and switch Flight's Agent access off and on again, because there are new fields.

## 0.17.0

- **Run several ads in one flight.** Open a flight and add up to five more ads of the same sponsor. They take turns, evenly or as often as you say, such as three times one for each time of the other. The flight gets the same part of the traffic as with one ad, and a page doesn’t show the same ad twice while another remains.
- **Results for each ad**: on the flight’s screen, in Reports and the sponsor’s file, and on the results page you give a sponsor. An ad you replace during a day keeps what it did that day, which used to go to whichever ran first.
- An ad that can’t show, because something in it is missing or it doesn’t fit, leaves its turns to the others, and the flight says which one it is. Renewing an order copies all of its ads.
- One ad costs what it did. In a flight with several, each showing of an ad that wasn’t the first one that day writes one row more: 5 instead of 4.
- After updating: if you use Claude or another MCP client, open Plugins and switch Flight's Agent access off and on again, because there are new fields.

## 0.16.0

- **Choose days and hours for a flight**, such as weekdays from 9 to 5, in the site’s time zone. It is on the flight’s screen, with its pages and devices. A share of voice is a part of the traffic in those hours only, a goal is spread over those days only, and two sponsors can each have all of a placement at different hours. An ad leaves an open page when its hours end.
- **Ads inside articles.** A placement can go after a paragraph, such as the third, of every article. Click a paragraph when you choose the spot on your page, then “After paragraph 3, in every article like this”. An article that is too short gets no ad, and an ad never goes into a list, table, quote or form, or between words and the picture or list they lead to.
- After updating: if you use Claude or another MCP client, open Plugins and switch Flight's Agent access off and on again, because there are new fields.

## 0.15.0

- **Updates can install by themselves.** It is off until you turn it on, once, with the button under **Backup**. Then a new version is merged for you when it has been out for three days, its checks passed and it doesn't touch what you changed. A big step such as 2.0, or a version with something to do by hand, still waits for you.
- **The server says when it was updated.** For a week the Overview has what changed and how to go back, and you get an email when an update installed by itself. **Backup** has the moment before each of the last updates, to put the databases back to.
- The Overview links to the updates in your own repository.

## 0.14.0

- **Sponsors approve their ad, or ask for a change, on their private page.** A change never goes live by itself: the ad’s screen shows it beside the words of now, and you use it or say why not. Orders say when an ad has no yes yet. That is a note, and stops nothing.
- **Emails to sponsors**, off until you turn them on in the site’s screen: their request was accepted or declined, their ad waits for a yes, a payment is due or late, and their ad is live. Choose whether you read and send each one, or whether they go by themselves half an hour after they are written. A new **Emails** screen has them all. Their answers come to the address you give, and nothing is sent without one. What happened before you turned them on isn’t written about.
- **Results by email.** On an order, choose every week, every month or once at the end. They go at 8 in the morning, in your site’s time zone, and the sponsor can stop the weekly and monthly ones from the email.
- An email that couldn’t be sent is tried again, and then you are told. One that was sent and came back later isn’t noticed until the next one to that address, which Cloudflare then refuses.
- **You hear the same day when a website goes quiet.** If a site, or one placement, has no requests for two hours or more when the same hours always had plenty, you get an email. A site with few readers is still told apart by the day, as before.
- After updating: if you use Claude or another MCP client, open Plugins and switch Flight's Agent access off and on again, because there are new tools and fields.
- Emails to sponsors go out the same way as yours, so set that up first: see [docs/emails.md](docs/emails.md). They come from “EmDash Flight Server” unless you add a build variable `EMAIL_NAME` with a name of your own.

## 0.13.0

- **A sponsor's screen shows everything done together**: who to write to, your notes, what they paid and owe, and every request, order and ad, with a button to their results by day. A sponsor can have several contacts, one on a line, and the first is the main one.
- **A new Deals screen** says where each one stands: asked, held, booked, running, ended, renewed or lost. It is worked out from your requests and orders, so there is nothing to keep up to date. What waits for you comes first.
- **A weekly email** on Monday at 8 in the morning, in the time zone of your first site by name, with requests to answer, ads that should run and don't, deals that wait for you, and money still to come. None is sent when nothing waits. It goes where the other emails go.
- **Your logo and color on the pages sponsors see.** Upload a logo to the media library, then choose it on the site's screen with a color for the buttons. Without them, the pages stay plain.
- **Results print well.** Print a sponsor's results page, or save it as a PDF: a long order is added up by week or month to stay short.
- The change log no longer repeats a sponsor's contacts, only that they changed. **Remove personal details** also clears your notes about them.
- After updating: if you use Claude or another MCP client, open Plugins and switch Flight's Agent access off and on again, because there are new fields.

## 0.12.0

- **A new Availability screen** says how much of each placement is sold, on hold and left, this month and next, and what ends within 30 days.
- **A draft can hold its days until a date.** After that they are free for others again. A draft made from a request holds for 14 days unless you choose otherwise. Drafts you have already hold theirs with no end, as before.
- **Renew an order in one step**, with the same ads, places and price on new days. The same button makes a free one to make up for a problem. Both are drafts.
- **Payments.** An order can have a payment link, which its sponsor sees until it is paid. Record what came in or went back, and Orders and Reports say what is owed and what is overdue. The server still takes no money, and a payment never stops or starts an ad.
- **Emails when something needs you**: an ad that should run and doesn't, a website that stopped asking for ads, and an order that ends within two weeks. Each comes once. They go where emails about requests go.
- **Terms for sponsors.** Write them on the site's screen, and a sponsor accepts them before sending a request. What they agreed to is kept word for word, with a page to print.
- **Say what is kept, and delete it.** Declined requests are deleted 90 days after your answer, also ones from before this version, so copy anything you still need before you update. A sponsor's personal details go with one button. [docs/privacy.md](docs/privacy.md) has words for your privacy policy.
- **Fewer unwanted requests.** One network can send 10 a day, however many addresses it has, and you can decline several at once. An email about a request leaves the name out when it looks like a web address, and a name that only looks like one of your sponsors’ is noticed. Deleting a request also turns off the private page at its order’s link.
- **Backup.** Download every record, count and picture as one file, and make a new server from it: [docs/backup.md](docs/backup.md).
- After updating: if you use Claude or another MCP client, open Plugins and switch Flight's Agent access off and on again, because there are new tools and fields.

## 0.11.0

- **Every order has two private links for its sponsor**, also one you or Claude booked. The results link shows only results, so a sponsor can pass it on. The order link shows where the booking stands. Copy, replace or turn off either on the order's screen. A sponsor who used your request form keeps the link they have.
- **UTM tags on ads' links**, so sponsors find the visits in their own analytics. A new site has them. An order can have a campaign name, and an ad can go without. A link that already has UTM tags keeps its own.
- **Known bots aren't counted**, not as requests, served, seen or clicks. Only a bot that says what it is can be known. Expect slightly lower numbers than before.
- **What was left out is said in plain words**, the same in reports, sponsors' files and their pages: "4 repeated something already counted" instead of "repeat 4".
- **What a placement did in the last 30 days** is on its screen, in the list and beside the form where you price a package. A package can show it to sponsors: it is off until you turn it on.
- After updating: if you use Claude or another MCP client, open Plugins and switch Flight's Agent access off and on again, because there are new tools and fields. To get UTM tags on a site you already have, open it under Sites and fill in "UTM tags", such as `utm_source={site}&utm_medium=sponsorship&utm_campaign={order}&utm_content={placement}`.
- If something other than the script asks for ads from a server of yours, pass on each reader's `User-Agent`. A program's own name can be on the list of bots.

## 0.10.0

- **A new server is set up without Cloudflare's settings.** The Deploy button now asks for the setup code itself.
- **The Overview leads to a first ad.** It has the script to paste, makes a test ad that stops at midnight, and looks at your page to say what is missing: the script, the slot or a domain. Once a page has really shown an ad, it says so. It is gone on a server that has counted anything.
- **Choose an ad's spot by clicking on your website.** A placement's screen makes a link to one of your pages. Click where the ad goes, then approve it in the admin. It needs only the script.
- **A guide with pictures** for people who don't write code: [docs/start.md](docs/start.md).
- After updating: nothing to do. A server that is running deploys as before.

## 0.9.0

- **A picture that an ad uses can't be deleted**, in the media library or by Claude. The refusal names the ads. To delete it, choose another picture in those ads first.
- **Reports keep what an ad said.** Changing an ad no longer changes the words in reports and sponsors' files for the days before. A day on which it changed shows the later words. Changes made before this version weren't kept, so those days show what the ad says now.
- **A placement can keep a height for its ad**, so the page doesn't move when it comes. It is a new field on the placement.
- **Easier with a keyboard or a screen reader.** An ad isn't replaced while the keyboard is on its link, an image ad has one link instead of two, and each row's button in the admin names its record.
- **A warning when ad blockers stop the server's address**, at setup and beside the script to copy. Common lists stop every address that starts with `ads.`, `promo.` and a few others.
- After updating: if you use Claude or another MCP client, open Plugins and switch Flight's Agent access off and on again, because the tools can now set a placement's height. If you give a placement a height, copy its slot to the website again.
- If your website styles `flight-message::part(picture)`: it is now a box around the picture, not a link.

## 0.8.5

- **Deploys work again after a change in Cloudflare's dashboard.** Adding the setup code there made Cloudflare refuse the next deploy, with "Aborting the upload operation because of conflicts". The deploy command now has `--force`, which keeps your databases, storage and secrets.
- After updating: in Cloudflare, open the Worker's Settings, Build, and set the deploy command to `npx cf deploy --prebuilt --force`. An update can't change it for you.

## 0.8.4

- **The setup page says when the setup code is too short**, instead of asking for one as if there were none. The page and the README also say to add it as a runtime secret, not a build secret, and to press Deploy.
- The Worker in `cloudflare.config.ts` is now called `emdash-flight-server`.
- After updating: **check `name` in your `cloudflare.config.ts` before you merge.** It has to stay the name of the Worker you already run. If the update changes it, change it back, or the deploy makes a new, empty server.

## 0.8.3

- **The product is now called EmDash Flight Server**: at the top of the admin, on the public page, as the sender of emails and in the documents. In the admin's menu and in the text, "Flight" is still its short name.
- The daily update opens its pull request as "Update EmDash Flight Server to" the new version.
- After updating: nothing to do. Your script tag, the tools' names, your Worker, its address and its databases stay as they are. When you merge, keep the `name` your own `cloudflare.config.ts` has: another name deploys to a new, empty Worker. If the site title under Settings still has the old name, change it there.

## 0.8.2

- The template's repository on GitHub is now called [emdash-flight-server](https://github.com/webmultipliers/emdash-flight-server). The old address leads to it.
- **The look for a newer version follows a renamed repository.** Versions before this one stop saying on the Overview that there is a newer version, but the daily pull request still comes.
- After updating: nothing to do. Your Worker, its address and its databases keep their names.

## 0.8.1

- **A page that gets no ads says why.** When the server refuses a page, most often because its domain isn't on the site's list, the browser's console says so once.
- EmDash's Categories and Tags, which Flight doesn't use, no longer show in a new person's menu. Menus people already have stay as they are: hide the two under Settings, Sidebars.
- The Plugins screen shows the version this server runs. It said 0.4.0 before.
- The code is tidier for people who change it: each screen has a file of its own, one formatter lays out all of it, and more of it is tested.
- After updating: nothing to do. If you changed Flight's code in your copy, the update may ask you to settle more lines than usual, because nearly every file was laid out again. `src/flight/screens.ts` is now several files in `src/flight/screens/`, so move changes you made in it by hand.

## 0.8.0

- **Sponsors are sold a share of voice.** A flight can have a part of the traffic, such as 25%, and gets that part of whatever views there are. Paid flights without one split what is left by weight, and house ads fill in when no one does. Exclusive is now simply 100%.
- **One draw decides.** Before, a higher tier or an ad aimed at a page knocked every other ad out. Now an ad aimed at one page shares it with those that run everywhere, unless it was sold all of it. "Test a request" shows each ad's chance.
- **Effective rates.** An order with a price and a last day shows what it came to per day, per 1,000 served, per 1,000 seen and per click so far.
- **A warning when more is sold than there is**, on the Overview and the order's and flight's own screens: voices that add up to more than 100%, or a sponsor left with nothing. It is only a warning. Any number of sponsors can split the same days.
- **Packages can sell a share of voice**, be for some pages only, or let the sponsor pick one page, such as one category for a month. The page for sponsors says when each package can start and refuses days that are sold, without saying to whom.
- An order, creative, placement or flight can no longer be saved through the tools with a made-up choice that kept Flight's screens from opening.
- After updating: if ads aimed at one page should have all of it, as before, give them a share of voice of 100. If Claude is connected, switch Agent access for Flight off and on again under Plugins, because its tools changed.

## 0.7.0

- **Room for more ads on the same Cloudflare plan.** An ad that is seen now takes two requests after the script instead of three, and writes four database rows instead of eight. By Cloudflare's published limits, that is about 25,000 ads a day on the free plan, twice as many as before, and about 3.3 million a month on the $5 plan. [What it costs](https://github.com/webmultipliers/emdash-flight-server/blob/main/docs/costs.md) has the numbers, and how to set a spending limit.
- An ad counts as served together with being seen, when it leaves the page, or after 30 seconds, whichever comes first. So served can show up in the reports up to half a minute later than before. A browser that crashes in that time isn't counted.
- Flights that have ended no longer slow down a request for an ad.
- Cloudflare no longer keeps a log of every request, which it bills by size. Errors are still logged.
- No more than 10,000 refused counts of one kind are tallied for a flight in a day, instead of 100,000, so a flood can't use up a free plan's day by itself.
- For ads on a reader's screen during the update, a view or click after it may not be counted.

## 0.6.0

- **An email when a sponsor asks.** Every administrator gets one within a minute or so of a new request. It is off until the server can send email. The Requests screen says whether emails are on, and why one failed.
- After updating, only if you want these emails: follow [Emails about new requests](https://github.com/webmultipliers/emdash-flight-server/blob/main/docs/emails.md). It takes a sending domain in Cloudflare, or another mail service, and a build variable, `EMAIL_FROM`, for Cloudflare's. Check your domain's DMARC record first.

## 0.5.0

- **Sponsors can ask for a package by themselves.** Add a package under Packages, turn on "Page for sponsors" on the site's screen, and link to `/<site>/sponsor` from your website. What sponsors send waits under Requests, where you book it as a draft or decline it. The sponsor gets a private page with your answer and, later, the results. It is off for every site until you turn it on.
- After updating: if Claude is connected, switch Agent access for Flight off and on again under Plugins, because its tools changed.

## 0.4.0

- **Later versions come to your copy.** Once a day a workflow looks for a newer version and offers it as a pull request, merged with your own changes. The Overview says when there is one. [Updating](https://github.com/webmultipliers/emdash-flight-server/blob/main/docs/updating.md) explains it, and how to go back.
- This is the first numbered release. It includes the setup code that keeps a new server closed to strangers, and databases, storage and sessions that each installation makes for itself.
- **Fairer counts.** Everything about a showing counts on the day it was decided, and an ad counts as seen only with half of its area in view. A click in the first second no longer stops later ones from counting.
- Guesses at the setup code are limited to 10 a minute for each sender. A booking name can be used again after its order is deleted.
- The Overview says when counts were left out by the daily ceiling, or when there are more records of a kind than Flight reads.
