This is FreeWP Flight, an ad server for FreeWP and other websites. It runs on Cloudflare Workers and uses EmDash, a CMS built on Astro, for its admin. It has no content of its own: the only public page says what it is and links to the admin.

## Commands

```bash
pnpm dev              # Start the Astro dev server
npx emdash types      # Regenerate TypeScript types from a running site
```

The admin UI is at `http://localhost:4321/_emdash/admin`.

## Key Files

| File                    | Purpose                                                                       |
| ----------------------- | ----------------------------------------------------------------------------- |
| `astro.config.mjs`      | EmDash's setup: database, storage, the Flight screens and what the menu hides |
| `cloudflare.config.ts`  | The Worker's databases, bucket, trigger and rate limit                        |
| `seed/seed.json`        | What a new installation starts with: a title, and no content types            |
| `src/live.config.ts`    | EmDash loader registration (boilerplate, needed even without content)         |
| `src/pages/index.astro` | The one public page                                                           |

## Flight

Flight decides what shows in the sponsored placements of other websites, and counts it. It is in `src/flight/`. EmDash gives it sign-in, users and the frame its screens sit in; its records are its own, in a database of its own, and none of them are EmDash content types. The spec is "Flight Server: spec for feedback" (December 22, 2026).

The records: a **site** has **placements**. A **sponsor** has **creatives** (what readers see) and **orders** (what was agreed). A **flight** puts one creative of an order in one placement, for some days, in a tier.

| File                          | Purpose                                                                                         |
| ----------------------------- | ----------------------------------------------------------------------------------------------- |
| `src/worker.ts`               | The Worker. Flight's public addresses are answered before EmDash sees the request               |
| `src/middleware.ts`           | Opens the admin on Flight, gives each person a menu that starts with it, and answers with a sponsor's file |
| `src/blog.ts`                 | Removes the blog this server was first installed with, once                                     |
| `src/flight/router.ts`        | The public addresses: `GET /<site>/flight.js`, `POST /v1/decide`, `POST /v1/count`, `POST /v1/preview`, `GET /v1/image/<key>` |
| `src/flight/schema.ts`        | The tables in `FLIGHT_DB` (a D1 database of its own) and their migrations                       |
| `src/flight/trial.ts`         | The first sites, placements and booking, added once by a migration                              |
| `src/flight/freewp.ts`        | What the WordPress plugin held on freewp.com, brought over once by a migration                  |
| `src/flight/engine.ts`        | The deciding rules, pure, and the only copy                                                     |
| `src/flight/creative.ts`      | The formats (text ad, image ad), their limits, and what is wrong with a message                 |
| `src/flight/pages.ts`         | Page keys, and which pages and devices a flight is for                                          |
| `src/flight/decide.ts`        | Reads one placement's candidates and answers                                                    |
| `src/flight/count.ts`         | Checks a count and adds it to the day's totals                                                  |
| `src/flight/tokens.ts`        | The signed tokens a count must carry                                                            |
| `src/flight/orders.ts`        | An order's kinds, statuses and payment states, which tiers each kind allows, and money          |
| `src/flight/store.ts`         | Reads, checks and saves every record, with the change log; `standing()` says what a flight does |
| `src/flight/report.ts`        | Results by day, a sponsor's file (CSV) and what orders are worth                                |
| `src/flight/preview.ts`       | Preview links: one creative in place, before it is live                                         |
| `src/flight/screens.ts`       | The lists, forms and overview, as Block Kit. Pure; `PAGES` is the admin's menu                  |
| `src/flight/plugin.ts`        | What happens when something on a screen is pressed or saved                                     |
| `src/flight/client/flight.js` | The script a website loads. Plain browser JavaScript, served as it is                           |

A new format goes in `FORMATS` and `served()` (`creative.ts`) and in `DRAWN` (`client/flight.js`); each placement says which ones it takes.

A new field needs a migration in `schema.ts`, its check in `CLEAN` (`store.ts`) and its input in `fields()` (`screens.ts`).

Rules that break things:

- Stored data only grows. A migration adds; it never renames or removes a table or column, so the previous version still runs after a rollback.
- A decision answers with the winning creative and nothing else. Other candidates, tiers, weights and dates never leave the server.
- `standing()` in `store.ts` says in words what `decide.ts` does. Change both; `tests/records.test.ts` holds them together.
- A save refuses only what can't be stored or would break another record. Anything else is saved and named as a problem.
- A page says what it is with keys in its head (`<meta name="flight-keys" content="type:category category:hosting">`), and one placement can have its own (`data-flight-keys`). They are stored in flights, so a site never renames one. The script sends the keys, never the address.
- The script writes a creative's words as text, never as HTML, sets no cookie and stores nothing on the reader's device.
- An image ad's pictures are uploads in EmDash's media library, stored in a creative by their key and served to websites by Flight's own address, not EmDash's. EmDash's menu shows the library only when there are content types, so the Creatives screens link to it.
- A goal counts served impressions, as in the plugin. `spentBy()` (`engine.ts`) stops a flight at its goal, and for the day at today's part of it; a message already drawn stays past today's part.
- A sponsor's file never holds money, a tier, a share, a name from the operator's own lists or another sponsor. Money of different kinds is never added together.
- A site styles an ad through CSS variables (`--flight-*`) and named parts (`flight-message::part(box)`: `box`, `label`, `ad`, `picture`, `words`, `icon`, `sponsor`, `title`, `desc`, `link`, `preview`). Sites depend on those names, so they never change.
- Decisions read D1 every time, so a pause works at once. Don't add a cache in front of them.
- `tests/fixtures/explain.json` is copied from the WordPress plugin (`webmultipliers/freewp-flight`). It keeps the two engines deciding alike: change both or neither.
- A branch preview has no database, bucket, trigger or rate limit (`cloudflare.config.ts`): it proves that the branch builds and uploads, and can't open the site. `cf previews deploy` creates no resources, so real previews would need theirs made first and named by ID.

Checks: `pnpm test` (the rules, tokens, limits and records), `pnpm typecheck`, and `pnpm proof` against a running dev server, which counts 1,000 showings, pauses an order during traffic and times decisions.

## Skills

Agent skills are in `.agents/skills/`. Load them when working on specific tasks:

- **building-emdash-site** -- Querying content, rendering Portable Text, schema design, seed files, site features (menus, widgets, search, SEO, comments, bylines). Start here.
- **creating-plugins** -- Building EmDash plugins with hooks, storage, admin UI, API routes, and Portable Text block types.
- **emdash-cli** -- CLI commands for content management, seeding, type generation, and visual editing flow.

## Documentation

The EmDash docs are available as an MCP server at `https://docs.emdashcms.com/mcp`. When you need to verify an API, hook, config option, field type, or pattern, call `search_docs` against the live documentation rather than relying on training-data recall. The docs reflect current behaviour; assumptions may not.

This template ships with `.mcp.json`, `.cursor/mcp.json`, and `.vscode/mcp.json` so Claude Code, Cursor, and VS Code auto-discover the docs server. Other tools (OpenCode, Windsurf, etc.) need a manual one-time setup -- see [docs.emdashcms.com/docs-mcp](https://docs.emdashcms.com/docs-mcp).
