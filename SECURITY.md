# Security policy

## Reporting a vulnerability

Please report security problems privately, through GitHub's form: [Report a vulnerability](https://github.com/webmultipliers/emdash-flight-server/security/advisories/new). Don't open a public issue, pull request or discussion for one.

Say what an attacker can do, on which commit, and how to reproduce it.

Only the latest version gets security fixes.

## What is in scope

This repository's own code, in particular what answers people who aren't signed in:

- the setup code (`src/setup.ts`), which must keep a new installation closed to anyone without it;
- the public addresses (`src/flight/router.ts`): the script, `/v1/decide`, `/v1/count`, `/v1/preview`, `/v1/pick` and `/v1/image/`;
- the link to choose an ad's spot (`src/flight/pick.ts`), which may only propose one: nothing moves until an administrator, or someone who manages placements, approves it;
- the addresses other tools read (`/data/`, `src/flight/feeds.ts`), which must open only the files that were turned on for their key, without contact details unless those were turned on too, and change nothing;
- what someone who isn't an administrator can see and change (`src/flight/staff.ts`), above all of a site they don't work on;
- the sponsor pages (`src/flight/sponsor.ts`, `src/flight/requests.ts`): a private page must show one request and its own order to someone with its link, and nothing a stranger types may run as code or go live by itself;
- a decision, which must hold the winning creative and nothing about other candidates, tiers, weights, dates or money;
- the tokens a count carries (`src/flight/tokens.ts`), which must be impossible to make up, change or count twice;
- the script a website loads (`src/flight/client/flight.js`), which must write a sponsor's words as text only.

Report problems in EmDash or Cloudflare to those projects.
