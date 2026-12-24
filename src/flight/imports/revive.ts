/**
 * Revive Adserver, from a copy of its database as SQL, such as phpMyAdmin or
 * mysqldump makes. Only the seven tables below are read, and nothing of the
 * rest is kept. A campaign becomes an order, and the banners of a campaign that
 * are linked to one zone become a flight whose ads take turns. Pure.
 */

import { MOST_ADS, MOST_TURNS } from "../ads.ts";
import { LIMITS, SIZE } from "../creative.ts";
import { asKey, domainOf, emptySource, type Source } from "./source.ts";

export type SqlRow = Record<string, string | null>;

const TABLES = ["clients", "campaigns", "banners", "zones", "affiliates", "ad_zone_assoc", "acls"];
const ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t", "0": "\0", Z: "\x1a", b: "\b" };

/** Read the rows of one INSERT from where its values start. Stops at whatever isn't one. */
function readRows(file: string, start: number): (string | null)[][] {
	const rows: (string | null)[][] = [];
	let at = start;
	const space = () => {
		while (/\s/.test(file[at] ?? "")) at++;
	};
	const value = (): string | null | undefined => {
		const plain = /^(?:_\w+\s*)?(NULL|-?[\d.]+(?:e[+-]?\d+)?|0x[\da-f]*)(?=\s*[,)])/i.exec(file.slice(at, at + 80));
		if (plain) {
			at += plain[0].length;
			return plain[1].toUpperCase() === "NULL" ? null : plain[1];
		}
		const quote = /^(?:_\w+\s*)?'/.exec(file.slice(at, at + 20));
		if (!quote) {
			// A picture kept in the database, as one long number.
			const long = file.slice(at, at + 2).toLowerCase() === "0x" ? file.slice(at).search(/[,)]/) : -1;
			if (long < 0) return undefined;
			at += long;
			return "";
		}
		at += quote[0].length;
		let text = "";
		for (;;) {
			const from = at;
			while (at < file.length && file[at] !== "'" && file[at] !== "\\") at++;
			text += file.slice(from, at);
			if (at >= file.length) return undefined;
			if (file[at] === "\\") {
				text += ESCAPES[file[at + 1]] ?? file[at + 1] ?? "";
				at += 2;
			} else if (file[at + 1] === "'") {
				text += "'";
				at += 2;
			} else {
				at++;
				return text;
			}
		}
	};
	for (;;) {
		space();
		if (file[at] !== "(") return rows;
		at++;
		const row: (string | null)[] = [];
		for (;;) {
			space();
			const one = value();
			if (one === undefined) return rows;
			row.push(one);
			space();
			if (file[at++] !== ",") break;
		}
		if (file[at - 1] !== ")") return rows;
		rows.push(row);
		space();
		if (file[at] !== ",") return rows;
		at++;
	}
}

const names = (list: string): string[] => [...list.matchAll(/[`"]?(\w+)[`"]?/g)].map((one) => one[1]);

/** The rows of Revive's tables in a file, by the table's own name. Null when it has no clients and campaigns. */
export function readSql(file: string): Record<string, SqlRow[]> | null {
	const columns = new Map<string, string[]>();
	const rows = new Map<string, SqlRow[]>();
	const wanted = (name: string) => TABLES.some((one) => name.toLowerCase().endsWith(one));
	for (const found of file.matchAll(/^\s*(CREATE TABLE(?: IF NOT EXISTS)?|(?:INSERT|REPLACE)(?: IGNORE)? INTO)\s+(?:[`"]?\w+[`"]?\.)?[`"]?(\w+)[`"]?\s*/gim)) {
		const [start, , name] = found;
		if (!wanted(name)) continue;
		const at = found.index + start.length;
		if (/CREATE/i.test(found[1])) {
			const body = file.slice(at, file.indexOf(";", at));
			columns.set(
				name,
				[...body.matchAll(/^\s*\(?\s*[`"](\w+)[`"]\s+\w/gm)].map((one) => one[1]),
			);
			continue;
		}
		const head = /^(\([^()]*\)\s*)?VALUES?\s*/i.exec(file.slice(at, at + 5000));
		if (!head) continue;
		const its = head[1] ? names(head[1]) : columns.get(name);
		if (!its) continue;
		const made = readRows(file, at + head[0].length).map((row) => Object.fromEntries(its.map((column, place) => [column, row[place] ?? null])));
		rows.set(name, [...(rows.get(name) ?? []), ...made]);
	}
	// Another program's tables can end the same way, so all are taken from one set.
	const prefix = [...rows.keys()]
		.find((name) => name.endsWith("campaigns") && rows.has(`${name.slice(0, -"campaigns".length)}clients`))
		?.slice(0, -"campaigns".length);
	if (prefix === undefined) return null;
	return Object.fromEntries(TABLES.map((name) => [name, rows.get(prefix + name) ?? []]));
}

/** The first characters of a name that fit, without half a word where that can be helped. */
function short(name: string, most: number): string {
	const letters = [...name.trim()];
	if (letters.length <= most) return letters.join("");
	const cut = letters.slice(0, most + 1).join("");
	return (cut.includes(" ") ? cut.slice(0, cut.lastIndexOf(" ")) : letters.slice(0, most).join("")).trim();
}

/** Read a copy of Revive's database, or null when it isn't one. */
export function readRevive(file: string): Source | null {
	const tables = readSql(file);
	if (!tables) return null;
	const { clients, campaigns, banners, zones, affiliates, ad_zone_assoc: joined, acls } = tables;
	const text = (row: SqlRow, name: string): string => (row[name] ?? "").trim();
	const number = (row: SqlRow, name: string): number => Number(row[name] ?? 0) || 0;
	const source = emptySource("revive");

	for (const one of affiliates) {
		const domain = domainOf(text(one, "website"));
		const what = `Website “${text(one, "name") || text(one, "affiliateid")}”`;
		if (!domain.includes(".")) source.left.push({ what, why: "It has no web address." });
		else source.sites.push({ ref: text(one, "affiliateid"), name: text(one, "name") || domain, domains: [domain] });
	}
	for (const one of clients)
		source.sponsors.push({
			...{ ref: text(one, "clientid"), name: text(one, "clientname") || `Advertiser ${text(one, "clientid")}`, website: "" },
			contact: [text(one, "contact"), text(one, "email")].filter(Boolean).join(", "),
			notes: text(one, "comments"),
		});

	const size = (row: SqlRow) => `${number(row, "width")}x${number(row, "height")}`;
	/** Banners by their number, and what each is here. */
	const kept = new Map<string, { row: SqlRow; format: "text" | "banner" }>();
	for (const one of banners) {
		const what = `Banner “${text(one, "description") || text(one, "bannerid")}”`;
		const [kind, id] = [text(one, "storagetype"), text(one, "bannerid")];
		const campaign = campaigns.find((each) => each.campaignid === one.campaignid);
		const sponsor = clients.find((each) => each.clientid === campaign?.clientid);
		if (!sponsor) source.left.push({ what, why: "Its campaign or advertiser isn’t in the file." });
		else if (kind === "html")
			source.left.push({ what, why: "It is made of HTML or a script. An import brings only pictures and text, so add it yourself as an HTML ad." });
		else if (kind !== "txt" && !SIZE.test(size(one))) source.left.push({ what, why: "It has no fixed size." });
		else if (kind !== "txt" && !/\.(png|jpe?g|gif|webp|avif)(\?|$)/i.test(text(one, kind === "url" ? "imageurl" : "filename")))
			source.left.push({ what, why: "It isn’t a picture that can be shown here." });
		else {
			kept.set(id, { row: one, format: kind === "txt" ? "text" : "banner" });
			if (kind === "sql") source.left.push({ what: `The picture of ${what}`, why: "It is inside Revive’s database. Choose it here afterwards." });
			source.creatives.push({
				...{ ref: id, sponsor: text(sponsor, "clientid"), name: text(one, "description"), format: kind === "txt" ? "text" : "banner" },
				...{ sponsored: short(text(sponsor, "clientname"), LIMITS.sponsored), title: "", desc: kind === "txt" ? text(one, "bannertext") : "", ctatext: "" },
				...{ url: text(one, "url"), alt: text(one, "alt") || text(one, "statustext"), icon: "" },
				img: kind === "url" ? text(one, "imageurl") : kind === "web" ? text(one, "filename") : "",
			});
		}
	}

	const links = joined.filter((one) => text(one, "zone_id") !== "0" && kept.has(text(one, "ad_id")));
	for (const one of zones) {
		const id = text(one, "zoneid");
		const what = `Zone “${text(one, "zonename") || id}”`;
		const its = links.filter((each) => each.zone_id === one.zoneid).flatMap((each) => kept.get(text(each, "ad_id")) ?? []);
		const type = text(one, "delivery");
		if (!source.sites.some((site) => site.ref === text(one, "affiliateid"))) source.left.push({ what, why: "Its website isn’t imported." });
		else if (type !== "0" && type !== "3")
			source.left.push({ what, why: "It is for a pop-up, an email, a video or something else that isn’t a place on a page." });
		else {
			// A zone of any size takes what is linked to it.
			const fixed = SIZE.test(size(one));
			const sizes = type === "3" ? [] : [...new Set(fixed ? [size(one)] : its.filter((each) => each.format === "banner").map((each) => size(each.row)))];
			const formats = [...new Set([...(sizes.length > 0 ? ["banner"] : []), ...its.map((each) => each.format), ...(type === "3" ? ["text"] : [])])].filter(
				(each) => each !== "banner" || sizes.length > 0,
			);
			source.placements.push({
				...{ ref: id, site: text(one, "affiliateid"), key: asKey(text(one, "zonename"), `zone-${id}`), name: text(one, "zonename") || `Zone ${id}` },
				...{ formats: formats.length > 0 ? formats : ["text"], sizes },
			});
		}
	}

	for (const one of campaigns) {
		const id = text(one, "campaignid");
		const what = `Campaign “${text(one, "campaignname") || id}”`;
		if (!clients.some((each) => each.clientid === one.clientid)) {
			source.left.push({ what, why: "Its advertiser isn’t in the file." });
			continue;
		}
		const [priority, views, revenue, model] = [number(one, "priority"), number(one, "views"), number(one, "revenue"), number(one, "revenue_type")];
		const moment = (name: string) => (/^[1-9]\d{3}-/.test(text(one, name)) ? text(one, name) : "");
		// A fixed price, or a price for a thousand of a known number.
		const amount = revenue <= 0 ? null : model === 4 ? revenue : model === 1 && views > 0 ? (revenue * views) / 1000 : null;
		if (revenue > 0 && amount === null)
			source.left.push({ what: `The price of ${what}`, why: "It is for each click, sale or view, with no total. Add what was agreed to its order." });
		// Remnant campaigns without a price fill what is left, as house ads do.
		const house = revenue <= 0 && (priority === 0 || priority === -2);
		source.orders.push({
			...{ ref: id, sponsor: text(one, "clientid"), name: text(one, "campaignname"), kind: house ? "house" : revenue > 0 ? "paid" : "comp" },
			...{ status: text(one, "status") === "3" ? "completed" : "draft", starts: moment("activate_time"), ends: moment("expire_time") },
			...{ amount: amount === null ? "" : amount.toFixed(2), currency: "", payment: "", due: "", reference: "" },
		});

		const capped = (row: SqlRow) => ["block", "capping", "session_capping"].some((name) => number(row, name) > 0);
		for (const zone of source.placements) {
			const ads = links
				.filter((each) => each.zone_id === zone.ref && kept.get(text(each, "ad_id"))?.row.campaignid === id)
				.map((each) => (kept.get(text(each, "ad_id")) as { row: SqlRow }).row);
			if (ads.length === 0) continue;
			const active = ads.filter((each) => text(each, "status") === "0" || text(each, "status") === "");
			const its = active.length > 0 ? active : ads;
			for (const each of ads.filter((other) => !its.includes(other)))
				source.left.push({
					what: `Banner “${text(each, "description") || text(each, "bannerid")}” in ${zone.name}`,
					why: "It was off there. Its ad is imported, and isn’t in the flight.",
				});
			for (const each of its.slice(MOST_ADS))
				source.left.push({
					what: `Banner “${text(each, "description") || text(each, "bannerid")}” in ${zone.name}`,
					why: `A flight has up to ${MOST_ADS} ads. Its ad is imported, and isn’t in the flight.`,
				});
			const used = its.slice(0, MOST_ADS);
			const lost = [
				...(used.some((each) => acls.some((rule) => rule.bannerid === each.bannerid)) ? ["delivery rules, such as pages, countries or hours"] : []),
				...([one, ...used].some(capped) ? ["how often one reader sees it, which needs a cookie"] : []),
				...(number(one, "target_impression") > 0 ? [`at most ${number(one, "target_impression")} a day`] : []),
				...(number(one, "clicks") > 0 ? [`it stops after ${number(one, "clicks")} clicks`] : []),
				...(number(one, "companion") > 0 ? ["its banners show together"] : []),
			];
			source.flights.push({
				...{ ref: `${id}-${zone.ref}`, order: id, placement: zone.ref, tier: house ? "house" : priority === -1 ? "exclusive" : "paid" },
				ads: used.map((each) => ({ creative: text(each, "bannerid"), turns: Math.min(MOST_TURNS, Math.max(1, number(each, "weight"))) })),
				...{ share: Math.min(100, Math.max(1, number(one, "weight"))), goal: Math.max(0, views), starts: moment("activate_time"), ends: moment("expire_time") },
				...{ enabled: active.length > 0, pages: [], except: [], devices: [], weekdays: [], hours: "", lost },
			});
		}
	}
	return source;
}
