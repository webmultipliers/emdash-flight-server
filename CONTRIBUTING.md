# Contributing

Issues and small fixes are welcome. For anything larger, open an issue first, so that nobody writes code that can't be merged.

Report security problems privately, as [SECURITY.md](SECURITY.md) says, and never in an issue.

## Setting up

You need Node 22.16 or later and pnpm. No Cloudflare account is needed: the database and storage are local.

```bash
pnpm install
pnpm dev
```

Open http://localhost:4321/_emdash/admin and finish the setup. Add a site, a placement and a booking from the Overview. To see an ad on a page of your own, put that page's address, port included, on the site's list of domains.

## Finding your way

[AGENTS.md](AGENTS.md) says what each file does and which rules break things when they aren't kept. It is for people and coding agents alike. [docs/implementation.md](docs/implementation.md) is the website's side.

A few words you will meet:

- A **site** has **placements**, the places where ads can go.
- A **sponsor** has **creatives**, what readers see, and **orders**, what was agreed.
- A **flight** puts one creative of an order in one placement, for some days.
- `sponsored`, `desc` and `ctatext` are the sponsor's name, the message and the link's text. The names come from OpenRTB Native, the ad industry's format.

## Before a pull request

```bash
pnpm format
pnpm test
pnpm typecheck
```

`pnpm format` lays out the code and points out mistakes. A pull request that skips it fails its checks.

If you changed how ads are chosen or counted, run `pnpm proof` too, with `pnpm dev` running in another terminal.

- Keep it to one change, and add a test for it.
- Change the docs that describe what you changed.
- If it changes what a server does, raise `version` in `package.json` and add a section to `CHANGELOG.md`, in words for someone who runs one. Changes to documents alone need neither.
- Say so if it changes a tool in `src/flight/tools.ts`: servers with Claude connected have to approve the tools again.

It is an ad server for any website, so nothing in it may depend on one CMS, theme or customer.

By contributing, you agree that your work is released under the [MIT license](LICENSE).
