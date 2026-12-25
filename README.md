# EmDash Flight Server

**What you sold decides which ad shows, and you own both.** This is an ad server for any website that sells its own sponsorships, and the place where you sell them. A sponsor picks a package and pays you, and that booking is what puts their ad on your page.

It is for publishers who sell to their own sponsors, and would rather run the program than rent it. If you use Sponsy, Broadstreet or Revive Adserver, [here is what is different, and what you would lose](docs/compare.md).

You run it in your own Cloudflare account. It decides which sponsor shows in each spot, counts what was served, seen and clicked, and sets no cookies. A reader's browser keeps only what that reader pressed: a sponsor they chose not to see, and until they close the tab, an ad they closed.

![The Overview: what is live, what ends soon and what was counted on each day](docs/overview.png)

- **Works on any website.** One script, and you choose the ad's spot by clicking on your page: in an article, between the items of a list, at the window's edge or as a reader leaves. There are steps for [WordPress](docs/wordpress.md), [Ghost and EmDash](docs/ghost-and-emdash.md).
- **Sells a share of the views**, such as 25% of a placement for a month, to one sponsor or several side by side. Competitors are kept apart, and one sponsor can have a whole page.
- **Shows** [many kinds of ad](docs/ads.md): text, pictures, cards to go through, coupons, polls, items for a list of articles, video, audio, banners, and HTML ads with their own code. None sets a cookie.
- **Puts ads in your emails too.** [A newsletter](docs/email-ads.md) asks the server for a banner when it is opened, so what you sold decides there as well.
- **Aims an ad** at [some pages, topics, countries, regions, cities, languages, devices, weekdays and hours](docs/implementation.md#who-a-flight-can-be-for), without knowing who the reader is.
- **Fills what nobody bought**, [step by step](docs/selling.md#when-nobody-bought-a-place): your own ads, affiliate links, “Advertise here”, a thank-you to your sponsors or another company's tag.
- **Lets sponsors do their part.** They pick a package, write their ad, see it on your website first, cut one picture into every size, send a few versions of it, approve it, pay through your own Stripe account, change a booking that runs as far as you allow and see their results, without an account here. An agency can [sign in with a passkey](docs/bookings.md#let-a-sponsor-or-an-agency-sign-in).
- **Helps you sell.** A [media kit](docs/selling.md#the-media-kit), a calendar of what is free, [prices that depend on the days](docs/selling.md#prices-that-depend-on-the-days), discount codes, sealed offers, a waiting list, [proposals](docs/selling.md#write-a-proposal), insertion orders and a list of who to pitch.
- **Sells sponsored posts and podcast episodes too**, with tracked links.
- **Says whether a sponsor got what they bought.** Reports by day, [an audit of each booking's share](docs/bookings.md#did-they-get-what-they-bought) with the reasons, credit for what fell short, and a results page a sponsor can pass on.
- **Does the paperwork.** [Payments through your own Stripe account](docs/payments.md), instalments, invoices, what partners are due, and [files for QuickBooks Online and Xero](docs/accounting.md).
- **Looks after the ads.** It checks each day that pictures are there and links open, notices an ad readers stopped clicking, and [emails you](docs/emails.md) when something stops or ends soon.
- **Respects readers.** No cookies and no profiles. It [waits for consent](docs/consent.md) where an ad has another company's code, lets readers ask why they see an ad and hide a sponsor, and labels political ads with a public notice.
- **Works for a team.** [Jobs with their own rights](docs/admin.md#letting-others-in), for some websites or all, notes to a colleague, a log of who changed what, and one change to many records at once.
- **Talks to other programs.** [An API](docs/api.md), [messages and files for a CRM or a spreadsheet](docs/connections.md), and tools for [Claude](docs/claude.md).
- **Lets you come and go.** [Bring your bookings](docs/importing.md) from a spreadsheet, Google Ad Manager or Revive Adserver, leave for Revive, and keep [the whole server in one file](docs/backup.md).
- **Stays yours.** It runs under [your own domain](docs/own-domain.md), and you choose [its version](docs/updating.md): update by hand or by itself, or go back.
- **Explains itself.** Its own address is a media kit for visitors, and a guide to your server for you.

Sign-in and the admin come from [EmDash](https://github.com/emdash-cms/emdash), a CMS for Cloudflare. A new server is empty: no sites, no sponsors and no sample records.

## Try it first

**[Open the playground](https://webmultipliers.github.io/emdash-flight-server/playground/).** Buy a made-up ad on a made-up website, watch a day of readers decide who sees it, and check that you got your share. Then try four harder days: two competitors, a whole page, a goal, and readers who say no to other companies. It runs in your browser with the server's own rules, needs no account, and sends nothing anywhere.

**[Take the tour](docs/tour.md)**: eleven screens of a real server, following one made-up sponsor from the first word to the renewal. And [what can never happen](docs/never.md), with the test behind each line.

**[See every kind of ad](https://webmultipliers.github.io/emdash-flight-server/playground/gallery)**, live and side by side, in the light and in the dark, with the places they can go.

## Documentation

Start with **[From nothing to a sold ad](docs/start.md)**. It has pictures and needs no code.

| To | Read |
| --- | --- |
| See its screens before you install anything | [A tour: one sponsor, from the first word to the renewal](docs/tour.md) |
| See which rules are held by a test | [What can never happen](docs/never.md) |
| Decide between this and another product | [Compared with others](docs/compare.md) |
| Find your way in the admin, and let others in | [The admin](docs/admin.md) |
| Choose a kind of ad, and know what each needs | [The kinds of ad](docs/ads.md) |
| Let sponsors ask by themselves | [Selling to sponsors](docs/selling.md) |
| Take a booking from its request to its results | [Running a booking](docs/bookings.md) |
| Take payments | [Payments with Stripe](docs/payments.md) |
| Send invoices, share what you earn, and keep your books | [Invoices, shares and your books](docs/accounting.md) |
| Be emailed, and email sponsors | [Emails](docs/emails.md) |
| Put ads on a website, with targeting and JavaScript | [For developers](docs/implementation.md) |
| Ask for ads from an app or a client of your own | [Ads without the script](docs/client.md) |
| Put ads on WordPress | [WordPress](docs/wordpress.md) |
| Put ads on Ghost, or a website made with EmDash | [Ghost and EmDash](docs/ghost-and-emdash.md) |
| Put ads in a newsletter or another email | [Ads in your emails](docs/email-ads.md) |
| Bring bookings from a spreadsheet, Google Ad Manager or Revive Adserver, or leave for Revive | [Importing](docs/importing.md) |
| Connect a spreadsheet, a CRM or bookkeeping | [Connections](docs/connections.md) |
| Let your own programs book ads and read results | [The API](docs/api.md) |
| Run it with Claude | [Claude](docs/claude.md) |
| Give it an address of your own, before or after setup | [Your own domain](docs/own-domain.md) |
| Show ads only once a reader agrees | [Consent](docs/consent.md) |
| Write your privacy policy | [Privacy](docs/privacy.md) |
| Know what it costs, and how much it can take | [Costs and limits](docs/costs.md) |
| Keep a copy, or move to a new server | [Backups](docs/backup.md) |
| Get later versions, go back, or change your copy | [Updating](docs/updating.md) |
| See what each version changed | [Changelog](CHANGELOG.md) |

All of it is also on [the project’s website](https://webmultipliers.github.io/emdash-flight-server/docs), and in your own server, for the version you run: sign in, then open the server's address.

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

The software is free, and Cloudflare bills you for what it uses. The free plan runs out at about 30,000 ads a day. The $5 plan includes about 3.3 million ads a month, and another million cost about $0.90. [Costs and limits](docs/costs.md) has the numbers, and how to set a spending limit.

## What it doesn't do

- **Your books and your tax.** It writes [invoices](docs/accounting.md) and files for your accounting program, but works out no tax, and doesn't make the official electronic invoices that some countries ask for. Money goes to your own Stripe account and never passes through this software.
- **Ad networks and exchanges.** It connects to none, and you book every ad yourself. You can paste another company's tag as an HTML ad, and let it have [what nobody bought](docs/selling.md#when-nobody-bought-a-place).
- **Limits for each reader**, such as three times a day. That needs a cookie.
- **Very large inventories.** It is made for direct sponsors, and was tested with 10,000 sponsors, orders and ads on one server.
- **Catching every bot.** It leaves out those that say what they are. One that calls itself a browser is counted as a reader. Reports say how many showings came from networks of hosting companies, where most such programs run. It is "at least" that many, because no list of those is complete. With [emails](docs/emails.md) on, you hear when a placement suddenly gets far more traffic than usual.
- **An admin in your language.** It is in English. What your sponsors read can be in [English, Spanish or Arabic](docs/selling.md#speak-your-sponsors-language).

## What hasn't been proven yet

This is a young project: its first release was in December 2026. Its rules, limits and screens have automated tests, and it runs ads on a live website. As far as we know, these haven't been tried for real yet:

- setting it up with the Deploy button from brand-new Cloudflare and GitHub accounts ([#27](https://github.com/webmultipliers/emdash-flight-server/issues/27)), and an update arriving in such a copy;
- sending its emails through Cloudflare;
- taking a live payment, with real money;
- importing its files into QuickBooks Online or Xero;
- [ads in emails](docs/email-ads.md), in a real inbox;
- [bringing records](docs/importing.md) from a real Google Ad Manager or Paved account, and loading its file for leaving into a running Revive Adserver.

Some newer features were looked at only in Chromium, the browser behind Chrome and Edge. If you try one of these, [tell us how it went](https://github.com/webmultipliers/emdash-flight-server/issues).

## Contributing and security

Issues and small fixes are welcome; for anything larger, open an issue first. [CONTRIBUTING.md](CONTRIBUTING.md) says how to run it on your computer and work on it, and [AGENTS.md](AGENTS.md) explains the code. Report security problems privately, as [SECURITY.md](SECURITY.md) says.

## License

[MIT](LICENSE).
