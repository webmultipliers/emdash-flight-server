# Security policy

## Reporting a vulnerability

Please report security problems privately, through GitHub's form: [Report a vulnerability](https://github.com/webmultipliers/emdash-flight-server/security/advisories/new). Don't open a public issue, pull request or discussion for one.

Say what an attacker can do, on which version, and how to reproduce it.

Only the latest version gets security fixes.

## What is in scope

This repository's own code, in particular what answers people who aren't signed in to the admin.

### What readers and websites reach

- The public addresses (`src/flight/router.ts`): the script, everything under `/v1/`, such as `/v1/decide`, `/v1/count`, `/v1/answer`, `/v1/preview`, `/v1/pick`, `/v1/report`, `/v1/reached`, `/v1/here`, `/v1/version`, `/v1/image/`, `/v1/film/`, `/v1/html/` and the pictures and links of ads in emails at `/v1/e/`, the address sponsors report sales to (`/sold/`), and the tracked links at `/go/`.
- The script a website loads (`src/flight/client/flight.js`), which must write a sponsor's words as text only.
- A decision, which must hold the winning creative and nothing about other candidates, tiers, weights, dates or money.
- The tokens a count carries (`src/flight/tokens.ts`), which must be impossible to make up, change or count twice.
- HTML ads (`src/flight/html.ts`), which are other people's programs: one must stay in its sandboxed frame, and never reach the page it is on, the admin or a reader's session.
- The link to choose an ad's spot (`src/flight/pick.ts`), which may only propose one: nothing moves until an administrator, or someone who manages placements, approves it.

### What sponsors reach

- The sponsor pages (`src/flight/sponsor.ts`, `src/flight/requests.ts`): a private page must show one request and its own order to someone with its link, and nothing a stranger types may run as code or go live by itself.
- The other pages that open with a private link: a proposal (`/proposal/`, `src/flight/proposals.ts`), an invoice (`/invoice/`, `src/flight/invoices.ts`), an order's public results (`/shown/`, `src/flight/showcase.ts`), a political ad's notice (`/notice/`, `src/flight/notice.ts`) and the one that stops results (`/stop/`), which must each show and change only what their link is for.
- Sponsors' accounts (`src/flight/signin.ts`, `src/flight/accounts.ts`, `src/flight/portal.ts`): nobody may get in without a passkey of the account or an unused link from an administrator, an account must open only what it is linked to, on every page and with every form, and none may reach the admin.
- Payments (`src/flight/pay.ts`): nobody may make an order look paid, and the Stripe key must never leave the server but to Stripe.
- Discount codes and offers (`src/flight/pricing.ts`, `src/flight/requests.ts`): a page must not say why a code doesn't work, let codes be guessed without a limit, or say that somebody else made an offer.
- Links that show an ad before it runs (`src/flight/preview.ts`, `src/flight/versions.ts`): one must show only its own ad, for as long as it is meant to, and an ad a sponsor still types must be seen in their own browser only.
- The page that names a website's sponsors (`src/flight/named.ts`), which must name only those who were turned on.

### What people who work on a server reach

- The setup code (`src/setup.ts`), which must keep a new installation closed to anyone without it.
- What someone who isn't an administrator can see and change (`src/flight/staff.ts`), above all of a site they don't work on.
- The server's own address: the media kit (`src/flight/kit.ts`) must show only sites that are open to sponsors, and the guide (`src/flight/handbook.ts`) only what the person who is signed in may see.
- Files that are uploaded: a backup to make a server from (`src/flight/backup.ts`), another program's records or a spreadsheet (`src/flight/import.ts`), a file of templates (`src/flight/templates.ts`), the zip of an HTML ad and pictures (`src/flight/pictures.ts`), which must not run on the server or in the admin, or be taken from someone without the right to it.

### What other programs reach, and what the server opens

- The API (`src/flight/api.ts`): a key must do nothing its job, sites and contact details don't include, one that was replaced, turned off or deleted must stop at once, and no key may be kept or shown again.
- The addresses other tools read (`/data/`, `src/flight/feeds.ts`), which must open only the files that were turned on for their key, without contact details unless those were turned on too, and change nothing.
- Messages to other tools (`src/flight/connections.ts`), backups (`src/flight/backup.ts`) and the tools for AI apps (`src/flight/tools.ts`), which must hold no key or secret of the server.
- Opening an ad's link (`src/flight/follow.ts`): only an address on the public web may be opened, on every redirect too, never this server or a local network, and nothing of the page may be shown or kept.
- What else the server opens: a page that is checked for its script (`src/flight/check.ts`), which must be on a domain of that site and is never shown, and the pictures an import names (`src/flight/import.ts`), of which only what is a picture by its bytes may be kept, and each of which has to be on the public web.
- What Cloudflare's queue says of emails that came back (`src/flight/returned.ts`), which anyone's mail server can write words in.
- The workflows that update a copy (`update.yml` and `version.yml`, `scripts/update.mjs`, `scripts/version.mjs`): only someone who can change the repository may choose its version, and nothing but this project's releases may be merged by itself.

## What isn't

Report problems in EmDash or Cloudflare to those projects.
