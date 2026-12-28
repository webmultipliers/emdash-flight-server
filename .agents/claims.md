# What the project says about itself

Each claim made in public, on the website, in the README or on GitHub. "Explained in" is the page that is right when two differ. "Shown by" is what to look at before repeating it. "Say with it" is what a reader needs beside the claim. Checked against version 0.101.1, on December 27, 2026: when you check one again, or change it, change its row.

| Claim | Explained in | Shown by | Say with it |
| --- | --- | --- | --- |
| What was sold decides which ad shows | `docs/never.md` | `engine.ts`, and the tests that `docs/never.md` names; the home page's squares are drawn by it | Shares are drawn, so a week lands close to one and not exactly on it |
| Known bots don't count, and views that look fake are flagged, by the placement's own history and not by a most in a day | `docs/traffic.md` | `tests/crowd.test.ts`, `tests/judged.test.ts`, `tests/rules.test.ts` | It flags, and the operator takes out. Hosting companies and browsers a program runs don't count either, unless the operator says so. It needs a week first, of the placement or of another on the website. It tells floods and programs that stand out, not every fake view |
| A share is of something | `docs/selling.md` | `audit.ts` | Always name of what: all views, or the views on recipe pages |
| It sets no cookies for readers and keeps no profiles | `docs/privacy.md` | `docs/privacy.md` lists all that is kept | "For your readers": whoever signs in gets a cookie |
| Both sides can check what was got | `docs/bookings.md` | The sponsor's results, and the tour's sixth stop | For ads on some pages only, such as recipes, the server can't always tell |
| It suggests a credit when a booking falls short | `docs/payments.md` | `docs/payments.md`, "Credit for a sponsor" | It suggests one. You give it |
| Sponsors pay you directly, and nobody takes a part | `docs/payments.md` | `tests/pay.test.ts`, against a stand-in for Stripe | Stripe charges its own fee |
| An approved ad runs, paid or not | `docs/payments.md` | `tests/pay.test.ts` | Unless you chose that it waits for its payment. A running ad never stops over money |
| $0 for about 30,000 ads a day, $5 for 3.3 million a month | `docs/costs.md` | Measured, as `docs/costs.md` says | Cloudflare can change its prices |
| $0.90 for another million | `docs/costs.md` | The same | Only up to about 15 million a month. After that it is about $4.20 |
| It kept up with 25 to 50 new readers a second | `docs/costs.md` | `pnpm load`, five flights and one ad for each reader | On one computer. It says nothing about Cloudflare, and new readers a second aren't readers at once |
| Works in newsletters | `docs/email-ads.md` | `tests/mail.test.ts` | Pictures only |
| Works on any website | `docs/implementation.md` | One script, which needs nothing of a CMS |  |
| One server runs a network of websites | `docs/network.md` | `tests/network.test.ts`, and `tests/own.test.ts`, `tests/staff.test.ts` and `tests/books.test.ts` have servers with several sites | All of them use one Stripe account |
| A package can be on one website, some, or the entire network | `docs/network.md` | `tests/network.test.ts` | The network has text ads, image ads or banners, and no places in emails. What joins later is added where there is room |
| You can install it without code | `docs/start.md` | A server was set up this way | It needs a Cloudflare and a GitHub account |
| Bring bookings from another ad server, and leave again | `docs/importing.md` | Tests with files made from the programs' documentation | Which parts of each come, and which don't |
| Files for QuickBooks Online and Xero | `docs/accounting.md` | Tests of the files | Import one small month first |
| Works with any AI app that speaks MCP | `docs/ai.md` | Tried with Claude and OpenAI's Codex | Name more than one app. Whether an app asks before it acts is up to the app, so say that a draft never goes live by itself, not that nothing goes live without a yes |
| No AI chooses an ad | `docs/ai.md` | `engine.ts` calls nothing | |
| It is better or worse than another program | `docs/compare.md` | Each program's own pages, on the date that page gives | Link to it and don't repeat its rows |

## What grows old by itself

Someone reads these again at the times below, and whenever a release changes what they say. Open what is on the right, change what differs, and only then set the new day: a day says that somebody looked, so never move it alone. Nothing does this by itself.

| Where | When | What to open |
| --- | --- | --- |
| `docs/compare.md` | Every three months, and before the project is announced anywhere | Each program's own pages, which the lines link to |
| `docs/costs.md`, which the calculator follows, and the prices in `README.md` | Every three months | Cloudflare's prices for Workers, D1 and R2. Measure again only after a change to what one ad reads or writes |
| `docs/ai.md`, the table of apps | Every three months | Each app's own page about MCP servers |
| `docs/consent.md` and `docs/email-ads.md` | Every six months | The guides of the consent tools and of the email services |
| `docs/ghost-and-emdash.md`, `docs/wordpress.md` and `docs/own-domain.md` | When a new major version of one comes out | A fresh installation of it |

Any other sentence names no day, no year and no "now", "new" or "soon", so that it is as true next year. Days in an example are only an example, and those of the made-up week come from `playground/story.ts`. The changelog is where days belong.
