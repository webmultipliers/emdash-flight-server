/** The form of each kind of record, and the one that books everything at once. */

import type { Block, FormField } from "@emdash-cms/blocks/server";

import { CHOICES } from "../load.ts";
import { PLACES } from "../clicks.ts";
import { TAG_CHANGES } from "../consent.ts";
import { DEFAULT_FORMATS, FORMATS, inWords, LIMITS, SIZES } from "../creative.ts";
import { megabytes } from "../film.ts";
import { ANSWERS, FILM_KEY, IMAGE_KEY, MOST_COUPON, MOST_FILM, MOST_SPOKEN, SOUND_KEY } from "../limits.ts";
import { type Format, formatOf } from "../formats.ts";
import { TIERS } from "../engine.ts";
import { STEP_NAMES, THANK_WORDS } from "../fills.ts";
import { LATEST_STEP, REPORTS, SENDING } from "../sending.ts";
import type { Image } from "../library.ts";
import { MOST_EARLY, MOST_LESS, POSTS } from "../pricing.ts";
import { ENDS_SOON, fromUnits, KINDS, PAYMENTS, partsOf, STATUSES, TIER_NAMES, writeParts } from "../orders.ts";
import { CLOCKS, DATA, DEVICES, type Page, parts, SOURCES, WEEKDAYS, writePages } from "../pages.ts";
import { NETWORK_KINDS, networkOf, soldOn } from "../reach.ts";
import { placesIn } from "../regions.ts";
import { PITCHED } from "../deals.ts";
import type { Code, Flight, Mention, Order, Package, Placement, Prospect, Records, Table } from "../store.ts";
import { THE_SELLERS } from "../store.ts";
import { TAGS } from "../utm.ts";
import { LEFT } from "../days.ts";
import { fieldsOf, numbersOf, scatter } from "../inside.ts";
import { named, options, pageNames } from "./shared.ts";
import { EMAIL, inEmail, isEmail, places } from "../positions.ts";
import { sellers, websOf, homeId } from "../sites.ts";
import { LANGUAGES } from "../words.ts";

/** The part for what is the operator's alone (labels.ts). */
const YOURS: [string, string[]] = ["Tags and fields of your own", ["labels", "facts"]];

/** The parts of a long form, by its fields. A field no part names stays on top, and each part keeps the order its fields are written in below. */
const PARTS: Partial<Record<Table, [title: string, fields: string[]][]>> = {
	sponsors: [YOURS],
	creatives: [
		...numbersOf("cards").map((number): [string, string[]] => [`Card ${number}`, fieldsOf("cards", number).map(([field]) => field)]),
		["Countdown", ["counts_to", "after"]],
		...numbersOf("stretches").map((number): [string, string[]] => [`Change ${number}, on a set day`, fieldsOf("stretches", number).map(([field]) => field)]),
		YOURS,
	],
	orders: [
		["Days and places", ["starts", "ends", "whole", "network"]],
		["Price", ["amount", "trade", "trade_value", "currency"]],
		["Holding and deadlines", ["held_until", "ad_due", "renew_days"]],
		["Payment", ["payment", "due", "parts", "pay_url", "reference", "prepaid", "deposit"]],
		["For the sponsor", ["reports", "shares", "campaign"]],
		["Political ad", ["political"]],
		YOURS,
	],
	placements: [
		["Kinds of ad", ["formats", "sizes", "other_sizes", "height", "autoplay"]],
		["Where it goes", ["selector", "position"]],
		["When nothing is sold", ["fill_1", "fill_2", "fill_3", "consent", "thanks"]],
	],
	packages: [
		["What it sells", ["network", "placements", "voice", "days"]],
		["Price", ["amount", "currency", "email_price"]],
		["With a post or an episode", ["post", "post_price", "site_id"]],
		["Pages", ["pages", "choose", "whole"]],
		["Offers and payment", ["offers_until", "prepaid"]],
		["Price rules", ["rate", "seasons", "rises", "early_percent", "early_days", "bundle"]],
		["For sponsors", ["renew_days", "pictures", "history"]],
		["Changes while it runs", ["changing", "voice_least", "voice_most", "pause_most"]],
	],
	codes: [["Where and how often it works", ["packages", "wide", "ends", "uses"]]],
	emails: [
		["Links and dead pages", ["utm", "stops"]],
		["Selling", ["selling", "language", "listing", "address", "logo", "color", "share_image", "styles", "styled", "pitch", "terms"]],
		["Emails to sponsors", ["letters", "reply_to", "chase", "chase_tell"]],
		["Invoices", ["business", "pay_to", "tax_label", "invoice_prefix", "invoice_first"]],
	],
	sites: [
		["Ads on the site", ["label", "pages", "utm", "goals", "why", "timing", "stops"]],
		["Consent", ["holds", "waits"]],
		["Selling", ["selling", "language", "tries", "try_page", "listing", "address", "logo", "color", "share_image", "styles", "styled", "pitch", "terms"]],
		["Emails to sponsors", ["letters", "reply_to", "chase", "chase_tell"]],
		["Invoices", ["business", "pay_to", "tax_label", "invoice_prefix", "invoice_first"]],
	],
};

/** The parts that are always open: what nearly everyone fills in. The others are closed, and say what is set in them. */
const OPEN = ["Days", "Price", "What it sells", "Kinds of ad"];

/** A field with the part of its form it stands in, which the admin draws as a group, and whether that starts closed. */
export type Placed = FormField & { group?: string; folds?: boolean };

/** The fields of a record's form, filled in from the record or from what a new one was given, with a long form in its parts. */
export function fields(view: Table, all: Records, id: number | "new", given: Record<string, string>, today: string, images: Image[]): Placed[] {
	const listed = written(view, all, id, given, today, images);
	const parts = PARTS[view];
	if (!parts) return listed;
	const where = (field: FormField) => parts.findIndex(([, names]) => names.includes(field.action_id));
	return [
		...listed.filter((one) => where(one) < 0),
		...parts.flatMap(([group, names]) =>
			names.flatMap((name) =>
				listed.filter((one) => one.action_id === name).map((one): Placed => ({ ...one, group, ...(!OPEN.includes(group) && { folds: true }) })),
			),
		),
	];
}

/** Placements to pick by their website, and with them the entire network where the form has a field for it. The admin draws both as one (src/admin/Places.tsx). */
function picks(some: Placement[], all: Records, network?: { field: string; none: unknown; kinds: { value: unknown; kind: string }[] }) {
	const name = named(all);
	const site = (one: Placement) => all.sites.find((each) => each.id === one.site_id);
	const takes = (one: Placement) => {
		const said = parts(one.formats).map((format) => (format === "banner" ? parts(one.sizes).join(", ").replaceAll("x", " × ") || "banner" : inWords(format)));
		return said.join(", ").replace(/^[a-z]/, (letter) => letter.toUpperCase());
	};
	return {
		options: some.map((one) => ({ value: String(one.id), label: name.placement(one) })),
		places: some.map((one) => ({
			value: String(one.id),
			label: one.name,
			site: { id: one.site_id, name: site(one)?.name ?? "", ...(isEmail(one.position) && { email: true }) },
			hint: takes(one),
			off: !one.enabled || !site(one)?.enabled,
		})),
		...(network && {
			bound: {
				...network,
				kinds: network.kinds.map(({ value, kind }) => ({
					value,
					label: `${FORMATS[kind]}s`,
					places: networkOf(kind, all.placements, all.sites).map((one) => String(one.id)),
				})),
			},
		}),
	};
}

/** The fields of a record's form, filled in from the record or from what a new one was given. */
function written(view: Table, all: Records, id: number | "new", given: Record<string, string>, today: string, images: Image[]): FormField[] {
	const name = named(all);
	const record = id === "new" ? undefined : (all[view] as { id: number }[]).find((one) => one.id === id);
	// What was typed into a form that couldn't be saved comes back over the record.
	const old = { ...record, ...(record && scatter(record)), ...given } as Record<string, unknown>;
	const value = (field: string, or = "") => (old[field] === undefined || old[field] === null ? or : String(old[field]));
	const input = (field: string, label: string, more: { placeholder?: string; multiline?: boolean; or?: string } = {}): FormField => {
		const { or, ...rest } = more;
		return { type: "text_input", action_id: field, label, initial_value: value(field, or), ...rest };
	};
	const select = (field: string, label: string, choices: { value: string; label: string }[], or = choices[0]?.value ?? ""): FormField => ({
		type: "select",
		action_id: field,
		label,
		options: choices,
		// No record is kept as 0, which is the choice with no value.
		initial_value: value(field, or) === "0" && choices.some((one) => one.value === "") ? "" : value(field, or),
	});
	const records = <T extends { id: number }>(field: string, label: string, list: T[], said: (one: T) => string) =>
		select(
			field,
			list.length < CHOICES ? label : `${label}. These are the newest: for an older one, start from its own screen`,
			list.map((one) => ({ value: String(one.id), label: said(one) })),
		);
	const date = (field: string, label: string, or = ""): FormField => ({ type: "date_input", action_id: field, label, initial_value: value(field, or) });
	const many = (field: string, label: string): FormField => ({
		type: "number_input",
		action_id: field,
		label,
		min: 0,
		initial_value: Number(value(field, "0")),
	});
	const percent = (field: string, label: string, max: number): FormField => ({
		type: "number_input",
		action_id: field,
		label,
		min: 0,
		max,
		initial_value: Number(value(field, "0")),
	});
	const toggle = (label: string, description: string, field = "enabled", or = "1"): FormField => ({
		type: "toggle",
		action_id: field,
		label,
		description,
		initial_value: !["0", "false"].includes(value(field, or)),
	});
	const amount = (label: string, placeholder: string): FormField => {
		const kept = record as Order | Package | Code | undefined;
		return {
			type: "text_input",
			action_id: "amount",
			label,
			placeholder,
			initial_value: given.amount ?? (kept && kept.amount !== null ? fromUnits(kept.amount, kept.currency) : ""),
		};
	};

	const picture = (field: string, label: string, none: string): FormField => {
		const chosen = value(field);
		// One that was taken out of the library stays on the list, so saving never drops it.
		const gone = chosen !== "" && !images.some((one) => one.key === chosen) ? [{ value: chosen, label: "No longer in the media library" }] : [];
		return select(field, label, [
			{ value: "", label: none },
			...gone,
			...images.filter((one) => IMAGE_KEY.test(one.key)).map((one) => ({ value: one.key, label: one.name })),
		]);
	};
	const playable = (label: string, keys: RegExp, format: string): FormField => {
		const chosen = value("film");
		const gone = keys.test(chosen) && !images.some((one) => one.key === chosen) ? [{ value: chosen, label: "No longer in the media library" }] : [];
		const all = images.filter((one) => keys.test(one.key));
		const field = select("film", label, [{ value: "", label: "None yet" }, ...gone, ...all.map((one) => ({ value: one.key, label: one.name }))]);
		return { ...field, condition: { field: "format", eq: format } };
	};

	/** A placement in an email: a picture of one size in a link, because an email runs no script. */
	const inside = (sizes: string[]): FormField[] => {
		const one = sizes[0] ?? "";
		const its = {
			...select(
				"sizes",
				"Size. It is written in your email, so an email that was sent keeps the one it had",
				[...options(SIZES), { value: "", label: "Another size" }],
				Object.keys(SIZES)[0],
			),
			initial_value: one === "" && !record ? Object.keys(SIZES)[0] : one in SIZES ? one : "",
		} as FormField;
		const steps = [...options(STEP_NAMES).filter((step) => inEmail(step.value, EMAIL) !== ""), { value: "", label: "Nothing" }];
		return [
			...(record ? [] : [records("site_id", "Email", all.emails, (email) => email.name)]),
			input("name", "Name", { placeholder: "Under the first story" }),
			...(record ? [] : [input("key", "Key, for its address (left empty, it comes from the name; it can’t be changed later)", { placeholder: "first-story" })]),
			its,
			{
				...input("other_sizes", "Width and height, in pixels", { placeholder: "600x120" }),
				initial_value: given.other_sizes ?? (one in SIZES ? "" : one),
				condition: { field: "sizes", eq: "" },
			} as FormField,
			toggle("On", "Off shows nothing here: the picture closes to a hairline."),
			select("fill_1", "First", steps, "house"),
			{ ...select("fill_2", "If there is none", steps, ""), condition: { field: "fill_1", neq: "" } },
		];
	};

	switch (view) {
		case "emails": {
			const alone: FormField["condition"] = { field: "sold_with", eq: "" };
			const webs = websOf(all.sites);
			// An email that is sold on its own has all that a website has for its sponsors. The words are the same but for what they are about.
			const own = written("sites", all, id, given, today, images)
				.filter((one) => ["time_zone", "language", ...THE_SELLERS].includes(one.action_id))
				.map((one) => {
					const about = (words: string) => words.replaceAll("this site’s", "this email’s").replaceAll("sponsors this site", "sponsors this email");
					return {
						...one,
						label: about(one.label),
						...("description" in one && one.description && { description: about(one.description) }),
						condition: alone,
					} as FormField;
				});
			return [
				input("name", "Name", { placeholder: "Weekly digest" }),
				...(record
					? []
					: [input("key", "Key, for its address (left empty, it comes from the name; it can’t be changed later)", { placeholder: "weekly-digest" })]),
				select("sold_with", "Sold with. The website’s terms, invoices, time zone and page for sponsors are used, and one package can sell both", [
					...webs.map((one) => ({ value: String(one.id), label: one.name })),
					{ value: "", label: "Nothing: it is sold on its own" },
				]),
				{
					...input("domains", "Website a click opens when no ad shows (optional). Left empty, it is the website it is sold with", {
						placeholder: "example.com",
					}),
					initial_value: given.domains ?? (record as Records["emails"][number] | undefined)?.domains.join(", ") ?? "",
				} as FormField,
				input("utm", "UTM tags for its ads’ links. {site}, {placement} and {order} are filled in, and {site} is this email’s key (leave empty for none)", {
					or: record ? "" : TAGS,
				}),
				...own,
				toggle(
					"Pause an ad while its link is dead",
					"Once a day the server opens the link of each ad that runs. When its page is gone on every try for a day, you get an email, and here the ad also stops until the page answers again or you say that the link works.",
					"stops",
					"0",
				),
				toggle("On", "Off shows nothing in the whole email."),
			];
		}
		case "sponsors": {
			const known = [...new Set(all.sponsors.flatMap((one) => parts(one.categories)))].sort();
			return [
				input("name", "Name"),
				input("website", "Website", { placeholder: "https://" }),
				input(
					"contact",
					"Contacts, one on a line: an email address, who it is, and in brackets which emails they get: billing, ads or results. Without any brackets, only the first is emailed",
					{
						multiline: true,
						placeholder: "ada@example.com Ada, marketing [ads, results]",
					},
				),
				input("billing", "Invoices to: their business as an invoice names it, with its address and any tax number (left empty, only the name above)", {
					multiline: true,
				}),
				input(
					"categories",
					`What they sell, with commas between (optional). Two sponsors with one in common never show on a page together${known.length > 0 ? `. So far: ${known.slice(0, 20).join(", ")}` : ""}`,
					{ placeholder: "web hosting, email", or: "" },
				),
				input("notes", "Notes, for you only", { multiline: true }),
				toggle(
					"Name them to readers",
					"A website’s page that names its sponsors lists them, with their website, while their ads run there and afterwards. Nothing else about them is on it.",
					"listed",
					"0",
				),
				input("labels", "Tags, with commas between, for you only. Lists can show one tag", { placeholder: "spring, q2" }),
				input("facts", "Fields of your own, one on a line: a name, a colon and a value. Lists can show them as columns, and only you see them", {
					multiline: true,
					placeholder: "Account manager: Ada",
				}),
			];
		}
		case "creatives": {
			// Each field shows for the kinds of ad that have it.
			const only = (test: (kind: Format) => boolean) => {
				const condition = { field: "format", in: Object.keys(FORMATS).filter((one) => test(formatOf(one))) };
				return { condition };
			};
			const coded = only((kind) => kind.fields.includes("code"));
			const say = (name: "title" | "desc" | "ctatext", label: string, more = {}) =>
				(["must", "may"] as const).flatMap((need): FormField[] => {
					const { condition } = only((kind) => kind.words[name] === need);
					return condition.in.length > 0
						? [{ ...input(name, `${label} (${LIMITS[name]} characters${need === "may" ? ", optional" : ""})`, more), condition }]
						: [];
				});
			const size = value("size");
			const sizes = {
				"": "As wide as its slot, and as tall as it needs",
				...SIZES,
				...(size !== "" && !(size in SIZES) && { [size]: size.replace("x", " × ") }),
			};
			return [
				select("format", "Kind", options(FORMATS)),
				records("sponsor_id", "Sponsor", all.sponsors, (one) => one.name),
				input("name", "Name, for your own lists", { placeholder: "Spring sale, leaderboard" }),
				input(
					"sponsored",
					`Sponsor name, as readers see it (${LIMITS.sponsored} characters). A banner and an HTML ad don’t show it, but send it to your analytics`,
				),
				{
					...input("html", "The ad’s HTML, with its CSS in <style>. For an ad with files, save first, then upload its zip", {
						multiline: true,
						placeholder: '<style>…</style>\n<a href="{{click}}">…</a>',
					}),
					...coded,
				},
				{
					...select(
						"size",
						"Size. An ad that says its own size, as most from ad tools do, sets it",
						Object.entries(sizes).map(([one, label]) => ({ value: one, label })),
					),
					...coded,
				},
				{ ...input("other_size", "Another size (optional)", { placeholder: "600x120" }), ...coded },
				...say("title", "Headline"),
				...say("desc", "Message", { multiline: true }),
				{ ...input("coupon", `Code to copy (${MOST_COUPON} characters)`, { placeholder: "BREAD20" }), ...only((kind) => kind.fields.includes("coupon")) },
				{
					...date("coupon_ends", "Last day of the code (optional). The ad says it, and doesn’t show after it"),
					...only((kind) => kind.fields.includes("coupon")),
				},
				{
					...input(
						"answers",
						`Answers: ${ANSWERS.least} to ${ANSWERS.most}, one on each line (${ANSWERS.long} characters). The headline is the question, and the message is shown with the result. For a quiz, begin the right answer with a star`,
						{ multiline: true, placeholder: "A bread knife\nWhatever is clean\nBy hand" },
					),
					...only((kind) => kind.fields.includes("answers")),
				},
				playable(`Film: an MP4 or WebM of up to ${megabytes(MOST_FILM)}, from the media library`, FILM_KEY, "video"),
				playable(`Recording: an MP3 or M4A of up to ${megabytes(MOST_FILM)}, from the media library`, SOUND_KEY, "audio"),
				{
					type: "toggle",
					action_id: "silent",
					label: "Nothing is said in it",
					description: "A film with music or without sound needs no captions.",
					initial_value: value("silent") === "yes",
					condition: { field: "format", eq: "video" },
				},
				{
					...input("captions", "Captions, for people who can’t hear it or have the sound off. Paste the WebVTT or SubRip file from your video tool", {
						multiline: true,
						placeholder: "00:01.000 --> 00:04.000\nA good knife lasts for years.",
					}),
					condition: { field: "format", eq: "video" },
				},
				{
					...input("spoken", `Every word that is said (${MOST_SPOKEN} characters). Readers can open it`, { multiline: true }),
					condition: { field: "format", eq: "audio" },
				},
				...say("ctatext", "Link text"),
				input("url", "Link", { placeholder: "https://" }),
				{
					...picture(
						"img",
						"Image: 1200 by 628 for an image ad, or a banner at its own size or twice that. For a video, what shows before it plays. For an HTML ad it is optional: what shows where the ad can’t load",
						"No image yet",
					),
					...only((kind) => kind.picture !== "none"),
				},
				{
					...picture(
						"dark",
						"Image for dark pages (optional). It takes the other one’s place where the page behind the ad is dark, so give it the same size",
						"The same image",
					),
					...only((kind) => kind.dark === true),
				},
				{ ...input("alt", "What the image or the HTML ad shows, for people who can’t see it"), ...only((kind) => kind.fields.includes("alt")) },
				{ ...picture("icon", "Sponsor’s icon, square (optional)", "No icon"), ...only((kind) => kind.fields.includes("icon")) },
				{
					...input(
						"companies",
						"Companies its code loads from (optional): each website, then the company’s number on the IAB’s vendor list, or none if it needs no consent. An ad with a company that has no number shows only to readers who allow everyone",
						{ placeholder: "ads.example 755, fonts.example none" },
					),
					...coded,
				},
				...numbersOf("cards").flatMap((number) => {
					const names = Object.fromEntries(fieldsOf("cards", number).map(([field, part]) => [part, field]));
					return [
						input(names.title, `Words (${LIMITS.title} characters)`),
						input(names.url, "Link", { placeholder: "https://" }),
						picture(names.img, "Image: 1200 by 628, as on the first card", "No image yet"),
						picture(names.dark, "Image for dark pages (optional)", "The same image"),
						input(names.alt, "What the image shows, for people who can’t see it"),
					].map((one) => ({ ...one, ...only((kind) => kind.fields.includes("cards")) }));
				}),
				...[
					date("counts_to", `Last day it counts to. Write ${LEFT} in the headline or the message: it becomes “in 12 days”, “tomorrow” and “today”`),
					input("after", "What that text says once the day is over", { placeholder: "The sale is over. See what is new." }),
					...numbersOf("stretches").flatMap((number) => {
						const names = Object.fromEntries(fieldsOf("stretches", number).map(([field, part]) => [part, field]));
						return [
							date(names.from, "From this day on, in the website’s time zone. What you leave empty below stays as it was"),
							{ ...input(names.title, `Headline (${LIMITS.title} characters)`), ...only((kind) => Boolean(kind.days && kind.words.title)) },
							input(names.desc, `Message (${LIMITS.desc} characters)`, { multiline: true }),
							input(names.ctatext, `Link text (${LIMITS.ctatext} characters)`),
							...[
								picture(names.img, "Image, in the shape of the first one", "The same image"),
								picture(names.dark, "Image for dark pages (optional)", "The same image"),
								input(names.alt, "What the image shows, for people who can’t see it"),
							].map((one) => ({ ...one, ...only((kind) => Boolean(kind.days && kind.picture !== "none")) })),
						];
					}),
				].map((one) => ({ ...only((kind) => Boolean(kind.days)), ...one })),
				toggle(
					"UTM tags on its link",
					"Adds the site’s tags, so the sponsor finds the visits in their analytics. A link with UTM tags of its own keeps those.",
					"tags",
				),
				input("labels", "Tags, with commas between, for you only. Lists can show one tag", { placeholder: "spring, q2" }),
				input("facts", "Fields of your own, one on a line: a name, a colon and a value. Lists can show them as columns, and only you see them", {
					multiline: true,
					placeholder: "Account manager: Ada",
				}),
			];
		}
		case "orders":
			return [
				records("sponsor_id", "Sponsor", all.sponsors, (one) => one.name),
				input("name", "Name, for your own lists", { placeholder: "Spring campaign" }),
				select("kind", "Kind", options(KINDS)),
				select("status", "Status: only an Authorized order runs", options(STATUSES), "draft"),
				date("starts", "First day", today),
				date("ends", "Last day (leave empty for no end)"),
				date("held_until", "Hold its days until, while it is a draft (leave empty for no end)"),
				date("ad_due", "Ad needed by: the last day for its words, its picture and its sponsor’s yes. They are reminded, and it never stops an ad (optional)"),
				...["paid", "house"].map((kind): FormField => ({ ...amount("Amount", "750.00"), condition: { field: "kind", eq: kind } })),
				...(
					[
						amount("What it would have cost (optional). Reports show it apart from money", "750.00"),
						input("trade", "What you got for it, for a trade (empty is given free). Its sponsor reads this on an insertion order", {
							placeholder: "Two mentions in their podcast",
						}),
						{
							type: "text_input",
							action_id: "trade_value",
							label: "What that is worth to you (optional). Only you see it",
							placeholder: "500.00",
							initial_value:
								given.trade_value ??
								(record && (record as Order).trade_value !== null ? fromUnits((record as Order).trade_value as number, (record as Order).currency) : ""),
						},
					] as FormField[]
				).map((one): FormField => ({ ...one, condition: { field: "kind", eq: "comp" } })),
				input("currency", "Currency", { or: "USD" }),
				select("payment", "Payment: it never stops a flight. A due date makes it overdue by itself", options(PAYMENTS)),
				date("due", "Payment due"),
				{
					type: "text_input",
					action_id: "parts",
					label: "Paid in parts: the day and the amount of each on a line of its own. They add up to the price, and the last day becomes the one above",
					placeholder: "2027-01-15 250.00",
					multiline: true,
					initial_value: given.parts ?? (record ? writeParts(partsOf(record as Order), (record as Order).currency) : ""),
				},
				input("pay_url", "Payment link, such as one from PayPal. The sponsor sees it on their private page until it is paid, in place of paying with Stripe", {
					placeholder: "https://",
				}),
				input("reference", "Reference, such as an invoice number"),
				select("reports", "Email the sponsor their results. They can stop it from the email", options(REPORTS)),
				input("campaign", "Campaign, as the UTM tags in its links name it. Readers can see it (left empty, it is the order’s number)", {
					placeholder: "spring-sale",
				}),
				{
					type: "number_input",
					action_id: "renew_days",
					label:
						"Days to renew first: how long its sponsor can answer before anyone else is offered the days after it. They start two weeks before its last day, or halfway if it is short (0 is none)",
					min: 0,
					max: ENDS_SOON,
					initial_value: Number(value("renew_days", "0")),
				},
				toggle(
					"The whole page or email: no other sponsor shows on it, in any placement. It needs a flight in each",
					"One without a flight stays empty.",
					"whole",
					"0",
				),
				...(websOf(all.sites).length > 1 || value("network") === "1"
					? [
							toggle(
								"Also on placements that join your network",
								"For a campaign on your entire network. A website or a placement you add while it runs gets its ads too, for the days that are left and at no extra price.",
								"network",
								"0",
							),
						]
					: []),
				toggle(
					"It is a political ad",
					"For a party, a candidate, an election, a vote or a law. Its label says so and links to a public notice, which you fill in on this order after saving. It doesn’t run before that.",
					"political",
					"0",
				),
				toggle("Goes live once it is paid", "A draft is authorized by itself once it is paid in full. A payment never stops an ad.", "prepaid", "0"),
				toggle("The first part is enough to go live", "For an order that goes live once it is paid, and is paid in parts.", "deposit", "0"),
				toggle(
					"Its results page shows the part of the views it was sold and got",
					"With the reasons for a difference, and never who else was there.",
					"shares",
					"0",
				),
				input("labels", "Tags, with commas between, for you only. Lists can show one tag", { placeholder: "spring, q2" }),
				input("facts", "Fields of your own, one on a line: a name, a colon and a value. Lists can show them as columns, and only you see them", {
					multiline: true,
					placeholder: "Account manager: Ada",
				}),
			];
		case "flights": {
			const sponsored = <T extends { sponsor_id: number }>(one: T, said: string) => `${name.sponsor(one.sponsor_id)}: ${said}`;
			const order = all.orders.find((one) => one.id === Number(given.order_id));
			// A flight added from an order starts with that sponsor's own creatives and dates.
			const creatives = order ? all.creatives.filter((one) => one.sponsor_id === order.sponsor_id) : all.creatives;
			return [
				records("order_id", "Order", all.orders, (one) => sponsored(one, name.order(one))),
				records("creative_id", "Creative, from the same sponsor. Once the flight is saved, others can take turns with it", creatives, (one) =>
					sponsored(one, name.creative(one)),
				),
				// Under the names of their websites, once there are several.
				{
					...select(
						"placement_id",
						"Placement",
						all.placements.map((one) => ({ value: String(one.id), label: name.placement(one) })),
					),
					...(all.sites.length > 1 && {
						groups: all.sites
							.map((site) => ({ label: site.name, options: all.placements.filter((one) => one.site_id === site.id).map((one) => String(one.id)) }))
							.filter((one) => one.options.length > 0),
					}),
				} as FormField,
				select(
					"tier",
					"Tier. House and Affiliate ads fill what nobody bought, as the placement says",
					TIERS.filter((one) => one !== "exclusive" || value("tier") === one).map((one) => ({ value: one, label: TIER_NAMES[one] })),
					order?.kind === "house" ? "house" : "paid",
				),
				{
					type: "number_input",
					action_id: "voice",
					label: "Share of voice, in percent of the views there are (0 splits what is left with others)",
					min: 0,
					max: 100,
					initial_value: Number(value("voice", "0")),
				},
				{
					type: "number_input",
					action_id: "share",
					label: "Weight, against others that split what is left",
					min: 1,
					max: 100,
					initial_value: Number(value("share", "1")),
				},
				{
					type: "number_input",
					action_id: "goal",
					label: "Goal, in times served, spread over its days (0 is no goal: it runs to its last day)",
					min: 0,
					initial_value: Number(value("goal", "0")),
				},
				date("starts", "First day", order?.starts ?? today),
				date("ends", "Last day (leave empty for no end)", order?.ends ?? ""),
				toggle("On", "Turn it off to stop this one flight. To stop them all, pause the order."),
				// A flight there already has them in a form of their own, below this one.
				...(record ? [] : ruleFields(all, given)),
			];
		}
		case "placements": {
			const sizes = parts(value("sizes"));
			const steps = [...options(STEP_NAMES), { value: "", label: "Nothing" }];
			const webs = websOf(all.sites);
			const mailed = given.channel === "email" || isEmail(value("position")) || all.emails.some((one) => String(one.id) === value("site_id"));
			if (mailed || (webs.length === 0 && all.emails.length > 0)) return inside(sizes);
			return [
				...(record ? [] : [records("site_id", "Site", webs, (one) => one.name)]),
				input("name", "Name", { placeholder: "Article sidebar" }),
				...(record
					? []
					: [input("key", "Key, for the page’s code (left empty, it comes from the name; it can’t be changed later)", { placeholder: "article-sidebar" })]),
				input("selector", "Element it goes next to, as a CSS selector (leave empty to mark the spot by hand)", { placeholder: "article h2" }),
				select(
					"position",
					"Where: next to that element, in it, or at the edge of the window, which needs no element. After a paragraph is for articles: one that is too short gets no ad. After every few items is for lists: up to five ads in each",
					options(places(value("position"))),
					"afterend",
				),
				{
					type: "checkbox",
					action_id: "formats",
					label: "Kinds of ad it takes",
					options: options(FORMATS),
					initial_value: parts(value("formats", DEFAULT_FORMATS.join(","))),
				},
				{
					type: "checkbox",
					action_id: "sizes",
					label: "Sizes of banners and HTML ads: each page shows only those it has room for",
					options: options(SIZES),
					initial_value: sizes.filter((one) => one in SIZES),
				},
				{
					type: "text_input",
					action_id: "other_sizes",
					label: "Other sizes, separated by commas",
					placeholder: "600x120",
					initial_value: given.other_sizes ?? sizes.filter((one) => !(one in SIZES)).join(", "),
				},
				{
					type: "number_input",
					action_id: "height",
					label: "Height to keep for the ad, in pixels, so the page doesn’t move when it comes (0 keeps none; banners keep their own)",
					min: 0,
					max: 2000,
					initial_value: Number(value("height", "0")),
				},
				toggle(
					"Videos begin by themselves",
					`Without sound, once half of one is in view. Then every showing can load its whole film, up to ${megabytes(MOST_FILM)}. Readers who ask for less motion or less data still start it themselves.`,
					"autoplay",
					"0",
				),
				toggle("On", "Off shows nothing here."),
				...(webs.length > 1 || value("network") === "0"
					? [toggle("Part of your network", "What is sold for your entire network runs here too.", "network")]
					: []),
				select("fill_1", "First", steps, "house"),
				{ ...select("fill_2", "If there is none", steps, ""), condition: { field: "fill_1", neq: "" } },
				{ ...select("fill_3", "And then", steps, ""), condition: { field: "fill_2", neq: "" } },
				...["fill_1", "fill_2", "fill_3"].map(
					(field): FormField => ({
						...toggle("The tag waits for the reader’s consent", TAG_CHANGES, "consent"),
						condition: { field, eq: "network" },
					}),
				),
				input("thanks", "Words of the thank-you (optional). It names sponsors with an ad on the website now, if their own screen lets readers know them", {
					placeholder: THANK_WORDS,
				}),
			];
		}
		case "codes": {
			const kept = record as Code | undefined;
			const its = all.packages.filter((one) => (kept ? one.site_id === kept.site_id : true));
			const says = (one: Package) =>
				kept || sellers(all.sites).length < 2 ? one.name : `${all.sites.find((site) => site.id === one.site_id)?.name}: ${one.name}`;
			return [
				...(kept ? [] : [records("site_id", "Site whose page for sponsors takes it", sellers(all.sites), (one) => one.name)]),
				input("code", "Code, as a sponsor types it", { placeholder: "SPRING10" }),
				input("note", "Who it is for (optional). Only you see it"),
				percent("percent", "Percent off (0 when it is an amount)", 100),
				amount("Or an amount off", "50.00"),
				input("currency", "Currency of that amount. It works only for packages in the same one", { or: "USD" }),
				...(its.length > 0
					? [
							{
								type: "checkbox",
								action_id: "packages",
								label: "Packages it is for, of that site (none ticked is all of them)",
								options: its.map((one) => ({ value: String(one.id), label: says(one) })),
								initial_value: parts(value("packages")),
							} as FormField,
						]
					: []),
				toggle(
					"Take it from posts and episodes too",
					"Where a package says what each of its parts costs, a code takes only from its ad space unless this is on.",
					"wide",
					"0",
				),
				date("ends", "Last day it works (empty is no end)"),
				many("uses", "How often it works (0 is no limit)"),
				toggle("On", "Off stops it at once. Requests already sent keep their price."),
			];
		}
		case "prospects": {
			const kept = record as Prospect | undefined;
			const its = kept ? soldOn(all, kept.site_id) : all.packages;
			const says = (one: Package) =>
				kept || sellers(all.sites).length < 2 ? one.name : `${all.sites.find((site) => site.id === one.site_id)?.name}: ${one.name}`;
			return [
				...(kept ? [] : [records("site_id", "Site to pitch them for", sellers(all.sites), (one) => one.name)]),
				input("name", "Name of the business"),
				input("website", "Website", { placeholder: "https://" }),
				input("contact", "Contacts, one on a line: an email address, then who it is", {
					multiline: true,
					placeholder: "ada@example.com Ada, marketing",
				}),
				input("source", "Where you know them from", { placeholder: "Sponsors a podcast like ours" }),
				input("pitch", "What you want to offer them", { placeholder: "The March slot" }),
				...(its.length > 0
					? [
							select("package_id", "Package (optional). A proposal and an order start from it", [
								{ value: "0", label: "None" },
								...its.map((one) => ({ value: String(one.id), label: says(one) })),
							]),
						]
					: []),
				date("starts", "First day it could run (optional)"),
				select(
					"step",
					"Stage. Being in touch and a proposal move it on by themselves",
					Object.entries(PITCHED).map(([value, label]) => ({ value, label })),
				),
				date("touched", "Last touch"),
				date("next", "Follow up on. It joins your Monday email when it is due"),
				input("notes", "Notes, for you only", { multiline: true }),
			];
		}
		case "mentions": {
			const order = all.orders.find((one) => String(one.id) === value("order_id"));
			const creatives = order ? all.creatives.filter((one) => one.sponsor_id === order.sponsor_id) : all.creatives;
			const kept = record as Mention | undefined;
			return [
				...(kept
					? []
					: [
							records("order_id", "Order", all.orders, (one) => `${name.sponsor(one.sponsor_id)}: ${name.order(one)}`),
							select("kind", "What it is", options(PLACES)),
						]),
				records("site_id", "Site it is for", sellers(all.sites), (one) => one.name),
				input("name", "Its title or number, as the sponsor sees it", { placeholder: "Episode 12" }),
				date("day", "Day it is out", today),
				input("url", "Its own address, once it is out (optional). The sponsor gets a link to it", { placeholder: "https://" }),
				select("creative_id", "Ad, from the same sponsor. Its link is where the tracked link goes", [
					{ value: "", label: "None yet" },
					...creatives.map((one) => ({ value: String(one.id), label: `${name.sponsor(one.sponsor_id)}: ${name.creative(one)}` })),
				]),
				input("link", "Without an ad: the sponsor’s address that the tracked link goes to", { placeholder: "https://" }),
				...(kept ? [many("reach", "How many read or heard it, as your own tool says (0 is not known). The sponsor sees it")] : []),
				input(
					"key",
					`The last part of its tracked link, such as a word to say in a podcast${kept ? ". Change it only before you use the link: the old one stops working" : " (left empty, it is made for you)"}`,
					{ placeholder: "acme" },
				),
			];
		}
		case "packages": {
			const names = pageNames(all);
			// With one website, its placements are the entire network.
			const several = websOf(all.sites).length > 1 || value("network") !== "";
			const own = several && { condition: { field: "network", eq: "" } };
			const chosen = parts(value("pages"));
			for (const key of chosen) if (!names.has(key)) names.set(key, `${key} (no longer on the site’s list)`);
			const pages: FormField[] = [
				{
					type: "checkbox",
					action_id: "pages",
					label: "Pages it is for (none ticked is every page)",
					options: options(Object.fromEntries(names)),
					initial_value: chosen,
					...own,
				},
				{ ...toggle("The sponsor picks one of these pages", "For selling pages one by one, such as one category for a month.", "choose", "0"), ...own },
			];
			const kept = record as Package | undefined;
			// Its own website is only worth a word where it isn't the one anybody would expect.
			const first = all.placements.find((one) => parts(value("placements")).includes(String(one.id)));
			const usual = !kept || kept.site_id === (first && homeId(first));
			const home = select("site_id", "Its own website. A post or an episode in it is out there, and its discount codes and waiting list are that website’s", [
				...(usual ? [{ value: "", label: "The one of its first placement" }] : []),
				...sellers(all.sites).map((one) => ({ value: String(one.id), label: one.name })),
			]);
			if (usual && !given.site_id && home.type === "select") home.initial_value = "";
			const [webs, mails] = [false, true].map((which) => all.placements.some((one) => isEmail(one.position) === which));
			const part = (field: "post_price" | "email_price", label: string): FormField => ({
				...{ type: "text_input", action_id: field, label, placeholder: "400.00" },
				initial_value: given[field] ?? (kept && kept[field] !== null ? fromUnits(kept[field], kept.currency) : ""),
			});
			return [
				input("name", "Name, as sponsors see it", { placeholder: "Sidebar for a month" }),
				input("about", "Description, as sponsors see it (optional)", { multiline: true }),
				...(several
					? [
							Object.assign(
								select("network", "Where it runs", [
									{ value: "", label: "Placements you choose" },
									...Object.entries(NETWORK_KINDS()).map(([kind, label]) => ({ value: kind, label: `The entire network: ${inWords(label)}s` })),
								]),
								{ within: "placements" },
							),
						]
					: []),
				{
					type: "checkbox",
					action_id: "placements",
					label: several
						? "Placements. The package is on the page for sponsors of each website you choose"
						: webs && mails
							? "Placements. One package can be on the website and in emails. Sponsors see their names"
							: "Placements. Sponsors see their names",
					...picks(
						all.placements,
						all,
						several ? { field: "network", none: "", kinds: Object.keys(NETWORK_KINDS()).map((kind) => ({ value: kind, kind })) } : undefined,
					),
					initial_value: parts(value("placements")),
				} as FormField,
				...(names.size > 0 ? pages : []),
				{
					type: "number_input",
					action_id: "voice",
					label: "Share of voice, in percent of the views there are (0 splits what is left with others)",
					min: 0,
					max: 100,
					initial_value: Number(value("voice", "0")),
				},
				{ type: "number_input", action_id: "days", label: "Days it runs in its placements", min: 1, max: 366, initial_value: Number(value("days", "30")) },
				select("post", "Post or episode in it (optional). A sponsor writes what it should be about, and you write or record it. It is out on the first day", [
					{ value: "", label: "None" },
					...Object.entries(POSTS).map(([kind, label]) => ({ value: kind, label })),
				]),
				...(sellers(all.sites).length > 1 ? [home] : []),
				amount("Price (leave empty to agree on one)", "750.00"),
				input("currency", "Currency", { or: "USD" }),
				part(
					"post_price",
					"What the post or episode costs of that price (optional). With it, price rules and discount codes change only the price of the ad space, and an order booked from it starts with each price",
				),
				...(webs && mails
					? [
							part(
								"email_price",
								"What its part in emails costs of that price (optional), where it is on a website too. An order booked from it starts with each price, so results in emails and on the website each get their own rate",
							),
						]
					: []),
				date(
					"offers_until",
					"Take offers until (leave empty to sell it at its price). Sponsors name their share and price, from the price above on, and you choose after that day",
				),
				{
					type: "text_input",
					action_id: "rate",
					label: "What 1,000 seen ads are worth to you (optional). This screen suggests a price from it, and sponsors never see it",
					placeholder: "10.00",
					initial_value:
						given.rate ?? (record && (record as Package).rate !== null ? fromUnits((record as Package).rate as number, (record as Package).currency) : ""),
				},
				input("seasons", "Months that cost more or less, in percent (optional). They count for the days in that month", {
					placeholder: "December +25%, July -20%",
				}),
				input("rises", "What days with little left cost more, in percent (optional). “last 25% +20%” is 20% more on days with 25% or less still free", {
					placeholder: "last 50% +10%, last 25% +20%",
				}),
				percent("early_percent", "Percent off for asking early (0 is none)", MOST_LESS),
				percent("early_days", "How many days ahead is early", MOST_EARLY),
				percent("bundle", "Percent off for taking all of it together, when it has more than one placement, or a post too (0 is none)", MOST_LESS),
				{
					type: "number_input",
					action_id: "renew_days",
					label:
						"Days to renew first: how long a sponsor can answer before anyone else is offered the days after theirs. They start two weeks before the last day, or halfway if it is short (0 is none)",
					min: 0,
					max: ENDS_SOON,
					initial_value: Number(value("renew_days", "0")),
				},
				toggle("On", "Off takes it off the page. Requests already sent stay as they are."),
				toggle("Goes live once it is paid", "You still accept each request. Once its order is paid in full, it is authorized by itself.", "prepaid", "0"),
				toggle(
					"Let sponsors send a picture",
					"For an image ad or a banner, when all of its placements on websites take one. In emails an ad is always a picture. Only you and they see it until you book the request.",
					"pictures",
				),
				toggle(
					"Show sponsors the last 30 days",
					"How often its placements were asked for an ad, and how many were served and seen. It says that this isn’t a promise.",
					"history",
					"0",
				),
				toggle(
					"Let sponsors ask for changes",
					"On their private page, while their ad runs: more or less of the views, a break, or another picture. They see the price first, and nothing is made that takes a part from another booking.",
					"changing",
					"0",
				),
				percent("voice_least", "Least share without asking you, in percent. What they give up becomes credit (0: you answer every one)", 100),
				percent("voice_most", "Most share without asking you, in percent. It is made once it is paid through Stripe (0: you answer every one)", 100),
				percent("pause_most", "Days of break without asking you, in all. The booking ends as many days later (0: you answer every one)", 90),
				toggle(
					"The whole page or email: no other sponsor shows on it, in any placement. Tick every placement it has",
					"One that isn’t ticked stays empty.",
					"whole",
					"0",
				),
			];
		}
		case "sites": {
			const site = record as Records["sites"][number] | undefined;
			return [
				input("name", "Name", { placeholder: "Example Magazine" }),
				...(record
					? []
					: [
							input("key", "Key, for its script’s address (left empty, it comes from the name; it can’t be changed later)", {
								placeholder: "example-magazine",
							}),
						]),
				{
					type: "text_input",
					action_id: "domains",
					label: "Domains, separated by commas. Each covers its www address too",
					placeholder: "example.com",
					initial_value: given.domains ?? site?.domains.join(", ") ?? "",
				},
				input("time_zone", "Time zone, such as Europe/Paris", { or: all.sites[0]?.time_zone ?? "UTC" }),
				input("label", "Label over every message", { or: "Sponsored" }),
				{
					type: "text_input",
					action_id: "pages",
					label:
						"Pages, topics and words its flights can be for, one on a line: an address (/blog/* is the whole blog), a key and a value (topic:cooking) or a word on the page (word:sourdough), then a name",
					placeholder: "/blog/* Blog",
					multiline: true,
					initial_value: given.pages ?? writePages((site?.pages ?? []) as Page[]),
				},
				toggle("On", "Off shows nothing on the whole site."),
				toggle(
					"Page for sponsors",
					"Anyone can see this site’s packages, on a page of its own and in the media kit at this server’s address, and send you a request. Nothing runs until you book and authorize it.",
					"selling",
					"0",
				),
				toggle(
					"Sponsors see their ad in place while they type it",
					"The form for sponsors gets a button that opens your website with their words and picture in the place they chose. Only the browser that typed the ad can see it, and nothing of it is sent or kept.",
					"tries",
					"1",
				),
				input("try_page", "Page they see it on (optional), one that has your placements, such as an article. Left empty, it is your home page", {
					placeholder: "https://example.com/an-article",
				}),
				toggle(
					"Page that names its sponsors",
					"Anyone can see who sponsors this site, how their messages are labeled and what is counted. Only sponsors you chose to name are on it.",
					"listing",
					"0",
				),
				toggle(
					"Readers can ask why they see an ad",
					"The label on each ad becomes a button. It says who the sponsor is and that nothing about the reader was used or kept, and lets them report the ad to you with one of a few reasons, or stop seeing that sponsor here, which their own browser remembers.",
					"why",
					"0",
				),
				toggle(
					"Count how long ads stay in view",
					"Reports then say how many seconds an ad stayed in view on average, once it was seen, up to 10. An ad that was seen is counted when it leaves view, after 10 seconds or when the page goes, instead of after one second, so a few may be lost where a browser closes at that moment.",
					"timing",
					"0",
				),
				toggle(
					"Pause an ad while its link is dead",
					"Once a day the server opens the link of each ad that runs. When its page is gone on every try for a day, you get an email, and here the ad also stops until the page answers again or you say that the link works. Its order goes on, and so do the other ads of its flight.",
					"stops",
					"0",
				),
				toggle(
					"Ads with another company’s code wait for consent",
					"An HTML ad that loads something from another company shows only once the reader let that company in, with the site’s own consent tool. Until then the next ad shows. In Europe, a page without such a tool counts as a no.",
					"holds",
					// A new site waits. One from before does what it did.
					site ? "false" : "true",
				),
				toggle(
					"No ad before the reader agrees",
					"The script asks for no ad at all until the consent tool, or the page itself, says yes. Without either, no ad ever shows.",
					"waits",
					"0",
				),
				input("utm", "UTM tags for its ads’ links. {site}, {placement} and {order} are filled in (leave empty for none)", { or: record ? "" : TAGS }),
				{
					type: "text_input",
					action_id: "goals",
					label:
						"Results of your own ads (optional), one on a line: a name for the code on the page they lead to, then what to call it. Nothing is counted until that page says so",
					placeholder: "signup Sign-ups",
					multiline: true,
					initial_value: given.goals ?? site?.goals ?? "",
				},
				select(
					"letters",
					"Emails to sponsors, about their request, ad and payment. Cloudflare needs its $5 plan to write to them; another mail service may not",
					options(SENDING),
				),
				input("reply_to", "Address their replies go to. Sponsors see it, and nothing is sent without it", { placeholder: "sponsors@example.com" }),
				input("chase", "Late payments: the days after one was due on which its sponsor is emailed, until it is paid (left empty, once on the next day)", {
					placeholder: "1, 7, 14",
				}),
				{
					type: "number_input",
					action_id: "chase_tell",
					label: "Tell me after so many days: an email to the administrators that a payment is late. A late payment never stops an ad (0 is never)",
					min: 0,
					max: LATEST_STEP,
					initial_value: Number(value("chase_tell", "0")),
				},
				input("business", "Your business, as an invoice names it: its name, address and any tax number", { multiline: true }),
				input("pay_to", "How to pay an invoice, such as your bank account (optional). It is printed on each that isn’t paid yet", { multiline: true }),
				input("tax_label", "Name of the tax on them, such as VAT 20% (optional). You type its amount on each invoice, and nothing here works it out", {}),
				input("invoice_prefix", `Numbers start with${site ? ` (left empty, ${site.key.toUpperCase()}-)` : ""}`, { placeholder: "INV-" }),
				{
					type: "number_input",
					action_id: "invoice_first",
					label: "Next number, at least. To go on from invoices you wrote elsewhere, or after restoring a backup that misses some",
					min: 1,
					max: 99_999_999,
					initial_value: Number(value("invoice_first", "1")),
				},
				input(
					"address",
					"Address of its own for its sponsors (optional), such as one on its own domain. Add it to this Worker in Cloudflare first. Left empty, it is this server’s",
					{
						placeholder: "sponsors.example.com",
					},
				),
				picture("logo", "Logo on the pages sponsors see, from the media library (optional)", "No logo"),
				picture("share_image", "Picture that shows where a link to its public pages is shared, 1200 by 630 (optional). Left empty, it is the logo", "The logo"),
				input("color", "Color of the buttons on those pages (optional)", { placeholder: "#0a7d4b" }),
				select(
					"language",
					"Language of what sponsors read: the pages, the emails and the dates in them. Your own words stay as you write them",
					options(LANGUAGES),
				),
				input("styles", "Your own styles for those pages (optional), as CSS. It can load nothing from elsewhere, so there is no url() and no @import", {
					multiline: true,
					placeholder: "body { font-family: Georgia, serif; }",
				}),
				toggle(
					"Use your own styles",
					"Turn it off when a page can’t be read. The styles stay here, and the pages look as they do without them.",
					"styled",
					"1",
				),
				input("pitch", "What that page says first, such as who reads the site and how to pay (optional)", { multiline: true }),
				input(
					"terms",
					"Terms a sponsor accepts with a request or an insertion order (optional), such as how to pay and cancel. Each keeps the words it was accepted with",
					{ multiline: true },
				),
			];
		}
	}
}

/** Which pages, devices and hours a flight is for. A page that was chosen stays on the list after its site stops naming it. */
export function ruleFields(all: Records, flight: Partial<Flight>): Placed[] {
	const names = pageNames(all);
	const [pages, except, devices] = [flight.pages, flight.except_pages, flight.devices].map((stored) => parts(stored ?? ""));
	for (const key of [...pages, ...except]) if (!names.has(key)) names.set(key, `${key} (no longer on the site’s list)`);
	const choices = options(Object.fromEntries(names));
	const lists: FormField[] = [
		{
			type: "checkbox",
			action_id: "pages",
			label: "Only on these pages: any of the addresses, and one value of each targeting key (none ticked is every page)",
			options: choices,
			initial_value: pages,
		},
		{ type: "checkbox", action_id: "except_pages", label: "Never on these pages", options: choices, initial_value: except },
	];
	const part = (group: string, fields: FormField[]): Placed[] => fields.map((one) => ({ ...one, group, folds: true }));
	const places = (name: "regions" | "cities", label: string, placeholder: string): FormField => ({
		type: "text_input",
		action_id: name,
		label,
		multiline: true,
		initial_value: placesIn(flight[name] ?? "").join("\n"),
		placeholder,
	});
	const where: FormField[] = [
		{
			type: "text_input",
			action_id: "countries",
			label: "Only for readers in these countries, by their two letters or names (empty is everywhere)",
			initial_value: parts(flight.countries ?? "").join(", "),
			placeholder: "US, Canada",
		},
		places(
			"regions",
			"Only in these regions: one on a line, by its name in English, with its country behind it. Any of the regions or cities will do",
			"Texas, US",
		),
		places(
			"cities",
			"Or in these cities: one on a line, with the country behind it. A city is a guess from the reader’s network and is often wrong, most of all on phones, so prefer a region",
			"Austin, Texas, US",
		),
	];
	const when: FormField[] = [
		{
			type: "checkbox",
			action_id: "weekdays",
			label: "Only on these weekdays (none ticked is every day)",
			options: options(WEEKDAYS),
			initial_value: parts(flight.weekdays ?? ""),
		},
		{
			type: "text_input",
			action_id: "hours",
			label: "Only between these hours: 9-17 is from 9 AM until 5 PM, and 22-2 runs past midnight (empty is all day)",
			initial_value: flight.hours ?? "",
			placeholder: "9-17",
		},
		{
			type: "select",
			action_id: "clock",
			label: "Whose clock: by the reader’s own, breakfast is breakfast wherever they are, and one whose time zone isn’t known doesn’t see it",
			options: options(CLOCKS),
			initial_value: flight.clock ?? "",
		},
	];
	const how: FormField[] = [
		{ type: "checkbox", action_id: "devices", label: "Only on these devices (none ticked is every device)", options: options(DEVICES), initial_value: devices },
		{
			type: "text_input",
			action_id: "languages",
			label: "Only on pages in these languages, by their letters or names, as the page’s code says (empty is every language)",
			initial_value: parts(flight.languages ?? "").join(", "),
			placeholder: "Dutch, fr",
		},
		{
			type: "checkbox",
			action_id: "sources",
			label: "Only for readers who came from: as their browser says for this one page (none ticked is anywhere)",
			options: options(SOURCES),
			initial_value: parts(flight.sources ?? ""),
		},
		{
			type: "select",
			action_id: "data",
			label: "Readers who ask for less data, in their browser’s settings. Chrome on Android says so, and most other browsers don’t",
			options: options({ "": "Also to them", ...DATA }),
			initial_value: flight.data ?? "",
		},
	];
	return [...(choices.length > 0 ? lists : []), ...part("Where readers are", where), ...part("Days and hours", when), ...part("Devices and visits", how)];
}

/** The booking form: a sponsor, its message, an order and its flights in one go. */
export function booking(all: Records, today: string): Block {
	return {
		type: "accordion",
		label: "Book it all in one form",
		block_id: `booking-${all.version}`,
		default_open: false,
		blocks: [
			{
				type: "form",
				block_id: `booking-form-${all.version}`,
				fields: [
					{ type: "text_input", action_id: "sponsored", label: `Sponsor (${LIMITS.sponsored} characters)` },
					{ type: "text_input", action_id: "desc", label: `Message (${LIMITS.desc} characters)`, multiline: true },
					{ type: "text_input", action_id: "ctatext", label: `Link text (${LIMITS.ctatext} characters)` },
					{ type: "text_input", action_id: "url", label: "Link", placeholder: "https://" },
					...(websOf(all.sites).length > 1
						? [
								{
									type: "toggle",
									action_id: "network",
									label: "The entire network",
									description: "Every placement that is a part of it and takes text ads, also on websites you add while it runs.",
									initial_value: false,
									within: "placements",
								} as FormField,
							]
						: []),
					{
						type: "checkbox",
						action_id: "placements",
						label: "Placements",
						...picks(
							all.placements.filter((one) => parts(one.formats).includes("text")),
							all,
							websOf(all.sites).length > 1 ? { field: "network", none: false, kinds: [{ value: true, kind: "text" }] } : undefined,
						),
					} as FormField,
					{ type: "select", action_id: "kind", label: "Kind", options: options(KINDS), initial_value: "paid" },
					{ type: "date_input", action_id: "starts", label: "First day", initial_value: today },
					{ type: "date_input", action_id: "ends", label: "Last day (leave empty for no end)" },
					{
						type: "number_input",
						action_id: "voice",
						label: "Share of voice, in percent of the views there are (0 splits what is left with others)",
						min: 0,
						max: 100,
						initial_value: 0,
					},
					{ type: "number_input", action_id: "share", label: "Weight, against others that split what is left", min: 1, max: 100, initial_value: 1 },
					{
						type: "toggle",
						action_id: "whole",
						label: "The whole page or email: no other sponsor shows on it. Tick every placement it has",
						description: "One that isn’t ticked stays empty.",
						initial_value: false,
					},
				],
				submit: { label: "Book", action_id: "book" },
			},
		],
	};
}
