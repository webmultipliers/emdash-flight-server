/**
 * After a build of a branch at Cloudflare, puts what was built where Wrangler
 * finds it for a preview (wrangler.jsonc). Wrangler refuses to run beside the
 * folder that `cf` deploys from, so this moves it.
 *
 * Never on main: there, that refusal is what stops a deploy with Wrangler,
 * which would take a running server's databases away.
 */

import { cpSync, rmSync } from "node:fs";

const branch = process.env.WORKERS_CI_BRANCH;

if (process.env.WORKERS_CI && branch && branch !== "main") {
	rmSync("dist/preview", { recursive: true, force: true });
	cpSync(".cloudflare/output/v1/workers/default", "dist/preview", { recursive: true });
	rmSync(".cloudflare/output", { recursive: true });
}
