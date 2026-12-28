/**
 * Makes a copy of this repository deploy to a server of its own, for load tests at Cloudflare:
 *
 *   node scripts/disposable.mjs flight-load-1
 *
 * Only in a clone made for it, and never committed: it writes over cloudflare.config.ts, and a server deployed from
 * that has hardly any limit on what one network may ask. docs/scaling.md has the whole way, from the clone to deleting
 * the server. What a real server is deployed with never comes from here (tests/disposable.test.ts).
 */

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Each limit, and what a disposable server has instead. Workers of one account share the count of a namespace, so another number keeps a test out of a real server's limits. */
const LIMITS = [
	{ namespace: "1001", limit: 300 },
	{ namespace: "1003", limit: 3000 },
	{ namespace: "1004", limit: 20000 },
	{ namespace: "1002", limit: 10, stays: true },
];
const HARDLY_ANY = 10_000_000;
const NAME = '"emdash-flight-server"';

/** The configuration of a disposable server with this name. Pure. */
export function disposable(config, name) {
	// Another name than this could be a server that runs, and a deploy would replace it.
	if (!/^flight-load-[a-z0-9]{1,20}$/.test(name ?? "")) throw new Error("Give it a name such as flight-load-1. It has to start with flight-load-.");
	const put = (text, from, to) => {
		if (text.split(from).length !== 2) throw new Error(`cloudflare.config.ts doesn't have this once: ${from}`);
		return text.replace(from, to);
	};
	return LIMITS.reduce(
		(text, { namespace, limit, stays }) =>
			put(
				text,
				new RegExp(`namespace: "${namespace}",\\s+simple: \\{ limit: ${limit}, period: 60 \\}`),
				`namespace: "9${namespace}", simple: { limit: ${stays ? limit : HARDLY_ANY}, period: 60 }`,
			),
		// The variable is how Cloudflare's builds name a Worker, and could name a real one.
		put(config, `process.env.WRANGLER_CI_OVERRIDE_NAME || ${NAME}`, JSON.stringify(name)),
	);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const file = new URL("../cloudflare.config.ts", import.meta.url);
	const name = process.argv[2];
	try {
		writeFileSync(file, disposable(readFileSync(file, "utf8"), name));
		console.log(`This copy now deploys to ${name}, with limits for a load test. Don't commit it.`);
	} catch (error) {
		console.error(error.message);
		process.exit(1);
	}
}
