/** What a text ad holds, and what keeps a booking from running. Pure. */

/** The plugin's limits, so a message works in both (inc/creative/namespace.php). */
export const LIMITS = { sponsored: 25, desc: 140, ctatext: 25 };

const NAMES = { sponsored: "sponsor name", desc: "message", ctatext: "link text" };

export interface TextAd {
	sponsored: string;
	desc: string;
	ctatext: string;
	url: string;
}

export function isWebAddress(value: string): boolean {
	if (!/^https?:\/\/[^\s"'<>\\`]+$/i.test(value)) return false;
	try {
		const url = new URL(value);
		return url.hostname.includes(".") && url.username === "" && url.password === "";
	} catch {
		return false;
	}
}

/** What is wrong with a message, in plain words. */
export function creativeProblems(ad: TextAd): string[] {
	const problems: string[] = [];
	for (const field of ["sponsored", "desc", "ctatext"] as const) {
		if (ad[field] === "") problems.push(`It has no ${NAMES[field]}.`);
		else if ([...ad[field]].length > LIMITS[field]) problems.push(`Its ${NAMES[field]} is over ${LIMITS[field]} characters.`);
	}
	if (!isWebAddress(ad.url)) problems.push("Its link isn’t a full web address, such as https://example.com/.");
	return problems;
}
