/** What an order allows, and how its money is written. Pure. */

export const KINDS: Record<string, string> = { paid: "Paid", house: "House", comp: "Comp or barter" };
export const STATUSES: Record<string, string> = { draft: "Draft", authorized: "Authorized", paused: "Paused", completed: "Completed", cancelled: "Cancelled" };
export const PAYMENTS: Record<string, string> = { "": "Not set", unpaid: "Unpaid", paid: "Paid", overdue: "Overdue" };
export const TIER_NAMES: Record<string, string> = { exclusive: "Exclusive", paid: "Paid", house: "House" };

/** Whether a flight of this tier may run under an order of this kind. */
export function kindFits(tier: string, kind: string): boolean {
	return tier === "house" ? kind === "house" : kind === "paid" || kind === "comp";
}

/** The days a flight can run: those inside both its own dates and its order's. An empty end never ends. */
export function shared(flight: { starts: string; ends: string }, order: { starts: string; ends: string }): { starts: string; ends: string } {
	return {
		starts: flight.starts > order.starts ? flight.starts : order.starts,
		ends: [flight.ends, order.ends].filter(Boolean).sort()[0] ?? "",
	};
}

/** Whether an order is a draft whose hold is over, so others can have its days. */
export function lapsed(order: { status: string; held_until: string }, today: string): boolean {
	return order.status === "draft" && order.held_until !== "" && order.held_until < today;
}

/** How many decimals a currency has, or null when it isn't one. */
function decimals(currency: string): number | null {
	if (!/^[A-Z]{3}$/.test(currency)) return null;
	try {
		return new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
	} catch {
		return null;
	}
}

/** An amount as typed, such as "1,250.50", in the currency's smallest unit. Null when it can't be read. */
export function toUnits(typed: string, currency: string): number | null {
	const places = decimals(currency);
	const amount = typed.replaceAll(",", "");
	if (places === null || !/^\d{1,10}(\.\d+)?$/.test(amount)) return null;
	const [whole, part = ""] = amount.split(".");
	return part.length > places ? null : Number(whole + part.padEnd(places, "0"));
}

/** The amount again as it is typed: 125050 in USD is "1250.50". */
export function fromUnits(units: number, currency: string): string {
	const places = decimals(currency) ?? 2;
	return (units / 10 ** places).toFixed(places);
}

/** An amount as people read it, such as $750.00. */
export function priceIn(units: number, currency: string): string {
	return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(units / 10 ** (decimals(currency) ?? 2));
}
