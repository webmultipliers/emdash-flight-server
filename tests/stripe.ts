/** A stand-in for Stripe that answers as its API reference says, for the tests. */

import { NOW } from "./helpers.ts";

/** A key it takes. */
export const KEY = `rk_live_${"a".repeat(24)}`;
type Row = Record<string, unknown>;

/** Stripe, as far as this server sees it. */
export function stripe() {
	const sessions = new Map<string, Row>();
	const events: Row[] = [];
	const calls: { method: string; path: string; body: Record<string, string>; headers: Record<string, string> }[] = [];
	const it = {
		sessions,
		events,
		calls,
		/** The permissions the key lacks, by the start of a path. */
		denied: [] as string[],
		down: false,
		unknown: false,
		/** The fault it answers with, or 0. */
		busy: 0,
		small: false,
		/** What happens here while it answers, by the path that was asked. */
		meanwhile: null as ((path: string) => Promise<unknown> | undefined) | null,
		happened: (type: string, object: Row, created = NOW) => void events.unshift({ id: `evt_${events.length}`, type, created, data: { object: { ...object } } }),
		/** The sponsor pays on the page that was opened last. */
		pays: (more: Row = {}, type = "checkout.session.completed", created = NOW) => {
			const session = [...sessions.values()].at(-1) as Row;
			Object.assign(session, { status: "complete", payment_status: "paid", payment_intent: `pi_${sessions.size}`, url: null, ...more });
			it.happened(type, session, created);
			return session;
		},
		send: async (url: string, init: RequestInit): Promise<Response> => {
			const { pathname, searchParams } = new URL(url);
			const path = pathname.slice("/v1/".length);
			const body = Object.fromEntries(new URLSearchParams(String(init.body ?? "")));
			calls.push({ method: String(init.method), path, body, headers: init.headers as Record<string, string> });
			const wrong = (status: number, code = "") => Response.json({ error: { code, message: "No." } }, { status });
			await it.meanwhile?.(path);
			if (it.down) throw new TypeError("fetch failed");
			if (it.unknown) return wrong(401);
			if (it.busy) return wrong(it.busy);
			if (it.denied.some((one) => path.startsWith(one))) return wrong(403);
			if (path === "checkout/sessions") {
				if (it.small) return wrong(400, "amount_too_small");
				const id = `cs_live_${sessions.size + 1}`;
				const session = {
					...{ id, status: "open", payment_status: "unpaid", payment_intent: null, url: `https://checkout.stripe.com/c/pay/${id}` },
					...{ client_reference_id: body.client_reference_id, amount_total: Number(body["line_items[0][price_data][unit_amount]"]) },
					currency: body["line_items[0][price_data][currency]"],
				};
				sessions.set(id, session);
				return Response.json(session);
			}
			const [, , id, verb] = path.split("/");
			if (path.startsWith("checkout/sessions/")) {
				const session = sessions.get(id);
				if (!session) return wrong(404, "resource_missing");
				if (verb === "expire") {
					if (session.status !== "open") return wrong(400);
					Object.assign(session, { status: "expired", url: null });
				}
				return Response.json(session);
			}
			if (path === "events") {
				const [first, last] = ["gte", "lte"].map((one) => searchParams.get(`created[${one}]`));
				const list = events.filter((one) => Number(one.created) >= Number(first ?? 0) && Number(one.created) <= Number(last ?? Infinity));
				const from = searchParams.get("starting_after") ? list.findIndex((one) => one.id === searchParams.get("starting_after")) + 1 : 0;
				const size = Math.min(2, Number(searchParams.get("limit")));
				return Response.json({ data: list.slice(from, from + size), has_more: list.length > from + size });
			}
			return Response.json({ data: [], has_more: false });
		},
	};
	return it;
}
