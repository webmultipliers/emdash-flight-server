/** What the build and Cloudflare provide, for tests of files that ask for it. Import this first, then those files with import(). */

import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

/** The Worker's bindings, as cloudflare:workers gives them. A test sets what it needs. */
export const env: Record<string, unknown> = {};
Object.assign(globalThis, { testEnv: env });

const STUBS: Record<string, string> = {
	"cloudflare:workers": "export const waitUntil = () => {}; export const env = globalThis.testEnv;",
	"astro:middleware": "export const defineMiddleware = (handler) => handler;",
};

registerHooks({
	resolve: (name, context, next) => (Object.hasOwn(STUBS, name) ? { url: `stub:${name}`, shortCircuit: true } : next(name, context)),
	load(url, context, next) {
		if (url.startsWith("stub:")) return { format: "module", source: STUBS[url.slice("stub:".length)], shortCircuit: true };
		if (url.endsWith("?raw")) return { format: "module", source: `export default ${JSON.stringify(readFileSync(new URL(url), "utf8"))};`, shortCircuit: true };
		return next(url, context);
	},
});
