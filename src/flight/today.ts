/**
 * What day it is. A site has its own, in its time zone, so what is asked about
 * a record is asked for the site it is for: near midnight, a booking on one
 * website is late or over while the same day still runs on another. Pure.
 */

import type { Site } from "./sites.ts";
import type { Flight, Mention, Placement } from "./store.ts";
import { dayIn } from "./time.ts";

export interface Today {
	/** The day for what is for no site, such as the whole Overview: the one of the first site by name. */
	any: string;
	site(id: number): string;
	placement(id: number): string;
	/** An order's is that of the site of its first flight, or else its first post, as siteOf() says. */
	order(id: number): string;
}

interface Placed {
	sites: Pick<Site, "id" | "time_zone">[];
	placements?: Pick<Placement, "id" | "site_id">[];
	flights?: Pick<Flight, "id" | "order_id" | "placement_id">[];
	mentions?: Pick<Mention, "id" | "order_id" | "site_id">[];
}

export function todayIn({ sites, placements = [], flights = [], mentions = [] }: Placed, now: number): Today {
	const days = new Map(sites.map((one) => [one.id, dayIn(now, one.time_zone)]));
	const any = days.get(sites[0]?.id) ?? dayIn(now, "UTC");
	const site = (id: number) => days.get(id) ?? any;
	const where = new Map(placements.map((one) => [one.id, one.site_id]));
	const placement = (id: number) => site(where.get(id) ?? 0);
	let first: Map<number, { id: number; day: string }> | undefined;
	const order = (id: number) => {
		if (!first) {
			first = new Map();
			const note = (one: { id: number; order_id: number }, day: string) => {
				const so = first?.get(one.order_id);
				if (!so || one.id < so.id) first?.set(one.order_id, { id: one.id, day });
			};
			for (const one of flights) note(one, placement(one.placement_id));
			const flown = new Set(first.keys());
			for (const one of mentions) if (!flown.has(one.order_id)) note(one, site(one.site_id));
		}
		return first.get(id)?.day ?? any;
	};
	return { any, site, placement, order };
}
