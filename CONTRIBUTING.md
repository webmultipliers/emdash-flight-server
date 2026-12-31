# Contributing

Issues and small fixes are welcome. For anything larger, open an issue first, so that nobody writes code that can't be merged.

Report security problems privately, as [SECURITY.md](SECURITY.md) says, and never in an issue.

## Setting up

You need Node 22.16 or later and pnpm. No Cloudflare account is needed: the database and storage are local.

```bash
pnpm install
pnpm dev
```

Open http://localhost:4321/_emdash/admin and finish the setup. A local server asks for no setup code. Add a site, a placement and a booking from the Overview. To see an ad on a page of your own, put that page's address, port included, on the site's list of domains.

## Finding your way

[AGENTS.md](AGENTS.md) leads to what each file does and to the rules that break things when they aren’t kept, by subject. It is for people and coding agents alike. [docs/implementation.md](docs/implementation.md) is the website's side, [docs/client.md](docs/client.md) the addresses its script asks, and [docs/admin.md](docs/admin.md) what each screen is for.

A few words you will meet in the code:

- A **site** has **placements**, the places where ads can go.
- A **sponsor** has **creatives**, what readers see, and **orders**, what was agreed.
- A **flight** puts a creative of an order, or a few that take turns, in one placement, for some days.
- `sponsored`, `desc` and `ctatext` are the sponsor's name, the message and the link's text. The names come from OpenRTB Native, the ad industry's format.

## Before a pull request

```bash
pnpm format
pnpm test
pnpm typecheck
```

`pnpm format` lays out the code and points out mistakes. A pull request that skips it fails its checks, which also build the server.

The project's website is [www.serveflight.com](https://www.serveflight.com/). Its pages are made here: `pnpm website` builds them into `dist-website`. Those in `website/` show `README.md`, `CHANGELOG.md` and `docs/` as they are. To work on it, run `pnpm exec astro dev --root website`.

`pnpm playground` builds the public playground (`playground/`) into `dist-playground`. To work on it, run `pnpm exec vite --config playground/vite.config.mjs`.

`pnpm usable` opens each kind of ad in the built playground, on a light page and a dark one, and checks it for accessibility. Run it after `pnpm playground` if you changed how an ad looks. It needs Chrome or Chromium. Where it isn't found, say where it is in `CHROME`.

`node scripts/graphics.mjs` draws the charts and drawings of the documents again, light and dark. Run it after `pnpm playground` if you changed what one of them says: how an ad is chosen, a number in `docs/costs.md` or how a kind of ad looks. It needs [Playwright](https://playwright.dev), which isn't one of the packages here.

Two more need `pnpm dev` running in another terminal:

- `pnpm proof`, if you changed how ads are chosen or counted. It counts 1,000 showings, pauses an order during traffic and times decisions. Every pull request runs it too.
- `pnpm load`, if you changed what a request for an ad does. It measures how many readers a server keeps up with. `--placements`, `--flights`, `--rates` and more, which the top of `scripts/load.mjs` lists, change what it asks. It can also [measure a server at Cloudflare made for it](docs/scaling.md#tier-0-measure-on-cloudflare-available).

And for the pull request itself:

- Keep it to one change, and add a test for it.
- Change the [documents](README.md#documentation) that describe what you changed. They are also in every server's own guide.
- If it changes what a server does, raise `version` in `package.json` and add a section to `CHANGELOG.md`, in words for someone who runs one. Changes to documents alone need neither.
- Say so if it changes a tool in `src/flight/tools.ts`: servers with an AI app connected have to approve the tools again.

It is an ad server for any website, so nothing in it may depend on one CMS, theme or customer.

By contributing, you agree that your work is released under the [MIT license](LICENSE).
