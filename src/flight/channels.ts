/**
 * The channels ads go out on. A page and an email count different things: a page says that an ad was served
 * and seen, and an email only that its picture was loaded. So nothing here is ever one sum of two channels but clicks,
 * which are the same thing in both. What differs between channels is asked of its entry, never by its name. Pure.
 */

import { isEmail } from "./positions.ts";

export type ChannelKey = "web" | "email";

export interface Channel {
	/** Its name, as a tab or a heading says it. */
	name: string;
	/** What it is called when an ad got there. */
	delivered: string;
	/** Whether something there can say that an ad was seen. */
	sees: boolean;
	/** What a thousand of those cost is called. */
	thousand: string;
}

export const CHANNELS: Record<ChannelKey, Channel> = {
	web: { name: "Web", delivered: "Served", sees: true, thousand: "Per 1,000 served" },
	email: { name: "Email", delivered: "Loads", sees: false, thousand: "Per 1,000 loads" },
};
export const CHANNEL_KEYS = Object.keys(CHANNELS) as ChannelKey[];

/** The channel a placement is on. */
export const channelOf = ({ position }: { position: string }): ChannelKey => (isEmail(position) ? "email" : "web");
/** The same in SQL, from the name a statement gives its placements. */
export const ON_EMAIL = (placements: string): string => `${placements}.position = 'email'`;

export interface Counts {
	served: number;
	seen: number;
	clicks: number;
}

/** What ads did on each channel. In an email, served is how often the picture was loaded. */
export type ByChannel = Record<ChannelKey, Counts>;

const none = (): Counts => ({ served: 0, seen: 0, clicks: 0 });

/** Some counts added up, each on its own channel. */
export function byChannel<T extends Counts>(rows: T[], on: (row: T) => ChannelKey): ByChannel {
	const sums: ByChannel = { web: none(), email: none() };
	for (const row of rows) {
		const its = sums[on(row)];
		its.served += row.served;
		its.seen += row.seen;
		its.clicks += row.clicks;
	}
	return sums;
}

/** The channels something was counted on, or the web when nothing was yet. */
export function usedOf(sums: ByChannel): ChannelKey[] {
	const used = CHANNEL_KEYS.filter((key) => sums[key].served + sums[key].clicks > 0);
	return used.length > 0 ? used : ["web"];
}

/** Which channel each placement is on, for counts that name one. One that isn't known is a page's. */
export function channels(placements: { id: number; position: string }[]): (row: { placement_id: number }) => ChannelKey {
	const emails = new Set(placements.filter((one) => isEmail(one.position)).map((one) => one.id));
	return (row) => (emails.has(row.placement_id) ? "email" : "web");
}
