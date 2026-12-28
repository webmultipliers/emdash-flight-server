# Flight

**Flight helps a small website sell its own ads.** You decide what to offer and what to charge. A sponsor picks a package, sends you their ad and pays you. Flight, an ad server built with [EmDash](https://github.com/emdash-cms/emdash) and Cloudflare, shows it to your readers and keeps a record that you can both check.

[![Checks](https://github.com/webmultipliers/emdash-flight-server/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/webmultipliers/emdash-flight-server/actions/workflows/checks.yml) [![Releases](https://img.shields.io/github/v/release/webmultipliers/emdash-flight-server?label=release&color=2337ff)](https://github.com/webmultipliers/emdash-flight-server/releases) [![MIT license](https://img.shields.io/badge/license-MIT-2337ff)](LICENSE)

No ad network stands in the middle, and your readers aren't followed around the internet. The money goes straight to you, and your records stay in your own Cloudflare account.

**[Try it in your browser](https://webmultipliers.github.io/emdash-flight-server/playground/)** · [Take the tour](https://webmultipliers.github.io/emdash-flight-server/tour) · [Install it](#setting-up-your-own) · [Read the guides](#documentation)

![The Overview: what is live, what ends soon and what was counted on each day](docs/overview.png)

## Setting up your own

You need a Cloudflare account and a GitHub account. Both are free to start with.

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

Most small websites pay nothing. The software is free, and Cloudflare's free plan covers about 30,000 ads a day. Its $5 plan covers about 3.3 million ads a month, and another million cost about $0.90, up to about 15 million. [Costs and limits](docs/costs.md) has the numbers behind it, and how to set a spending limit.

## How it works

You paste one script into your website. When a reader comes to a place for an ad, the page asks your server what shows there. The server answers with one ad, by what is booked at that moment, and counts what was served, seen and clicked.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/graphics/how-dark.png">
  <img src="docs/graphics/how.png" alt="A page of your website asks your server what shows, gets one ad and says what was served, seen and clicked. The server is one Cloudflare Worker with a database and storage, and it chooses, counts and sells. Your sponsor uses private pages, you use the admin, and your tools use MCP, the API and messages. The sponsor pays into your own Stripe account." width="720">
</picture>

## What you get

### Sell

- **A page where sponsors book by themselves.** They pick a package, write their ad, see it on your website first, pay and read their results. They need no account.
- **Prices you decide.** [They can depend on the days](docs/selling.md#prices-that-depend-on-the-days), with discount codes and a waiting list.
- **A [media kit](docs/selling.md#the-media-kit), [proposals](docs/selling.md#write-a-proposal) and agreements** made from your own records.
- **[Payments into your own Stripe account](docs/payments.md)**, invoices, and [files for QuickBooks Online and Xero](docs/accounting.md).
- **Sponsored posts and podcast episodes**, with tracked links.

### Show

- **On your website and in your emails.** Each has its own places, setup and results, and [one package can sell both](docs/email-ads.md) for one price.
- **On one website or a whole network.** [Sell a package](docs/network.md) for one, for some or for all of them, and run it from one place.
- **On any website.** You click on your page to choose where an ad goes. There are steps for [WordPress](docs/wordpress.md), [Ghost and EmDash](docs/ghost-and-emdash.md).
- **[Ten kinds of ad](docs/ads.md)**, from a line of text to coupons, polls and video. An email takes pictures.
- **Aimed by the page, not the person.** An ad can be for [some pages, topics, places, devices or hours](docs/implementation.md#who-a-flight-can-be-for), and never beside a competitor's.
- **Never an empty spot.** [What nobody bought](docs/selling.md#when-nobody-bought-a-place) goes to your own ads, affiliate links or “Advertise here”.
- **Fair to readers.** They can ask why they see an ad, report it or hide its sponsor. An ad with another company's code [waits for their yes](docs/consent.md).

### Check and run

- **Did they get what they bought?** [Each booking is checked](docs/bookings.md#did-they-get-what-they-bought), with the reasons and a suggested credit when it fell short.
- **Numbers both sides can trust.** Known bots don't count, and [views that look fake are flagged](docs/traffic.md) for you to decide.
- **Broken pictures and links** are found every day, and [you get an email](docs/emails.md).
- **[Your own AI can run it](docs/ai.md).** Ask Claude, ChatGPT or another app why an ad isn't showing, or for a draft booking.
- **[Jobs for your team](docs/admin.md#letting-others-in)**, with a log of who changed what.
- **[An API](docs/api.md)**, and [messages and files](docs/connections.md) for a CRM or a spreadsheet.
- **You can leave.** [Bring your bookings](docs/importing.md) from a spreadsheet or another ad server, keep [the whole server in one file](docs/backup.md), and take it with you.

## Documentation

New here? Start with **[From nothing to a sold ad](docs/start.md)**. The guides are also in your own server, for the version you run: sign in, then open the server's address.

| To | Read |
| --- | --- |
| **Start** | |
| Go from nothing to a sold ad, with pictures and without code | [From nothing to a sold ad](docs/start.md) |
| Run ads on several websites, or a whole network | [Running a network of websites](docs/network.md) |
| See its screens before you install anything | [One sponsor, screen by screen](docs/tour.md) |
| Decide between this and another product | [Compared with others](docs/compare.md) |
| See which rules are held by a test | [What can never happen](docs/never.md) |
| Know what it costs, and how much it can take | [Costs and limits](docs/costs.md) |
| **Sell** | |
| Let sponsors ask by themselves | [Selling to sponsors](docs/selling.md) |
| Take a booking from its request to its results | [Running a booking](docs/bookings.md) |
| Keep bots and fake views out of the numbers | [Traffic quality](docs/traffic.md) |
| Take payments | [Payments with Stripe](docs/payments.md) |
| Send invoices, share what you earn, and keep your books | [Invoices, shares and your books](docs/accounting.md) |
| Be emailed, and email sponsors | [Emails](docs/emails.md) |
| **Put ads on your website** | |
| Choose a kind of ad, and know what each needs | [The kinds of ad](docs/ads.md) |
| Add the script, with targeting and JavaScript | [For developers](docs/implementation.md) |
| Use WordPress | [WordPress](docs/wordpress.md) |
| Use Ghost, or a website made with EmDash | [Ghost and EmDash](docs/ghost-and-emdash.md) |
| Put ads in the emails you send | [Ads in your emails](docs/email-ads.md) |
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
| Change how it scales, for more readers than one database can take | [How Flight scales](docs/scaling.md) |
| See what each version changed | [Changelog](CHANGELOG.md) |

## Contributing and security

Issues and small fixes are welcome; for anything larger, open an issue first. [CONTRIBUTING.md](CONTRIBUTING.md) says how to run it on your computer and work on it, and [AGENTS.md](AGENTS.md) explains the code. Report security problems privately, as [SECURITY.md](SECURITY.md) says.

## License

[MIT](LICENSE).
