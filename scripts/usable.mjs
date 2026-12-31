/**
 * Looks at every kind of ad as someone does who can't see it, or not well: in
 * the playground and in the gallery, on a light page and on a dark one, with the rules of axe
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

/** Runs in the browser: opens both pages, takes each kind in both colors, and writes down what axe finds. */
async function look() {
	const rest = (ms) => new Promise((done) => setTimeout(done, ms));
	/** An ad is asked for once Chrome has drawn its place. Its clock runs ahead of a slow computer, but stands still while something is fetched. */
	const again = async () => {
		await fetch("/moment");
		await rest(200);
	};
	const [frame, side] = document.querySelectorAll("iframe");
	const page = frame.contentDocument;
	const axe = await (await fetch("/axe.js")).text();
	const RULES = { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"], iframes: false };
	/** What axe finds in one page, or in a part of it. */
	async function check(name, inside, part = inside.document) {
		if (!inside.axe) {
			const script = inside.document.createElement("script");
			script.textContent = axe;
			inside.document.head.append(script);
		}
		const { violations } = await inside.axe.run(part, RULES);
		for (const one of violations) found.push(`${name}: ${one.help} (${one.id}), ${one.nodes.map((node) => node.html).join(" ")}`);
	}
	const kinds = [...page.querySelectorAll("#kind .choice")];
	const found = [];
	// Its script draws the choices, so without one it didn't start.
	if (kinds.length === 0) found.push("The playground doesn’t start");
	for (const dark of [false, true])
		for (const kind of kinds) {
			page.querySelector("[name=dark]").checked = dark;
			kind.querySelector("input").checked = true;
			page.querySelector("#kinds").dispatchEvent(new Event("input"));
			await rest(700);
			const shop = page.querySelector("#shop");
			const name = `${kind.querySelector("strong").textContent}, ${dark ? "dark" : "light"}`;
			for (let tries = 0; tries < 20 && !shop.contentDocument.querySelector("flight-message"); tries++) await again();
			const ad = shop.contentDocument.querySelector("flight-message");
			if (!ad) {
				found.push(`${name}: it doesn’t show`);
				continue;
			}
			await check(name, shop.contentWindow, shop.contentDocument.querySelector("[data-flight]"));
		}
	// The page with all of them: each shows.
	const gallery = side.contentDocument;
	const names = [...gallery.querySelectorAll("#all h3")].map((one) => one.textContent);
	for (const kind of kinds) {
		const name = kind.querySelector("strong").textContent;
		if (!names.includes(name)) found.push(`${name} isn’t in the gallery`);
	}
	let more = 0;
	for (const light of ["light", "dark"]) {
		gallery.querySelector(`[name=light][value=${light}]`).click();
		await rest(300);
		await check(`The gallery, ${light}`, side.contentWindow);
		for (const article of gallery.querySelectorAll("article")) {
			const name = `${article.querySelector("h3").textContent} in the gallery, ${light}`;
			// An email runs no script, so there is nothing for axe to run in: its ad is a picture with words for it, in a link.
			if (article.querySelector("#email")) {
				for (let tries = 0; tries < 20 && !article.querySelector("iframe").contentDocument.querySelector("a[rel~=sponsored] img"); tries++) await again();
				more++;
				if (!article.querySelector("iframe").contentDocument.querySelector("a[rel~=sponsored] img[alt]:not([alt=''])")) found.push(`${name}: it doesn’t show`);
				continue;
			}
			// What shows as a reader leaves waits for that.
			if (article.querySelector("#leaving")) article.querySelector("button").click();
			for (let tries = 0; tries < 20 && !article.querySelector("iframe").contentDocument.querySelector("flight-message"); tries++) await again();
			more++;
			if (!article.querySelector("iframe").contentDocument.querySelector("flight-message")) found.push(`${name}: it doesn’t show`);
		}
	}
	document.body.replaceChildren(Object.assign(document.createElement("pre"), { textContent: JSON.stringify({ looked: kinds.length * 2 + more, found }) }));
}

if (!CHROME) {
	console.error("No Chrome found. Say where it is in CHROME.");
	process.exit(1);
}
if (!existsSync(join(BUILT, "index.html"))) {
	console.error("There is no playground yet. Run pnpm playground first.");
	process.exit(1);
}
const driver = `<!doctype html><title>Usable</title><body><iframe src="/index.html" width="1200" height="2400"></iframe><iframe src="/gallery.html" width="1200" height="12000"></iframe><script>
	window.addEventListener("load", () => (${look})().catch((error) => { document.body.innerHTML = "<pre></pre>"; document.querySelector("pre").textContent = JSON.stringify({ looked: 0, found: [String(error)] }); }));
</script>`;
const server = createServer(async ({ url }, response) => {
	const path = normalize(new URL(url, "http://localhost").pathname);
	const file = join(BUILT, path);
	if (path === "/moment") await new Promise((done) => setTimeout(done, 100));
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
			...["--window-size=1280,14600", "--virtual-time-budget=120000", "--dump-dom", `http://127.0.0.1:${server.address().port}/look`],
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
