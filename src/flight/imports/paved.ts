/**
 * Paved, from what it shows a publisher. It documents one file, with what its Ad
 * Network earned a newsletter, and that names no sponsor. Its list of
 * sponsorships has no file, so this reads that table where someone copied it
 * into a spreadsheet. What it sells are places in newsletters, which have no
 * home here: the sponsors come, and each booking is said. Pure.
 */

import { Problem } from "../store.ts";
import { plain, type Sheet } from "./sheet.ts";
import { emptySource, type Source } from "./source.ts";

/** The columns of its list of sponsorships, as its help names them. */
const LIST = ["advertiser", "format", "status", "due by", "run date"];

/** Read that list, or null when a spreadsheet is something else. */
export function readPaved({ names, rows }: Sheet): Source | null {
	const its = names.map(plain);
	if (its.includes("send date") && its.includes("earnings") && its.includes("ecpm"))
		throw new Problem(
			"That is Paved’s report of what its Ad Network earned. It names no sponsor and no booking, so there is nothing in it to bring. Keep it with your bookkeeping.",
		);
	if (!LIST.every((name) => its.includes(name))) return null;
	const source = emptySource("paved");
	for (const { row, cells } of rows) {
		const [advertiser, format, , , day] = LIST.map((name) => (cells[its.indexOf(name)] ?? "").trim());
		if (advertiser === "") {
			source.left.push({ what: `Row ${row}`, why: "It names no advertiser." });
			continue;
		}
		if (!source.sponsors.some((one) => one.ref === plain(advertiser)))
			source.sponsors.push({ ref: plain(advertiser), name: advertiser, website: "", contact: "", notes: "", at: `Row ${row}` });
		source.left.push({
			what: [`Row ${row}, ${advertiser}`, format, day].filter(Boolean).join(", "),
			why: /post/i.test(format)
				? "Paved doesn’t show its price or its address. Add the post to an order of this sponsor yourself."
				: "It is written into a newsletter, which this server doesn’t do. Only its sponsor comes.",
		});
	}
	return source;
}
