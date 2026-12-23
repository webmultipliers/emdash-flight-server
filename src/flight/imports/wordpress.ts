/**
 * The FreeWP Flight plugin for WordPress, from the file WordPress makes under
 * Tools, Export. It has the plugin's records and, with "All content", the pages
 * and pictures they name. The plugin's counts and its theme's zones aren't in
 * it: a zone is made from the flights that name it. Pure.
 */

import { fromUnits } from "../orders.ts";
import { DEVICES, pageKey, WEEKDAYS } from "../pages.ts";
import { asKey, domainOf, emptySource, type Source } from "./source.ts";

/** An element of the file, by its full name, such as wp:post_id. */
export interface Element {
	name: string;
	attributes: Record<string, string>;
	text: string;
	children: Element[];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decoded = (text: string): string =>
	text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex?: string, number?: string, name?: string) => {
		if (name) return ENTITIES[name] ?? all;
		const code = hex ? Number.parseInt(hex, 16) : Number(number);
		return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
	});

/** Read XML as WordPress writes it, or null when its elements don't fit together. */
export function readXml(file: string): Element | null {
	const root: Element = { name: "", attributes: {}, text: "", children: [] };
	const open = [root];
	let at = 0;
	while (at < file.length) {
		const next = file.indexOf("<", at);
		const here = open[open.length - 1];
		here.text += decoded(file.slice(at, next === -1 ? file.length : next));
		if (next === -1) break;
		const skip = (from: string, to: string): string | null => {
			if (!file.startsWith(from, next)) return null;
			const end = file.indexOf(to, next + from.length);
			at = end === -1 ? file.length : end + to.length;
			return file.slice(next + from.length, end === -1 ? file.length : end);
		};
		const words = skip("<![CDATA[", "]]>");
		if (words !== null) {
			here.text += words;
			continue;
		}
		if (skip("<!--", "-->") !== null || skip("<?", "?>") !== null || skip("<!", ">") !== null) continue;
		const tag = /^<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/.exec(file.slice(next, next + 5000));
		if (!tag) return null;
		at = next + tag[0].length;
		if (tag[1]) {
			if (open.length === 1 || open.pop()?.name !== tag[2]) return null;
			continue;
		}
		const attributes = Object.fromEntries([...tag[3].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((one) => [one[1], decoded(one[2] ?? one[3])]));
		const made: Element = { name: tag[2], attributes, text: "", children: [] };
		here.children.push(made);
		if (!tag[4]) open.push(made);
	}
	return open.length === 1 ? root : null;
}

const all = (one: Element | undefined, name: string): Element[] => one?.children.filter((each) => each.name === name) ?? [];
const text = (one: Element | undefined, name: string): string => all(one, name)[0]?.text.trim() ?? "";

interface Post {
	id: string;
	type: string;
	status: string;
	title: string;
	link: string;
	parent: string;
	content: string;
	/** Where an upload is. */
	file: string;
	sponsors: string[];
	meta: Record<string, string>;
}

function toPost(item: Element): Post {
	return {
		id: text(item, "wp:post_id"),
		type: text(item, "wp:post_type"),
		status: text(item, "wp:status"),
		title: text(item, "title"),
		link: text(item, "link"),
		parent: text(item, "wp:post_parent"),
		content: text(item, "content:encoded"),
		file: text(item, "wp:attachment_url"),
		sponsors: all(item, "category")
			.filter((one) => one.attributes.domain === "flight_brand")
			.map((one) => one.attributes.nicename),
		meta: Object.fromEntries(all(item, "wp:postmeta").map((one) => [text(one, "wp:meta_key"), text(one, "wp:meta_value")])),
	};
}

/** The one ad in a creative's content, or null when it is anything else. */
function adIn(content: string): { format: string; fields: Record<string, unknown> } | null {
	const found = /^<!-- wp:freewp-flight\/(text|image) (\{[\s\S]*\}) (?:\/-->|-->\s*<!-- \/wp:freewp-flight\/\1 -->)$/.exec(content.trim());
	if (!found) return null;
	try {
		const { blockstudio } = JSON.parse(found[2]) as { blockstudio?: { attributes?: Record<string, unknown> } };
		return { format: found[1], fields: blockstudio?.attributes ?? {} };
	} catch {
		return null;
	}
}

const said = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
/** The upload a field names: its number, or an object or list that holds it. */
function upload(value: unknown): string {
	if (typeof value === "number" || typeof value === "string") return String(value);
	if (Array.isArray(value)) return upload(value[0]);
	const { ID, id } = (value ?? {}) as { ID?: unknown; id?: unknown };
	return ID === undefined && id === undefined ? "" : upload(ID ?? id);
}

const list = (value: string | undefined): string[] =>
	(value ?? "")
		.split(",")
		.map((one) => one.trim())
		.filter(Boolean);

/** Read a WordPress export, or null when it isn't one. */
export function readWordPress(file: string): Source | null {
	const channel = all(all(readXml(file) ?? undefined, "rss")[0], "channel")[0];
	const address = text(channel, "wp:base_blog_url") || text(channel, "link");
	if (!channel || !address) return null;
	const posts = all(channel, "item").map(toPost);
	const live = posts.filter((one) => one.status !== "trash" && one.status !== "auto-draft");
	const of = (type: string) => live.filter((one) => one.type === type);
	const source = emptySource("freewp");
	const home = "site";
	source.sites.push({ ref: home, name: text(channel, "title") || domainOf(address), domains: [domainOf(address)] });

	/** Categories, tags and other terms by their number. */
	const terms = new Map<string, { taxonomy: string; slug: string; name: string }>();
	for (const [element, taxonomy, slug, name] of [
		["wp:category", "category", "wp:category_nicename", "wp:cat_name"],
		["wp:tag", "tag", "wp:tag_slug", "wp:tag_name"],
		["wp:term", "", "wp:term_slug", "wp:term_name"],
	])
		for (const one of all(channel, element))
			terms.set(text(one, "wp:term_id"), { taxonomy: taxonomy || text(one, "wp:term_taxonomy"), slug: text(one, slug), name: text(one, name) });

	for (const one of all(channel, "wp:term")) {
		if (text(one, "wp:term_taxonomy") !== "flight_brand") continue;
		const meta = Object.fromEntries(all(one, "wp:termmeta").map((each) => [text(each, "wp:meta_key"), text(each, "wp:meta_value")]));
		const slug = text(one, "wp:term_slug");
		source.sponsors.push({ ref: slug, name: text(one, "wp:term_name") || slug, website: meta.flight_website ?? "", contact: "", notes: "" });
	}
	// An export of one kind of record names its sponsors only on the records.
	for (const item of all(channel, "item"))
		for (const { attributes, text: name } of all(item, "category"))
			if (attributes.domain === "flight_brand" && !source.sponsors.some((one) => one.ref === attributes.nicename))
				source.sponsors.push({ ref: attributes.nicename, name: name.trim() || attributes.nicename, website: "", contact: "", notes: "" });

	const spots = of("flight_spot");
	const flights = of("flight_placement");
	const slugs = [...new Set([...spots.map((one) => one.meta.flight_spot_slug), ...flights.map((one) => one.meta.flight_zone)].filter(Boolean))];
	for (const slug of slugs) {
		const spot = spots.find((one) => one.meta.flight_spot_slug === slug);
		const formats = list(spot?.meta.flight_spot_formats).filter((one) => one === "text" || one === "image");
		source.placements.push({
			...{ ref: slug, site: home, key: asKey(slug, "zone"), sizes: [] },
			name: spot?.title || slug.replace(/[-_]+/g, " ").replace(/^./, (first) => first.toUpperCase()),
			formats: formats.length > 0 ? formats : ["text", "image"],
		});
	}

	for (const one of of("flight_creative")) {
		const what = `Creative “${one.title || one.id}”`;
		const ad = adIn(one.content);
		if (!ad)
			source.left.push({
				what,
				why: one.content === "" ? "It is empty." : "It was built from blocks of its own. Only text ads and image ads can be shown on any website.",
			});
		else if (one.sponsors.length !== 1) source.left.push({ what, why: "It doesn’t have one sponsor." });
		else {
			const picture = posts.find((each) => each.type === "attachment" && each.id === upload(ad.fields.img));
			const icon = posts.find((each) => each.type === "attachment" && each.id === upload(ad.fields.icon));
			if (ad.format === "image" && !picture)
				source.left.push({ what: `The picture of ${what}`, why: "It isn’t in the file. Export “All content”, or choose the picture here afterwards." });
			source.creatives.push({
				...{ ref: one.id, sponsor: one.sponsors[0], name: one.title, format: ad.format },
				...{ sponsored: said(ad.fields.sponsored), title: said(ad.fields.title), desc: said(ad.fields.desc), ctatext: said(ad.fields.ctatext) },
				...{ url: said(ad.fields.url), alt: picture?.meta._wp_attachment_image_alt ?? "", img: picture?.file ?? "", icon: icon?.file ?? "" },
			});
		}
	}

	for (const one of of("flight_order")) {
		const what = `Order “${one.title || one.id}”`;
		if (one.sponsors.length !== 1) {
			source.left.push({ what, why: "It doesn’t have one sponsor." });
			continue;
		}
		const meta = (name: string) => one.meta[`flight_order_${name}`] ?? "";
		const status = meta("status");
		source.orders.push({
			...{ ref: one.id, sponsor: one.sponsors[0], name: one.title, kind: meta("kind") || "paid" },
			// One that was never published authorized nothing.
			status: ["completed", "cancelled"].includes(status) ? status : "draft",
			...{ starts: meta("starts"), ends: meta("ends"), currency: meta("currency").toUpperCase() },
			amount: /^\d{1,12}$/.test(meta("amount")) ? fromUnits(Number(meta("amount")), meta("currency").toUpperCase()) : "",
			...{ payment: meta("payment"), due: meta("due"), reference: meta("reference") },
		});
	}

	/** A page as a flight names it here. Null when there is no way to say it. */
	const page = (key: string): string | null => {
		const add = (made: string | null, name: string) => {
			if (made && !source.pages.some((one) => one.key === made)) source.pages.push({ site: home, key: made, name });
			return made;
		};
		const [kind, value = ""] = key.split(":");
		if (kind === "home") return add("/", "Home page");
		if (kind === "post") {
			const post = posts.find((one) => one.id === value);
			return post?.link && URL.canParse(post.link) && !new URL(post.link).searchParams.has("p")
				? add(pageKey(new URL(post.link).pathname), post.title || post.link)
				: null;
		}
		if (kind === "term") {
			const term = terms.get(value);
			const name = asKey(term?.taxonomy ?? "", "term").slice(0, 20);
			return term ? add(pageKey(`${name}:${term.slug.toLowerCase()}`), term.name || term.slug) : null;
		}
		return ["type", "archive"].includes(kind) ? add(pageKey(`${kind}:${value.toLowerCase()}`), `${kind === "type" ? "Every" : "The list of"} ${value}`) : null;
	};

	for (const one of flights) {
		const { meta } = one;
		const what = `Flight “${one.title || one.id}”`;
		if (!meta.flight_zone) {
			source.left.push({ what, why: "It names no zone." });
			continue;
		}
		if (!meta.flight_order) {
			source.left.push({ what, why: "It has no order." });
			continue;
		}
		const lost: string[] = [];
		const pages = (from: string[], name: string) =>
			from.flatMap((key) => {
				const made = page(key);
				if (!made) lost.push(`${name} ${key}`);
				return made ? [made] : [];
			});
		const on = pages(list(meta.flight_on), "a page:");
		const except = pages(list(meta.flight_except), "a page left out:");
		if (/^\d+$/.test(meta.flight_target ?? "")) {
			const target = pages([`term:${meta.flight_target}`], "its category:");
			// Here a flight is for any of its pages, not for those that are two things at once.
			if (on.length > 0) lost.push("one category and some pages at once");
			else on.push(...target);
		}
		const devices = list(meta.flight_devices);
		if (devices.some((each) => !Object.hasOwn(DEVICES, each))) lost.push("its devices");
		const time = (value: string | undefined) => /^([01]\d|2[0-3]):00$/.exec(value ?? "")?.[1];
		const [from, to] = [meta.flight_opens ?? "", meta.flight_closes ?? ""];
		if ([from, to].some((each) => each !== "" && !time(each))) lost.push("hours that don’t start or stop on the hour");
		const hours = from === "" && to === "" ? "" : `${Number(time(from) ?? 0)}-${Number(time(to) ?? 0) || 24}`;
		if (Number(meta.flight_cap) > 0) lost.push(`at most ${meta.flight_cap} a day`);
		source.flights.push({
			...{ ref: one.id, order: meta.flight_order, placement: meta.flight_zone, ads: [{ creative: one.parent, turns: 1 }] },
			...{ tier: meta.flight_tier || "house", share: Number(meta.flight_weight) || 1, goal: Number(meta.flight_goal) || 0 },
			...{ starts: meta.flight_starts ?? "", ends: meta.flight_ends ?? "", enabled: one.status === "publish" },
			...{ pages: on, except, devices, weekdays: list(meta.flight_days).map((day) => Object.keys(WEEKDAYS)[Number(day) - 1] ?? "?"), hours, lost },
		});
	}
	return source.sponsors.length + source.creatives.length + source.orders.length + source.flights.length > 0 ? source : null;
}
