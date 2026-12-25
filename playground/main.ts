/** The playground's page: the booking, the day and the result. The numbers all come from story.ts, by the server's own rules. */

import { sayGot, saySold, tellReasons, VERDICTS } from "../src/flight/audit.ts";
import { creativeProblems, LIMITS } from "../src/flight/creative.ts";
import { exampleOf, type Format, KINDS_OF_AD } from "../src/flight/formats.ts";
import type { Reason } from "../src/flight/engine.ts";
import { priceIn } from "../src/flight/orders.ts";
import { sayQuote } from "../src/flight/pricing.ts";
import { percent } from "../src/flight/report.ts";
import { WHY } from "../src/flight/screens/test.ts";
import { weakSpots } from "../src/flight/spots.ts";
import { addDays, written } from "../src/flight/time.ts";
import {
	auditOf,
	type Booking,
	count,
	type Counted,
	countDay,
	decided,
	FIRST,
	nothing,
	PACKAGES,
	PAGES,
	PLACEMENT,
	priceOf,
	type Reader,
	READERS,
	readersOf,
	STARTS,
	type Story,
	storyOf,
	YOU,
} from "./story.ts";
import { website } from "./website.ts";

const at = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
/** An element with words in it, never HTML. */
function make(tag: string, text = "", className = "", ...inside: (Node | string)[]): HTMLElement {
	const element = document.createElement(tag);
	if (className) element.className = className;
	element.replaceChildren(...(text ? [text] : []), ...inside);
	return element;
}
const many = (count: number): string => count.toLocaleString("en-US");

let booking: Booking = structuredClone(FIRST);
let story: Story = storyOf(booking);
let readers = readersOf(story.days[0]);
/** How many of the day's readers were here. */
let come = 1;
let counted: Counted = nothing(story.days[0]);
let playing = 0;

const form = at<HTMLFormElement>("form");
const preview = website(at<HTMLIFrameElement>("preview"));
const site = website(at<HTMLIFrameElement>("site"));

// 1. The booking.

function choices(where: string, name: string, all: { label: string; note: string }[], chosen: number): void {
	at(where).replaceChildren(
		...all.map(({ label, note }, index) => {
			const input = Object.assign(document.createElement("input"), { type: "radio", name, value: String(index), defaultChecked: index === chosen });
			return make("label", "", "choice", input, make("span", "", "", make("strong", label), make("small", note)));
		}),
	);
}

function read(): Booking {
	const values = new FormData(form);
	const said = (name: string) => String(values.get(name) ?? "").trim();
	return {
		pack: Number(values.get("pack")),
		starts: STARTS[Number(values.get("starts"))],
		words: { sponsored: said("sponsored"), desc: said("desc"), ctatext: said("ctatext") },
	};
}

function showBooking(): void {
	const { pack, starts, words } = read();
	const price = priceOf({ pack, starts });
	at("price").replaceChildren(
		make("strong", priceIn(price.total, price.currency)),
		` for 7 days from ${written(starts)}. ${PACKAGES[pack].voice}% of the views in “${PLACEMENT}”.`,
		...sayQuote(price).map((step) => make("small", step)),
	);
	const ad = { format: "text", title: "", ...words, url: "https://example.com/", img: "", img_width: 0, img_height: 0, alt: "", icon: "" };
	const advice = [...creativeProblems(ad), ...weakSpots(ad).spots.map((one) => `${one.about}: ${one.says}`)];
	at("advice").replaceChildren(...advice.map((one) => make("p", one, "note")));
	preview.show("recipes", { sponsored: words.sponsored || "Your business", desc: words.desc || "Your message.", ctatext: words.ctatext || "Your link" });
}

// 2. The day.

/** Go to one reader. The day is counted from its start, so that going back in it is right too. */
function goTo(reader: number): void {
	stop();
	countTo(reader);
	stop();
	showDay();
}

function countTo(reader: number): void {
	counted = nothing(story.days[0]);
	for (const one of readers.slice(0, reader)) count(counted, one, decided(story, one, story.days[0]));
	come = reader;
}

const clock = (minute: number): string => `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, "0")}`;

function showBars(): void {
	at("sofar").replaceChildren(
		...story.sponsors.map(({ id, name }) => {
			const got = counted.served.get(id) ?? 0;
			const { voice, pages } = story.flights[id - 1];
			const bar = make("div", "", `bar tone-${id}`, make("i"));
			(bar.firstChild as HTMLElement).style.width = `${(100 * got) / come}%`;
			// What a booking for some pages is sold can't be marked on all of them.
			if (voice > 0 && pages === "") {
				const mark = make("b");
				mark.style.left = `${voice}%`;
				bar.appendChild(mark);
			}
			const sold = voice > 0 && pages === "" ? `sold ${voice}%` : story.sponsors[id - 1].sold.toLowerCase();
			return make(
				"div",
				"",
				"row",
				make("span", "", "", make("strong", id === YOU ? `${name} (you)` : name)),
				bar,
				make("span", `${percent(got, come) || "0%"}, ${sold}`),
			);
		}),
	);
	at<HTMLInputElement>("time").value = String(come);
	const now = readers[come - 1];
	at("clock").textContent = `${written(story.days[0])}, ${clock(now.minute)}. Reader ${many(come)} of ${many(READERS)}`;
}

function showReader(): void {
	const reader = readers[come - 1];
	const { winner, creative, chances, reasons } = decided(story, reader, story.days[0]);
	const its = story.sponsors.find((one) => one.id === winner) as Story["sponsors"][number];
	site.show(reader.page, (its.ads.find((one) => one.creative === creative) as (typeof its.ads)[number]).words);
	at("reader").textContent =
		`What reader ${many(come)} sees: ${PAGES[reader.page].says}, ${reader.device === "phone" ? "on a phone" : "on a computer"}, at ${clock(reader.minute)}.`;
	const chance = chances.get(winner) ?? 0;
	at("said").replaceChildren(
		make("strong", its.id === YOU ? "Your ad shows." : `${its.name} shows.`),
		` It had ${percent(chance, 1)} of the chances${its.ads.length > 1 ? ", and its two ads take turns" : ""}. The draw did the rest.`,
	);
	at("who").replaceChildren(
		...story.sponsors.map(({ id, name, sold }) => {
			const part = chances.get(id) ?? 0;
			const bar = make("div", "", `bar tone-${id}`, make("i"));
			(bar.firstChild as HTMLElement).style.width = `${part * 100}%`;
			const why = id === winner ? "Drawn" : part > 0 ? "Could show" : WHY[reasons.get(id) as Reason];
			return make(
				"li",
				"",
				id === winner ? "won" : "",
				make("div", "", "names", make("strong", id === YOU ? `${name} (you)` : name), make("span", percent(part, 1) || "0%")),
				bar,
				make("small", `Bought: ${sold}. ${why}.`),
			);
		}),
	);
}

function showDay(): void {
	showBars();
	showReader();
	showResults();
}

function stop(): void {
	cancelAnimationFrame(playing);
	playing = 0;
	at("play").textContent = come === READERS ? "Play it again" : "Play the day";
}

/** Let the readers come, all of them in about ten seconds. */
function play(): void {
	if (playing) {
		stop();
		showReader();
		return;
	}
	if (come === READERS) countTo(1);
	if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
		countTo(READERS);
		stop();
		showDay();
		return;
	}
	at("play").textContent = "Pause";
	const from = come;
	let [began, looked] = [0, 0];
	const step = (now: number) => {
		began ||= now;
		const to = Math.min(READERS, from + Math.floor((now - began) / 10));
		for (const one of readers.slice(come, to)) count(counted, one, decided(story, one, story.days[0]));
		come = Math.max(come, to);
		showBars();
		// A frame that changes with every reader would only flicker.
		if (now - looked > 900) {
			looked = now;
			showReader();
		}
		if (come < READERS) {
			playing = requestAnimationFrame(step);
			return;
		}
		stop();
		showDay();
	};
	playing = requestAnimationFrame(step);
}

// 3. The result.

function button(text: string, press: () => void): HTMLElement {
	const element = make("button", text, "main");
	element.addEventListener("click", press);
	return element;
}

function showResults(week?: Counted[]): void {
	const where = at("results");
	if (!week) {
		if (come < READERS) {
			where.replaceChildren(make("p", "The first day isn’t over yet."), button("Let the whole week go by", playWeek));
			return;
		}
		const got = counted.served.get(YOU) ?? 0;
		where.replaceChildren(
			make(
				"p",
				`After the first day, your ad was served ${many(got)} times. That is ${percent(got, READERS)} of ${many(READERS)}, and you bought ${PACKAGES[booking.pack].voice}%.`,
			),
			button("Let the rest of the week go by", playWeek),
		);
		return;
	}
	const audit = auditOf(story, week);
	const all = (of: (one: Counted) => number) => week.reduce((sum, one) => sum + of(one), 0);
	const mine = (one: Counted) => one.served.get(YOU) ?? 0;
	const [seen, clicks] = [all((one) => one.seen), all((one) => one.clicks)];
	const price = priceOf(booking);
	const stat = (label: string, is: string, note: string) => make("div", "", "stat", make("span", label), make("strong", is), make("small", note));
	const table = make(
		"table",
		"",
		"",
		make("thead", "", "", make("tr", "", "", ...["Day", "Served", "Your part", "Seen", "Clicks"].map((one) => make("th", one)))),
	);
	table.appendChild(
		make(
			"tbody",
			"",
			"",
			...week.map((one) =>
				make(
					"tr",
					"",
					"",
					...[written(one.day).split(",")[0], many(mine(one)), percent(mine(one), READERS), many(one.seen), many(one.clicks)].map((cell) => make("td", cell)),
				),
			),
		),
	);
	const wide = make("div", "", "wide", table);
	Object.assign(wide, { tabIndex: 0, role: "region", ariaLabel: "Your results by day" });
	where.replaceChildren(
		make(
			"p",
			"",
			"verdict",
			make("strong", `${VERDICTS[audit.verdict]}.`),
			` You bought ${saySold(audit)}, and you got ${sayGot(audit)} of ${many(audit.asked)} views.`,
		),
		...(audit.reasons.length > 0 ? [make("p", `${tellReasons(audit)}.`)] : []),
		make(
			"div",
			"",
			"stats",
			stat("Served", many(audit.served), "Your ad was put on the page"),
			stat("Seen", many(seen), "At least half of it, for a second"),
			stat("Clicks", many(clicks), `${percent(clicks, audit.served) || "0%"} of what was served`),
			stat("You paid", priceIn(price.total, price.currency), `${priceIn(Math.round((price.total * 1000) / Math.max(1, seen)), price.currency)} for 1,000 seen`),
		),
		wide,
		make(
			"p",
			"A small difference is chance, because every view is drawn. The real server looks back at every booking the same way, and tells the website when one got less than it was sold, and why.",
			"hint",
		),
	);
}

function playWeek(): void {
	stop();
	countTo(READERS);
	const week = story.days.map((day) => countDay(story, day));
	showBars();
	showReader();
	stop();
	showResults(week);
	at("result").focus({ preventScroll: true });
	at("result").scrollIntoView({ block: "start" });
}

// 4. The kinds of ad.

const COUNTING = {
	...exampleOf("text"),
	...{ desc: "20% off every bread knife. It ends {countdown}.", counts_to: addDays(new Date().toISOString().slice(0, 10), 12), after: "The sale is over." },
};
const shop = website(at<HTMLIFrameElement>("shop"));
/** Each kind, and an ad that counts down, which any ad with words can. */
const kinds = [
	...Object.entries(KINDS_OF_AD as Record<string, Format>).map(([name, format]) => ({ ...format, ad: exampleOf(name) })),
	{ ...KINDS_OF_AD.text, name: "Countdown", what: "a text ad that says how many days are left, and changes at midnight", ad: COUNTING },
];

function showKind(): void {
	const values = new FormData(at<HTMLFormElement>("kinds"));
	const { ad, what, keyboard, most } = kinds[Number(values.get("kind"))];
	shop.draw(ad, values.get("dark") !== null);
	at("costs").replaceChildren(
		...[`It is ${what}.`, `With the keyboard: ${keyboard}`, `One showing is at most ${most.requests} requests and ${most.rows} rows in the database.`].map(
			(one) => make("p", one),
		),
	);
}

// All together.

function begin(): void {
	stop();
	booking = read();
	story = storyOf(booking);
	readers = readersOf(story.days[0]);
	countTo(1);
	showDay();
}

choices(
	"packs",
	"pack",
	PACKAGES.map(({ name, voice, price }) => ({ label: `${name}, ${voice}%`, note: `${priceIn(price.amount as number, price.currency)} a week` })),
	FIRST.pack,
);
choices(
	"starts",
	"starts",
	STARTS.map((day, index) => ({ label: written(day), note: index === 0 ? "Next Monday" : "Four weeks ahead, 10% less" })),
	0,
);
for (const name of ["sponsored", "desc", "ctatext"] as const) {
	const field = form.elements.namedItem(name) as HTMLInputElement;
	field.maxLength = LIMITS[name];
	field.defaultValue = FIRST.words[name];
}
form.addEventListener("input", showBooking);
form.addEventListener("submit", (event) => {
	event.preventDefault();
	begin();
	at("day").focus({ preventScroll: true });
	at("day").scrollIntoView({ block: "start" });
});
at<HTMLInputElement>("time").max = String(READERS);
at("time").addEventListener("input", () => {
	goTo(Number(at<HTMLInputElement>("time").value));
});
at("next").addEventListener("click", () => {
	goTo(Math.min(READERS, come + 1));
});
at("mine").addEventListener("click", () => {
	const isMine = (one: Reader) => decided(story, one, story.days[0]).winner === YOU;
	const later = readers.findIndex((one, index) => index >= come && isMine(one));
	goTo((later < 0 ? readers.findIndex(isMine) : later) + 1);
});
at("play").addEventListener("click", play);
at("again").addEventListener("click", begin);
choices(
	"kind",
	"kind",
	kinds.map(({ name, what }) => ({ label: name, note: `${what[0].toUpperCase()}${what.slice(1)}` })),
	0,
);
at("kinds").addEventListener("input", showKind);
showBooking();
showKind();
begin();
