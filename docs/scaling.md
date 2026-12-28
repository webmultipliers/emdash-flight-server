# How Flight scales

For whoever changes the code, or runs a server that is outgrowing one database. It says what an ad does today, what was measured, and which steps come next, in the order to take them. If you only want to know what to do when your website gets busy, [Costs and limits](costs.md#if-your-website-gets-busy) has that in plain words.

Flight is made for a publisher or a network of websites that sells its own sponsorships. The number of sponsors is rarely what stops it. A burst of readers is, because every ad asks one database.

## What has to stay true

A faster server that breaks one of these is another product. [What can never happen](never.md) has the promises with their tests.

- **A pause works at once.** Every question for an ad reads the records themselves, so the next one after a pause is saved can't get that ad. A changed share, date or limit works the same way.
- **A showing counts once**, exactly, on the day it was chosen, however late or often a page reports it.
- **Two competitors never share a page**, and an order that has the whole page is alone on it.
- **A goal is protected while readers come.** What was chosen and not served yet holds its place in the goal. Those who ask in the same moment can take it a few past.
- **Reports are final.** A number a sponsor saw doesn't shrink, and nothing is estimated without saying so.
- **One deploy makes one server**: a Worker, its databases and its storage, on the free plan too.

## What one ad does

A page with one ad makes three requests to the Worker: its script, the question (`/v1/decide`) and one message that the ad was served and seen (`/v1/count`). A page with five ads makes seven, because it asks one question for all of them and sends a message for each. Pictures and an HTML ad's page come on top. [Costs and limits](costs.md#where-the-numbers-come-from) has every kind.

| Step | Trips to `FLIGHT_DB` | Rows read | Rows written |
| --- | --- | --- | --- |
| The question, before the answer | 1, or 2 in a Worker that just started | About 6, and 5 more for each flight that could run | None |
| The question, after the answer | 1, or 2 with a goal | None | 1 for each placement, which counts how often it was asked, and 1 for a goal |
| The message | 1 | About 10 | 2: the day's total, and the row that remembers its token |
| Forgetting the token a day later | Part of an hourly job | | 1 for up to 25 ads |
| An ad in an email | Shared by all who come within seconds | | About 0.1 in a large send, up to 3 for a load that comes alone |

**Tokens are signed, not stored.** `tokens.ts` makes one with HMAC in the Worker: site, placement, flight, ad, time and a random number. Choosing an ad writes no row for it. Only a message that counts does, because counting once needs a memory.

**What makes a question read more** is flights, not sponsors: 25 flights in a placement read about 131 rows, 100 read 506, and 300 read 1,506. A flight whose own last day is over is skipped by an index. One without a last day of its own costs two rows once its order is over, the flight and its order, for as long as its placement exists: 500 of those read about 1,000.

### What is kept already

| What | How long | Where |
| --- | --- | --- |
| A site's script | 5 minutes in all, the first of them in a started Worker | `serveScript()` in `router.ts` |
| The scripts that are the same everywhere | 5 minutes in a browser. They are files, which Cloudflare sends without the Worker | `public/_headers` |
| Pictures, films and an HTML ad's files | A year, because an upload never changes. Each new reader is one request to the Worker | `router.ts`, `html.ts` |
| An HTML ad's page | A day, or not at all when it holds a number that is new each time | `html.ts` |
| The key that signs | 5 minutes in a started Worker | `key.ts` |
| A site's domains and time zone, for counting only | A minute | `count.ts` |
| An email placement's flights | 5 seconds, so a send doesn't ask for each reader | `KEPT` in `mail.ts` |
| An email's counts | 1.5 seconds in memory, then one write for each ad | `WAIT` in `mail.ts` |
| A question, its answer, and a count | Never | `Cache-Control: no-store` |

Cloudflare's cache in front of the whole Worker stays off. It keeps whatever doesn't forbid it, and the admin's pages don't all do that.

### What else uses the same database

`FLIGHT_DB` answers one query at a time, so anything slow makes ads wait: Reports and the check of a booking, a sponsor's results, imports and backups, calls from [the API](api.md) and [AI apps](ai.md), and the hourly jobs, which each have a minute of their own. The admin's sign-in is in `DB`, another database.

## What was measured

`pnpm load` against `pnpm dev`, on one computer with four cores, version 0.103.1. Each reader is new, asks once, and says a second later that every ad was seen. Where a run was made twice, the slower one is here. Every ad was counted in every run.

| Flights in each placement | Ads on the page | New readers a second | Half got their ads within | 95% within |
| --- | --- | --- | --- | --- |
| 5 | 1 | 25 | 18 ms | 24 ms |
| 5 | 1 | 50 | 60 ms | 98 ms |
| 5 | 1 | 100 | 590 ms | 1.1 seconds |
| 25 | 1 | 50 | 33 ms | 62 ms |
| 5 | 5 | 10 | 22 ms | 34 ms |
| 5 | 5 | 25 | 159 ms | 271 ms |

They show where it bends, and that more ads on a page weigh more than more flights in a placement. The differences between 33 and 60 ms are this computer's. They don't show what Cloudflare does: there, the Worker runs in many places at once, the database is in one, and the way between them is part of every answer. `pnpm dev` also runs the code as it is written, on the computer that plays the readers.

**New readers a second isn't readers at once.** 25 a second who each stay for two minutes are 3,000 people on the website. A page left in view asks again every five minutes, so those 3,000 add 10 questions a second.

Cloudflare says that a D1 database whose queries take 1 ms answers [at most 1,000 a second](https://developers.cloudflare.com/d1/platform/limits/), and fewer when they are many and small. One seen ad is three trips, two of which write. That is why the database is the limit to measure first.

## The way up

Take the steps in this order, and stop at the first that is enough. **Available** is there today. **Possible** fits a server as it is deployed now, but nobody has built it. **Fork** changes what the project is, so it belongs in a copy of your own.

| | Step | State |
| --- | --- | --- |
| **Measure and operate** | 0. Measure on Cloudflare | Available |
| | 1. Use the shape it has | Available |
| **Inside D1** | 2. Less database work for each ad | Possible |
| | 3. Choose from a snapshot a few seconds old | Possible, only where an operator turns it on |
| | 4. Count in batches | Possible, only on a paid plan |
| | 5. Several databases | Possible, with a large change |
| **Another design** | 6. Postgres behind Hyperdrive | Fork |
| | 7. Durable Objects that choose | Fork |

### Tier 0: measure on Cloudflare (available)

Nothing below is worth building before this. It needs a server of its own, so that no sponsor's numbers and no reader's ads are touched. Setting one up takes about a quarter of an hour, and the runs about an hour.

Use an account on the $5 plan. The free plan stops at 100,000 requests a day for everything in an account, so a run there would take them from a real server beside it. All the runs together are well within what the $5 plan includes.

#### Set up a disposable server

1. Make a copy that can only deploy to a server named `flight-load-1`, and deploy it:

   ```bash
   git clone https://github.com/webmultipliers/emdash-flight-server flight-load
   cd flight-load
   pnpm install
   node scripts/disposable.mjs flight-load-1
   npx cf auth login
   pnpm run deploy
   npx cf workers secrets update SETUP_CODE --worker flight-load-1 --type secret_text --text "a-long-word-of-your-own"
   ```

   `disposable.mjs` changes `cloudflare.config.ts` in this copy: the name, and the limits on what one network and one browser may ask, which would otherwise stop a test at 3,000 ads a minute. Never commit it. A real server has no setting that lifts its limits.

2. Open the address the deploy printed with `/_emdash/admin` behind it, and set it up with that code.
3. Add one website:

   | Field | Value |
   | --- | --- |
   | Name | `load-test` |
   | Domain | `load-test.example` |
   | Pages, topics and words its flights can be for | `/a/* A pages` and `topic:b B`, each on a line of its own |

4. Under **Server**, **Traffic quality**, let **Hosting companies** count, if the computer that runs the test is in a data center.
5. For the run with emails, upload one picture of 600 by 100 pixels to the media library.
6. Under **Server**, **Connections**, **Let a program work here**, make a key that can **Read, sell, book and manage placements**, for every site, with 100,000 calls a day.
7. For Cloudflare's own numbers, make a token at Cloudflare that may read **Account Analytics**, and look up the ID of the database whose name ends in `flight-db` with `npx cf d1 list`.

`pnpm load` refuses a deployed server with any website that doesn't end in `.example`, so it can't be pointed at a real one by mistake.

#### Run the matrix

Put your own values in once:

```bash
export FLIGHT_KEY=flight_…
export CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=…
run() { pnpm load https://flight-load-1.YOURS.workers.dev --site=load-test --unlimited \
  --worker=flight-load-1 --database=DATABASE_ID "$@"; }
```

Each run books its own placements and flights, so they don't disturb each other. Run one at a time.

| What it shows | Command |
| --- | --- |
| Where one ad on a page bends | `run --rates=10,25,50,100,200 --seconds=20` |
| Five ads on a page | `run --placements=5 --rates=5,10,25,50 --seconds=20` |
| 50 flights in a placement | `run --flights=50 --rates=10,25,50,100 --seconds=20` |
| 300 flights. Booking them takes three minutes | `run --flights=300 --rates=10,25,50,100 --seconds=20` |
| Flights for some pages and devices | `run --with=aimed --flights=50 --rates=25,50,100 --seconds=20` |
| Competitors, and an order with the whole page | `run --with=rivals,whole --placements=5 --rates=10,25 --seconds=20` |
| A goal reached in the middle of a burst | `run --goal=100 --flights=1 --rates=10 --seconds=5 --burst=200` |
| Only the website's own ads | `run --with=house --rates=25,50,100 --seconds=20` |
| Many at once after a quiet moment | `run --rates=10 --seconds=5 --burst=500` |
| One email, opened by many at once | `run --email=2000` |
| Reports of a year while readers come | `run --placements=5 --rates=10,25 --seconds=20 --beside=report` |
| A pause under load, and messages sent twice | `run --placements=5 --rates=10,25 --seconds=20 --pause --twice` |

If a run bends early, make it again from another computer before you believe it: the one that plays the readers can be what is slow. For readers far from the database, run it from another continent.

#### What a run prints

- **How long a question and a count took**, for half, 95% and 99% of the readers, at each speed. Then how many failed, and how many slots stayed empty.
- **Whether every ad was counted**: what the server counted as served and seen, against what was sent. This is also how a refused count shows, because the server answers those as if they had counted.
- **Whether anything broke a promise**: competitors on one page, an ad after its pause was saved and how long the pause took, and how far a goal was passed.
- **Cloudflare's own numbers**: requests, errors and CPU time of the Worker, and queries, their time, and rows read and written of the database. Cloudflare is a few minutes behind, so the script waits for them.
- **Rows for each ad, and what a million cost**, once what the plan includes is used up.

It ends with an error when a count or a promise is wrong. [When a run has passed](#when-a-run-has-passed) has the numbers to hold the rest against.

#### Take it down

Delete the Worker with `npx cf workers delete flight-load-1`, then its two databases, its bucket and its KV namespace in Cloudflare's dashboard. Their names all begin with `flight-load-1`. Delete the token and the copy too.

#### Requests that share a read

**This is the one thing in Flight that Cloudflare could refuse under load, and only a real burst shows it.** In emails, many readers wait for one read (`together()` in `together.ts`). What they share is the running read itself, a promise that belongs to the request that started it, and not only the rows or the picture that come out of it. Cloudflare refuses a request that uses [another request's connection or stream](https://developers.cloudflare.com/workers/observability/errors/), with `Cannot perform I/O on behalf of a different request`.

Waiting for another request's promise is allowed since the compatibility date of October 14, 2024: when it is [settled by the other request](https://developers.cloudflare.com/workers/configuration/compatibility-flags/), the one that waits goes on by itself. This server's date is later, and what comes out is plain data, once all of it is read. In Cloudflare's own runtime on one computer, 60 requests shared one read of D1 and R2 without an error, and 30 more got their answer although the browser of the first had left.

A few requests to a deployed server prove nothing here, because they may never meet in one Worker. `--email=2000` makes them meet: everybody opens the email in the same moment, after what the Worker kept is too old. Then they do it again, and the first ones leave before their answer. It passes when no picture is empty, nothing failed on the server, and every load was counted. After it, search the Worker's logs at Cloudflare for `different request`. If it is there, each request has to read for itself, which costs reads and changes nothing else.

Its other limit is time. Who waits gives up on another's read after a second, twice at most, and then reads alone. When D1 is so slow that a read takes longer, sharing stops just as it is needed most.

### Tier 1: use the shape it has (available)

- **A server for each website or network that sells by itself.** Two Workers have two databases, and one's burst doesn't slow the other. What is lost is one list of sponsors and [packages across websites](network.md). It costs nothing more, because one account's plan covers both.
- **Ask less.** Put the script only on pages with a slot, and close a slot nobody bought instead of filling it.
- **Give flights a last day of their own**, so that old ones aren't read.
- **Keep heavy work away from the peak**: reports of a year, imports and backups.

### Tier 2: less database work for each ad (possible)

These change no promise. `tests/workerd.test.ts` counts the rows of each kind of ad, and `tests/most.test.ts` the statements of each address, so both fail when a change makes an ad cost more.

- **Tally questions in batches.** One of the three rows an ad writes only counts how often its placement was asked. Nothing is billed by it, so it could wait a second in memory, as an email's counts do. It would save a third of the rows. A Worker that stops loses what it held, so Reports would have to say that this number is a little low, and the tests that compare it with what was served would need a tolerance.
- **Send a site's script as a file.** It is a request to the Worker only because it holds the site's settings. The code could be a file, which Cloudflare sends for free, with the settings coming in the first answer. That is one request less for each new reader, but the script needs the settings to find its slots, so an ad would show later.
- **Read ended flights not at all.** One without a last day still costs two rows after its order ended. A column with the last day that counts, kept right whenever a flight or its order is saved, would let the index skip it. That is a change of the tables, for rows that cost next to nothing.
- **Read replicas.** D1 can answer reads from copies close to the reader at no extra price, but only through [its Sessions API](https://developers.cloudflare.com/d1/best-practices/read-replication/), and a copy can be behind. Start with Reports and sponsors' results. `metered()` in `usage.ts` wraps the database and has to pass a session on. A backup, and every choice of an ad, stay with the primary, or a pause no longer works at once.
- **Smart Placement.** It runs the Worker nearer to what it asks. A question in a started Worker makes one trip, so expect little, and measure it. The limits on readers count for each Cloudflare location, so they would count in other places.
- **Look at each header by itself.** A picture still costs a request for every new reader. A bucket with a domain of its own would send it without the Worker, for whoever sets one up. Never turn on the cache for the whole Worker to get there.

### Tier 3: choose from a snapshot (possible, opt-in)

Every question reads the same few flights. A started Worker could keep them for some seconds, as it does for emails, and still run `engine.ts` for each reader. This takes time off the database and hardly any money off the bill, because reads cost almost nothing.

- **Exact stays the default.** An operator turns this on for a site, and the admin, the order's screen and the sponsor's results say so: "A pause can take up to 10 seconds here."
- **Never keep the chosen ad or its token.** Either would give many readers one draw, and break shares and counting.
- **Keep it by site, or by site and placement.** By page, country, device or neighbor there would be more copies than readers. What is kept is the small set of flights that run, with their weights, tiers and rules.
- **An emergency stop has to reach every Worker.** A number that goes up with each pause or takedown makes a snapshot with an older one useless. Reading it from D1 at every question is exact, and one short read in place of a longer one. From KV or anything else that spreads, it is late by as long as that takes, and the screen has to say how long.
- **A flight with a goal is left out**, and read exactly, or gets a block of showings set aside for each Worker, with what is left of a block given back and checked afterwards.

### Tier 4: count in batches (possible, paid plan)

Two of the three rows are the count. Written for many ads at once, they would be a fraction of one.

- **Not in a Worker's memory.** Emails wait 1.5 seconds there, because a load in an email is a rough number. Cloudflare can stop a Worker at any moment, and a sponsor paid for these.
- **Cloudflare Queues** keep a message until it was handled. They can deliver it twice, so the token's row and the total still change in one transaction, as `count.ts` does it. A message is three operations, which is $1.20 for a million ads against about $2 of rows, and a write for each batch on top. The free plan has 10,000 operations a day, which is about 3,300 ads, so there it would hold far less than today.
- **A Durable Object** for a placement or a flight can add up and write now and then. What it holds has to be in its own storage before the browser is told that it arrived, or it is memory again.
- **The time that counts is when the message arrived**, not when it was handled, or an ad seen in time would be late. It still counts on the day it was chosen.
- **Clicks and answers in an ad** keep their own rules: once for a showing, and a poll's reader waits for the result. They can stay as they are, because they are few.
- **Say when a number is final.** Until the last message of a day can have come and the queue is empty, a report says "so far". Then it says it is final, and never changes. An invoice, a suggested credit and the check of a booking wait for that.
- **Say what happens when it is behind.** The delay is shown in the admin, a goal counts what waits, and past an agreed delay new messages go straight to the database again or are refused and counted as refused. None disappears in silence.

### Tier 5: several databases (possible)

When writes or reports fill one database after all of that, split what readers cause: questions, tokens and counts, by site, by network or by a group of placements. Sponsors, orders, credit and invoices stay in one.

- Placements that can be on one page, and all of a package's competitors there, belong in one part.
- A pause is written to every part before the admin says it is done, and says which part refused.
- Reports add up several databases, and a backup has to be of one moment in all of them.
- Each part is another binding in `cloudflare.config.ts`, and a server that runs has to move its rows.

Choose this only when one sale has to reach across all the websites. Otherwise separate servers do the same for less.

### Tier 6: Postgres behind Hyperdrive (fork)

It is a rewrite, and no setting. Articles about Hyperdrive are mostly about websites that read far more than they write, whose answers it can keep. An ad writes for every reader.

- **Hyperdrive keeps the answers of reads** for [60 seconds unless told otherwise](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/). Questions for ads need a configuration with that turned off, or a pause takes a minute.
- **Many readers write one row**: a flight's total of the day. In Postgres each waits for the one before, so it needs rows split in parts, or batches, as in tier 4.
- **The SQL is SQLite's**: `json_each`, `iif`, `instr`, tables without a row ID, and all the migrations in `schema.ts`. So are the numbers `usage.ts` reads from D1's answers.
- **What a copy has to make for itself**: backups, going back a version, the Deploy button, the free plan, and tests against another database.
- **What it costs**: the database's own monthly price, its region and its care, besides what the Worker costs.

### Tier 7: Durable Objects that choose (fork)

One object can choose without a race, because it does one thing at a time. That is also its limit: Cloudflare names [about 1,000 requests a second](https://developers.cloudflare.com/durable-objects/platform/limits/) for a simple one. It is in one place, so far readers wait for the way there and back.

An object for each placement is fast, and doesn't know what the rest of the page shows. Keeping competitors apart, and an order with the whole page, need all of a page's placements at once. So the smallest one that keeps the promises is an object for each site, which brings the limit back to one site's readers.

## What each step does to freshness and accuracy

Tiers 0 to 2 are one column, because they change nothing here. With a replica for reports, those are a moment behind.

| | Today and tiers 0 to 2 | 3, snapshot | 4, batches | 5, several databases | 6, Postgres | 7, Durable Objects |
| --- | --- | --- | --- | --- | --- | --- |
| Pausing or authorizing an order | The next question | Up to the snapshot's age. An emergency stop at once, if it is read from D1 | The next question | The next question, once every part has it | The next question, with Hyperdrive's cache off | The next question, once the object has it |
| A changed share or ad | The next question | Up to the snapshot's age | The next question | As above | As above | As above |
| A goal | Past it only by those who ask in the same moment | Exact only for flights left out of the snapshot | Has to count what waits | As today, for a flight in one part | As today | Exact in one object |
| Competitors, and a whole page | Always | Always | Always | Only with a page's placements in one part | Always | Only with one object for a site |
| A count | Final when it is written | The same | So far, then final | Final | Final | Depends on when it is stored |

A page that is open already keeps its ad until it asks again, after five minutes at most while it is in view. A new placement reaches a page with its next script, after five minutes at most. In an email, a pause works within five seconds for the next load.

## When something fails

| What | What readers see | What sponsors and operators are told |
| --- | --- | --- |
| D1 is slow or down as an ad is chosen | After three seconds the slot closes, and the page goes on. An ad that shows already stays | The Worker notes the failure and emails the administrators |
| D1 is down as an ad is counted | Nothing | The ad ran and isn't counted. Reports have it under what was chosen and never counted. The page doesn't send it again unless something more happens in the ad |
| D1 is down as an email is opened | An empty line one pixel high in place of the picture | The same email to the administrators |
| Too many requests from one network | Its readers get no ad for the rest of the minute | Counted nowhere |
| A program loads pages in great numbers | Ads go on | One to three hours later what it did is flagged, with an email and a line in Reports where you can take it out of the counts ([how](costs.md#telling-readers-from-programs)) |
| *Tier 3:* the snapshot can't be read again | Ads from the last one, for an agreed time, then none | The admin says how old it is |
| *Tier 4:* the queue is behind | Nothing | "So far" on every number that isn't final, with the delay |
| *Tier 5:* one part is down | Slots of that part close, others go on | Reports name the part that is missing, and add up nothing as if it were whole |

## When a run has passed

Write down the numbers before the run, not after. These are to start from:

- **Waiting**: 95% of questions are answered within 300 ms from the database's continent and 600 ms from anywhere, and none takes the three seconds after which a page gives up.
- **Errors**: fewer than one question in 1,000 fails, and none with Cloudflare's `overloaded`.
- **Counting**: what was counted is what was sent, to the last one. Send a tenth of the messages twice, and some a minute late.
- **Choosing**: no ad of an order is chosen by a question that began after its pause was saved. No page has two competitors, and nobody is beside an order with the whole page. Shares are within what chance explains. A goal is passed by no more than asked at the same moment.
- **Breaking it on purpose**: start a report of a year in the middle of a burst, deploy in the middle of one, and leave requests half way.
- **Cost**: requests and rows in Cloudflare's dashboard are what [Costs and limits](costs.md#where-the-numbers-come-from) says, within a tenth.

A run that isn't what a reader does proves nothing about readers, so each result is written down with its fixture, the place it came from and the version. `pnpm proof` checks the pause and 1,000 counts against `pnpm dev`, and runs on every pull request.

## What each step costs

For another million text ads, shown and seen, once what the $5 plan includes is used up, at [Cloudflare's prices](https://developers.cloudflare.com/workers/platform/pricing/) of December 2026.

| Tier | Another million ads | What it asks of whoever runs it |
| --- | --- | --- |
| 0 and 1 | About $4.20: $0.90 of requests and $3.30 of rows written | Nothing, or one more server to update |
| 2, with questions tallied in batches | About $3.20 | Nothing |
| 3 | The same as before. Reading 31 rows for each ad is about 3 cents | Saying how late a pause can be |
| 4, with Queues | About $1.20 for the queue in place of about $2 of rows | A queue to watch, and numbers that are final only later |
| 5 | The same as before | Several databases to move, back up and look after |
| 6 | $0.90 of requests, and the database's own price | A database to run, secure and update, and a copy that can't take Flight's releases as they are |
| 7 | Another $0.15 for each million calls, the objects' running time, and the rows they write | The same |

## Where the settings are

A server is described and deployed by `cloudflare.config.ts`: its databases `FLIGHT_DB` and `DB`, storage `MEDIA`, sessions `SESSION`, and the limits `FLIGHT_LIMIT`, `FLIGHT_CROWD`, `FLIGHT_MAIL` and `SETUP_LIMIT`. A new queue, database or placement setting goes there. Never rename one of those bindings: the next deploy would start empty.

`wrangler.jsonc` is only for Cloudflare's Deploy button and previews of branches. It names no database or storage on purpose, so nothing you add to it reaches a running server.

## What next

- [Costs and limits](costs.md) has what an ad costs, and what to do first when a website gets busy.
- [What can never happen](never.md) has the promises, with the test for each.
- [CONTRIBUTING.md](../CONTRIBUTING.md) says how to run and check a change.
