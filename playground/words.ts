/**
 * What the two pages say to whoever runs no script or would rather read: the kinds of ad and the places, and
 * what comes of the made-up week and of the harder days. It is written into the pages as they are built, from
 * the same records and rules that the scripts play with. It names no date, so it reads the same all year. Pure.
 */

import { sayGot, saySold, tellReasons, VERDICTS } from "../src/flight/audit.ts";
import { percent } from "../src/flight/report.ts";
import { priceIn } from "../src/flight/orders.ts";
import { auditsOf, daysOf, HARD, type Hard, SPOTS, toldOf, verdictOf } from "./hard.ts";
import { EMAIL, kindsOn, NEEDS, PLACES } from "./kinds.ts";
import { auditOf, countDay, FIRST, PACKAGES, PLACEMENT, priceOf, READERS, SITE, storyOf, TODAY } from "./story.ts";

const safe = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const p = (text: string): string => `<p>${safe(text)}</p>`;
const many = (count: number): string => count.toLocaleString("en-US");
const table = (name: string, head: string[], rows: string[][]): string => {
	const cells = (tag: string, all: string[]) => `<tr>${all.map((one) => `<${tag}>${safe(one)}</${tag}>`).join("")}</tr>`;
	return `<div class="wide" tabindex="0" role="region" aria-label="${name}"><table><thead>${cells("th scope=col", head).replaceAll("</th scope=col>", "</th>")}</thead><tbody>${rows.map((row) => cells("td", row)).join("")}</tbody></table></div>`;
};

/** The kinds of ad. The gallery's script puts live ones in their place. */
export const kindsInWords = (): string =>
	kindsOn(TODAY)
		.map(({ key, name, what, good }) => {
			const { needs, goes } = NEEDS[key];
			return `<article aria-labelledby="${key}"><h3 id="${key}">${safe(name)}</h3>${p(`${what[0].toUpperCase()}${what.slice(1)}. ${good}`)}<p><b>It needs:</b> ${safe(needs)} <b>Where it can go:</b> ${safe(goes)}</p></article>`;
		})
		.join("");

export const placesInWords = (): string => [...PLACES, EMAIL].map(({ name, says }) => `<article><h3>${safe(name)}</h3>${p(says)}</article>`).join("");

/** The simple week: what was booked, what the days produced, and what the check said. */
function weekInWords(): string {
	const story = storyOf(FIRST);
	const week = story.days.map((day) => countDay(story, day));
	const audit = auditOf(story, week);
	const { total, currency } = priceOf(FIRST);
	const views = READERS * week.length;
	const got = (id: number) => week.reduce((sum, { served }) => sum + (served.get(id) ?? 0), 0);
	const seen = week.reduce((sum, one) => sum + one.seen, 0);
	const clicks = week.reduce((sum, one) => sum + one.clicks, 0);
	const { name, voice } = PACKAGES[FIRST.pack];
	return [
		"<h3>The simple week</h3>",
		p(
			`${FIRST.words.sponsored} buys “${name}” for ${priceIn(total, currency)}: ${voice}% of the views in one place on ${SITE}, “${PLACEMENT}”, for a week. Four others want the same place, the website’s own ad among them.`,
		),
		p(
			`${many(READERS)} readers come each day. For each one the server looks at who bought what for this page and this hour, and draws. After ${many(views)} views, this is what each had:`,
		),
		table(
			"Who got what in the simple week",
			["Sponsor", "Sold", "Served", "Share"],
			story.sponsors.map(({ id, name, sold }) => [name, sold, many(got(id)), percent(got(id), views) || "0%"]),
		),
		p(
			`The check afterwards says “${VERDICTS[audit.verdict]}”. ${FIRST.words.sponsored} bought ${saySold(audit)} and got ${sayGot(audit)}.${audit.reasons.length > 0 ? ` ${tellReasons(audit)}.` : ""} The ad was seen ${many(seen)} times, which means that half of it was in view for a second, and clicked ${many(clicks)} times.`,
		),
		p("A small difference is chance, because every view is drawn."),
	].join("");
}

/** One of the harder days, with what each was sold and got on all of its days. */
function hardInWords(hard: Hard): string {
	const days = daysOf(hard);
	const views = READERS * days.length;
	const got = (id: number) => days.reduce((sum, { served }) => sum + (served.get(id) ?? 0), 0);
	const said = auditsOf(hard, days).map((one) => {
		const { website, sponsor } = verdictOf(one);
		return website === sponsor
			? `The check afterwards says: “${website}”`
			: `The check afterwards tells the website: “${website}” The sponsor reads: “${sponsor}”`;
	});
	return [
		`<h3>${safe(hard.name)}</h3>`,
		p(`${hard.note}.`),
		table(
			`Who got what: ${hard.name}`,
			["Sponsor", "Place", "Sold", "Served", "Share"],
			hard.booked.map(({ id, name, spot, sold }) => [name, SPOTS[spot].name, sold, many(got(id)), percent(got(id), views) || "0%"]),
		),
		...toldOf(hard, days).map(p),
		...[...new Set(said)].map(p),
	].join("");
}

export const storyInWords = (): string => [weekInWords(), ...HARD.map(hardInWords)].join("");
