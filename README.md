# FreeWP Flight

The ad server for FreeWP and other websites. It keeps sponsors, creatives, orders and flights, decides what fills each sponsored placement one request at a time, and counts what was served, seen and clicked, without cookies.

It runs on Cloudflare Workers with D1. [EmDash](https://github.com/emdash-cms/emdash) provides sign-in and the admin.

## Using it

Sign in at `/_emdash/admin`. The menu lists:

- **Overview**: what is live, what needs attention, what ends within 14 days, and one form that books everything at once.
- **Orders**: what was agreed with a sponsor. Only an Authorized order runs. Pausing one stops it on every site.
- **Flights**: one creative of an order in one placement, for some days, on every page or only some, and on every device or only some.
- **Creatives** and **Sponsors**: the messages, and who they are for.
- **Placements** and **Sites**: where messages can go. A site's page has the script to put on it, and the list of pages its flights can be for.

## Local development

```bash
pnpm install
pnpm dev
```

Open http://localhost:4321/_emdash/admin and finish the setup.

```bash
pnpm test        # rules, tokens, limits and records
pnpm typecheck
pnpm proof       # against a running dev server: exact counts, a pause, timing
```

## Deploying

A merge to `development` is built and deployed by Cloudflare. How it is built is in [AGENTS.md](AGENTS.md).
