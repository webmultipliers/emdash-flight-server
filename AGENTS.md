This is EmDash Flight Server, an ad server for any website. It runs on Cloudflare Workers and uses EmDash, a CMS built on Astro, for its admin. It has no content of its own: its own address explains it, from its records: a media kit for visitors, and a guide for whoever is signed in.

The product is "EmDash Flight Server" and its slug is `emdash-flight-server`. "Flight" is the short name, for its part of the admin and in running text. Never change the Worker's name in `cloudflare.config.ts` on a server that is running: a deploy would go to a new, empty Worker.

## Commands

```bash
pnpm install
pnpm dev              # Start the Astro dev server
pnpm format           # Lay out the code and point out mistakes
pnpm test
pnpm typecheck
pnpm playground       # Build the playground into dist-playground
pnpm usable           # Check each kind of ad there for accessibility, light and dark
pnpm website          # Build the project's website, the playground included, into dist-website
npx emdash types      # Regenerate TypeScript types from a running site
```

The admin UI is at `http://localhost:4321/_emdash/admin`.

## Key Files

| File                    | Purpose                                                                       |
| ----------------------- | ----------------------------------------------------------------------------- |
| `astro.config.mjs`      | EmDash's setup: database, storage, the Flight screens and what the menu hides |
| `cloudflare.config.ts`  | The Worker's databases, bucket, trigger and rate limit                        |
| `wrangler.jsonc`        | What the Deploy button reads, to ask for the setup code. Not what a server deploys from |
| `seed/seed.json`        | What a new installation starts with: a title, and no content types            |
| `src/live.config.ts`    | EmDash loader registration (boilerplate, needed even without content)         |
| `src/pages/`            | The server's own address (`/`), the guide's other pages and `/media-kit`      |
| `src/docs.ts`           | `README.md`, `CHANGELOG.md` and `docs/` as pages of the guide                 |
| `src/guide.ts`          | Who may open the guide                                                        |

## Flight

Flight decides what shows in the sponsored placements of other websites, and counts it. It is in `src/flight/`. EmDash gives it sign-in, users and the frame its screens sit in; its records are its own, in a database of its own, and none of them are EmDash content types.

The records: a **site** has **placements**. A **sponsor** has **creatives** (what readers see) and **orders** (what was agreed). A **flight** puts a creative of an order, or a few that take turns, in one placement, for some days, in a tier. A **mention** is an order's sponsored post or podcast episode, with a tracked link. A **prospect** is someone to pitch. A **package** is what a site offers sponsors, a **code** takes something off its price, and a **request** is what one asked for; booking a request makes the records it needs, as a draft.

| File                          | Purpose                                                                                         |
| ----------------------------- | ----------------------------------------------------------------------------------------------- |
| `src/worker.ts`               | The Worker. Flight's public addresses are answered before EmDash sees the request               |
| `src/flight/trigger.ts`       | What the Worker's trigger does each minute, and what once an hour                               |
| `src/flight/jobs.ts`          | Whether each of those jobs still works: when it last did, and telling the operator once when one stopped |
| `src/middleware.ts`           | Opens the admin on Flight, gives each person their menu (`menu.ts`), answers with a sponsor's file, limits what a connecting app can ask for, and answers with the backup and takes one, takes a file to import, and takes and shows an HTML ad |
| `src/menu.ts`                 | What each person's menu leaves out, and replacing the one a server before 0.28.0 kept. Pure      |
| `src/install.ts`              | Lets the admin be installed as an app, by adding its lines to EmDash's page. Its icons and manifest are in `public/flight/` |
| `src/setup.ts`                | Keeps a new installation closed to anyone without its setup code                                |
| `src/flight/router.ts`        | The public addresses: `GET /<site>/flight.js`, `POST /v1/decide`, `POST /v1/count`, `POST /v1/answer`, `POST /v1/reached`, `POST /sold/<address>`, `POST /v1/preview`, `POST /v1/pick`, `POST /v1/report`, `GET /v1/image/<key>`, `GET /v1/film/<key>`, `GET /v1/html/<code>`, an email's picture and link `GET /v1/e/<site>/<placement>/img` and `/go`, the tracked links `GET /go/<key>`, the files other tools read `GET /data/<key>/<file>`, the API `/api/v1/<call>`, `GET /v1/version`, `GET /v1/here`, the page that names a site's sponsors, a proposal's page `GET /proposal/<key>`, an invoice's `GET /invoice/<key>`, an order's public results `GET /shown/<key>`, a political ad's notice `GET /notice/<key>`, the page that stops results `/stop/<key>`, the five sponsor pages, `/account`, and the scripts under `/v1/` where they aren't files |
| `src/flight/schema.ts`        | The tables in `FLIGHT_DB` (a D1 database of its own) and their migrations                       |
| `src/flight/engine.ts`        | How a request is split between flights, pure, and the only copy                                 |
| `src/flight/advertise.ts`     | The "Advertise here" ad, opening the page it leads to, and hiding the first steps on the Overview |
| `src/flight/fills.ts`         | What a placement shows when nobody bought it: its steps in words, and how each is counted. Pure  |
| `src/flight/mail.ts`          | Ads in emails: the picture an email asks for and where its link goes, which ad a reader gets and still gets after a share changed, their counts, and the tag for each mail service |
| `src/flight/together.ts`      | One read for many who ask at the same moment, that nobody waits for longer than a moment. Pure  |
| `src/flight/ads.ts`           | The ads of one flight, and how often each takes its turn. Pure                                  |
| `src/flight/consent.ts`       | Whether a reader lets in the companies whose code an ad has: what the script says, what an ad needs, and the words about it. Pure |
| `src/flight/inside.ts`        | What some ads hold several of, such as cards: as one list in a column, as fields of a form, and in words. Pure |
| `src/flight/days.ts`          | An ad that says something else from a day on, and one that counts down to a day. Pure |
| `src/flight/limits.ts`        | What an ad's words, pictures and links can be. Pure |
| `src/flight/acts.ts`          | What readers did in an ad besides opening it, such as pressing its second card, as totals |
| `src/flight/poll.ts`          | An answer to a poll, and how others answered |
| `src/flight/film.ts`          | Films and recordings: reading captions, how long a file is, and what is wrong with one. Pure |
| `src/flight/client/kinds.js`  | What draws the kinds of ad that are more than words and a picture. `flight.js` loads it when a page gets the first one |
| `src/flight/client/places.js` | Puts ads between the items of a list, at the window's edge and over the page as a reader leaves, and lets readers close the last two. `flight.js` loads it only where a placement goes there |
| `src/flight/client/try.js` | The buttons of the request form that open the website with the ad in its place, and hand it to that window |
| `src/flight/client/draft.js` | Shows that ad on the website: asks the window that opened the page for it. `flight.js` loads it only for such a link |
| `src/flight/positions.ts` | Where a placement goes: the words for it, whether it needs an element, and which takes house ads only. Pure |
| `src/flight/formats.ts`       | What each kind of ad is, in one list: its words, what it needs so that everyone can use it, its picture for dark pages, the most it may cost, and an example. Pure |
| `src/flight/creative.ts`      | The limits of an ad's words, what a website is told about one, and what is wrong with it         |
| `src/flight/pages.ts`         | Page addresses and targeting keys, and which pages, devices and spaces a flight is for          |
| `src/flight/countries.ts`     | Countries, as they are typed and as Cloudflare says them. Pure                                  |
| `src/flight/regions.ts`       | Regions and cities, the same way. Pure                                                          |
| `src/flight/topics.ts`        | The tags a page has for search engines, as topics, as the script reads them too. Pure          |
| `src/flight/languages.ts`     | The languages of pages, as they are typed. Pure                                                 |
| `src/flight/decide.ts`        | Reads one placement's candidates and answers                                                    |
| `src/flight/inspect.ts`       | Test a request: why each flight wins or loses, by the rules a real one runs                     |
| `src/flight/trial.ts`         | Try a change: how a day that is over would have been split with another booking or share, by asking the audit twice. It only reads |
| `src/flight/drawn.ts`         | What was decided for a flight with a goal and isn't served yet, for some minutes, so that a rush doesn't pass the goal |
| `src/flight/count.ts`         | Checks a count and adds it to the day's totals                                                  |
| `src/flight/sums.ts`          | What each ad did in all, added up once a day, so that nothing reads a row for each day           |
| `src/flight/body.ts`          | Reads what a stranger sent, and stops where it is too long                                      |
| `src/flight/bots.ts`          | Which bots say what they are, so they aren't counted. Pure                                      |
| `src/flight/networks.ts`      | Which networks belong to hosting companies, so that reports can say how many showings came from there. Pure |
| `src/flight/links.ts`         | An order's two private links: results only, and where the booking stands                        |
| `src/flight/utm.ts`           | The UTM tags a link gets, and what they are filled in with. Pure                                |
| `src/flight/key.ts`           | The key those are signed with, and replacing it, and a sponsor's name for readers' browsers      |
| `src/flight/tokens.ts`        | The signed tokens a count must carry                                                            |
| `src/flight/sites.ts`         | A site as it is read from its row, and whether a page's domain is one of its own                |
| `src/flight/styles.ts`        | A site's own CSS on the pages sponsors see: what it can't hold, because it would load something. Pure |
| `src/flight/words.ts`         | What sponsors read, in the language of their site: `` t`…` `` for a sentence, `asWords()` for a list of them, and the languages there are. Pure |
| `src/flight/speaking.ts`      | Whose language it is while a page or an email is made, and loading its words. Server only       |
| `src/flight/words/`           | The translations, one file for each language, by the English sentence                           |
| `src/flight/time.ts`          | Days and clocks in a site's time zone                                                           |
| `src/flight/today.ts`         | What day it is at the site, placement or order something is about. Pure                         |
| `src/flight/sender.ts`        | A sender's address, shortened, for the limits                                                   |
| `src/flight/orders.ts`        | An order's kinds, statuses and payment states, which tiers each kind allows, and money          |
| `src/flight/prices.ts`        | What each line of an order costs: a flight, or a mention, whether it is paid, traded or free, and whether those prices add up and so count. Pure |
| `src/flight/load.ts`          | Reads what one screen, tool or job needs, with whatever those records name, and the pages and search of lists |
| `src/flight/views.ts`         | Saved views: how someone left a list, under a name, for themselves or everyone                   |
| `src/flight/labels.ts`        | Tags and the operator's own fields, on sponsors, orders and creatives. Pure                      |
| `src/flight/many.ts`          | One change to several records: what each would be, or why it can't, and writing them all in a few statements |
| `src/flight/screens/find.ts`  | What the search of the whole admin finds and offers, in words. `search()` in `load.ts` finds it. Pure |
| `src/flight/staff.ts`         | Who isn't an administrator: the jobs, what each sees and changes, and refusing the rest          |
| `src/flight/notes.ts`         | Notes on a record for whoever works here: who can write, read, finish and delete one, and telling the colleague one is for |
| `src/flight/activity.ts`      | What everyone changed, from the change log, for whoever looks                                    |
| `src/flight/templates.ts`     | Templates: what is kept of a package, an ad, terms or an email, what one puts in a form, and files of them |
| `src/flight/scope.ts`         | Which records belong to a site, in SQL, for people who work on some sites only. Pure             |
| `src/flight/store.ts`         | Reads, checks and saves every record, with the change log; `standing()` says what a flight does |
| `src/flight/availability.ts`  | Which days are sold and which bookings clash, by putting them through `engine.ts`. Pure          |
| `src/flight/calendar.ts`      | The calendar on the Availability screen: its months and quarters, its rows and what a day holds. Pure |
| `src/flight/clicks.ts`        | Tracked links: where one goes, which clicks look like a person's, and adding them up            |
| `src/flight/billing.ts`       | Renews an order, and records its payments                                                       |
| `src/flight/credits.ts`       | Credit: what a sponsor is owed for a booking that fell short, as lines that are never changed, and using it once |
| `src/flight/earned.ts`        | What orders earned in each month, closing a month that is over, and the corrections after that |
| `src/flight/moved.ts`         | What a change moved, as data beside its sentence in the change log, for the audit and what was earned. Pure |
| `src/flight/invoices.ts`      | Invoices and credit notes: the next number, the words that never change, their private links and their page |
| `src/flight/shares.ts`        | What other people are due of what orders earned: who has which percent of a placement or package from when, and splitting a month |
| `src/flight/books.ts`         | Files for QuickBooks Online and Xero: a month's journal and its invoices, with the operator's own names of accounts |
| `src/flight/pay.ts`           | Payments through the publisher's own Stripe account: the key, a sponsor's way there and back, and what the trigger finds |
| `src/flight/stripe.ts`        | What is asked of Stripe's API, and its answers in our words. Nothing else talks to Stripe        |
| `src/flight/deals.ts`         | Where each deal stands, from its request or order, and what waits for the operator. Pure        |
| `src/flight/watch.ts`         | The hourly look for ads that stopped and orders that end soon                                   |
| `src/flight/look.ts`          | The daily look at each ad that runs: whether its pictures and files are still there and its links open, a few ads an hour |
| `src/flight/found.ts`         | What that look found, by the key of each thing, and the words about it. Pure                    |
| `src/flight/summary.ts`       | The weekly email with what waits for the operator                                               |
| `src/flight/address.ts`       | The server's main address, which is EmDash's Site URL, and saying in the admin that this isn't it |
| `src/flight/own.ts`           | A site's own address: what is answered there in another way, and whether an address leads to this server |
| `src/flight/usage.ts`         | How much of a Cloudflare plan the server used, as an estimate, and telling the administrators before a limit |
| `src/flight/pulse.ts`         | Whether a website or placement went quiet, or has far more traffic than usual, against the last week |
| `src/flight/sight.ts`         | Whether the ads of a placement are still seen, against its own last weeks, once a day           |
| `src/flight/worn.ts`          | Whether readers click an ad far less than in its first days, for its screen                     |
| `src/flight/approvals.ts`     | What a sponsor says about their ad: a yes, or a change in up to three versions that waits for the operator, and using some of them |
| `src/flight/talk.ts`          | What a sponsor and the operator write to each other under an ad, and the one story of it both read |
| `src/flight/amend.ts`         | What a sponsor changes in a running order: its price, whether it takes a part from anyone, making it all or not at all, and the operator's answer |
| `src/flight/changing.ts`      | The page where they do, and what the page of their booking says about it                        |
| `src/flight/versions.ts`      | The page that shows those versions side by side on the website, on a phone and a computer. Pure |
| `src/flight/letters.ts`       | Emails to sponsors: which there should be, their words, and sending them                        |
| `src/flight/returned.ts`      | Emails to sponsors that came back later, as Cloudflare's queue tells it                         |
| `src/flight/sending.ts`       | The kinds of those emails and the choices for them, for `store.ts` and the screens              |
| `src/flight/connections.ts`   | Other tools: messages to them about requests and orders, signed, and who can read what          |
| `src/flight/api.ts`           | The API: the keys of other programs, what each may call, and Claude's tools over HTTP for them |
| `src/flight/feeds.ts`         | Orders, requests, payments and results as flat rows, for those messages and for the read-only addresses |
| `src/flight/backup.ts`        | Everything in one file, and an empty server made from one                                       |
| `src/flight/import.ts`        | Bringing another ad server's records or a spreadsheet's bookings here: keeping what a file says, importing it, its pictures, and undoing it |
| `src/flight/imports/`         | Reading those files (`revive.ts`, `google.ts` for a report of Google Ad Manager, `paved.ts`, and `sheet.ts` for a spreadsheet and what is asked about it) as one shape (`source.ts`), where placements of a file without websites go (`places.ts`), and what it all becomes here (`plan.ts`). Pure |
| `src/flight/leave.ts`         | The other way: SQL for a new Revive, and what of the records it can't hold                       |
| `src/flight/zip.ts`           | Writes and reads that file. Pure                                                                |
| `src/flight/report.ts`        | Results by day, a sponsor's file (CSV) and what orders are worth                                |
| `src/flight/pricing.ts`       | What a package costs on some days, rule by rule, and the price that is suggested to the operator. Pure |
| `src/flight/client/price.js`  | Says that price in the request form as days are chosen, from the server's answer               |
| `src/flight/outcomes.ts`      | What came of the clicks, as totals of a day: sales a sponsor's system reports, and what the page behind a house ad says |
| `src/flight/figures.ts`       | Numbers an operator adds to an order's results, apart from everything that is counted |
| `src/flight/political.ts`      | Political ads: what their public notice has to hold, what is missing in one, and the words of their label. Pure |
| `src/flight/notice.ts`        | That notice, as a page and as JSON |
| `src/flight/showcase.ts`      | The public page of an order that is over: asking its sponsor, their yes to the exact words, and taking it down |
| `src/flight/goals.ts`         | What a site's own ads can lead to, and the mark their links get so that the page can say so. Pure |
| `src/flight/traffic.ts`       | What part of a placement's traffic each listed page, topic and word had, from one question in ten |
| `src/flight/past.ts`          | A placement beside the usual one of its site, and what a package's share of the last 30 days came to. Pure |
| `src/flight/audit.ts`         | Whether a booking got the share it was sold, day by day, and why not. Pure, but for reading what it needs |
| `src/flight/preview.ts`       | Preview links: one creative in place, before it is live                                         |
| `src/flight/pick.ts`          | Choosing a placement's spot by clicking on the website: the link, and the spot until it is approved |
| `src/flight/reports.ts`       | What readers report about an ad: one of a few reasons for a showing, kept as totals, and telling the operator |
| `src/flight/client/why.js`    | What a pressed label opens: who the ad is from, the reasons to report it, and hiding its sponsor. `flight.js` loads it only then |
| `src/flight/client/pick.js`   | What the page opened with that link runs. `flight.js` loads it only there                       |
| `src/flight/shell.ts`         | What every page for sponsors and readers is written in: its head, its look and a site's own, and escaping |
| `src/flight/sponsor.ts`       | The pages a sponsor opens: a site's packages and form, and the private pages of one request or order |
| `src/flight/accounts.ts`      | Sponsors' accounts: who has one, for which sponsors, what each opens, and the links they make a passkey with |
| `src/flight/signin.ts`        | Signing in to one with a passkey, and making, adding and removing them                          |
| `src/flight/portal.ts`        | Their pages under `/account`, over the same pages as the private links                          |
| `src/flight/client/account.js` | Asks the browser for that passkey                                                               |
| `src/flight/named.ts`         | The page where a site tells its readers who sponsors it, and how ads are labeled and counted     |
| `src/flight/kit.ts`           | The media kit visitors see at the server's own address, and `client/kit.js`, which draws the ad as it is typed |
| `src/flight/handbook.ts`      | The guide to this very server, for whoever is signed in, with a section for each sponsor        |
| `src/flight/check.ts`         | Looks at one page of a website for its script and slots, for the guide to a first ad (`screens/guide.ts`) |
| `src/flight/needs.ts`         | What an order's ad still waits for: one list for its sponsor, the operator and the reminder. Pure |
| `src/flight/spots.ts`         | Weak spots in an ad, pointed out before it is approved. Pure                                    |
| `src/flight/follow.ts`        | Whether an ad's link opens, and which addresses may be opened to find out                       |
| `src/flight/html.ts`           | HTML ads: reading a zip, keeping the code (`ad_code`) and its files, and the page their frame gets |
| `src/flight/client/frame.js`  | What runs first in that frame: the link, and telling the page that the ad is there, its height and its clicks |
| `src/flight/bare.ts`          | Takes out what a camera wrote in a picture, such as where it was taken. Pure                     |
| `src/flight/pictures.ts`      | The pictures sponsors send: reading one, keeping it private, and its way to the media library   |
| `src/flight/shelf.ts`         | What a sponsor can use again: the pictures they keep, and the words of their ads that ran       |
| `src/flight/client/cut.js`    | Cuts one picture into every size in the request form, before it is sent                         |
| `src/flight/requests.ts`      | Checks and keeps a request, and books, declines or deletes it                                   |
| `src/flight/proposals.ts`     | Proposals: what is offered to one sponsor, written down once, its private link and its page        |
| `src/flight/prospects.ts`     | Prospects: who the operator wants to pitch, following up, becoming a sponsor, and their end       |
| `src/flight/agreements.ts`    | Insertion orders: what an order says to its sponsor, line by line, asking them to accept it, and keeping the exact words |
| `src/flight/waiting.ts`       | The waiting list for days that are taken: joining it, whose turn it is when they come free, and its end |
| `src/flight/alerts.ts`        | Emails to the administrators: added with what they are about, sent by the trigger                |
| `src/flight/screens.ts`       | Which screen a place is, and what the admin's menu calls it. The screens, as Block Kit, are in `src/flight/screens/`, one file each. All pure |
| `src/flight/plugin.ts`        | What happens when something on a screen is pressed or saved                                     |
| `src/flight/tools.ts`         | The tools Claude and other MCP clients call, over the same functions as the screens             |
| `src/flight/library.ts`       | The media library's pictures that ads can use, and which ads use one                             |
| `src/flight/repairs.ts`       | What old records need before this version reads them right, tried until it is done                |
| `src/flight/updates.ts`       | Which version this is, the daily look for a newer one, how far back a server can go (`BACK_TO`), and what the Version screen can ask for |
| `scripts/update.mjs`          | Merges a newer version into a copy, as a branch or a pull request, or by itself (`docs/updating.md`) |
| `scripts/version.mjs`         | Does what the Version screen asks for, from an issue in the copy's repository: a version, newer or older, or what happens with new ones |
| `updates.json`                | Whether a copy installs updates by itself: `automatic`, off here and always. With an `address` in it, the daily run also asks the server there how it is (`lookIn()` in `scripts/update.mjs`). A copy that stays on its version has `"stay": true` in it too |
| `src/flight/client/flight.js` | The script a website loads. Plain browser JavaScript, sent without its comments and spaces      |
| `scripts/smaller.mjs`         | Takes those out when the server is built, and puts out those that are the same everywhere as files. The tests run what it makes |
| `scripts/menu.mjs`            | Puts Flight's pages first in the admin's menu, by changing EmDash's code as the server is built |
| `src/flight/places.ts`        | The admin's pages (`PAGES`) and the shape of a place. Pure, because the admin in the browser reads it too |
| `src/admin/index.tsx`         | Flight's pages in the admin, in React: gets a screen's blocks from the server, sends what is pressed, and remembers how a list was left |
| `src/admin/Blocks.tsx`        | Draws those blocks. What isn't drawn here is drawn by EmDash's own Block Kit                    |
| `src/admin/answers.ts`        | What is still said of a save that answers after something else was pressed. Pure                  |
| `src/admin/Find.tsx`          | The window that finds any record or page, and the admin's keys. `keys.ts` holds their rules, pure |
| `src/admin/Table.tsx`         | The table of every list, made of Kumo's parts. `table.ts` holds its rules, pure                 |
| `src/admin/Calendar.tsx`      | Draws that calendar, for `Blocks.tsx`                                                            |
| `src/admin/Form.tsx`          | Every form, made of Kumo's fields. `form.ts` holds its rules, pure                              |
| `src/admin/admin.css`         | How it all looks: lists, the colors of states, forms                                            |
| `scripts/tour.mjs`            | Takes the pictures of `docs/tour.md`: types a made-up sponsor into an empty dev server, from prospect to renewal, and opens eleven of its screens. Run it again when one of them changes |
| `scripts/graphics.mjs`        | Draws the charts and drawings of the README and the guides into `docs/graphics`, light and dark, from the server's own rules and the tables of `docs/costs.md`. Run it again when one of those changes, or when the words in a drawing aren't true any more |
| `scripts/proof.mjs`           | Counts 1,000 showings, pauses an order during traffic and times decisions, against a dev server (`pnpm proof`) |
| `scripts/preview-output.mjs`  | Puts a branch's build where Cloudflare's preview finds it. Never on main                       |
| `playground/`                 | The public page where someone buys a made-up ad and watches a day decide it: `story.ts` has the records and readers (pure), `website.ts` the made-up website, `drawings.ts` its pictures, `main.ts` the page. `gallery.ts` is a second one, with every kind of ad side by side and the places they can go, and `kinds.ts` is what both show (pure). They are pages of the website |
| `website/`                    | The project's public website: the home page, the guides, the sitemap and `llms.txt`, made with Astro. `scripts/website.mjs` builds it and checks every link, and `pages.yml` puts it on GitHub Pages |
| `scripts/usable.mjs`          | Opens each kind of ad in the built playground and its gallery, on a light page and a dark one, and checks it with axe (`pnpm usable`) |
| `scripts/load.mjs`            | Measures how many readers a dev server keeps up with (`pnpm load`)                              |

A new format is an entry in `KINDS_OF_AD` (`formats.ts`) and a function that draws it in `client/kinds.js`, which only the pages that get one load; each placement says which ones it takes. Everything else about a kind is asked of its entry with `formatOf()`, never by its name. `tests/formats.test.ts` fails when a part of the entry is missing, `tests/workerd.test.ts` when a showing writes more rows than it says, and the table in `docs/costs.md`, the playground's examples and its gallery are made from it. A new place for an ad goes in `PLACES` (`playground/kinds.ts`) too, which a test asks for.

A new field needs a migration in `schema.ts`, its check in `CLEAN` (`store.ts`) and its input in `fields()` (`screens/forms.ts`).

## Rules that break things

By subject. Read the ones for what you change.

### The product and its releases

- It is an ad server for any website. Nothing here may assume a CMS, a theme or one customer's site, and no migration adds a record: every site is set up in the admin.
- This repository is a template, and at least one live server deploys from it. No account's ID, address or secret goes in it. The databases, bucket and session store have no names in `cloudflare.config.ts`, so that two installations in one account never share data; a deploy keeps what the Worker is already bound to. Never rename those bindings: a deploy would start empty.
- Copies of this template update from its releases. A pull request that changes what a server does raises `version` in `package.json` and adds a `## x.y.z` section to `CHANGELOG.md`, in words for someone who runs one, with anything to do by hand. Merged, it is released as a tag (`release.yml`). A tag is never moved or deleted: every copy at that version merges from it. In a copy, leave `version` alone.
- Some servers install releases by themselves, three days after they come out (`daily()` in `scripts/update.mjs`): what was proposed on an earlier day first, or releases that come every day would never be installed. Each version in the changelog is released on its own, or the Version screen offers one that doesn't exist. A step that every operator has to do by hand starts its line in `CHANGELOG.md` with `- **By hand:**`, and such a release waits for them. To withdraw a bad release, mark it as a pre-release on GitHub, and release a fix.
- Servers go back too, to any version from `BACK_TO` (`updates.ts`) on. Stored data only grows, so an older version runs with it, but it must also make sense of it: raise `BACK_TO` to the version being released when an older one would show or count something wrong. A test fails when EmDash brings changes to its own database, because an older EmDash has to start with those as well.
- Two more lines in `CHANGELOG.md` are read by the Version screen. `- **Security:**` starts a fix that someone on an older version should know they lack. `- **Going back:**` starts what someone loses who goes back to before this version. Say them as they read there: "HTML ads don't show in an older version."
- The Version screen's buttons only open an issue with a title (`titleFor()`), and `scripts/version.mjs` takes exact titles, from people who can change the repository. Copies keep the script of the version they run, so a title never changes. The server never gets a key to GitHub.
- The Update and Version workflows run their scripts without installing anything, so what they import from `src/` can't import a package.
- An action in a workflow is named by its commit, with its version behind it, because a tag can be moved. To take a newer one, change both: `tests/deploy.test.ts` refuses a tag. The review of new packages (`checks.yml`) runs only in this repository, because a private copy on a free plan can't have it.
- An update can't change a copy's workflows, so `update.yml` and `version.yml` only start their scripts, and `lint`, `test` and `typecheck` in `package.json`, which a copy's `checks.yml` runs, keep their names. A copy's own changes merge line by line: don't move or reformat files without a reason.
- `tests/fixtures/explain.json` holds cases for the deciding rules.

### Setup and deploys

- Until there is an administrator, `src/setup.ts` answers every address but Flight's own, whatever the address is, and limits how often a code can be tried. Don't make it match addresses. It is off in development.
- A deploy needs `--force`. The databases have no IDs in the config, so after any change in Cloudflare's dashboard `cf deploy` takes them for a conflict and stops. With it, the bindings are still inherited and secrets kept.
- `SETUP_CODE` isn't declared in `cloudflare.config.ts`: a declared secret has to exist before a deploy, and a server that is set up doesn't need one.
- `wrangler.jsonc` is there only so that Cloudflare's Deploy button asks for the setup code, and for branch previews of copies made with it. It names no database or storage, or the button would make a second set. Servers deploy from `cloudflare.config.ts` with `cf`. `tests/deploy.test.ts` holds the two together.
- A branch preview has no database, bucket, trigger or rate limit (`cloudflare.config.ts`): it proves that the branch builds and uploads, and can't open the site. `cf previews deploy` creates no resources, so real previews would need theirs made first and named by ID.

### Stored data

- Stored data only grows. A migration adds; it never renames or removes a table or column, so the previous version still runs after a rollback. `tests/schema.test.ts` checks it.
- A migration can't fill in a value (`tests/schema.test.ts`). What old records need is one of `REPAIRS` (`repairs.ts`): due after each update and restore, and tried again until it is done, so each has to be safe to do twice.
- A save refuses only what can't be stored or would break another record. Anything else is saved and named as a problem.
- A form's `block_id` ends with the newest change's ID, and `save()` refuses one whose record changed since. A form without it could undo a pause.
- What changes several records goes through `saveAll()` (`store.ts`): one batch, with what else belongs to it before and behind. Behind a write that has to change something comes `must()`, which fails the batch when it didn't. Never save one record after the other and undo by hand. A new record that others name gets its ID from `nextId()`. An action like that goes in `tests/whole.test.ts`, which refuses each of its writes once.
- Archiving hides a record from lists and forms, and nothing else: reports, results pages and links go on. Only what is over is archived, and nothing under an archived record is saved until it is brought back.
- D1 refuses what SQLite takes: more than 100 values in a statement, more than 5 queries joined by `UNION`, and a `LIKE` pattern over 50 bytes. Rows without a limit go in with `insertAll()` (`decide.ts`) or as one JSON value, and a search uses `instr()`. The tests' own database refuses the first two, and `tests/workerd.test.ts` runs what comes near a limit on Cloudflare's own.
- A new table goes in `KEPT` or `LEFT_OUT` (`backup.ts`), and `tests/backup.test.ts` fails until it does. A secret never goes in a backup. A backup only becomes a server with nothing in it, and numbers go on from where they were: a new record never gets a deleted one's. What it takes is up to `MOST_FILE`, and the Backup screen says how big the last one was (`sizeOf()`), without making one.
- An import puts nothing live and emails nobody: what ran comes as a draft, and a flight that loses a limit comes turned off with the reason. What doesn't come is always said. Its records are checked by `clean()` (`store.ts`), so a new rule or field in `CLEAN` holds there too, and another program is read by a new file in `imports/` that returns a `Source`. What a spreadsheet says in a way that can be read two ways is asked, never guessed, and its cells are kept as they are until then.
- What leaves for Revive (`leave.ts`) is written so that `imports/revive.ts` reads it back the same, and what isn't the same is on the list its page shows: `tests/leave.test.ts` holds both. Everything in it is paused or over. A new kind of ad or a new way of aiming needs its line on that list.

### Choosing an ad

- A decision answers with the winning creative and nothing else. Other candidates, tiers, weights and dates never leave the server.
- A flight's first ad is its `creative_id` and the others are in `more` (`ads.ts`): ask `adsOf()` or `holds()`, never `creative_id` alone. The traffic is split between flights first, then `adOf()` draws one of the winner's ads, so more ads never get a sponsor more.
- A sponsorship is sold as a share of voice (`voice`, percent) for some days and pages, and gets that part of whatever traffic there is. `explain()` (`engine.ts`) is the one place the traffic is split: change what an ad gets there, never with a rule of its own somewhere else. Volume isn't what is sold; `rates()` (`report.ts`) says what a flat price came to.
- Who is never beside whom is decided by `apart()` (`engine.ts`), from the owners of what the page shows (`beside`): two sponsors with a category in common, or anyone and an order that has the whole page (`whole`). The placements of a page choose in the order of `inOrder()`, or an ad would lose a part of what it was sold. Categories are read only when a page has more than one ad.
- A `whole` order is drawn once for a page, in its first placement. What it wins there it has everywhere, so its share of voice is a share of pages.
- What shows where nothing is sold is the placement's steps (`fill_1` to `fill_3`, `stepsOf()` in `engine.ts`), which `explain()` takes one after the other. A step that is a tier has flights under a house order (`isFilling()`); a new one goes in `STEPS`, and its words and how it is counted in `fills.ts`. Ask `SOLD()` or `isFilling()` whether a tier is sold, never `tier <> 'house'`. When no step has anything, sponsors with a share have all of it.
- The step `network` is another company's tag: an HTML ad in a house order, for what is left only, off until a placement names it. `dropTags()` (`store.ts`) takes it out of every placement at once, and stays one press.
- A thank-you to sponsors is an answer without a flight (`THANKS_ID`), so nothing about it is counted but how often it was given, in the row a request writes anyway. It names only `listed` sponsors who may stand beside what the page shows (`thanked()` in `named.ts`), in under 1 KB. Those it names count as neighbors of the page's other ads, like any owner.
- Availability has no rules of its own: it asks `explain()`. It only warns and advises, and never changes what a request is answered. Drafts and paused orders hold their days. The page for sponsors says which days are free, never who has the others.
- A goal counts served impressions, and what was decided takes its place in it until it is served or can't be any more (`drawn.ts`; in emails what a Worker counted and didn't write yet). `spentBy()` (`engine.ts`) stops a flight at its goal, and for the day at today's part of it; a message already drawn stays past today's part, which `outBy()` therefore names after everything about the visit: not past its hours, or beside a competitor.
- A flight's hours are whole hours of the week in its site's time zone (`opens()` in `pages.ts`). Decisions, tests of a request and availability all ask it. Availability takes every week as a whole, so it can warn about a short booking that falls between two others' hours.
- A draft holds its days until `held_until`, and `lapsed()` (`orders.ts`) is the one place that says when it no longer does. It never changes what is served.
- A sponsor who may renew first (`renew_days`) has the days after their order kept until `renewsUntil()` (`orders.ts`), as a `Held` with `kept` after the real ones (`holding()` in `availability.ts`). It is no booking: it can't be moved, isn't there without a day (`held(all, "")`), and never changes what is served. A renewal takes its place (`followed`). To sponsors it is a hold like any other, without a name or a reason.
- What a page is has three sources (`pages.ts`): its address, matched in the browser against the site's list (`matcher()`), a listed word in its text (`finder()`), and targeting: what it sets (`topic:cooking`), or else the listed topics among its tags for search engines (`filedUnder()` in `client/flight.js`, and the same in `topics.ts`: change both). Only the keys that fit are sent, never the address or the text. Flights store keys, so a site never renames one.
- Whom a flight is for is in the columns of `AIMS` (`pages.ts`). Whatever copies, compares or reads flights goes through that list and `rulesOf()`, and each limit is one line of `LIMITS_OF`, which decisions, tests of a request and availability all ask. A new one also needs its words in `LABELS`, `FLIGHT_WORDS` (`audit.ts`) and `where()` (`screens/shared.ts`), its place in Test a request (`uses` in `inspect.ts`) and its line in `docs/privacy.md`.
- Where a reader is comes from Cloudflare with each request (`countryIn()` and `nearIn()` in `router.ts`), and the page's language, the kind of visit and the wish for less data from the script, which asks only for what a flight of the site needs. They are used to choose an ad, and are never stored, logged or sent back. A flight that needs one doesn't show where it isn't known.
- `standing()` in `store.ts` says in words what `decide.ts` does. Change both; `tests/records.test.ts` holds them together.
- A new reason in `engine.ts` needs its words in `WHY` (`screens/test.ts`). What stops a request before any flight is looked at, as a site that is off, is `Shut` (`inspect.ts`).

### Consent

- Flight is no consent tool: it asks no reader, keeps no answer and never says that an ad needs no consent. `flight.js` reads the page's own tool (TCF, GPP, or `setConfig({ consent })`) and sends one word (`consent`), which `lets()` (`consent.ts`) judges with Global Privacy Control and the country. It is used to choose and never stored. Anything unclear is a no, and no page waits for an answer.
- What an ad needs (`needs`) follows from its code and from the companies the operator typed. Only `coded()` and `upload()` (`html.ts`) write it, and one from a form or a tool is dropped. `weighAll()` fills it in for old records. A site's script names only the companies of ads that can show on that site (`serveScript()`).
- An ad is held back where its site says so (`holds`), a tag as a step where its placement does (`consent`). `holds` is 2 for a site from before 0.67.0 where nobody has said, and its ads don't wait: an update never stops a sold ad. The Overview says so while such an ad is live.
- A reader's choice as the tools write it goes from the page into an ad's frame after the `#`, so this server never gets it (`choice()` in `client/flight.js`, `client/frame.js`). The frame's sandbox stays as it is.
- A site that waits (`waits`) asks for nothing before a yes: `may()` in `client/flight.js` is the one place that says so.
- A page without ads, such as a member's, is `adFree()` in `client/flight.js`: a meta tag, or `setConfig({ ads })`, which wins. It places no slot, asks for nothing and tells the server nothing, not even that. A preview still shows.

- What only some ads have, such as a picture for dark pages, is a column in `OWN` (`creative.ts`). `served()` leaves it out of the answer where it is empty, so the other ads cost nothing more. A reader's page is dark by what is behind the slot (`onDark()` in `client/flight.js`), never by the device's setting alone.
- What an ad has several of is one list in a column (`SEVERAL` in `inside.ts`), and the first is the ad itself. A new list with pictures or links in it goes in `picturesOf()`, `linksIn()` and `linked()` (`utm.ts`) too, or a picture can be deleted under it, and a link has no tags.
- What an ad says can depend on the day (`days.ts`): ask `asRead()` for its words, or `served()` with a clock, never `title` or `desc` alone where somebody reads them. `creativeProblems()` checks every day of it at once, so no ad stops at midnight by surprise. What ends by itself, such as a coupon's code, is `overOn()`, which `decide.ts` and `standing()` both ask. Nobody but its sponsor and the operator is told what comes.
- What an ad needs so that everyone can use it is `lacks` in its entry (`formats.ts`), and an ad without it doesn't show. So a need that is added to a kind of ad that exists begins as advice in `spots.ts`, and becomes one only in a later release that says so: an update never stops a sold ad.

### Counting

- Everything about a showing counts on the day it was decided, in its site's time zone, however late it comes.
- A banner counts once its picture has loaded. A `seen` or `click` within a second of the answer isn't counted (`count.ts`).
- `flight.js` sends `served` with `seen`, or alone when the page or the ad goes, or after 30 seconds. On a page nobody can see, such as one loaded ahead or in a background tab (`open()`), it asks for nothing and counts nothing as served.
- Where a site turned on `timing`, `seen` waits until the ad leaves view, a click, the page going or `MOST_TIME`, and carries the whole seconds in view. `count.ts` adds them where that `seen` counts (`TIMED`), so once for a showing, in the row written anyway: `seconds`, and `timed` for how many showings they are of, because a message without a time still counts as seen. The average is `inView()` (`report.ts`) everywhere. A later `seen` can be lost with its page, so it stays a switch, off by default.
- `totals` has one row a day for a flight, which names the first ad it counted. `ad_totals` holds what its other ads did, as a part of that row. What each ad did is read from `BY_AD` (`sums.ts`), and nothing else needs it.
- What an ad or flight did in all is `TOTAL()` or `DID()` (`sums.ts`), never a sum over `totals`: a row for each day it ran is billed at every look. `sums` holds the days up to `summed` in `meta`, and the later ones are read as they are. It only repeats what `totals` says, so no backup has it, and a day goes in only when nothing can be added to it any more.
- Reports show what an ad said on each day. `save()` keeps the old words in `creative_words` with every change, and `report()` reads them.
- A site has its own day. Ask `todayIn()` (`today.ts`) for the site, placement or order something is about, never the first site's time zone: near midnight an order would be late or over by another website's clock. A page for one order asks that order's site.
- Whether a booking got what it was sold is said by `audited()` (`audit.ts`) everywhere. It asks `explain()` how each day was split, and knows how a flight and an order were then from what each line of the change log moved (`undone()`). That is data beside its sentence (`moved` of `changes`, `moved.ts`), so whatever writes one of those columns puts `movedIn()` in its line, and `tests/moved.test.ts` tries each way. Only lines from before 0.99.13 are read by their words, so those stay in `FLIGHT_WORDS` and its like. It looks back, and never forecasts. `factsOf()` reads the counts of the audited placements, and of the rest of the website only for who can keep an ad away: rivals and whole-page orders. A new reason that depends on anyone else has to read them there.
- Trying a change (`trial.ts`) has no rules of its own: it is `audited()` with one flight set another way (`tried`), for a day that is over. Without a change it says what the audit says, which a test holds it to. It writes nothing and names no day to come.
- What has been is never said as what will be: `sayShare()` (`past.ts`) always names its days, and says nothing where a share can't be known. No forecast is made anywhere.
- How much a listed page, topic or word was asked for an ad is `partsOn()` (`traffic.ts`) everywhere, always as an estimate, and from the day after it was listed (`since` in the site's list, which `save()` writes). Two of them are never added together, because one page can be both.
- What became of every request in a placement is said by `splitOf()` (`report.ts`): sold, each step, nothing. Asked is counted with the question and served a moment later, so what doesn't add up is said, never spread over the parts. An unsold place gets no price anywhere.
- A placement's questions are tallied up to `TALLIED` times its site's daily limit, because no spending limit of Cloudflare's covers its database. Past it nothing is written, `full` (`report.ts`) says so in Reports, and it is no silence to `takePulse()`. The same holds for a flight's counts (`ROOM` in `count.ts`), an email's (`write()` in `mail.ts`) and a tracked link's. Anything else that a stranger's request writes needs an end too.
- What a reader did in an ad besides opening it is one of `ACT` (`acts.ts`), counted once for a showing by the mark in its token's row, and up to the site's daily limit. There is one row for each act of an ad in a flight, without days, so it never grows with the years. The names are public and only grow. An answer to a poll is one too: readers choose and never write, and which answer of a quiz is right is said only after one (`ownOf()` in `creative.ts` leaves it out). What only a shop knows, how often a coupon was redeemed, is typed (`redeemed`), and is never added to what was counted or shown without who typed it.
- What an ad did is `eachDid()` or `adsDid()` (`report.ts`), never the numbers of the flights it is in: those hold their other ads too.
- What was left out of the counts is said by `leftOut()` (`report.ts`) everywhere. A new reason in `count.ts` needs its words there.
- What came from networks of hosting companies is counted like the rest, and said by `fromHosts()` (`report.ts`) everywhere, always as "at least". The network is looked up in `router.ts` and goes no further: `count()` gets a yes or a no.
- What came of the clicks (`outcomes.ts`) is told by others: a sponsor's system, with a secret, or the page behind a house ad. It is always shown with who says so, is never matched to a reader or a click, and goes in no rate, share, price or audit. Of a message only the kind and the number are read. The mark in a house ad's link (`traced()`) is the same for every reader and goes only to the site's own domains. A sponsor's secret is on their private order page and the order's screen, never on the results page, in a tool's answer, the change log or a backup.
- A sponsor's message about a sale can have an `id`. It is kept scrambled (`told_sales`) for a week, with the count or not at all, so that a repeat counts once.
- A number an operator types on an order (`figures.ts`) is shown with whose it is and where it is from, under a heading of its own, and nothing adds it to anything.
- Clicks on tracked links are an estimate, and are never added to what is counted on a website. What looks automatic is shown beside them, never hidden (`judge()` in `clicks.ts`), and what the operator types, such as how many a post reached, is named as theirs.
- A tracked link works for as long as its mention exists, whatever became of the order, because the post stays where it is. So `/go/` redirects also when the sender is over the limit, and only leaves out the count.
- `link_visits` holds a scrambled address, for two hours or so at most. It is never in a backup, a report or a tool's answer.

### Costs and speed

- Each request and each database row read or written is billed, index rows too. A seen text ad costs 3 requests, with the script, and a little over 3 rows written: 1 to decide, 2 to count, and a part of 1 to forget its token, which shares a row with up to 24 others (`rowOf()` in `tokens.ts`). One of a flight's later ads costs one more. A token names its row itself, so the check that a showing counts once stays in the statement that counts it. `docs/costs.md` promises what that adds up to, and `README.md` repeats the sum: change it with them, and say in the pull request what a change adds.
- What is used is known without a row for each ad (`usage.ts`): ads from what is counted anyway, and everything else from what D1 says of each query, added up in memory. So whatever asks the database outside an ad gets it through `metered()`, and a new row that an ad writes goes in `adsSoFar()`. `tests/workerd.test.ts` compares it with the real rows. It says what was used, never what will be.
- Decisions read D1 every time, so a pause works at once. Don't add a cache in front of them. An email's picture is the one exception, for a few seconds (`KEPT` in `mail.ts`).
- Don't turn on Cloudflare's cache in front of the Worker (`cache` in its settings): it keeps pages that don't forbid it, and the admin's don't all say so. A started Worker keeps a site's script for a minute instead (`serveScript()`).
- `/v1/why.js`, `pick.js`, `kinds.js`, `places.js` and `draft.js` are files, which Cloudflare sends before the Worker is asked, with the headers in `public/_headers`. The router answers them too, for `pnpm dev`, and a test holds the two together. A script that is the same everywhere goes in `AS_FILES` (`scripts/smaller.mjs`); a site's own `flight.js` can't.
- The first ad of a Worker that just started waits for two trips to the database: `ready()`, which reads all of `meta`, and the decision. What else a start needs is read from what `ready()` returns, never with a trip of its own.
- What a started Worker keeps between requests is what was read, never the promise of it: a request ends when its reader leaves, and whoever waited for its promise gets no answer. Where many come at once, they share a read through `together()` (`together.ts`), which waits only for a moment. `tests/leaving.test.ts` ends a request at each of its trips.

### On the website

- The page's side is public: the `data-flight*` attributes, `window.flight`, the `flight:*` events and the two POST addresses. Websites depend on them, so they only grow. `docs/implementation.md` is their guide, and `docs/client.md` that of the addresses: change them with it.
- The script writes a creative's words as text, never as HTML, and sets no cookie. It stores two things on the reader's device, and only what the reader pressed, as soon as it is pressed: the sponsors they hid (`unwanted` in `client/flight.js`, under `flight:hidden`), and until the tab closes the placements they closed (`client/places.js`, under `flight:closed`). Anything else that would be kept there is the owner's decision first.
- A reader hides a sponsor only where the site turned on `why`. The answer then names the winner's sponsor by `codeOf()` (`key.ts`), which says no number of ours and outlasts a replaced key, and the script sends the hidden ones back with each question. They are used to choose and never stored: `hidden_totals` only counts how often a flight was left out. It is the last reason in `outBy()` (`engine.ts`), so that it is counted only where the ad could have shown, and the audit names it (`hidden` in `audit.ts`). What the names are made with is in no backup, so a server made from one gives new ones, and what readers hid there shows again.
- An ad isn't replaced while the keyboard is on its link (`hold()` in `client/flight.js`).
- A site styles an ad through CSS variables (`--flight-*`) and named parts (`flight-message::part(box)`: `box`, `label`, `ad`, `picture`, `words`, `icon`, `sponsor`, `title`, `desc`, `link`, `frame`, `preview`, `why`, `notice`). Sites depend on those names, so they never change.
- A link to choose a spot only proposes one, and the page shows no ads while it is open, so nothing is counted. Approving goes through `save()`, for exactly the spot the administrator saw.
- Where a site turns on `why`, an ad's label is a button, still the part `label`, and `client/why.js` is loaded when one is pressed. What it says is true of every ad: it never says a tier, a share or a price. It stays as small as it is: a mark after the label and a few lines of small print over the ad, never a panel that moves the page. A report is one of `REASONS` (`reports.ts`), which only grow, for a token of ours, once: there is no box to type in, because whatever a reader types could be personal. Only totals are kept (`reader_reports`), and the operator is emailed for a flight's first report of a day.
- What goes out, such as an email, a script or a link to copy, has the main address (`address.ts`): `settleAddress()` in the admin, `mainOf()` on a public page, never the origin of a request alone. What someone opens in the admin stays at the address they are signed in at (`openedAt()`).
- A site can have an address of its own (`own.ts`). A link for its sponsors or its website has it: ask `homeOf()` for a site and `homeFor()` for an order, never the main address alone. A link to the admin or an account keeps the main one. The main address can never be a site's, or nobody could sign in. What names one record by its key opens at every address.
- An ad that a sponsor still types (`draftLink()` in `preview.ts`) is a stranger's words on a publisher's page, so it is seen only in the browser that typed it: the words never go to the server or in the link. `client/draft.js` takes them only from the window that opened the page, and only from this server's own addresses, which the answer about the link names (`drafting()`). `client/try.js` gives them only to the window it opened, and only on the site's domain. The form can be filled in by a link, so `draft.js` trusts no field: an address that isn't a website's is dropped.
- An ad at the window's edge never covers what the page keeps there (`kept()` in `client/places.js`), and stays under three tenths of its height. What shows as a reader leaves takes house ads only (`takesHouseOnly()` in `positions.ts`), in `decide.ts` and `standing()` both. Whether a page has to mark a slot by hand is `isMarked()`, never an empty selector.
- `spotAfter()` in `client/flight.js` is the one place that finds a spot in an article, and `putAfter()` puts something there. `client/pick.js` gets both from there, so that the box is where the ad will be.

### Pictures and HTML ads

- An image ad's pictures are uploads in EmDash's media library, stored in a creative by their key and served to websites by Flight's own address, not EmDash's. EmDash's menu shows the library only when there are content types, so the Creatives screens link to it.
- A picture that a creative uses can't be deleted. EmDash has no hook for it, so `src/middleware.ts` wraps `handleMediaDelete`, which the admin and the MCP tool both call. Where EmDash no longer has that function, no picture is deleted at all. Its file can't be replaced either (`keepFile()`): an ad's picture changes only through `save()`.
- What Flight reads and writes of EmDash's own tables (`users`, `options`, `media`), and that function, are tested with the real EmDash (`tests/emdash.test.ts`). The tables other tests make by hand prove nothing about EmDash, so a new column Flight takes from it goes in that test too.
- A film or a recording is in the media library too (`film`), and `sized()` notes what it weighs and how long it is as it is chosen. It plays by itself only without sound, where its placement lets it, and never for a reader who asked for less motion or data (`video()` in `client/kinds.js`). What began by itself isn't counted as played. `GET /v1/film/` answers for a part, because Safari plays nothing without that.
- An HTML ad is someone else's program on this server's address, which is the admin's too. So `serveHtml()` answers with `sandbox` in its content security policy, never `allow-same-origin`. It may load from any HTTPS address, as on other ad servers, so third-party tags work. Its frame has the same sandbox everywhere: websites, sponsors' pages, the admin. Its files are stored so that EmDash's own address gives them out as nothing that opens.
- A creative names its code (`code`) by what is in it, so code never changes and browsers can keep it. Only `coded()` and `upload()` (`html.ts`) make that name: one from a form or a tool is dropped. `tidyCode()` deletes what no creative names.
- The page believes a frame's message only from that frame's window, and counts it as served at `ready`. What the ad's page and `flight.js` say to each other is public too (`docs/implementation.md`, `docs/client.md`).

### The admin's screens

- A page's place in the menu is its folder in `PAGES`; EmDash takes one level of folders. EmDash has no setting to list a plugin first, so `scripts/menu.mjs` changes its built code. An update of EmDash can undo that: `tests/menu.test.ts` fails first, and a server still builds, with EmDash's own order. `pnpm dev` always shows that order.
- The admin can be installed (`install.ts`), and has no service worker: nothing is kept for when there is no connection, because old numbers would mislead. `tests/install.test.ts` fails when EmDash's page no longer takes the lines.
- Flight's screens are React pages (`adminEntry` in `astro.config.mjs`), made of Kumo, the parts EmDash's admin is made of. The server still answers with Block Kit blocks and decides everything: what is shown, sorted and allowed. Kumo's version in `package.json` has to be the one EmDash's admin asks for, or the browser loads two: `tests/look.test.ts` checks it. A state with a new word needs its color in `toneOf()` (`src/admin/table.ts`). Check a screen on a phone's width and in the dark too. The `flight-screens` skill says how, and what a good screen is.
- Every list is `table()` (`screens/shared.ts`), so all of them work the same way. Its first column is `opens()`, the record's name as its button, which stays in sight as the rest scrolls sideways. A column says one fact. About six show, and the others are `extra()`: whoever wants one ticks it under Columns, which their browser remembers by the list's name and the column's key. A row's `by` holds what a column is sorted by where its words won't do, such as dates and money.
- A kind of record that can be found by its name goes in `FINDS` (`load.ts`) and in `finding()` (`screens/find.ts`). A key of the admin works only through `keyed()` (`src/admin/keys.ts`), never while someone types, and all of them can be turned off at once.
- A list that can be long is searched, sorted and paged by the database, in `LISTS` (`load.ts`): a sort there needs a column that can be read without reading everything, which `tests/scale.test.ts` times. The views of the flights list are what `standing()` says (`viewsOf()` in `store.ts`), never a rule of their own.
- A change to several records (`many.ts`) is worked out by `plan()` for the screen and again when it is written, so both say the same. It goes through `changed()` (`store.ts`) like a save, is one line in each record's log, and is written with its order or flights or not at all. It stays a few statements however many records there are, because the free plan stops at 50. A new kind of change goes in `CHANGES`, `FOR` and `COLUMNS`.
- Tags and own fields (`labels`, `facts`) are the operator's: no page, email or file for a sponsor holds them, and the change log says that a field changed, never what it says.
- The calendar works out nothing: its numbers are `shares()` and `filled()`. What it shows is said in words first, because on a phone the days scroll sideways. Color only repeats those words: green is what is free, a hold has stripes and its word, and a sponsor's color is `TONES`. It starts today, and what is over is in the reports.
- A bar on the calendar is moved by the `move` action (`plugin.ts`), which saves through `save()` with the calendar's `seen`, so it never undoes a newer change. A booking whose order isn't a draft asks first (`asksOf()` in `places.ts`), on the server too. A flight shows only on its order's days, so `orderDays()` (`calendar.ts`) says which ones the order needs, and an order with other flights is never changed that way. Touch doesn't drag, because the days scroll sideways there: pressing the bar does the same.
- Every form is drawn by `Form.tsx`, from Kumo's own fields. A field's label says its name first and then explains it, as one sentence or after a colon, a comma or a bracket: `said()` (`src/admin/form.ts`) keeps the name over the field and puts the rest under it, so write a new label that way. A form with more than a dozen fields gets its parts in `PARTS` (`screens/forms.ts`), by the fields' names; a field no part names stays on top. One line of code, such as a link, is drawn with a button that copies it.
- A record with a lot to it is in tabs (`tabbed()` in `screens/records.ts`): what someone came to see first, its form under Settings, and Changes last. `go()` with a `tab` opens one by its name. What was typed stays while another tab is looked at, because `Panels` (`Blocks.tsx`) keeps the ones that were opened. A part of a form that few people need is closed, unless it is in `OPEN` (`screens/forms.ts`), and `sayWhat()` (`src/admin/form.ts`) says what is set in it. A closed part is still saved, so nothing in it may need an answer.
- On a sponsor's page and in the guide, what few people need is a `<details>`, closed, so it works without JavaScript. It opens when something in it is wrong or was just changed. Small print that belongs on paper goes through `folded()` (`sponsor.ts`), because a closed part isn't printed.
- A table that isn't a list of records gets the **Columns** button only when it has more than five rows, and leaves a column out or has more than six (`canChoose()` in `src/admin/table.ts`).
- The title of a part of a screen is `heading()`, numbers are `stats()`, and days are written with `when()` or `brief()`. A list on the Overview is cut at `MOST`, and a screen with several long lists has tabs.
- A form that can't be saved stays filled in: `same()` (`plugin.ts`) says where, and a smaller form on a record's screen reads what was typed with `typed()` (`screens/shared.ts`), because the record's own form can have a field of the same name.
- Nothing reads all records, and no screen a table that only grows: what was left out of the counts is read where `refused` is wanted. `load()` takes what is wanted (`Want`, `wantOf()` in `load.ts`), and a screen that needs more asks for it there, or it silently misses records. `tests/scale.test.ts` compares screens with ones that read everything, and opens them with 10,000 of each. A list of records is drawn from `onPage()`, never from everything that was read: the others are only there because something names them.
- A link to one record in the admin is `/_emdash/admin/plugins/flight/<page>?id=<n>`.

### People and what they see

- Whoever can sign in reaches the admin's route, and `staff.ts` decides what they get. An action or a screen that isn't named there takes an administrator. A new one that others need goes in `TAKES` (and `read()`, which says whose record it changes), and in the tests in `tests/staff.test.ts`, which try every action against another site.
- What someone with only some sites reads goes through `load()` with `sites`, and what they save through `actor.sites`. Anything read another way on a screen has to be limited to their sites by itself, as `report()` is.
- The Activity screen reads at most `REACH` lines of the change log at a time, and lines about no record, such as who has which job, are for administrators only (`all` in `activity.ts`).
- A note is for one of `readersOf()` (`notes.ts`), who can open its record, or nobody. Its email never holds its words, a sponsor never sees one, and `forget()` deletes those on a sponsor and what is theirs. An alert for one person names them (`person`), and goes to nobody else.
- An order, a sponsor and a creative have no site of their own. `within()` (`scope.ts`) says whose they are by where they are used, and `beyond()` which are also used elsewhere, so that a change would reach there. Its steps are named one after the other, not nested: D1 refuses a statement more than 100 deep, and the SQLite of the tests doesn't.

### Sponsors, requests and orders

- Strangers write requests. One stays out of the sponsors, creatives and orders until the operator books it, always as a draft, and never under an existing sponsor unless the operator chose them (`nameKey()` compares names). A private link's key is made by the server, never taken from a form. The sponsor pages escape everything as it is written (`esc()`), and work without JavaScript.
- A private page's address is its only key. The page shows one request and its own order (`loadOrder()`), never a problem, tier, share or another sponsor. The results page can be passed on, so it holds no price and no way to change anything, or to reach the order's page.
- What a package costs on some days is worked out by `quote()` (`pricing.ts`) alone, for the page and again in `ask()`. The form's `quoted` is only compared, so that nobody asks at a price they haven't read. Its steps are kept in `agreed`, in the words they were read in. A rule changes only new requests, and `suggested()` changes nothing: sponsors never see it or the rate.
- A package can say what its parts cost: ad space and a post. `pricesOf()` (`pricing.ts`) is the one place that says whether it does. Then every rule and code changes only the ad space, unless the code is `wide`, and the request keeps what the post came to (`post_price`; the ad space is the rest). `book()` writes them on the flights and mentions, which add up to the order's price. A package with one price does what it did. A post is a line of the order and nothing `engine.ts` knows of: `isPost()` (`requests.ts`) says that a package sells no ad at all.
- What a day with little left costs more (`rises`) comes from `leftOn()` (`availability.ts`) and `filled()`, through `leftOf()` (`requests.ts`): the page and `ask()` get the same numbers. A sponsor reads that little is free, never by whom.
- A discount code's uses are its requests that weren't declined (`USED_CODE` in `store.ts`), counted again in the statement that keeps a new request, so two at once can't share the last one. A sponsor hears only that a code doesn't work, never why (`works()` in `pricing.ts`), and each try counts against the same limit as setup codes (`SETUP_LIMIT`).
- An offer (a request with `offer_for`) is sealed: nothing a sponsor or a visitor gets says that there is another one, how many or how high, not even a number that counts them. `tests/offers.test.ts` compares their pages before and after others came. It names its own share (`offered()` in `requests.ts`) and price, so no price rule or code touches it, and it never decides what is served: the operator chooses, and the result is an ordinary draft.
- A proposal is written once (`words`), in the words that are read, and its page reads nothing else but the site's look. So a new thing a package or an order says to sponsors needs its line in `fromPackage()` (`proposals.ts`) or `orderLines()` (`agreements.ts`) too. It names no other sponsor and nothing from the operator's own lists, and whoever only reads in the admin gets no link.
- An insertion order is written from the order each time it is read, until it is accepted: then its words (`agreements`) never change, but for `forget()`. `accept()` takes only the hash of what the sponsor was shown. Whether a new one is needed is said by `dealOf()`, never by comparing words, which change with a release. Something new that is sold goes in there, where its usual value must leave old ones equal. What each line costs is written by `linePrices()` alone, and only where what is shown adds up to the total. A missing acceptance never stops an ad, and the document claims no more than it proves.
- A template (`templates.ts`) only fills in a form, through `given`: it never writes a record. What it can hold is `HOLDS`, so a new field of a package or an ad goes there, or in `LEFT` when it belongs to one sponsor, server or day. One from a file is checked by `clean()` and waits (`waits`) for an administrator. An email's template never holds a link, because a link opens one sponsor's own page: `{link}` and the other blanks stand for what differs (`blankIn()` in `sending.ts`), and none is ever sent.
- A prospect (`prospects`) never asked to be here: nothing is ever sent to them, `difference()` (`store.ts`) logs which field changed and never what it says, and `forgetProspects()` ends them. As a sponsor they are no prospect any more (`enlist()`), so nothing about them is kept twice.
- Someone on the waiting list wants days, and is no request: they are in `waitlist`, and `turns()` (`waiting.ts`) says whose turn it is, from the same openings as the page for sponsors. It books, holds and sends nothing. One turn is one email to the operator, which never holds the address, and what is free is asked again every hour (`watchWaiting()`).
- A picture a stranger sent is private until its request is booked. Its key in `MEDIA` starts with `requests/`, which `IMAGE_KEY` never matches, and is told to nobody: no page, tool or email holds it, because EmDash serves any key someone knows. What it is follows from its bytes (`readPicture()`), never from what the sender says. `tidyPictures()` deletes every one no request names, so nothing else has to.
- A banner comes in several sizes: a request's first is `img` and the others are in `sizes` (`readSizes()`), and `book()` makes an ad of each, in the flights whose placement takes it. The cutting is done in the browser (`client/cut.js`), because a Worker has no time for it, and what comes is checked by its bytes like any file.
- What a sponsor keeps to use again (`shelf.ts`) is reached only with the private page of one of their orders. Its pictures are under `sponsors/` in `MEDIA`, as private as a request's, and `NAMED` (`pictures.ts`) says which ones something still names: a new place that names one goes in there, or it is deleted.
- What a camera wrote in a sponsor's picture is taken out as it is kept (`bare()`), but for its colors and which way up it is. A new kind of picture needs its own part there.
- A site's page is off until `selling` is on, and so is its media kit (`kit.ts`), which never shows more than that page: `shopOf()` and `telling()` (`sponsor.ts`) are what both are made of.
- A sponsor sees the share they were sold and got only on their own pages, where the operator turned it on for the order (`shares`), and in words that name nobody else (`tellReasons()`).
- An "Advertise here" ad is known by its link alone: `isOffer()` (`sites.ts`), for a house ad on this server's own address. `offerProblems()` stops it while that page is off, in `decide.ts` and `standing()` both. It is a plain house ad in everything else.
- A site's page for its readers (`named.ts`) is off until `listing` is on, and names only sponsors with `listed`: a name and a website, never an order, a day, a price or a placement. Removing a sponsor's personal details takes them off it. What it says about counting is what `count.ts` and `clicks.ts` do: change its words with them.
- An order's results are public only while its sponsor agrees (`showcase.ts`): to the words they were shown, which `agreeToShow()` keeps by their hash, and never through the operator. The page holds no price, no volume and no number of anyone's own, and its sponsor only while they are `listed`. Taking it down deletes the row, and needs no reason.
- A political ad (`political` of an order) shows only while its notice has no gap: `noticeProblems()` (`political.ts`) is asked by `decide.ts` and `standing()` both. Its label is `labelOf()`, wherever a website gets the ad, a preview too, and an ordinary ad's answer has nothing of it. The notice is public: nothing from the operator's own lists goes in it, and it never says that an ad is lawful. Its address never changes, and its keys as JSON only grow. A new way of aiming that uses something about the reader goes in `isAimed()`.
- What orders are worth is said by `money()` (`report.ts`) everywhere: cash, trades and what was given free apart (`bringing()` in `orders.ts`), and never one sum. The amount of an order that isn't paid is a value the operator stated, never money, and a missing one is said, never shown as 0. A sponsor reads `trade` only on a proposal or an insertion order, and never a value.
- A sponsor's file never holds money, a tier, a share, a name from the operator's own lists or another sponsor. Money of different kinds is never added together.
- UTM tags are public. They never hold an order's name, which is for the operator's own lists: only its campaign or number.
- A post or an episode is a line of an order, and never goes through `engine.ts`. An order can have only mentions and no flight: ask `siteOf()` (`store.ts`) whose site it is for.
- A website, and posts and episodes as lines of an order, are all that is sold. Channels sold by the date were in 0.94.0 only: the table `channels` and the columns `channel_id`, `channels` and `dates` are left from it, and nothing reads them. Don't build on them: other channels need research first, and the owner's go.
- An ad in an email is served, never pasted: a picture this server answers when the email is opened, and a link beside it (`mail.ts`). Never add an ad that is pasted and stays as it was, a text version of one, or a record for a newsletter or an issue: an email is only a code in an address. The tables `newsletters` and `issues` are left from before 0.84.0, and nothing reads them.
- A placement in an email (`isEmail()` in `positions.ts`) takes banners of one size, no political ad and no tag (`mailProblems()`, in `decide.ts` and `standing()` both), and never changes into one on a page. `decide.ts` and a site's script leave it out, and `mailable()` reads it.
- Which ad a reader gets is `settle()` (`engine.ts`), from the split `explain()` gives (`partsOf()`) and a number made of the two codes with `lastingKey()`, which is never replaced. The picture and the link ask it the same way, and that is all that holds them together: never give one of them a rule the other lacks. It moves as few readers as a changed share takes, so the first split of an email is kept (`emails.split`), and only a reader whose ad differs from the first one has a row (`email_marks`), for `MARKS_DAYS`.
- A code is `readCode()`'s or nothing: a tag a service left as it was, and an email address, count as no code, and are never hashed or stored. A stranger can make up codes, so a placement remembers `MOST_NEW` new emails a day, and past that nothing is written.
- An email's picture is always answered, as an image, also where everything fails: nothing (`nothing()`) is see-through and one pixel high, never a broken picture. What is over a limit is answered and not counted.
- A load is no person: it goes in `served`, never in `seen`, and `email_totals` says how many were loaded ahead or had no reader's code. A click that looks automatic is counted beside the clicks.
- A burst of opens is the usual case, so a started Worker keeps a placement's state for `KEPT` seconds and its pictures, and writes counts together after `WAIT` (`write()`, a few statements however many loads). What the database refuses goes back to what waits; what may be written already doesn't. This is the one cache before a decision: a pause reaches emails within those seconds. Don't make it longer, and don't add one for pages.
- A sponsor's change to an ad never goes live by itself, and a missing yes never stops an ad.
- A sponsor changes a running order only as its package allows (`changing`), and `make()` (`amend.ts`) is the one place that does it: one batch, whose first statement takes the change only if nothing was booked or changed since `fits()` looked, and every other one hangs on that. A new kind of change goes through both. `fits()` counts the sponsor's own other bookings as somebody else's. What was paid for and no longer fits waits for the operator (`paid`), and never makes room by itself.
- A sponsor whose change isn't made at once reads only that the website answers, never why. The price is worked out from what was first agreed (`basis`), so going up and down again costs nothing. Less gives credit that names no order, or `shortfall()` would take it for one that made up for a problem.
- Versions of an ad are rows of `ad_answers` written in one batch, so their IDs follow each other (`sentTogether()`), and are answered together. `answerChange()` takes them before it makes anything, so two people can't make the ads twice, and gives them back when a save fails.
- What was written under an ad goes to nobody by email, and a sponsor never sees who here wrote it. Both sides read `story()` (`talk.ts`), which leaves out what an ad said before anyone talked about it.
- A link to look at a version (`lookToken()`) is made only for whoever can answer it, lasts a day, and shows nothing once it is answered.
- What an ad still needs is said by `needsOf()` (`needs.ts`) everywhere, in words for both sides. A weak spot (`spots.ts`) or a broken link is advice: it never becomes a problem in `creativeProblems()`, which stops ads.
- A link is opened only by `follow()`, for someone who works here and is looking at the ad and by the daily look (`look.ts`), never for a sponsor's page (`known()`). `isPublic()` checks the first address and each redirect, and a test names every kind it refuses. Nothing of the page is read.
- A sponsor's account opens an order only through `opens()` (`accounts.ts`), asked with every request, and gets the page its private link shows (`showOrder()`). So a new page or action for sponsors goes there once, for both, and `tests/accounts.test.ts` tries it as accounts that aren't linked. An account never gets the key of the private page: `passFor()` (`shelf.ts`) stands in for it, and ends with the link.
- Nobody gets in to an account but with a passkey or an unused link from an administrator. Never add an email that lets someone in, or a way around a lost passkey: it would be weaker than the passkey. Turning an account off deletes its passkeys, because one of them may be why. What is kept of links and sessions is a hash, and what lets anyone in is in `LEFT_OUT` (`backup.ts`). A new link is shown once, from `Outcome.key` (`plugin.ts`), never from a place.
- The package that keeps passkeys is patched (`patches/`, `pnpm-workspace.yaml`), for sponsors and for EmDash's own sign-in. Drop the patch only when its test passes without it. The patch names one version: when another takes its place, `pnpm install` stops with `ERR_PNPM_UNUSED_PATCH` (tried with pnpm 11.9), so the fix can't get lost without a word. Then try the test without the patch, and make the patch again for the new version if it fails.
- Accounts are for administrators only and have no tool, so nothing that Claude reads can lead to someone getting in. The change log names no one of them.
- A deal's stage is never stored or set by hand: `deals()` works it out. The weekly email holds only what waits for the operator, and isn't sent when nothing does.
- The pages sponsors see carry the site's name, logo and color, and never this product's. Both, and its own CSS (`stylesOf()` in `styles.ts`), are checked again where they are written (`look()` in `shell.ts`), because a backup can bring any value. That CSS loads nothing, by its own check and by the header of `page()`: a private page's address is its only key. The names `docs/selling.md` lists for it, such as `--brand` and `.box`, never change.
- Everything Flight says to a sponsor is in the language of their site (`language`). A sentence for them is written whole, as `` t`Ends on ${day}` ``, never put together from pieces, because another language orders them another way. A list of them is in `asWords()`, and what a script of a page says is in `SCRIPTS` (`words.ts`) too. Each needs its line in every file of `words/`: `tests/words.test.ts` names the missing ones and those nothing uses any more.
- Which language that is follows from the record: `answering()` starts a page, `speak()` names its site, `speaking()` does something for another one, and `inEnglish()` is for what the operator reads, such as alerts and the change log (`speaking.ts`). The admin and files are English. What is kept for good, such as a proposal, stays in the words it was written in.
- A sponsor's contacts are lines of text (`contactsOf()`). The change log says that they or the notes changed, never what they say.
- What a sponsor agreed to (`agreed`) is written once, in the words they read. Only removing personal details changes it.
- Something new that is kept about a person needs its line in `docs/privacy.md` and its place in `forget()` (`store.ts`), and an end.

### Emails

- Something that needs the operator emails them through `alerting()`, in the batch of what it is about and right after it. A public address never sends an email itself, and an alert repeats no link or address a stranger typed.
- Who at a sponsor gets an email is chosen by `recipients()` (`sending.ts`), from the words in brackets behind each contact. A new kind of email needs its role in `FOR`, or it goes to whoever has none.
- A new job of the trigger goes in `JOBS` (`jobs.ts`), in words for what stops with it, and in `trigger.ts`. It throws when something in it fails, after doing the rest: what it only logs, nobody hears of. Each step of `purge()` runs by itself. Each hourly job has a minute of its own, by its place in `HOURLY`, because the free plan stops a run that takes long.
- `watch.ts` emails once when something starts and once when it is put right, never each hour. A rush of traffic (`rushIn()` in `pulse.ts`) is told once and never put right, and pauses or uncounts nothing by itself.
- What the daily look finds (`look.ts`) is kept with the ad and named by its key (`found.ts`), so it is gone as soon as the ad has something else there. It is a note (`notes` of `standing()`), never a problem that stops the ad, but for one: a link that was dead on `TRIES` tries in a row, on a site that turned `stops` on (`deadProblems()`). Only `broken` is a failed try, never `unsure`, because it can stop what a sponsor paid for. `watch.ts` sends its emails.
- `wanted()` (`letters.ts`) works out every email to a sponsor from the records, and its key keeps it from being written twice. When a site turns emails on, what already happened is skipped. Only results, chosen on an order, go out from a site that hasn't turned them on, and nothing does without an address for replies.
- A letter says it is unsure (`UNSURE`) from when it is taken until its end is written down. One that still says so is never sent again by itself: the operator decides. An alert to the administrators is sent again then.
- The queue that tells which emails came back is there only where `EMAIL_QUEUE` names one, because a deploy can't make it: a new server has to install without. What it brings is untrusted (`returned.ts`), and the other mail server's own words are never shown.
- `store.ts` and the screens take what they need about emails from `sending.ts`, never `letters.ts`, which reads `store.ts` itself.
- The page behind the link that stops results stops them only when its button is pressed: mail services open links by themselves.

### Payments

- Flight never touches money. A sponsor pays on Stripe's page, into the publisher's own account, or wherever an order's link goes. `owing()` (`orders.ts`) says what is owed. Nothing about a payment ever stops a flight: not a refund, a dispute or a late one. It starts one only where the operator chose `prepaid`, in `authorizing()` (`billing.ts`), once the whole amount is there, or its first part where the operator said that is enough (`deposit`), and while the draft still holds its days.
- An order can be paid in parts (`parts`, JSON of days and amounts), which always add up to its price: `CLEAN` refuses anything else, and `partsOf()` ignores what an older version left. Payments aren't tied to a part: what came in, credit included, covers them from the first on (`schedule()`). What to ask for now is `now` of `owing()`, never `owed`, and its day is `due`, never the order's own.
- A line's own price is `price` of a flight or a mention, which is no instalment (`parts`). It counts only where the lines add up to the order's price: ask `pricedLines()` (`prices.ts`), and without it do what one price did. Whatever changes a price, a flight or a mention keeps them adding up (`make()` in `amend.ts`, `renew()`), and writes a line in its order's log that begins with `PRICED` (`earned.ts`), or a closed month isn't corrected. Where an order is also for a mention and nobody said how much, nothing guesses what its ad costs (`unknownPart()`).
- A line of a paid order can be a trade or free (`pays`): its `price` is then what the operator stated, never money. `pricedLines()` and `piecesOf()` leave those lines out by themselves, and `asideOf()` has them. Whatever else goes through an order's lines for money asks `isPaid()`, or `pays = ''` in SQL: an order that is paid isn't paid in all of its lines. A bill leaves them out, and a sponsor reads which ones they are, never their value.
- Credit (`credits`) is no money: `owing()` takes it off the price, and nothing that says what came in holds it. A balance is the sum of its lines, a line is never changed, and using it is one statement, so that two at once can't use the same. What an order owes doesn't change while a page to pay it is open (`closePages()`).
- What was earned in a closed month (`earned`, `months`) is never written again. A change to one of its orders goes in the open month as a correction with its reason, which is read from the change log, by what a line moved (`moved.ts`): a new way to change an order's price, days, kind or status puts `movedIn()` in its line, and one that changes what its lines cost `PRICES_MOVED`. What came in for a cancelled order is still found by its words (`CAME` in `earned.ts`).
- An invoice (`invoices`) is written once, with the next number of its site, in one statement: no gap, no number twice, and never billed twice. Nothing changes or deletes it but `forget()`, which takes out who it was to. Its words are kept, so its page reads nothing else but the site's look and what was paid. While one stands, its order keeps its sponsor, kind and currency. Tax is a part of the price that the operator typed: nothing works one out. An invoice changes nothing about what is owed.
- A share (`shares`) is never changed: another percent is a line with a later day, never in a closed month, and `overOn()` keeps them at 100% on every day. What each person is due (`dues`) is written by `closeMonths()` in the batch that closes the month. A correction moves it by the same part as it moves what was earned (`corrected()`), whatever the shares are now. Where lines have prices, what is due of that month is worked out again instead (`anew()`), also when the sum stayed (a line of 0, which is never stored). What doesn't divide stays with the operator. Only administrators see any of it, and no tool or connection does.
- A journal (`books.ts`) always adds up to 0 and to what Reports says, and is only made for a month that is over. The columns of its files are what those programs ask for, so they are no place for one of ours. The files of each website add up to those of all of them, but for orders that were deleted. A new kind of money there needs its line in `journalOf()` and in the table of `docs/accounting.md`.
- Nobody is emailed about money that may be on its way (`onTheWay()` in `letters.ts`), and `stillOwed()` asks again right before one goes.
- Only a restricted Stripe key (`rk_`) is kept, in `pay_accounts`. It is in no screen, log, tool's answer or backup, and `Refused` (`stripe.ts`) never repeats what Stripe says about a key, which holds a part of it. A new thing to ask Stripe needs its permission in `PERMISSIONS`, and every publisher a new key: avoid it.
- A payment for a change (`change_id` of `payments`), and what goes back of it, counts for its order only once that change is made: `COUNTS()` (`orders.ts`) is the one place that says so, and `RECEIVED()` is what came in. Whatever adds up payments in SQL asks one of them. Reports and the journal have that money too, and name it apart.
- What was typed twice is recorded once: a form says what it saw (`seen`), and a tool, which has no form, is refused the same payment, credit or invoice within minutes (`TWICE` in `billing.ts`).
- Anything saved can change what an order owes, so `closeStale()` (`pay.ts`) runs after every action and tool, and closes the pages that ask for another amount. When Stripe can't be asked, what was saved stays.
- Stripe tells the newest first. More than one look reads (`missed` in `stripe.ts`) is thrown away and asked for again in smaller pieces from the oldest on (`reach`), so that nothing goes back before it came in. Refunds and disputes wait while an old page isn't settled.
- A page to pay a change names it (`change_id` of `checkouts`), and costs that change alone. `settle()` counts the money first and then makes the change, so a server that stops in between finds it again (`finishPaid()`).
- There is no webhook. A payment is found when its sponsor comes back, or by the trigger in Stripe's events, so both can find the same one, in any order and more than once: `payments.external` is unique, and everything `pay.ts` writes has to be safe to do twice.
- An attempt to pay is in `checkouts` before Stripe is asked, and only a payment that names one is ours: the account can have a shop of its own. A payment of Stripe's can't be removed or typed by hand (`source`).
- An amount is stored in its currency's smallest unit, by `DECIMALS` (`orders.ts`), never by what `Intl` says: that changes with the runtime, and would move every amount stored.
- An amount goes to Stripe through `scale()`: it counts some currencies in other units than people do.

### Claude and other tools

- The MCP tools are named `flight__<name>` at `/_emdash/api/mcp`, and an administrator turns them on under Plugins. EmDash keeps that consent by each tool's name, words, route, input and danger: a change to any of them, even a word of a description, turns every tool off until it is switched off and on again. Say so in the pull request.
- A tool that can put something live, stop it or delete it is `destructive`, so clients ask first. `book` makes only drafts, so it isn't, and its `booking` name makes it safe to call twice.
- A new field needs its line in `FIELDS` (`tools.ts`) too. A tool's answer that holds words someone typed carries `UNTRUSTED`.
- The API (`api.ts`) is the same tools at `/api/v1/<name>`, for a program with a key. A new tool needs its line in `CALLS_OF`, with the least a key must be for and the records it changes, an example in `sending()` (`tests/api.test.ts`), which tries every call with keys that shouldn't, and its row in `docs/api.md`. The names of calls and fields are public and only grow.
- A tool reads records only through the `load()` of `tools.ts`, and gives `actor.sites` to whatever reads another way: a key can be for some sites. What is about people in an answer goes in `PERSONAL` or `impersonal()` (`api.ts`), because a key has no contact details unless someone chose that.
- Only a key's hash is kept. It is read with every call, never kept by a started Worker, so that one that is taken back stops at once. No header lets a web page call the API.
- What connections get is public to the tools that read it: the names of files, columns and message types, and what `webhook-id` means, only grow (`docs/connections.md`). A column with something about a person goes in `PERSONAL` (`feeds.ts`).
- Messages to other tools are read from the change log and the requests, by how far each connection was told. So a change to a request or an order that writes no line in `changes` is one no tool hears of.
- A request reads its tokens with one `prover()` (`key.ts`), which looks for newer keys once at most, and a started Worker does so `MOST_LOOKS` times in a while. `tests/key.test.ts` holds it.
- Sign with `keyOf()` and check with `prove()` or `ours()` (`key.ts`), never with a key kept somewhere else: each started Worker holds a copy, and the key can be replaced at any time.

### Documents

- The guide (`handbook.ts`) only reads, through `load()` with the person's sites, and links to the admin for every change. It says what the code does: a change to how ads are chosen, counted or sold changes its words too. A document in `docs/` appears in it by itself, and gets its name in `NAMES` (`src/docs.ts`).
- Each document in `docs/` is about one job, for whoever runs a server. `README.md` is the way in: it says what this is and links to them. A new one goes in its table too, and `tests/docs.test.ts` checks that and every link.
- A chart takes its numbers from the code or a document, never typed (`scripts/graphics.mjs`). It goes in a document as a `<picture>` with its dark version, and its `alt` says what it shows, numbers included. The names of all pictures in `docs/` differ, because `linked()` (`src/docs.ts`) finds them by name.
- The playground (`playground/`) runs `src/flight/` as it is, in a browser: its reasons, prices, audit and script are the server's, never copies, and `tests/playground.test.ts` compares its decisions with a real database. So what it imports can't need a server. It asks no address for anything (its content security policy forbids it), and everything in it says that it is made up.
- The project's website (`website/`) takes what can change from where it is said: the guides from `README.md`, `CHANGELOG.md` and `docs/`, read by `readDocs()` (`src/docs.ts`), and the home page's prices, limits and the picture of the Overview from the README. Its build stops when one of those is gone. The day, the booking and the result on the home page (`website/day.ts`) are decided by the server's own code as it is built, from the playground's records, so never type a number there. A guide goes in a group in `GROUPS` (`website/site.ts`), or it comes last. Only the home page has a script (`website/home.ts`), and its numbers and links are there without it. The website and the playground share one look: a color, or the menu on top, changes in `website/style.css` and `Page.astro` and in `playground/play.css` and its two pages. It loads nothing from anyone else, its typeface included. Nothing of it is in a server.
- The tour (`website/tour/`) is no picture of the product: `story.ts` makes one booking in a database that lives while the website is built, through the functions the screens and the pages for sponsors call, and each stop frames the page those functions answer. `surfaces.ts` takes out of a page only what sends, pays, signs in or leads away, and stops the build when a page has a script, a form that can be sent, a key, a real address, or no longer says what the stop says about it (`says`). Its week is the playground's (`playground/story.ts`), and a stop's notes take every number from `facts`: never type one. A new page for sponsors that belongs in the story is made in `story.ts` and named in `pageAt()`. Its two screens of the admin are the blocks `screen()` answers, drawn by `src/admin/Blocks.tsx` without a script (`admin.tsx`): what only a script draws, such as a chart, is left out and said so. The article at its Read stop is the playground's website with `why` turned on, which keeps what a reader hides nowhere.
- `docs/never.md` quotes tests by their names. A test it names that is renamed or removed changes its line too.
- `docs/start.md` is for people who don't write code. Its pictures and button names follow the screens: change them together.

## Checks

`pnpm lint` (`pnpm format` lays out the code), `pnpm test` (the rules, tokens, limits, records, screens and the script), `pnpm typecheck`, and `pnpm proof` against a running dev server, which counts 1,000 showings, pauses an order during traffic and times decisions. `.github/workflows/checks.yml` runs all four and the build on every pull request, the proof as a job of its own with an empty database. A wrong count or a late pause fails it, and a slow decision doesn't.

## Skills

Agent skills are in `.agents/skills/`. Load them when working on specific tasks:

- **flight-screens** -- How a screen of the admin, a page for sponsors or anything a reader sees should look and read, which part to build it from, and how to check it with pictures. Load it before changing any of them.
- **creating-plugins** -- EmDash plugins: hooks, routes, MCP tools and the admin's Block Kit. Flight's screens and tools are one. Start here.
- **emdash-cli** -- CLI commands for content management, seeding, type generation, and visual editing flow.

## Documentation

The EmDash docs are available as an MCP server at `https://docs.emdashcms.com/mcp`. When you need to verify an API, hook, config option, field type, or pattern, call `search_docs` against the live documentation rather than relying on training-data recall. The docs reflect current behaviour; assumptions may not.

This template ships with `.mcp.json`, `.cursor/mcp.json`, and `.vscode/mcp.json` so Claude Code, Cursor, and VS Code auto-discover the docs server. Other tools (OpenCode, Windsurf, etc.) need a manual one-time setup -- see [docs.emdashcms.com/docs-mcp](https://docs.emdashcms.com/docs-mcp).
