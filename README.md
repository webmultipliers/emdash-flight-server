# EmDash Flight Server

**What you sold decides which ad shows, and you own both.** This is an ad server for any website that sells its own sponsorships, and the place where you sell them. A sponsor picks a package and pays you, and that booking is what puts their ad on your page.

[![Checks](https://github.com/webmultipliers/emdash-flight-server/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/webmultipliers/emdash-flight-server/actions/workflows/checks.yml) [![Releases](https://img.shields.io/github/v/release/webmultipliers/emdash-flight-server?label=release&color=2337ff)](https://github.com/webmultipliers/emdash-flight-server/releases) [![MIT license](https://img.shields.io/badge/license-MIT-2337ff)](LICENSE)

It is for publishers who sell to their own sponsors, and would rather run the program than rent it. You run it in your own Cloudflare account, on the free plan or [from $5 a month](#what-it-costs). It sets no cookies for your readers.

**[Try it in your browser](https://webmultipliers.github.io/emdash-flight-server/playground/)** · [Take the tour](https://webmultipliers.github.io/emdash-flight-server/tour) · [Run it with AI](docs/ai.md) · [Install it](#setting-up-your-own) · [Read the guides](#documentation) · [Compare it](docs/compare.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/graphics/readers-dark.png">
  <img src="docs/graphics/readers.png" alt="A thousand squares, one for each reader, colored by the sponsor whose ad they got. Rye &amp; Sons bought 40% of the views and got 39.5%. Acme Tools bought 25% and got 25.1%. Copper Kettle bought 20% of the views on recipe pages and got 19.3% of those. Millbrook Flour takes what is left by day and got 17.3% of all views. The website’s own ad had 7.7% of all views." width="720">
</picture>

A sponsor buys a part of the views and gets that part of whatever traffic there is. You can both check it afterwards.

## How it works

You paste one script into your website. When a reader comes to a place for an ad, the page asks your server what shows there. The server answers with one ad, by what is booked at that moment, and counts what was served, seen and clicked.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/graphics/how-dark.png">
  <img src="docs/graphics/how.png" alt="A page of your website asks your server what shows, gets one ad and says what was served, seen and clicked. The server is one Cloudflare Worker with a database and storage, and it chooses, counts and sells. Your sponsor uses private pages, you use the admin, and your tools use MCP, the API and messages. The sponsor pays into your own Stripe account." width="720">
</picture>

The code, the database and the pictures are all in your own accounts. The admin and its sign-in come from [EmDash](https://github.com/emdash-cms/emdash), a CMS for Cloudflare. A new server is empty: no sites, no sponsors and no sample records.

## Run it by asking

Connect [your AI](docs/ai.md) to your server, and say what you want. The server speaks MCP, an open standard, so any app that does can work in it: Claude, ChatGPT, Codex, Cursor and more. It finds out why an ad isn't showing, says what is free, writes a proposal, makes a draft booking or writes up the month. It has more than sixty tools, which do nearly everything the admin does.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/graphics/ask-dark.png">
  <img src="docs/graphics/ask.png" alt="Someone asks: did everyone get what they bought last week? Two of the server’s tools are asked, deals and report. The AI answers that Acme Tools, Millbrook Flour and Rye &amp; Sons did, and that it can’t tell for Copper Kettle. A table has what each got: Acme Tools 24.6% of the 25% sold, Rye &amp; Sons 40.2% of 40%." width="720">
</picture>

- **You stay in charge.** It books drafts, can say what a change would do before it makes it, and marks what puts an ad live or deletes something, so that your app can ask you first. Every change is logged under your name.
- **It has no keys.** Who can sign in, Stripe and backups [stay with you](docs/ai.md#what-it-leaves-to-you).
- **No AI chooses your ads.** The server's own rules do. It calls no AI, and works the same if you never connect one.

[Read a whole conversation](https://webmultipliers.github.io/emdash-flight-server/ai), with what each tool answered.

## What you get

![The Overview: what is live, what ends soon and what was counted on each day](docs/overview.png)

### Sell

- **A page where sponsors book by themselves.** They pick a package, write their ad, see it on your website first, approve it, pay and read their results. They need no account. An agency can [have one](docs/bookings.md#let-a-sponsor-or-an-agency-sign-in).
- **Prices you decide.** [They can depend on the days](docs/selling.md#prices-that-depend-on-the-days), with discount codes, sealed offers and a waiting list.
- **What comes before a sale.** A [media kit](docs/selling.md#the-media-kit), a calendar of what is free, a list of who to pitch, [proposals](docs/selling.md#write-a-proposal) and insertion orders.
- **What comes after it.** [Payments through your own Stripe account](docs/payments.md) ([not yet tried for real](#what-hasnt-been-proven-yet)), whole or in parts, invoices, what partners are due, and [files for QuickBooks Online and Xero](docs/accounting.md).
- **Sponsored posts and podcast episodes**, with tracked links.

### Show

- **On any website.** You choose an ad's spot by clicking on your page: in an article, in a list, at the window's edge or as a reader leaves. There are steps for [WordPress](docs/wordpress.md), and for [Ghost and EmDash](docs/ghost-and-emdash.md).
- **[Ten kinds of ad](docs/ads.md)**, from a line of text to cards, coupons, polls, video and HTML ads with their own code.
- **In [your emails](docs/email-ads.md) too**, as a picture that the server chooses when the email is opened. It is [not yet tried for real](#what-hasnt-been-proven-yet).
- **For the right readers.** An ad can be for [some pages, topics, places, languages, devices and hours](docs/implementation.md#who-a-flight-can-be-for), without knowing who the reader is.
- **Never beside a competitor.** One sponsor can also have a whole page.
- **Something for the places nobody bought**, [step by step](docs/selling.md#when-nobody-bought-a-place): your own ads, affiliate links, “Advertise here” or a thank-you to your sponsors.

### Prove

- **Did they get what they bought?** [Each booking is checked](docs/bookings.md#did-they-get-what-they-bought), day by day, with the reasons and with credit for what fell short.
- **Results a sponsor can pass on**, on a page of their own.
- **Ads that are looked after.** Each day the server checks that pictures are there and links open, and [emails you](docs/emails.md) when something stops.

### Respect readers

- **No cookies for readers, and no profiles.** A reader's browser keeps only what that reader pressed: a sponsor they chose not to see, and until they close the tab, an ad they closed. [What is kept, and for how long](docs/privacy.md).
- **A yes first, where one is needed.** An ad with another company's code [waits for consent](docs/consent.md).
- **Answers.** Readers can ask why they see an ad, report it or hide its sponsor. Political ads carry a label and a public notice.

### Run

- **With others.** [Jobs with their own rights](docs/admin.md#letting-others-in), for some websites or all, and a log of who changed what.
- **With your other programs.** [An API](docs/api.md), [messages and files](docs/connections.md) for a CRM or a spreadsheet.
- **On your terms.** [Your own domain](docs/own-domain.md), [the version you choose](docs/updating.md), and [the whole server in one file](docs/backup.md). [Bring your bookings](docs/importing.md) from a spreadsheet, Google Ad Manager or Revive Adserver, and leave for Revive if you want to.

## See for yourself

You can look at all of this before you install anything.

- **[The playground](https://webmultipliers.github.io/emdash-flight-server/playground/).** Buy a made-up ad, watch a day of readers decide who sees it, and check that you got your share. Then try four harder days: two competitors, a whole page, a goal, and readers who say no to other companies. It runs in your browser with the server's own rules, needs no account, and sends nothing anywhere.
- **[Every kind of ad](https://webmultipliers.github.io/emdash-flight-server/playground/gallery)**, live and side by side, on a light page and a dark one.
- **[The tour](https://webmultipliers.github.io/emdash-flight-server/tour).** One made-up booking from the offer to the invoice, on the pages the server makes for it.
- **[One sponsor, screen by screen](docs/tour.md).** Another made-up story, in eleven pictures of a real server, from the first word to the renewal.
- **[What can never happen](docs/never.md).** The promises a server keeps, each with the test that tries to break it.
- **[What runs on every change](https://github.com/webmultipliers/emdash-flight-server/actions/workflows/checks.yml).** The tests, a count of 1,000 showings that has to come out exactly, a pause that has to work at once, and an accessibility check of every kind of ad. A change that fails one isn't released.
- **[What hasn't been proven yet](#what-hasnt-been-proven-yet)**, below.

## Setting up your own

You need a Cloudflare account and a GitHub account. The free plan is enough to try it. The Workers Paid plan, from $5 a month, is recommended.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/webmultipliers/emdash-flight-server)

1. **Deploy.** The button copies this repository to your GitHub account and creates the databases, the image storage and the session store. It asks for a setup code: make up a password of 16 characters or more and keep it. Until there is an administrator, the server lets in only someone who knows it, so a stranger can't claim it first.
2. **Give it an address.** In Cloudflare, open the Worker, then Settings, Domains & Routes, and add a domain such as `sponsors.example.com`. You can also stay on the address Cloudflare gave it. Decide before the next step: your passkey works only at the address where you make it.
3. **Create the administrator.** Open `/_emdash/admin` at your address, enter the code and finish the setup.
4. **Follow the Overview.** It leads you to a first ad: add your website, paste one script, choose the spot, and check that it shows.

### If something goes wrong

- **The server says it has no setup code.** Add one yourself: in the Worker's Settings, Variables and Secrets, add a **runtime secret** (not a build secret, which doesn't reach the server) named `SETUP_CODE`, and press Deploy.
- **The first deploy stops halfway**, and the next fails because something "already exists". While nothing uses them yet, delete what the first one made in Cloudflare: the databases, bucket and KV namespace that start with the Worker's name. Then deploy again.
- **You want a second server** in the same Cloudflare account. That works: each makes its own databases and storage, named after its Worker. Give each Worker a different name.

**Don't delete the Worker or rename the bindings** in `cloudflare.config.ts` (`DB`, `FLIGHT_DB`, `MEDIA`, `SESSION`). They connect the server to its data, so the next deploy would start empty, or stop because the names are taken.

## What it costs

The software is free, and Cloudflare bills you for what it uses. The free plan runs out at about 30,000 ads a day. The $5 plan includes about 3.3 million ads a month, and another million cost about $0.90. From about 15 million a month, another million cost about $4.20.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/graphics/cost-dark.png">
  <img src="docs/graphics/cost.png" alt="A line of the monthly bill by ads shown: $5 up to 3.3 million, about $16 at 15 million, and about $36 at 20 million." width="720">
</picture>

[Costs and limits](docs/costs.md) has the numbers behind it, how busy a website can be, and how to set a spending limit.

## What it doesn't do

- **Your bookkeeping and your taxes.** It writes [invoices](docs/accounting.md) and files for your accounting program, but works out no tax, and doesn't make the official electronic invoices that some countries ask for. Money goes to your own Stripe account and never passes through this software.
- **Ad networks and exchanges.** It connects to none, and you book every ad yourself. You can paste another company's tag as an HTML ad, and let it have [what nobody bought](docs/selling.md#when-nobody-bought-a-place).
- **Showing one reader an ad only so many times**, such as three times a day. That needs a cookie.
- **Websites with an enormous number of ads.** It is made for direct sponsors, and was tested with 10,000 sponsors, orders and ads on one server.
- **Catching every bot.** It leaves out those that say what they are. One that calls itself a browser is counted as a reader. Reports say how many showings came from networks of hosting companies, where most such programs run. It is "at least" that many, because no list of those is complete. With [emails](docs/emails.md) on, you hear when a placement suddenly gets far more traffic than usual.
- **An admin in your language.** It is in English. What your sponsors read can be in [English, Spanish or Arabic](docs/selling.md#speak-your-sponsors-language).

## What hasn't been proven yet

This is a young project: its first release was in December 2026. Its rules, limits and screens have automated tests, and it runs ads on its owner's own website. As far as we know, these haven't been tried for real yet:

- **Installing it from brand-new accounts** at Cloudflare and GitHub, with the Deploy button ([#27](https://github.com/webmultipliers/emdash-flight-server/issues/27)), and an update arriving in such a copy.
- **Sending its emails through Cloudflare.**
- **Taking a payment with real money.** Payments were tried in tests, against a stand-in for Stripe.
- **AI apps other than Claude and OpenAI's Codex**, though any that speaks MCP should work.
- **Loading its files into QuickBooks Online or Xero.**
- **Ads in emails, in a real inbox.** [What was tried instead](docs/email-ads.md).
- **Importing from a real Google Ad Manager or Paved account**, and loading its file for leaving into a running Revive Adserver. [What comes, and what doesn't](docs/importing.md).

Some newer features were looked at only in Chromium, the browser behind Chrome and Edge. If you try one of these, [tell us how it went](https://github.com/webmultipliers/emdash-flight-server/issues).

## Documentation

Start with **[From nothing to a sold ad](docs/start.md)**. All of it is also on [the project’s website](https://webmultipliers.github.io/emdash-flight-server/docs), and in your own server, for the version you run: sign in, then open the server's address.

| To | Read |
| --- | --- |
| **Start** | |
| Go from nothing to a sold ad, with pictures and without code | [From nothing to a sold ad](docs/start.md) |
| See its screens before you install anything | [One sponsor, screen by screen](docs/tour.md) |
| Decide between this and another product | [Compared with others](docs/compare.md) |
| See which rules are held by a test | [What can never happen](docs/never.md) |
| Know what it costs, and how much it can take | [Costs and limits](docs/costs.md) |
| **Sell** | |
| Let sponsors ask by themselves | [Selling to sponsors](docs/selling.md) |
| Take a booking from its request to its results | [Running a booking](docs/bookings.md) |
| Take payments | [Payments with Stripe](docs/payments.md) |
| Send invoices, share what you earn, and keep your books | [Invoices, shares and your books](docs/accounting.md) |
| Be emailed, and email sponsors | [Emails](docs/emails.md) |
| **Put ads on your website** | |
| Choose a kind of ad, and know what each needs | [The kinds of ad](docs/ads.md) |
| Add the script, with targeting and JavaScript | [For developers](docs/implementation.md) |
| Use WordPress | [WordPress](docs/wordpress.md) |
| Use Ghost, or a website made with EmDash | [Ghost and EmDash](docs/ghost-and-emdash.md) |
| Put ads in a newsletter or another email | [Ads in your emails](docs/email-ads.md) |
| Ask for ads from an app or a client of your own | [Ads without the script](docs/client.md) |
| **Look after your readers** | |
| Show ads only once a reader agrees | [Consent](docs/consent.md) |
| Write your privacy policy | [Privacy](docs/privacy.md) |
| **Connect other programs** | |
| Bring bookings from a spreadsheet, Google Ad Manager or Revive Adserver, or leave for Revive | [Importing](docs/importing.md) |
| Connect a spreadsheet, a CRM or bookkeeping | [Connections](docs/connections.md) |
| Let your own programs book ads and read results | [The API](docs/api.md) |
| Run it by asking your AI | [Run it with AI](docs/ai.md) |
| **Run your server** | |
| Find your way in the admin, and let others in | [The admin](docs/admin.md) |
| Give it an address of your own, before or after setup | [Your own domain](docs/own-domain.md) |
| Keep a copy, or move to a new server | [Backups](docs/backup.md) |
| Get later versions, go back, or change your copy | [Updating](docs/updating.md) |
| See what each version changed | [Changelog](CHANGELOG.md) |

## Contributing and security

Issues and small fixes are welcome; for anything larger, open an issue first. [CONTRIBUTING.md](CONTRIBUTING.md) says how to run it on your computer and work on it, and [AGENTS.md](AGENTS.md) explains the code. Report security problems privately, as [SECURITY.md](SECURITY.md) says.

## License

[MIT](LICENSE).
