# What each file is for

Paths are from the top of the repository. A new file gets its row here.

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

| File                          | Purpose                                                                                         |
| ----------------------------- | ----------------------------------------------------------------------------------------------- |
| `src/worker.ts`               | The Worker. Flight's public addresses are answered before EmDash sees the request               |
| `src/flight/trigger.ts`       | What the Worker's trigger does each minute, and what once an hour                               |
| `src/flight/jobs.ts`          | Whether each of those jobs still works: when it last did, and telling the operator once when one stopped |
| `src/middleware.ts`           | Opens the admin on Flight, gives each person their menu (`menu.ts`), answers with a sponsor's file, limits what a connecting app can ask for, and answers with the backup and takes one, takes a file to import, and takes and shows an HTML ad |
| `src/menu.ts`                 | What each person's menu leaves out, and replacing the one a server before 0.28.0 kept. Pure      |
| `src/install.ts`              | Lets the admin be installed as an app, by adding its lines to EmDash's page. Its icons and manifest are in `public/flight/` |
| `src/setup.ts`                | Keeps a new installation closed to anyone without its setup code                                |
| `src/flight/router.ts`        | The public addresses: `GET /<site>/flight.js`, `POST /v1/decide`, `POST /v1/count`, `POST /v1/answer`, `POST /v1/reached`, `POST /sold/<address>`, `POST /v1/preview`, `POST /v1/pick`, `POST /v1/report`, `GET /v1/image/<key>`, `GET /v1/film/<key>`, `GET /v1/html/<code>`, an email's picture and link `GET /v1/e/<site>/<placement>/img` and `/go`, the tracked links `GET /go/<key>`, the files other tools read `GET /data/<key>/<file>`, the API `/api/v1/<call>`, `GET /v1/version`, `GET /v1/here`, the page that names a site's sponsors, a proposal's page `/proposal/<key>`, an invoice's `GET /invoice/<key>`, an order's public results `GET /shown/<key>`, a political ad's notice `GET /notice/<key>`, the page that stops results `/stop/<key>`, the five sponsor pages, `/account`, and the scripts under `/v1/` where they aren't files |
| `src/flight/same.ts`          | Whether two names are the same to a person who reads them. Pure |
| `src/flight/schema.ts`        | The tables in `FLIGHT_DB` (a D1 database of its own) and their migrations                       |
| `src/flight/engine.ts`        | How a request is split between flights, pure, and the only copy                                 |
| `src/flight/advertise.ts`     | The "Advertise here" ad, opening the page it leads to, and hiding the first steps on the Overview |
| `src/flight/fills.ts`         | What a placement shows when nobody bought it: its steps in words, and how each is counted. Pure  |
| `src/flight/mail.ts`          | Ads in emails: the picture an email asks for and where its link goes, which ad a reader gets and still gets after a share changed, their counts, and the tag for each mail service |
| `src/flight/letter.ts`        | The placements of one email together: who steps aside for a competitor above, what each reader got and gets, and the part of the readers each ad really has. Pure |
| `src/flight/together.ts`      | One read for many who ask at the same moment, that nobody waits for longer than a moment. Pure  |
| `src/flight/at-once.ts`       | Asks at the same time what doesn't depend on each other, so that a screen waits less. Pure      |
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
| `src/flight/inspect.ts`       | A test of a request: why each flight wins or loses, by the rules a real one runs                     |
| `src/flight/trial.ts`         | A test of a booking: how a day that is over would have been split with another booking or share, by asking the audit twice. It only reads |
| `src/flight/drawn.ts`         | What was decided for a flight with a goal and isn't served yet, for some minutes, so that a rush doesn't pass the goal |
| `src/flight/count.ts`         | Checks a count and adds it to the day's totals                                                  |
| `src/flight/crowd.ts`         | Whether an hour of a placement looks like its own readers, by where they came from and what they did. Pure |
| `src/flight/judged.ts`        | Asks that once an hour, flags what doesn't, and does what the operator says of it |
| `src/flight/tally.ts`         | Tallies that a flood can't make expensive and that never stop: one by one at first, then one in so many |
| `src/flight/sums.ts`          | What each ad did in all, added up once a day, so that nothing reads a row for each day           |
| `src/flight/body.ts`          | Reads what a stranger sent, and stops where it is too long                                      |
| `src/flight/bots.ts`          | Which bots say what they are, so they aren't counted. Pure                                      |
| `src/flight/networks.ts`      | Which networks belong to hosting companies. Pure |
| `src/flight/rules.ts`         | What the operator chose about whose views count: visitors, blocks, limits and flagged views, for every site or one |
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
| `src/flight/screens/board.ts` | The deals as a board: what is on each card, and the ways on from there                           |
| `src/flight/screens/mailing.ts` | The three steps that set up an email, whether its picture was loaded, and the test of who gets which picture there |
| `src/flight/staff.ts`         | Who isn't an administrator: the jobs, what each sees and changes, and refusing the rest          |
| `src/flight/notes.ts`         | Notes on a record for whoever works here: who can write, read, finish and delete one, and telling the colleague one is for |
| `src/flight/activity.ts`      | What everyone changed, from the change log, for whoever looks                                    |
| `src/flight/asked.ts`         | What AI apps asked for: keeping each question with what was sent, without what is private, and what came of it, and EmDash's own log from before |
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
| `src/flight/board.ts`         | What a board of deals is made of: its columns, its cards, and where each can go. Pure           |
| `src/flight/stage.ts`         | Moving a deal to another stage from the board: a prospect's step, or authorizing or cancelling a draft order |
| `src/flight/channels.ts`      | Web and email: what each counts, what that is called, and adding it up without ever mixing the two. Pure |
| `src/flight/hush.ts`          | Whether the picture in an email went quiet, against its own rhythm of the last half year. Pure |
| `src/flight/watch.ts`         | The hourly look for ads that stopped and orders that end soon                                   |
| `src/flight/look.ts`          | The daily look at each ad that runs: whether its pictures and files are still there and its links open, a few ads an hour |
| `src/flight/found.ts`         | What that look found, by the key of each thing, and the words about it. Pure                    |
| `src/flight/summary.ts`       | The weekly email with what waits for the operator                                               |
| `src/flight/address.ts`       | The server's main address, which is EmDash's Site URL, and saying in the admin that this isn't it |
| `src/flight/own.ts`           | A site's own address: what is answered there in another way, and whether an address leads to this server |
| `src/flight/usage.ts`         | How much of a Cloudflare plan the server used, as an estimate, and telling the administrators before a limit |
| `src/flight/failed.ts`        | How often an answer at a public address failed, by the hour, also when the database is what fails, and telling the operator once when many did |
| `src/flight/agent.ts`         | Whether an update turned the AI tools off, looked at once for each version, and telling the administrators |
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
| `src/flight/api.ts`           | The API: the keys of other programs, what each may call, and the MCP tools over HTTP for them |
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
| `src/flight/client/begun.js`   | Says once that somebody began the form for sponsors |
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
| `src/flight/reach.ts`         | How far a package or a booking reaches: some placements, on one website or several, or the entire network, in code and in SQL, and how that is said. Pure |
| `src/flight/network.ts`       | Orders for the entire network, as it grows: the job that puts their ads on what joins it |
| `src/flight/requests.ts`      | Checks and keeps a request, and books, declines or deletes it                                   |
| `src/flight/proposals.ts`     | Proposals: what is offered to one sponsor, written down once, its private link, its page and a yes to it      |
| `src/flight/visits.ts`        | How often the page for sponsors and the media kit are opened and the form is begun, as totals |
| `src/flight/goingon.ts`       | A sponsor books the same again near the end of their order, as a draft |
| `src/flight/prospects.ts`     | Prospects: who the operator wants to pitch, following up, becoming a sponsor, and their end       |
| `src/flight/agreements.ts`    | Insertion orders: what an order says to its sponsor, line by line, asking them to accept it, and keeping the exact words |
| `src/flight/waiting.ts`       | The waiting list for days that are taken: joining it, whose turn it is when they come free, and its end |
| `src/flight/alerts.ts`        | Emails to the administrators: added with what they are about, sent by the trigger                |
| `src/flight/screens.ts`       | Which screen a place is, and what the admin's menu calls it. The screens, as Block Kit, are in `src/flight/screens/`, one file each. All pure |
| `src/flight/plugin.ts`        | What happens when something on a screen is pressed or saved                                     |
| `src/flight/tools.ts`         | The MCP tools an AI app calls, over the same functions as the screens             |
| `src/flight/tools/shared.ts`  | What those tools share: the fields of each record, reading records, how one is told, and the shape of an answer |
| `src/flight/tools/reading.ts` | The tools that only look, such as a quote, where deals stand and what is wrong on a page        |
| `src/flight/tools/selling.ts` | The tools to sell with: proposals, acceptance, prospects, the waiting list, public results and templates |
| `src/flight/tools/ads.ts`     | The tools for ads: writing to a sponsor, files, links, spots, and moving or changing bookings   |
| `src/flight/tools/money.ts`   | The tools for an order’s prices, payments and the operator’s own numbers                        |
| `src/flight/tools/office.ts`  | The tools for notes, the guides, accounting, settings, connections and imports                  |
| `src/flight/move.ts`          | Giving a flight other days, and its order with it, for the calendar and the tool                |
| `src/flight/snippet.ts`       | A site’s script and slots, as they are copied                                                   |
| `src/flight/library.ts`       | The media library's pictures that ads can use, and which ads use one                             |
| `src/flight/repairs.ts`       | What old records need before this version reads them right, tried until it is done                |
| `src/flight/updates.ts`       | Which version this is, the daily look for a newer one, how far back a server can go (`BACK_TO`), and what the Updates screen can ask for |
| `scripts/update.mjs`          | Merges a newer version into a copy, as a branch or a pull request, or by itself (`docs/updating.md`) |
| `scripts/version.mjs`         | Does what the Updates screen asks for, from an issue in the copy's repository: a version, newer or older, or what happens with new ones |
| `updates.json`                | Whether a copy installs updates by itself: `automatic`, off here and always. With an `address` in it, the daily run also asks the server there how it is (`lookIn()` in `scripts/update.mjs`). A copy that stays on its version has `"stay": true` in it too |
| `src/flight/client/flight.js` | The script a website loads. Plain browser JavaScript, sent without its comments and spaces      |
| `scripts/smaller.mjs`         | Takes those out when the server is built, and puts out those that are the same everywhere as files. The tests run what it makes |
| `scripts/menu.mjs`            | Puts Flight's pages first in the admin's menu, by changing EmDash's code as the server is built |
| `src/flight/places.ts`        | The admin's pages (`PAGES`) and the shape of a place. Pure, because the admin in the browser reads it too |
| `src/admin/index.tsx`         | Flight's pages in the admin, in React: gets a screen's blocks from the server, sends what is pressed, and remembers how a list was left |
| `src/admin/Blocks.tsx`        | Draws those blocks. What isn't drawn here is drawn by EmDash's own Block Kit                    |
| `src/admin/address.ts`        | The address of each screen, for the browser's Back, Forward and Reload. Pure |
| `src/admin/answers.ts`        | What is still said of a save that answers after something else was pressed. Pure                  |
| `src/admin/Find.tsx`          | The window that finds any record or page, and the admin's keys. `keys.ts` holds their rules, pure |
| `src/admin/Table.tsx`         | The table of every list, made of Kumo's parts. `table.ts` holds its rules, pure                 |
| `src/admin/Calendar.tsx`      | Draws that calendar, for `Blocks.tsx`                                                            |
| `src/admin/Board.tsx`         | Draws the board of deals: dragging with a mouse or a finger that holds a card, and the Move menu |
| `src/admin/Form.tsx`          | Every form, made of Kumo's fields. `form.ts` holds its rules, pure                              |
| `src/admin/Places.tsx`        | The field that picks websites and placements, or the entire network. `places.ts` holds its rules, pure |
| `src/admin/admin.css`         | How it all looks: lists, the colors of states, forms                                            |
| `scripts/tour.mjs`            | Takes the pictures of `docs/tour.md`: types a made-up sponsor into an empty dev server, from prospect to renewal, and opens eleven of its screens. Run it again when one of them changes |
| `scripts/graphics.mjs`        | Draws the charts and drawings of the README and the guides into `docs/graphics`, light and dark, from the server's own rules and the tables of `docs/costs.md`. Run it again when one of those changes, or when the words in a drawing aren't true any more |
| `scripts/proof.mjs`           | Counts 1,000 showings, pauses an order during traffic and times decisions, against a dev server (`pnpm proof`) |
| `scripts/preview-output.mjs`  | Puts a branch's build where Cloudflare's preview finds it. Never on main                       |
| `playground/`                 | The public page where someone buys a made-up ad and watches a day decide it: `story.ts` has the records and readers (pure), `website.ts` the made-up website, `drawings.ts` its pictures, `main.ts` the page. `gallery.ts` is a second one, with every kind of ad side by side and the places they can go, and `kinds.ts` is what both show (pure). `words.ts` tells the gallery in words, which `vite.config.mjs` writes into its page. They are pages of the website. `spoken.ts` stands in for what only Node has |
| `website/`                    | The project's public website: the home page, the page about AI apps (`ai/`), the page with the cost calculator (`cost.ts`, pure, and `pricing.ts`), the tour, the guides, the sitemap and `llms.txt`, made with Astro. `scripts/website.mjs` builds it and checks every link, and it is shown at www.serveflight.com, by a theme in another repository. `scripts/forward.mjs` makes GitHub Pages, where it was, lead there |
| `.agents/claims.md`           | What the project says about itself in public, where each claim is explained, what shows it, and what it leaves out |
| `scripts/usable.mjs`          | Opens each kind of ad in the built playground and its gallery, on a light page and a dark one, and checks it with axe (`pnpm usable`) |
| `scripts/back.mjs`            | Fills a database with this version, starts the oldest one a server can go back to on it, and says what that one shows, counts or chooses otherwise (`pnpm back`) |
| `scripts/load.mjs`            | Measures how many readers a server keeps up with, and whether it still counts, pauses and chooses as it should (`pnpm load`): one on this computer, or a disposable one at Cloudflare |
| `scripts/disposable.mjs`      | Makes a throwaway clone deploy to a server of its own, with its limits lifted, for that. Never on main |
