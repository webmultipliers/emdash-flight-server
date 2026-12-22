# FreeWP Flight

An ad server for any website. It keeps sponsors, creatives, orders and flights, decides what fills each sponsored placement one request at a time, and counts what was served, seen and clicked, without cookies.

It runs on Cloudflare Workers with D1. [EmDash](https://github.com/emdash-cms/emdash) provides sign-in and the admin.

## Using it

Sign in at `/_emdash/admin`. The menu lists:

- **Overview**: what is live, what needs attention, what ends within 14 days, and one form that books everything at once.
- **Orders**: what was agreed with a sponsor. Only an Authorized order runs. Pausing one stops it on every site.
- **Flights**: one creative of an order in one placement, for some days, on every page or only some, and on every device or only some.
- **Creatives** and **Sponsors**: the messages, and who they are for.
- **Placements** and **Sites**: where ads can go. A site's page has the script and slots to put on the website, and the pages and targeting its flights can be for.
- **Test a request**: ask as a page would, and see why each flight wins or loses.
- **Reports**: each placement from request to click, and a file for each sponsor.
- **Claude**: how to let Claude run the ad server with you.

[docs/implementation.md](docs/implementation.md) is the guide for the website's side: slots, targeting, the JavaScript API and its events.

## With Claude

Flight adds its tools to EmDash's MCP server at `/_emdash/api/mcp`: read every record and report, find out why an ad isn't showing, book, save, pause, delete, and make a preview link. An administrator turns them on under Plugins, and connects Claude with that address and their own sign-in. Claude gets Flight's tools and the media library, not the rest of the admin. A booking is a draft until its order is authorized, a repeated booking is made once, and every change is logged as made through MCP.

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
