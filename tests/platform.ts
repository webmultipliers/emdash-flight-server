/** What the build and Cloudflare provide, for tests of files that ask for it. Import this first, then those files with import(). */

import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

/** The Worker's bindings, as cloudflare:workers gives them. A test sets what it needs. */
export const env: Record<string, unknown> = {};
Object.assign(globalThis, { testEnv: env });

const STUBS: Record<string, string> = {
	"cloudflare:workers": "export const waitUntil = () => {}; export const env = globalThis.testEnv;",
	"astro:middleware": "export const defineMiddleware = (handler) => handler;",
	"virtual:emdash/build": "export const devServer = false;",
	"virtual:emdash/config": "export default {};",
};

registerHooks({
	resolve: (name, context, next) => (Object.hasOwn(STUBS, name) ? { url: `stub:${name}`, shortCircuit: true } : next(name, context)),
	load(url, context, next) {
		if (url.startsWith("stub:")) return { format: "module", source: STUBS[url.slice("stub:".length)], shortCircuit: true };
		// Astro makes the guide's pages as the server is built.
		if (url.endsWith("/src/docs.ts"))
			return {
				format: "module",
				source: `export const docs = async () => ({ start: { title: "From nothing to a sold ad", html: "<p>One &amp; two.</p><h2 id='a'>Add a site</h2><ul><li>Press <b>Sites</b></li></ul><h2>Then</h2><p>See <a href='/x'>it</a></p>", headings: [{ slug: "a", text: "Add a site" }, { slug: "b", text: "Then" }] } });`,
				shortCircuit: true,
			};
		if (url.endsWith("?raw")) return { format: "module", source: `export default ${JSON.stringify(readFileSync(new URL(url), "utf8"))};`, shortCircuit: true };
		return next(url, context);
	},
});
