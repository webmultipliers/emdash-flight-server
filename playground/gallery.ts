/** Every kind of ad side by side, and the places they can go. Each is drawn by the script that websites load. */

import { drawing } from "./drawings.ts";
import { EMAIL, type Kind, kindsOn, NEEDS, PLACES } from "./kinds.ts";
import { website } from "./website.ts";

const at = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
function make<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", ...inside: (Node | string)[]): HTMLElementTagNameMap[K] {
	const element = document.createElement(tag);
	element.replaceChildren(...(text ? [text] : []), ...inside);
	return element;
}

/** A frame, and what is said under it. */
function framed(title: string, says: string, sandbox: string): { frame: HTMLIFrameElement; figure: HTMLElement } {
	const frame = make("iframe");
	frame.title = title;
	frame.setAttribute("sandbox", sandbox);
	return { frame, figure: make("figure", "", frame, make("figcaption", says)) };
}

/** As high as what is in it, which changes as a picture arrives or an answer is pressed. */
function fit(frame: HTMLIFrameElement): void {
	const { body } = frame.contentDocument as Document;
	new ResizeObserver(() => {
		frame.style.height = `${Math.ceil(body.getBoundingClientRect().height) + 2}px`;
	}).observe(body);
}

const today = new Date().toISOString().slice(0, 10);
const kinds = kindsOn(today);
/** What draws each frame again when the light changes. */
const draws: ((dark: boolean) => void)[] = [];
const isDark = () => new FormData(at<HTMLFormElement>("looks")).get("light") === "dark";

function showKind(kind: Kind): void {
	const { key, name, what, good, most, ad } = kind;
	const { needs, goes } = NEEDS[key];
	const live = framed(`${name} on the website`, "On the website", "allow-same-origin allow-scripts");
	const open = make("a", "Open it in the playground");
	open.href = `./?kind=${key}#ads`;
	open.setAttribute("aria-label", `Open it in the playground: ${name}`);
	const title = make("h3", name);
	title.id = key;
	const article = make(
		"article",
		"",
		title,
		make("p", `${what[0].toUpperCase()}${what.slice(1)}. ${good}`),
		make("p", "", make("b", "It needs:"), ` ${needs} `, ...(goes ? [make("b", "Where it can go:"), ` ${goes}`] : [])),
		live.figure,
		make(
			"p",
			`One showing is at most ${most.requests} requests, about ${most.rows} database rows and an answer of ${(most.bytes / 1000).toFixed(1)} KB. `,
			open,
		),
	);
	article.setAttribute("aria-labelledby", key);
	at("all").appendChild(article);
	const site = website(live.frame);
	const under = live.figure.querySelector("figcaption") as HTMLElement;
	draws.push((dark) => {
		under.textContent = `On the website, ${dark ? "dark" : "light"}`;
		site.draw(ad, dark);
	});
	fit(live.frame);
}

function showPlace({ name, position, selector, kind, says }: (typeof PLACES)[number]): void {
	const fresh = () => framed(`${name}, on the website`, "On the website. Scroll in it.", "allow-same-origin allow-scripts");
	const { ad } = kinds.find(({ key }) => key === kind) as Kind;
	const id = position.replace(":", "-");
	const title = make("h3", name);
	title.id = id;
	const where = make("div");
	const article = make("article", "", title, make("p", says), where);
	article.setAttribute("aria-labelledby", id);
	at("spots").appendChild(article);
	/** A new frame each time, so that what was closed is there again. */
	const begin = () => {
		const { frame, figure } = fresh();
		where.replaceChildren(figure);
		website(frame, { position, selector }).draw(ad, isDark());
		return frame;
	};
	draws.push(begin);
	if (selector !== "") return;
	const again = make("button", position === "leaving" ? "Leave the page" : "Show it again");
	again.type = "button";
	again.addEventListener("click", () => {
		const frame = begin();
		if (position === "leaving") leave(frame);
	});
	article.appendChild(again);
}

/** Move the pointer out of the page at its top, once the script takes that for leaving: a reader has been there for a few seconds by then. */
function leave(frame: HTMLIFrameElement): void {
	const inside = frame.contentWindow as Window & typeof globalThis;
	setTimeout(() => {
		const now = inside.Date.now;
		inside.Date.now = () => now() + 10_000;
		inside.document.documentElement.dispatchEvent(new inside.MouseEvent("mouseleave", { clientY: -1 }));
	}, 300);
}

/** A made-up email with the tag in it, as a mail program shows it: no script, only the picture and its link. */
function showEmail(): void {
	const { frame, figure } = framed(`${EMAIL.name}, in a mail program`, "In a mail program. The picture is the whole ad.", "allow-same-origin");
	const title = make("h3", EMAIL.name);
	title.id = "email";
	const article = make("article", "", title, make("p", EMAIL.says), figure);
	article.setAttribute("aria-labelledby", "email");
	at("spots").appendChild(article);
	draws.push((dark) => {
		const [ground, ink, soft] = dark ? ["#16181c", "#f2f2f2", "#b4b8bf"] : ["#ffffff", "#1c1e21", "#5b6068"];
		frame.srcdoc = `<!doctype html><html lang="en"><title>An email</title><body style="margin:0;padding:1rem;background:${ground};color:${ink};font:1rem/1.5 system-ui,sans-serif">
			<p style="margin:0;color:${soft};font-size:0.9rem">From: The Bread Letter</p>
			<h1 style="margin:0.25rem 0 1rem;font-size:1.25rem">This week: a loaf that keeps</h1>
			<p>A made-up newsletter. Rye keeps for a week when it is wrapped in cloth, and tastes best on the third day.</p>
			<p style="margin:1rem 0 0.25rem;color:${soft};font-size:0.8rem">Sponsored</p>
			<a href="#email" rel="sponsored noopener"><img src="${drawing("A")}" width="382" height="200" alt="Advertisement: a bread knife beside a loaf" style="display:block;border:0;width:100%;max-width:382px;height:auto"></a>
			<p>Next week: what to do with the last slice.</p>
		</body></html>`;
	});
}

// Until here the page has them in words only (words.ts), for whoever runs no script.
for (const id of ["all", "spots"]) at(id).replaceChildren();
const draw = () => {
	draws.forEach((one) => one(isDark()));
};
/** One after another, with a breath between them, so that the page can be scrolled and pressed while they come. */
async function showAll(): Promise<void> {
	for (const show of [...kinds.map((kind) => () => showKind(kind)), ...PLACES.map((place) => () => showPlace(place)), showEmail]) {
		show();
		draws.at(-1)?.(isDark());
		await new Promise((done) => setTimeout(done));
	}
	// Its parts are made here, so the browser found none when it looked.
	if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}
at("looks").addEventListener("change", ({ target }) => {
	if ((target as HTMLInputElement).name === "light") draw();
	else document.body.classList.toggle("phone", new FormData(at<HTMLFormElement>("looks")).get("width") === "phone");
});
if (matchMedia("(prefers-color-scheme: dark)").matches) at<HTMLInputElement>("dark").checked = true;
void showAll();
