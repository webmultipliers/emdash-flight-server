import { EmDashWorker } from "@emdash-cms/cloudflare/worker";

import { lookAtTools, toolsDue } from "./flight/agent.ts";
import { due, sendAlerts } from "./flight/alerts.ts";
import { watched, writeFailed } from "./flight/failed.ts";
import { letterDue, sendLetters } from "./flight/letters.ts";
import { atOwn, isPlaced } from "./flight/own.ts";
import { handleFlight, type FlightEnv, isAd, kitOpened, tooMany } from "./flight/router.ts";
import { takeReturned } from "./flight/returned.ts";
import { trigger } from "./flight/trigger.ts";
import { metered, noteRequest, writeUsed } from "./flight/usage.ts";
import { guardSetup, type SetupEnv } from "./setup.ts";

export { EmDashRoom, EmDashRoomSite, PluginBridge } from "@emdash-cms/cloudflare/worker";

/**
 * EmDash, with Flight's ad endpoints answered before it, and closed to
 * strangers until it has an administrator (setup.ts). The casts are for
 * branch previews, the one build without Flight's database: they only prove
 * that a branch builds and uploads.
 */
export default class extends EmDashWorker {
	fetch(request: Request): Response | Promise<Response> {
		const env = this.env as FlightEnv;
		if (env.FLIGHT_DB && isPlaced(request)) return this.placed(request, env);
		return this.answer(request);
	}

	/** At a site's own address (own.ts), some pages are others. */
	private async placed(request: Request, env: FlightEnv): Promise<Response> {
		const its = await atOwn(
			request,
			metered(env.FLIGHT_DB, "pages"),
			() => tooMany(request, env, "sponsor"),
			Math.floor(Date.now() / 1000),
			kitOpened(request, env.FLIGHT_DB),
		).catch((error) => {
			// It is then answered as at any address.
			console.error("[flight] Whose address this is couldn't be read:", error);
			return null;
		});
		if (!its) return this.answer(request);
		noteRequest(env.FLIGHT_DB, "pages");
		return this.noted(its);
	}

	private answer(request: Request): Response | Promise<Response> {
		const ad = handleFlight(request, this.env as FlightEnv);
		if (ad) return isAd(request) ? ad : this.noted(ad);
		const { FLIGHT_DB: db } = this.env as FlightEnv;
		if (db) noteRequest(db, "admin");
		// A server on your own computer needs no code.
		return this.noted(watched(import.meta.env.DEV ? super.fetch(request) : this.guarded(request), new URL(request.url).pathname));
	}

	/** What an answer used, and whether it failed, is written down after it, where it wasn't an ad (usage.ts, failed.ts). */
	private async noted(answer: Response | Promise<Response>): Promise<Response> {
		const { FLIGHT_DB: db } = this.env as FlightEnv;
		try {
			return await answer;
		} finally {
			if (db) {
				const now = Math.floor(Date.now() / 1000);
				this.ctx.waitUntil(writeUsed(db, now).catch((error) => console.error("[flight] What was used wasn't written down:", error)));
				this.ctx.waitUntil(writeFailed(db, now));
			}
		}
	}

	private async guarded(request: Request): Promise<Response> {
		return (await guardSetup(request, this.env as SetupEnv)) ?? super.fetch(request);
	}

	scheduled(controller: ScheduledController): void | Promise<void> {
		// The trigger runs every minute, for EmDash.
		const { FLIGHT_DB: db, MEDIA: bucket } = this.env as FlightEnv;
		const now = Math.floor(controller.scheduledTime / 1000);
		const jobs = trigger(db, bucket, now, () => this.alert(now));
		this.ctx.waitUntil(Promise.all(jobs).then(() => writeUsed(db, now)));
		return super.scheduled(controller);
	}

	/** Emails that came back, where the operator connected the queue that says so (docs/emails.md). */
	async queue(batch: MessageBatch): Promise<void> {
		const { FLIGHT_DB } = this.env as FlightEnv;
		const now = Math.floor(Date.now() / 1000);
		await takeReturned(
			metered(FLIGHT_DB, "jobs"),
			batch.messages.map((one) => one.body),
			now,
		);
		this.ctx.waitUntil(writeUsed(FLIGHT_DB, now));
	}

	/** Email what waits for the administrators, and for sponsors, and look at the AI tools after an update. EmDash is started only when something does. */
	private async alert(now: number): Promise<void> {
		const { FLIGHT_DB, DB: users } = this.env as FlightEnv & Required<SetupEnv>;
		const db = metered(FLIGHT_DB, "jobs");
		const [alerts, letters, tools] = await Promise.all([due(db, now), letterDue(db, now), toolsDue(db)]);
		if (!alerts && !letters && !tools) return;
		const { withEmDashRuntime } = await import("emdash/middleware");
		await withEmDashRuntime(async (emdash) => {
			const { email } = emdash;
			if (email && letters) await sendLetters(db, email, now);
			// After those, so one that failed is told in the same minute.
			if (email && (alerts || letters)) await sendAlerts(db, users, email, now);
			// Last, so that no email waits for it. What it finds is sent a minute later.
			if (tools)
				await lookAtTools(db, users, emdash, now).catch((error) => console.error("[flight] Whether the AI tools are still on wasn't looked at:", error));
		});
	}
}
