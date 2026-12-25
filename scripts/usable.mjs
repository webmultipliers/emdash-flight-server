/**
 * Looks at every kind of ad as someone does who can't see it, or not well: in
 * the playground, on a light page and on a dark one, with the rules of axe
 * (WCAG 2.2, AA). It needs Chrome, whose place can be said in CHROME.
 *
 *   pnpm playground && pnpm usable
 */

import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const BUILT = fileURLToPath(new URL("../dist-playground/", import.meta.url));
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const CHROME = [
	process.env.CHROME ?? "",
	"/usr/bin/google-chrome",
	"/usr/bin/chromium",
	"/opt/pw-browsers/chromium",
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((one) => one !== "" && existsSync(one));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

/** Runs in the browser: opens the playground, takes each kind in both colors, and writes down what axe finds. */
async function look() {
	const rest = (ms) => new Promise((done) => setTimeout(done, ms));
	const frame = document.querySelector("iframe");
	const page = frame.contentDocument;
	const kinds = [...page.querySelectorAll("#kind .choice")];
	const found = [];
	for (const dark of [false, true])
		for (const kind of kinds) {
			page.querySelector("[name=dark]").checked = dark;
			kind.querySelector("input").checked = true;
			page.querySelector("#kinds").dispatchEvent(new Event("input"));
			await rest(700);
			const shop = page.querySelector("#shop");
			const inside = shop.contentWindow;
			if (!inside.axe) {
				const script = shop.contentDocument.createElement("script");
				script.textContent = await (await fetch("/axe.js")).text();
				shop.contentDocument.head.append(script);
			}
			const name = `${kind.querySelector("strong").textContent}, ${dark ? "dark" : "light"}`;
			for (let tries = 0; tries < 20 && !shop.contentDocument.querySelector("flight-message"); tries++) await rest(200);
			const ad = shop.contentDocument.querySelector("flight-message");
			if (!ad) {
				found.push(`${name}: it doesn’t show`);
				continue;
			}
			const { violations } = await inside.axe.run(shop.contentDocument.querySelector("[data-flight]"), {
				runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
				iframes: false,
			});
			for (const one of violations) found.push(`${name}: ${one.help} (${one.id}), ${one.nodes.map((node) => node.html).join(" ")}`);
		}
	document.body.replaceChildren(Object.assign(document.createElement("pre"), { textContent: JSON.stringify({ looked: kinds.length * 2, found }) }));
}

if (!CHROME) {
	console.error("No Chrome found. Say where it is in CHROME.");
	process.exit(1);
}
if (!existsSync(join(BUILT, "index.html"))) {
	console.error("There is no playground yet. Run pnpm playground first.");
	process.exit(1);
}
const driver = `<!doctype html><title>Usable</title><body><iframe src="/index.html" width="1200" height="2400"></iframe><script>
	document.querySelector("iframe").addEventListener("load", () => (${look})().catch((error) => { document.body.innerHTML = "<pre></pre>"; document.querySelector("pre").textContent = JSON.stringify({ looked: 0, found: [String(error)] }); }));
</script>`;
const server = createServer(({ url }, response) => {
	const path = normalize(new URL(url, "http://localhost").pathname);
	const file = join(BUILT, path);
	const [type, body] =
		path === "/look"
			? ["text/html", driver]
			: path === "/axe.js"
				? ["text/javascript", AXE]
				: existsSync(file) && extname(file) in TYPES
					? [TYPES[extname(file)], readFileSync(file)]
					: [];
	response.writeHead(body ? 200 : 404, { "Content-Type": `${type ?? "text/plain"}; charset=utf-8` }).end(body ?? "");
}).listen(0, "127.0.0.1");
await new Promise((done) => server.once("listening", done));

const profile = mkdtempSync(join(tmpdir(), "usable-"));
try {
	const { stdout } = await promisify(execFile)(
		CHROME,
		[
			...["--headless=new", "--no-sandbox", "--disable-gpu", "--no-proxy-server", `--user-data-dir=${profile}`],
			...["--window-size=1280,2600", "--virtual-time-budget=60000", "--dump-dom", `http://127.0.0.1:${server.address().port}/look`],
		],
		{ timeout: 120_000, maxBuffer: 50_000_000 },
	);
	const said = /<pre>([\s\S]*?)<\/pre>/.exec(stdout)?.[1];
	if (!said) throw new Error("Chrome didn’t get through all of them.");
	const { looked, found } = JSON.parse(said.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&"));
	if (found.length > 0 || looked === 0) throw new Error(found.join("\n") || "There was nothing to look at.");
	console.log(`${looked} ads, each kind on a light page and on a dark one, and nothing in anyone’s way.`);
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
} finally {
	server.close();
	rmSync(profile, { recursive: true, force: true });
}
