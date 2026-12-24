import { EmDashWorker } from "@emdash-cms/cloudflare/worker";

import { tidyAccounts } from "./flight/accounts.ts";
import { due, sendAlerts } from "./flight/alerts.ts";
import { settle } from "./flight/clicks.ts";
import { deliver } from "./flight/connections.ts";
import { purge } from "./flight/count.ts";
import { endCredits } from "./flight/credits.ts";
import { closeMonths } from "./flight/earned.ts";
import { tidyCode } from "./flight/html.ts";
import { lookForPayments } from "./flight/pay.ts";
import { tidyPictures } from "./flight/pictures.ts";
import { tidyImports } from "./flight/import.ts";
import { correspond, letterDue, sendLetters, tellLate } from "./flight/letters.ts";
import { handleFlight, type FlightEnv } from "./flight/router.ts";
import { checkForUpdate, noteVersion } from "./flight/updates.ts";
import { summarize } from "./flight/summary.ts";
import { watch, watchWaiting } from "./flight/watch.ts";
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
		const ad = handleFlight(request, this.env as FlightEnv);
		if (ad) return ad;
		// A server on your own computer needs no code.
		return import.meta.env.DEV ? super.fetch(request) : this.guarded(request);
	}

	private async guarded(request: Request): Promise<Response> {
		return (await guardSetup(request, this.env as SetupEnv)) ?? super.fetch(request);
	}

	scheduled(controller: ScheduledController): void | Promise<void> {
		// The trigger runs every minute, for EmDash. Used tokens and pictures nobody needs are cleared, the ads checked and emails to sponsors written once an hour, and a newer version is looked for once a day.
		const { FLIGHT_DB: db, MEDIA: bucket } = this.env as FlightEnv;
		const time = new Date(controller.scheduledTime);
		// Clicks on tracked links are added up every ten minutes.
		if (time.getUTCMinutes() % 10 === 0)
			this.ctx.waitUntil(settle(db, Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] Clicks weren't added up:", error)));
		// Stripe is asked as often while a sponsor is paying, and once an hour for refunds and disputes.
		if (time.getUTCMinutes() % 10 === 0)
			this.ctx.waitUntil(
				lookForPayments(db, Math.floor(controller.scheduledTime / 1000), time.getUTCMinutes() === 0).catch((error) =>
					console.error("[flight] Payments weren't looked for:", error),
				),
			);
		if (time.getUTCMinutes() === 0) {
			this.ctx.waitUntil(purge(db, Math.floor(controller.scheduledTime / 1000)));
			this.ctx.waitUntil(
				tidyPictures(db, bucket, Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] Pictures weren't tidied:", error)),
			);
			this.ctx.waitUntil(
				tidyCode(db, bucket, Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] Old HTML ads weren't tidied:", error)),
			);
			this.ctx.waitUntil(
				tidyImports(db, Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] Old files weren't forgotten:", error)),
			);
			this.ctx.waitUntil(
				summarize(db, Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] The weekly summary failed:", error)),
			);
			this.ctx.waitUntil(
				tidyAccounts(db, Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] Accounts weren't tidied:", error)),
			);
			this.ctx.waitUntil(watch(db, Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] The hourly check failed:", error)));
			this.ctx.waitUntil(
				watchWaiting(db, Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] The waiting list wasn't looked at:", error)),
			);
			this.ctx.waitUntil(
				tellLate(db, Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] Late payments weren't told:", error)),
			);
			this.ctx.waitUntil(
				closeMonths(db, Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] The month wasn't closed:", error)),
			);
			this.ctx.waitUntil(
				endCredits(db, Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] Old credit wasn't ended:", error)),
			);
			this.ctx.waitUntil(
				correspond(db, Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] Emails to sponsors failed:", error)),
			);
		}
		this.ctx.waitUntil(
			noteVersion(db, Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] The version wasn't noted:", error)),
		);
		if (time.getUTCHours() === 9 && time.getUTCMinutes() === 30) {
			this.ctx.waitUntil(checkForUpdate(db).catch((error) => console.warn("Couldn't look for a newer version.", error)));
		}
		this.ctx.waitUntil(deliver(db, Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] Other tools weren't told:", error)));
		this.ctx.waitUntil(this.alert(Math.floor(controller.scheduledTime / 1000)).catch((error) => console.error("[flight] Alerts failed:", error)));
		return super.scheduled(controller);
	}

	/** Email what waits for the administrators, and for sponsors. EmDash is started only when something does. */
	private async alert(now: number): Promise<void> {
		const { FLIGHT_DB: db, DB: users } = this.env as FlightEnv & Required<SetupEnv>;
		const [alerts, letters] = await Promise.all([due(db, now), letterDue(db, now)]);
		if (!alerts && !letters) return;
		const { withEmDashRuntime } = await import("emdash/middleware");
		await withEmDashRuntime(async ({ email }) => {
			if (!email) return;
			if (letters) await sendLetters(db, email, now);
			// After those, so one that failed is told in the same minute.
			await sendAlerts(db, users, email, now);
		});
	}
}
