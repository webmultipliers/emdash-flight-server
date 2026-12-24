# EmDash Flight Server

An ad server for any website. It keeps sponsors, creatives, orders and flights, decides what fills each sponsored placement one request at a time, and counts what was served, seen and clicked, without cookies.

![The Overview: what waits for you, what is live and what was counted on each day](docs/overview.png)

It runs in your own Cloudflare account, on Workers with D1. [EmDash](https://github.com/emdash-cms/emdash) provides sign-in and the admin. A new installation is empty: no sites, no sponsors and no sample records.

## Setting up your own

**New to this?** [From nothing to a sold ad](docs/start.md) goes through it with pictures, without code.

You need a Cloudflare account and a GitHub account. The Workers Paid plan, from $5 a month, is recommended; the free plan is enough to try it.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/webmultipliers/emdash-flight-server)

1. **Deploy.** The button copies this repository to your GitHub account and creates the databases, the image storage and the session store. It asks for a setup code: make up a password of 16 characters or more and keep it. Until there is an administrator, the server lets in only someone who knows it, so a stranger can't claim it first.
2. **Give it an address.** In Cloudflare, open the Worker, then Settings, Domains & Routes, and add a domain such as `sponsors.example.com`. You can also stay on the address Cloudflare gave it. Decide before the next step: your passkey works only at the address where you make it.
3. **Create the administrator.** Open `/_emdash/admin` at your address, enter the code and finish the setup.
4. **Follow the Overview.** It leads you to a first ad: add your website, paste one script, choose the spot by clicking on your page, and check that it shows.

Things to know:

- **If the server says it has no setup code**, add one yourself: in the Worker's Settings, Variables and Secrets, add a **runtime secret** (not a build secret, which doesn't reach the server) named `SETUP_CODE`, and press Deploy.
- **Several installations** can share a Cloudflare account: each makes its own databases and storage, named after its Worker. Give each Worker a different name.
- **Don't delete the Worker or rename the bindings** in `cloudflare.config.ts` (`DB`, `FLIGHT_DB`, `MEDIA`, `SESSION`). The Worker's bindings are what connect it to its data, so the next deploy would start empty, or stop because the names are taken.
- **If the first deploy stops halfway**, the next can fail because something "already exists". While nothing uses them yet, delete what the first one made in Cloudflare: the databases, bucket and KV namespace that start with the Worker's name. Then deploy again.

## Who can do what

An administrator does everything. Under **People**, give anyone else who signs in one of three jobs, for every site or for some: read only; sell and book; or sell, book and manage placements. They see nothing of the sites they don't work on.

## What it doesn't do

- It sends no invoices and works out no tax. Sponsors can pay through your own Stripe account, and the money never passes through this software.
- It connects to no ad network or exchange. You book every ad yourself.
- It is made for direct sponsors, not large inventories. It was tested with 10,000 sponsors, orders and ads on one server: lists come in pages of 50 with a search, and what is over can be archived.
- One flight counts at most 20,000 of each event in one placement in a day, to stop a flood. The Overview says when any were left out.
- It leaves out bots that say what they are. One that calls itself a browser is counted as a reader, because Cloudflare tells those apart only in a paid product.
- The admin, the sponsor pages and their messages are in English.

## What it costs

Cloudflare bills your account, not this project. What an ad uses, measured with version 0.7.0:

| One text ad, shown and seen | Uses | Free plan holds | $5 plan includes |
| --- | --- | --- | --- |
| Requests: the script, the decision and the count | 3 | 100,000 a day: 33,000 ads | 10 million a month: 3.3 million ads |
| Database rows written | 4 | 100,000 a day: 25,000 ads | 50 million a month: 12.5 million ads |
| Database rows read | About 25 with 3 flights in the placement | 5 million a day | 25 billion a month |

So the free plan runs out at about 25,000 ads a day, and the $5 plan's included use at about 3.3 million a month. These are [Cloudflare's prices](https://developers.cloudflare.com/workers/platform/pricing/) of December 2026, and every Worker in your account shares them. After that:

- **On the free plan**, Cloudflare refuses more until midnight UTC. No ad shows or counts until then, and slots stay closed.
- **On the $5 plan**, another million requests cost $0.30, so another million ads cost about $0.90.

What uses more:

- A page that loads the script without showing an ad is still a request, so put the script only on pages with a slot. Browsers keep it for five minutes.
- A picture is one more request for each new reader, and an icon another. A page left open in view asks again every five minutes.
- Once an hour the server looks for ads that stopped. It reads about 5 rows for each running flight, and writes only when something changed. With 20 flights that is about 2,400 rows a day. It also writes one row for each placement that was asked for an ad in that hour, at most 24 a day for each. With emails to sponsors on, it reads your records once more each hour.
- With Stripe connected, the server asks it for news once an hour, and every ten minutes while a sponsor is paying. That is a few requests and database rows each time.
- An HTML ad is one more request, which reads one row, and another for each of its files. A reader's browser keeps the page for a day and the files for a year.
- A flight with several ads writes one row more for each showing of an ad that wasn’t the first one that day.
- With several ads on a page, each request also reads one row for each sponsor who has a category.
- A look at the media kit is one request, and reads as much as the page for sponsors: a row for each day, ad and placement of the last 30 days, and the bookings of the year ahead.
- A click on a tracked link in a newsletter, post or episode is one request, writes about 3 rows and reads about 20. Looking for clicks to add up reads one row every ten minutes.
- A tool that reads your results uses rows for each day, ad and placement it asks for, each time it asks. A message to a tool reads about 20 rows and writes 3.
- A flight with a goal reads about one row for each day it has run, at each request. That matters only on the free plan.

**Set a spending limit on the $5 plan**, because anyone can send requests to a public address. In Cloudflare, open Billing, Spend Management, choose **Edit the spending limit** in the Workers row, and enter an amount such as $5. It counts what comes on top of the subscription. At the limit Cloudflare stops every Worker in your account, not only this one, until the next billing period or until you raise it. It covers requests and computing time, not the databases, and Cloudflare says it isn't an exact maximum.

## How busy a website can be

Measured on December 23, 2026 with `pnpm load`: `pnpm dev` on one computer with a few cores, five flights in the placement, and each reader asking for one ad and seeing it.

| New readers a second | Half got their ad within | 95% within | In a day, that is |
| --- | --- | --- | --- |
| 25 | 25 ms | 36 ms | 2.2 million ads |
| 50 | 108 ms | 161 ms | 4.3 million ads |
| 100 | 1 second | 1.3 seconds | 8.6 million ads: more than it keeps up with |

Every ad was counted, at each of these. The time to reach Cloudflare comes on top. A server on Cloudflare hasn't been measured this way. There, many copies of the Worker run at once, and the one database is what they wait for.

The limits that are there on purpose:

- One browser can ask for ads 300 times a minute, and everyone on one network together 3,000 times. Counting has the same limits.
- An ad counts 20,000 times a day in one placement, of each kind, unless you raise that on the site's screen.

## Using it

The server explains itself at its own address. Signed in, you get a guide made from your records: what runs and what waits for you, the code for each website, who gets each placement now, a section for each sponsor, and this documentation with your own address in its examples. Visitors get a media kit, once you [let sponsors ask by themselves](#letting-sponsors-ask-by-themselves).

Sign in at `/_emdash/admin`. The menu has four folders, and a page of its own for what you open most:

- **Overview**: what is live, what needs attention, what ends within 14 days, and one form that books everything at once.
- **Sales**
  - **Requests**: what sponsors asked for on a site's own page, to book as a draft or decline.
  - **Deals**: where each one stands, from a request to its last payment, and what waits for you.
  - **Sponsors**: who they are for. Two sponsors who sell the same kind of thing are never on one page together, once you say what they sell.
  - **Packages**: what a site offers sponsors: some placements for some days, a spot in some issues of a newsletter, or both, on every page, some, or one the sponsor picks, at a price or on request. One can be the whole page, in every placement at once.
  - **Emails**: what is written to your sponsors, to send, change or leave, once a site has emails on.
- **Delivery**
  - **Orders**: what was agreed with a sponsor. Only an Authorized order runs. Pausing one stops it on every site. A draft can hold its days until a date. An order takes a payment link, keeps the payments you record and says what is owed, and is renewed in one step. It can have the whole page, so that no other sponsor shows beside it. Each has two private links for its sponsor: one with only results, to pass on, and one that shows where the booking stands.
  - **Flights**: a creative of an order in one placement, or a few that take turns, for some days, with a share of voice or splitting what others leave, on every page or only some, on every device or only some, everywhere or only in some countries, and at all hours or only on some weekdays and hours.
  - **Creatives**: the messages readers see.
  - **Test a request**: ask as a page would, and see why each flight wins or loses.
- **Inventory**
  - **Sites**: your websites. A site's page has the script and slots to put on the website, the pages and targeting its flights can be for, and the UTM tags its ads' links get.
  - **Placements**: where ads can go. A placement says how often it was asked for an ad in the last 30 days, and how many were served and seen.
  - **Newsletters**: their issues, how many sponsors each takes, and who is in it. You send the newsletter with your own tool; this keeps what is sold, makes the ad to paste in, and counts clicks on its link. An order can have sponsored posts and podcast episodes too, each with a tracked link of its own.
  - **Availability**: how much of each placement is sold, on hold and left, this month and next, and what ends soon.
- **Reports**: each placement from request to click, and a file for each sponsor.
- **Server**
  - **People**: who else can sign in, and what each can do on which sites.
  - **Connections**: take payments through your Stripe account, tell a CRM or your bookkeeping when a request arrives or an order changes, or let a spreadsheet read your results, orders and payments. See [docs/connections.md](docs/connections.md).
  - **Claude**: how to let Claude run the ad server with you.
  - **Backup**: everything in one file, how to make a new server from it, and how this one gets updates and goes back. See [docs/backup.md](docs/backup.md). It also brings your records from the FreeWP Flight plugin or Revive Adserver. See [docs/importing.md](docs/importing.md).
- **Settings**: EmDash's own, such as the email test and how you sign in.

The pencil below the menu hides pages you don't use, and changes their order.

[docs/implementation.md](docs/implementation.md) is the guide for the website's side: slots, targeting, the JavaScript API and its events.

## Letting sponsors ask by themselves

A site can have a page for sponsors at `/<site>/sponsor`. It is off until you turn it on in the site's screen, after adding a package. Link to it from your website.

Turning it on also opens the media kit at the server's own address: your packages, what your placements did lately if a package says so, and an ad to try in place, which goes along to that page. With several sites, `/?site=<site>` is the address of each. While you are signed in, `/media-kit` shows what visitors see, and sites that aren't open yet.

1. A sponsor picks a package and a first day, writes an ad and sends it. A package can take a picture too, for an image ad or a banner. They need no account.
2. It waits under Requests, and its picture stays private until you book it. Booking it makes the sponsor, the ad, the order and its flights as a draft. Nothing runs until you authorize the order.
3. The sponsor keeps a private link that shows your answer and, once the ad runs, its results. It becomes the order's own link, which you can replace or turn off on the order's screen.
4. On that page they approve their ad or ask for a change. A change waits for you on the ad's screen, and never goes live by itself.

A site can have terms that a sponsor accepts before sending. What they agreed to is kept word for word, for you and on their private page.

To let sponsors pay on their private page, connect your own Stripe account under **Connections**. The order then says by itself that it is paid, and a package can go live once it is. [docs/payments.md](docs/payments.md) has the steps. Without Stripe, an order can have a link to where you take payment, such as PayPal, and its sponsor sees it until the order is paid. A sponsor can't ask for days when the package's share of voice is already sold. A request holds no days until you book it, and then for 14 days unless you choose otherwise.

[docs/privacy.md](docs/privacy.md) says what the server keeps about sponsors and readers and for how long, with words for your privacy policy.

### Emails

The Overview always shows what needs you. To have the administrators emailed too, about a new request, an ad that should run and doesn't, a website or placement that stopped asking for ads, a sponsor's answer about their ad, an order that ends soon, and on Mondays a summary of what waits for you:

1. In Cloudflare, open Compute, Email Service, Email Sending, and choose **Onboard Domain**. The domain has to use Cloudflare's DNS. Look at the records before you agree: if the domain has no DMARC record, Cloudflare adds one that tells mail servers to reject any mail from it that isn't authenticated. Other services that send from that domain need to be authenticated first.
2. In the Worker, open Settings, Build, Variables and secrets, and add `EMAIL_FROM` with an address on that domain, such as `ads@example.com`. It is a build variable, not a runtime one.
3. Deploy again, then send yourself a test under Settings, Email in the admin.

Sending to people outside your Cloudflare account needs the Workers Paid plan. Any other mail service works too, through EmDash's SMTP settings or an EmDash email plugin. With emails on, EmDash can also send invitations and sign-in links.

Once that works, a site can email its sponsors too. It is off until you turn it on in the site's screen, where you also give the address their answers go to:

- **What they get**: their request was accepted or declined, their ad waits for a yes, a payment is due within a week or late, and their ad is live.
- **Who sends it**: you, after reading each one under Emails, or the server by itself, half an hour after writing it.
- **Results** are chosen on each order: every week, every month or once at the end. They go by themselves, also when the rest is off, and the weekly and monthly ones have a link that stops them. The site still needs an address for answers.
- **Who they are from**: "EmDash Flight Server", unless you add a build variable `EMAIL_NAME` with a name of your own.

An email that can't be sent is tried again, and then the administrators are told. One that comes back later isn't noticed: the next one to that address is refused, and the Emails screen says why.

## With Claude

Flight adds its tools to EmDash's MCP server at `/_emdash/api/mcp`: read every record and report, find out why an ad isn't showing, answer a sponsor's request or a change they want to their ad, read and send emails to sponsors, see what is free, book, renew, record a payment, save, pause, delete, make a preview link, and read, replace or turn off an order's private links. An administrator turns them on under Plugins, and connects Claude with that address and their own sign-in. Claude gets Flight's tools and the media library, not the rest of the admin. That includes deleting from the library, except a picture that an ad uses. A booking is a draft until its order is authorized, a repeated booking is made once, and every change is logged as made through MCP.

## Local development

```bash
pnpm install
pnpm dev
```

Open http://localhost:4321/_emdash/admin and finish the setup. A local server asks for no setup code.

```bash
pnpm test        # rules, tokens, limits and records
pnpm typecheck
pnpm proof       # against a running dev server: exact counts, a pause, timing
pnpm load        # against a running dev server: how many readers it keeps up with
```

## Deploying changes

Connected to GitHub, Cloudflare builds and deploys each merge to your default branch, with `npm run build` and `npm run deploy`. A server set up before version 0.10.0 has `npx cf build` and `npx cf deploy --prebuilt --force` instead, which works as well. If yours has a deploy command of its own under Settings, Build, check that it has `--force`: without it, Cloudflare refuses the next deploy after any change in its dashboard, such as adding `SETUP_CODE`. Your databases, storage and secrets stay as they are. Other settings changed in the dashboard go back to what `cloudflare.config.ts` says. Other branches get a build without a database: it shows that a branch builds, and can't be opened. More is in [AGENTS.md](AGENTS.md).

## Getting later versions

Your copy looks for a newer version once a day and offers it as a pull request, merged with your own changes. Nothing changes until you merge, and you can go back. You can also let new versions install by themselves, a few days after they come out. [docs/updating.md](docs/updating.md) has the details, and [CHANGELOG.md](CHANGELOG.md) says what each version changes.

## Contributing and security

Issues and small fixes are welcome; for anything larger, open an issue first. [CONTRIBUTING.md](CONTRIBUTING.md) says how to work on it. Report security problems privately, as [SECURITY.md](SECURITY.md) says.

## License

[MIT](LICENSE).
