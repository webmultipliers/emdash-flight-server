import { bindings, defineConfig, exports, triggers } from "cf/config";

export default defineConfig(({ isPreview }) => ({
	worker: {
		// Workers Builds deploys under the name of its own project, whatever this says.
		name: "freewp-flight-emdash",
		compatibilityDate: "2026-02-24",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint: "./src/worker.ts",
		// Site imports and exports need Workers Paid; Free's 10 ms CPU limit is unsuitable for media hashing.
		// For larger transfers, optionally set a higher CPU limit and redeploy after changing the plan or setting.
		// limits: {
		// 	cpuMs: 300000,
		// },
		// Cloudflare refuses a preview that has a trigger, and would never run it.
		triggers: isPreview
			? undefined
			: [
					triggers.scheduled({
						schedule: "* * * * *",
					}),
				],
		env: {
			// A preview deploy never creates a database or bucket, and the live ones
			// are not for branches, so previews go without: they prove that a branch
			// builds and uploads, and can't open the site.
			// A name finds the same database or bucket again on every deploy. Changing
			// one starts empty: the old data stays behind, under the old name.
			DB: !isPreview && bindings.d1({
				name: "freewp-flight-emdash",
			}),
			// Every sponsorship record, apart from EmDash's own database.
			FLIGHT_DB: !isPreview && bindings.d1({
				name: "freewp-flight",
			}),
			// The most one sender may ask or count in a minute.
			FLIGHT_LIMIT: !isPreview && bindings.rateLimit({
				namespace: "1001",
				simple: { limit: 300, period: 60 },
			}),
			MEDIA: !isPreview && bindings.r2({
				name: "freewp-flight-emdash-media",
			}),
			// Sign-in sessions. The first deploy creates the namespace, and later
			// ones keep the one the Worker already has. No ID here: this file is
			// the same for every installation.
			SESSION: !isPreview && bindings.kv(),
			// EMDASH_ROOMS, for editing content together, is left out: there is no
			// content, and the binding must name the Worker, so a first deploy
			// under any other name would fail.
			// Sandboxed plugins require Worker Loader, available on Workers paid plans. Uncomment to enable:
			// LOADER: bindings.workerLoader(),
		},
		exports: {
			EmDashRoom: exports.durableObject({
				storage: "sqlite",
			}),
		},
	},
}));
