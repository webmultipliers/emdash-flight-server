/** What running a server costs a month, for the calculator on the page about pricing. Pure: the page is built with it, and its script runs it again. */

/** Cloudflare's steps, as docs/costs.md has them (tiers() in site.ts). Ads are by month, prices in dollars. */
export interface Tiers {
	/** The ads the free plan holds, a day and in 30 of them. */
	day: number;
	free: number;
	/** The paid plan, and the ads that come with it. */
	fee: number;
	paid: number;
	/** What another million costs after that, up to how many ads, and what it costs from there on. */
	more: number;
	until: number;
	beyond: number;
}
/** What the page begins with. */
export const FIRST = { density: 1, views: 100_000 };
export const MOST_ADS = 10;
export const MOST_VIEWS = 100_000_000_000;

const MILLION = 1_000_000;
const count = (number: number): string => number.toLocaleString("en-US");
/** A price as it is said: without cents where there are none, or where they no longer matter. */
export const dollars = (price: number): string => {
	const whole = price >= 100 || Number.isInteger(price);
	return price.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
};

/** A number as people type one: 1,200,000 or 1.200.000 or 1 200 000, 1.2m or 500k. Nothing when it is none. */
export function numberIn(typed: string): number | undefined {
	const text = typed
		.trim()
		.toLowerCase()
		.replace(/[\s,'’_]/g, "");
	const [, digits, unit] = /^(\d{1,3}(?:\.\d{3})+|\d+(?:\.\d*)?|\.\d+)(k|m|million|b|billion)?$/.exec(text) ?? [];
	if (!digits) return undefined;
	const plain = !unit && /^\d{1,3}(?:\.\d{3})+$/.test(digits) ? digits.replaceAll(".", "") : digits;
	return Math.round(Number(plain) * (unit ? { k: 1000, m: MILLION, b: 1000 * MILLION }[unit[0] as "k" | "m" | "b"] : 1));
}

/** The steps by name, in order. The first is 0. */
export const plans = (tiers: Tiers): { name: string; holds: string; price: string }[] => [
	{ name: "Free plan", holds: `Up to ${count(tiers.free)}`, price: "$0" },
	{ name: `${dollars(tiers.fee)} plan`, holds: `Up to ${count(tiers.paid)}`, price: `${dollars(tiers.fee)}` },
	{
		name: `${dollars(tiers.fee)} plan and more ads`,
		holds: `Up to ${count(tiers.until)}`,
		price: `${dollars(tiers.fee)}, and ${dollars(tiers.more)} for each extra million`,
	},
	{
		name: `${dollars(tiers.fee)} plan and many more ads`,
		holds: `Past ${count(tiers.until)}`,
		price: `The same, and ${dollars(tiers.beyond)} for each million past that`,
	},
];

/** What so many pageviews cost, each with so many ads. A further rate is only for the ads past its step. */
export function estimate(tiers: Tiers, views: number, density: number) {
	const ads = Math.round(views * density);
	const limits = [tiers.free, tiers.paid, tiers.until];
	const found = limits.findIndex((limit) => ads <= limit);
	const plan = found < 0 ? limits.length : found;
	const extra = Math.max(0, Math.min(ads, tiers.until) - tiers.paid);
	const further = Math.max(0, ads - tiers.until);
	const price = plan === 0 ? 0 : tiers.fee + (extra * tiers.more + further * tiers.beyond) / MILLION;
	/** How many more pageviews fit before the next step. */
	const room = plan < limits.length ? Math.floor((limits[plan] - ads) / density) : undefined;
	return { ads, plan, price, room };
}

/** An estimate in the words the page shows. */
export function told(tiers: Tiers, views: number, density: number) {
	const { ads, plan, price, room } = estimate(tiers, views, density);
	const [low, high] = [Math.floor(price), Math.ceil(price)];
	const summary = [
		ads <= tiers.free * 0.8 ? "You’re well within the free plan." : "You fit in the free plan, but a busy day could go past it.",
		`You’ll pay ${dollars(tiers.fee)} a month.`,
	];
	const next = [`before you need the ${dollars(tiers.fee)} plan`, "before you pay for extra ads", `before an extra million ads costs ${dollars(tiers.beyond)}`];
	return {
		plan,
		price: dollars(price),
		ads: count(ads),
		name: plans(tiers)[plan].name,
		summary:
			summary[plan] ?? `You’ll pay roughly ${low === high || price >= 100 ? dollars(Math.round(price)) : `${dollars(low)} to ${dollars(high)}`} a month.`,
		room:
			room === undefined
				? `You’re past the last step. Another million ads adds ${dollars(tiers.beyond)}.`
				: `${count(room)} more pageviews a month ${next[plan]}`,
	};
}
