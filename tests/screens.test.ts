/** The admin from end to end: what the server says, drawn as a browser does, and what is pressed on it sent back. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { PAGES, type View } from "../src/flight/places.ts";
import { done, draw, field, find, has, press, type, until, window, shown } from "./screen.ts";
import { two } from "./two.ts";
import { storage } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");
const { pages, widgets } = await import("../src/admin/index.tsx");

type Asked = { type: string; action_id?: string; value?: Record<string, unknown>; values?: Record<string, unknown> };

/** A server whose admin is open at an address. `before` can hold an answer back, or break it. */
async function open(
	address: string,
	{ as = "ada", before = async () => undefined }: { as?: "ada" | "sam"; before?: (asked: Asked) => Promise<Response | undefined> } = {},
) {
	const its = await two();
	await its.job("sell");
	Object.assign(env, { MEDIA: storage().bucket });
	const route = createPlugin().routes?.admin as unknown as { handler: (ctx: object) => Promise<object> };
	const asked: Asked[] = [];
	globalThis.fetch = (async (_: string, sent: { body: string }) => {
		const input = JSON.parse(sent.body) as Asked;
		asked.push(input);
		const other = await before(input);
		if (other) return other;
		const user = { id: as, role: as === "ada" ? 50 : 20, email: `${as}@example.com` };
		const data = await route.handler({ input, user, request: new Request("https://ads.example/_emdash/api") });
		return Response.json({ success: true, data });
	}) as unknown as typeof fetch;
	localStorage.clear();
	const at = `/_emdash/admin/plugins/flight${address}`;
	window.history.replaceState(null, "", at);
	const drawn = await draw(pages[address.split("?")[0]], {});
	await until(() => drawn.box.querySelector(".flight-page:not([aria-busy])"), address);
	return { ...its, ...drawn, asked, ready: () => until(() => drawn.box.querySelector(".flight-page:not([aria-busy])"), "an answer") };
}
const words = (box: HTMLElement) => box.textContent ?? "";
const says = (box: HTMLElement, ...some: string[]) => {
	for (const one of some) assert.ok(words(box).includes(one), `“${one}” isn't in ${words(box).slice(0, 700)}`);
};

/** The titles of the pages whose name in the menu needs its folder. */
const TITLES: Partial<Record<View, string>> = { test: "Test ads", trial: "Test bookings", ai: "AI apps", asked: "AI activity" };

for (const as of ["ada", "sam"] as const)
	test(`every page in the menu is drawn, for ${as === "ada" ? "an administrator" : "someone who sells for one website"}`, async () => {
		const its = await open("/overview", { as });
		await its.close();
		for (const { view, label } of PAGES) {
			window.history.replaceState(null, "", `/_emdash/admin/plugins/flight/${view}`);
			const { box, close } = await draw(pages[`/${view}`], {});
			await until(() => box.querySelector(".flight-page:not([aria-busy])"), view);
			assert.ok(!words(box).includes("That didn’t work"), `${view}: ${words(box)}`);
			assert.ok(!/undefined|\[object |NaN|Invalid Date/.test(words(box)), `${view}: ${words(box)}`);
			if (as === "ada") says(box, TITLES[view] ?? label);
			else assert.ok(!words(box).includes("SECRET"), view);
			await close();
		}
	});

test("every kind of record is drawn, one there is and a new one", async () => {
	const { theirs, close } = await open("/overview");
	await close();
	for (const view of ["sites", "placements", "sponsors", "creatives", "orders", "flights", "mentions", "packages", "prospects"] as const)
		for (const id of [theirs[view], "new"]) {
			window.history.replaceState(null, "", `/_emdash/admin/plugins/flight/overview?view=${view}&id=${id}`);
			const { box, close } = await draw(pages["/overview"], {});
			await until(() => box.querySelector(".flight-page:not([aria-busy])"), `${view} ${id}`);
			assert.ok(!words(box).includes("That didn’t work"), `${view} ${id}: ${words(box)}`);
			assert.ok(!/undefined|\[object |NaN|Invalid Date/.test(words(box)), `${view} ${id}: ${words(box)}`);
			if (id !== "new") says(box, "SECRET");
			for (const tab of box.querySelectorAll<HTMLElement>("[role=tab]")) {
				await press(tab);
				assert.ok(!/undefined|\[object |NaN|Invalid Date/.test(words(box)), `${view} ${id}, ${tab.textContent}: ${words(box)}`);
			}
			await close();
		}
});

const settings = (box: HTMLElement) => press(find("[role=tab]", "Settings", box));
const address = () => location.pathname.split("/").at(-1) + location.search;
const back = async () => {
	const gone = new Promise((there) => window.addEventListener("popstate", there, { once: true }));
	await done(() => {
		window.history.back();
		return gone;
	});
};

test("a record opens from its list with an address of its own, and Back finds the list as it was left", async () => {
	const { box, asked, ready, close } = await open("/sponsors");
	await press(find("button", "Sponsor", box));
	await ready();
	assert.deepEqual(asked.at(-1)?.value?.given, { sort: "open" });
	await press(find("button", "#1 Northwind", box));
	await ready();
	assert.equal(address(), "sponsors?id=1");
	await settings(box);
	assert.equal(field("Name", box).value, "Northwind");
	await back();
	await ready();
	assert.equal(address(), "sponsors");
	assert.deepEqual(asked.at(-1)?.value?.given, { sort: "open" });
	assert.equal(find("th", "Sponsor", box).getAttribute("aria-sort"), "ascending");
	await close();
});

test("a change is saved once, said, and there when the record is opened again", async () => {
	let letGo = () => {};
	const held = new Promise<void>((go) => (letGo = go));
	const { box, asked, ready, close, sqlite } = await open("/sponsors?id=1", {
		before: async ({ type }) => {
			if (type === "form_submit") await held;
		},
	});
	await settings(box);
	await type(field("Name", box), "Northwind Ltd");
	const save = find("button", "Save", box);
	await press(save);
	await press(save);
	const sent = asked.filter((one) => one.type === "form_submit");
	assert.equal(sent.length, 1, "pressed twice, it is sent once");
	assert.equal(sent[0].action_id, "save:sponsors:1");
	assert.equal(sent[0].values?.name, "Northwind Ltd");
	letGo();
	await ready();
	assert.deepEqual({ ...sqlite.prepare("SELECT name FROM sponsors WHERE id = 1").get() }, { name: "Northwind Ltd" });
	assert.ok(document.body.textContent?.includes("Saved"));
	assert.equal(box.querySelector("[data-changed]"), null);
	await close();
});

test("whoever changed a form is asked before it is lost, and stays when they say no", async () => {
	const { box, asked, ready, close } = await open("/sponsors?id=1");
	const questions: string[] = [];
	let yes = false;
	window.confirm = (question = "") => questions.push(question) > 0 && yes;
	const link = document.body.appendChild(document.createElement("a"));
	link.href = "/_emdash/admin/plugins/flight/orders";
	let left = 0;
	link.addEventListener("click", (event) => {
		if (!event.defaultPrevented) left++;
		event.preventDefault();
	});
	const unload = () => window.dispatchEvent(new window.Event("beforeunload", { cancelable: true }));

	await press(link);
	assert.deepEqual([questions.length, left, unload()], [0, 1, true], "nothing changed, so nothing is asked");
	// For a second after a link was followed, closing the page asks nothing.
	await done(() => {}, 1050);

	await settings(box);
	await type(field("Name", box), "Else");
	assert.equal(unload(), false);
	await press(link);
	assert.deepEqual([questions.length, left], [1, 1]);
	const before = asked.length;
	await press(find("button", "All sponsors", box));
	assert.equal(questions.length, 2);
	assert.equal(asked.length, before, "and nothing is asked of the server");
	assert.equal(field("Name", box).value, "Else");

	yes = true;
	await press(link);
	assert.equal(left, 2);
	assert.equal(unload(), true, "the browser doesn't ask what was answered a moment ago");
	await press(find("button", "All sponsors", box));
	await ready();
	assert.equal(address(), "sponsors");
	link.remove();
	await close();
});

test("an answer that comes late doesn't take the place of a newer one", async () => {
	let letGo = () => {};
	const held = new Promise<void>((go) => (letGo = go));
	const { box, ready, close } = await open("/sponsors", {
		before: async ({ value }) => {
			if (value?.id === 1) await held;
		},
	});
	await press(find("button", "#1 Northwind", box));
	await press(find("button", "#2 SECRET sponsor", box));
	await ready();
	await settings(box);
	await done(letGo, 60);
	assert.equal(field("Name", box).value, "SECRET sponsor");
	assert.equal(address(), "sponsors?id=2");
	await close();
});

test("what goes wrong is said, what was on the screen stays, and the next answer takes it away", async () => {
	let broken = false;
	const { box, ready, close } = await open("/sponsors", {
		before: async () => (broken ? Response.json({ success: false, error: { code: "X", message: "The database is away." } }, { status: 500 }) : undefined),
	});
	broken = true;
	await press(find("button", "#1 Northwind", box));
	await ready();
	says(box, "That didn’t work", "The database is away.", "#2 SECRET sponsor");
	broken = false;
	await press(find("button", "#1 Northwind", box));
	await ready();
	assert.ok(!words(box).includes("That didn’t work"));
	await close();
});

test("the Overview on EmDash's own dashboard leaves the dashboard's address alone", async () => {
	const { close } = await open("/overview");
	await close();
	window.history.replaceState(null, "", "/_emdash/admin");
	const { box, close: shut } = await draw(widgets.overview, {});
	await until(() => box.querySelector(".flight-page:not([aria-busy])"), "the Overview");
	assert.ok(!has("button", "Find", box), "it has no search of its own");
	const its = [...box.querySelectorAll<HTMLElement>("button")].find((one) => one.textContent !== "");
	assert.ok(its);
	await press(its);
	assert.equal(location.pathname + location.search, "/_emdash/admin");
	await shut();
});

test("anything is found from the keyboard, and N and U add and go back", async () => {
	const { box, asked, ready, close } = await open("/sponsors");
	const key = (name: string, on: HTMLElement = document.body) =>
		done(() => on.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })));
	await key("n");
	await ready();
	assert.equal(address(), "sponsors?id=new");
	await key("u", field("Name", box));
	assert.equal(address(), "sponsors?id=new", "not while someone types");
	await key("u");
	await ready();
	assert.equal(address(), "sponsors");

	await key("/");
	const search = find<HTMLInputElement>("input", "Find anything");
	const before = asked.length;
	await type(search, "n");
	await done(() => {}, 250);
	assert.equal(asked.length, before, "one letter finds nearly everything");
	await type(search, "nor");
	await type(search, "northw");
	await until(() => has("[role=option]", "NorthwindSponsor"), "what is found");
	assert.deepEqual(
		asked.slice(before).map((one) => one.value?.words),
		["northw"],
	);
	await press(await shown("[role=option]", "NorthwindSponsor"));
	await ready();
	assert.equal(address(), "sponsors?id=1");
	await close();
});
