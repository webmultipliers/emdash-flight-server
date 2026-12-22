import { EmDashWorker } from "@emdash-cms/cloudflare/worker";

import { purge } from "./flight/count.ts";
import { handleFlight, type FlightEnv } from "./flight/router.ts";

export { EmDashRoom, EmDashRoomSite, PluginBridge } from "@emdash-cms/cloudflare/worker";

/**
 * EmDash, with Flight's ad endpoints answered before it. The casts are for
 * branch previews, the one build without Flight's database: they only prove
 * that a branch builds and uploads.
 */
export default class extends EmDashWorker {
	fetch(request: Request): Response | Promise<Response> {
		return handleFlight(request, this.env as FlightEnv) ?? super.fetch(request);
	}

	scheduled(controller: ScheduledController): void | Promise<void> {
		// The trigger runs every minute, for EmDash. Used tokens are cleared once an hour.
		if (new Date(controller.scheduledTime).getUTCMinutes() === 0) {
			this.ctx.waitUntil(purge((this.env as FlightEnv).FLIGHT_DB, Math.floor(controller.scheduledTime / 1000)));
		}
		return super.scheduled(controller);
	}
}
