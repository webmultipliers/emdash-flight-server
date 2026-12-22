import { EmDashWorker } from "@emdash-cms/cloudflare/worker";

import { purge } from "./flight/count.ts";
import { handleFlight, type FlightEnv } from "./flight/router.ts";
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
		// The trigger runs every minute, for EmDash. Used tokens are cleared once an hour.
		if (new Date(controller.scheduledTime).getUTCMinutes() === 0) {
			this.ctx.waitUntil(purge((this.env as FlightEnv).FLIGHT_DB, Math.floor(controller.scheduledTime / 1000)));
		}
		return super.scheduled(controller);
	}
}
