# Where Flight relies on EmDash's insides

EmDash gives sign-in, users, the media library and the frame of the admin. What it documents, such as `definePlugin()`, hooks, routes, tools and `emdash/plugin-utils`, isn't listed here. This is the rest: what a new version can change without saying so. Take a newer EmDash in a pull request of its own, run the tests named here first, and try by hand what no test holds.

| What Flight relies on | Where | When it changes | Held by |
| --- | --- | --- | --- |
| The code of the admin's menu, changed as the server is built | `scripts/menu.mjs` | EmDash's own order comes back, with a warning in the build | `tests/menu.test.ts` |
| How the admin loads an icon it doesn't have at hand, changed the same way | `scripts/icons.mjs` | Opening the admin loads every icon there is, with a warning in the build | `tests/menu.test.ts` |
| The menu kept with each person (`adminLayout` of their data) | `src/menu.ts`, `src/middleware.ts` | Pages an ad server has no use for are listed again | `tests/menu.test.ts`, for Flight's side only |
| A `</title>` in the head of the admin's page | `src/install.ts` | The admin can't be installed as an app | `tests/install.test.ts` |
| `handleMediaDelete` and `handleMediaGet` on `locals.emdash` | `src/middleware.ts` | No picture can be deleted at all, so none is lost under an ad | `tests/emdash.test.ts` |
| The address that replaces a picture's file | `keepFile()` in `src/middleware.ts` | A running ad's picture could be replaced | `tests/emdash.test.ts` |
| The table `media`, read and written | `src/flight/pictures.ts`, `library.ts`, `backup.ts`, `import.ts` | Pictures aren't found, or a booked request's can't be kept | `tests/emdash.test.ts` |
| The table `users`, and its numbers for roles | `src/flight/staff.ts`, `alerts.ts`, `src/setup.ts` | Nobody is emailed, or a job counts for the wrong person | `tests/emdash.test.ts` |
| The options `site:url` and `emdash:setup_complete` | `src/flight/address.ts`, `src/setup.ts` | Links have the wrong address, or a server that is set up asks for its code | `tests/emdash.test.ts` |
| Its log of tools (`audit_logs`), and the names of apps with their tokens (`_emdash_oauth_tokens`, `_emdash_oauth_clients`, `_emdash_api_tokens`), only read | `src/flight/asked.ts` | AI requests from before 0.101.0 are gone from the list, or new ones don't say which app asked | `tests/emdash.test.ts` |
| The address `/_emdash/api/mcp`, and the shape of its messages and refusals (`_meta.code`) | `src/flight/asked.ts` | What AI apps ask for isn't kept, or says the wrong end | `tests/emdash.test.ts` |
| The addresses where a connecting app reads what it can ask for | `OFFERS` in `src/middleware.ts` | An app is offered the whole server, which its person still has to allow | `tests/middleware.test.ts`, for Flight's side only |
| The header `X-EmDash-Request` and the answer's shape on `/_emdash/api/plugins/flight/admin` | `src/middleware.ts`, `src/admin/` | Screens or files that are sent are refused | Nothing: open a screen and restore a backup |
| Extra fields in a plugin's answer, passed on as they are (`found`, `at`) | `src/flight/plugin.ts`, `src/admin/` | The search finds nothing, or Back leaves the page | Nothing: search for a sponsor, open one, and go back |
| The router of the admin, which leaves what stands behind a page's address alone | `src/admin/index.tsx` | Back, Forward and Reload open a list instead of a record | Nothing: open a record and reload |
| The version of Kumo the admin asks for | `package.json` | The browser loads two of them | `tests/look.test.ts` |
| Consent to tools, kept by each one's name, words and input | `src/flight/tools.ts` | Agent access turns off after an update | Nothing |
| Whether Agent access is on, and what was allowed, in `_plugin_state` | `src/flight/agent.ts` | Nobody is told that an update turned the tools off, or the Overview can’t be opened | `tests/emdash.test.ts` |
| The changes EmDash makes to its own database | `BACK_TO` in `src/flight/updates.ts` | An older version may not start with them | `tests/updates.test.ts` |
| How EmDash checks consent to tools, patched to do it once a request and not once for every tool | `patches/`, `pnpm-workspace.yaml` | Each request of an AI app takes ten times the computing, and Cloudflare’s free plan refuses many | `tests/emdash.test.ts`, and `pnpm install` stops |
| `@oslojs/crypto`, patched for passkeys | `patches/`, `pnpm-workspace.yaml` | 1 passkey in 256 never signs in | `tests/accounts.test.ts`, and `pnpm install` stops |

A new place like these gets its row here, and a test with the real EmDash where there can be one (`tests/emdash.test.ts`).
