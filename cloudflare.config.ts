import { bindings, defineConfig, exports, triggers } from "cf/config";

export default defineConfig(({ isPreview }) => ({
	worker: {
		// The Worker a deploy goes to, so a server that is running keeps the name it
		// has: another name here makes a new Worker, with empty databases. In
		// Cloudflare's builds, that is the Worker the repository is connected to.
		name: process.env.WRANGLER_CI_OVERRIDE_NAME || "emdash-flight-server",
		compatibilityDate: "2026-02-24",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint: "./src/worker.ts",
		// Site imports and exports need Workers Paid; Free's 10 ms CPU limit is unsuitable for media hashing.
		// For larger transfers, optionally set a higher CPU limit and redeploy after changing the plan or setting.
		// limits: {
		// 	cpuMs: 300000,
		// },
		// What the Worker logs itself, such as errors, is kept. A log of every
		// request is not: Cloudflare bills logs by size, and it would hold details of readers' requests.
		// Workers Issues, a beta that groups errors, is off for the same reason: it keeps "invocation and request
		// details" of what failed for seven days, and Cloudflare doesn't say which. The server tells its
		// administrators itself when something it does stopped (jobs.ts).
		observability: { logs: { enabled: true, invocationLogs: false } },
		// Cloudflare refuses a preview that has a trigger, and would never run it.
		triggers: isPreview
			? undefined
			: [
					triggers.scheduled({
						schedule: "* * * * *",
					}),
					// Tells which emails came back. The operator makes the queue first, because a deploy can't, and
					// names it here (docs/emails.md). Without a name there is none, so a new server needs nothing.
					...(process.env.EMAIL_QUEUE ? [triggers.queue({ name: process.env.EMAIL_QUEUE })] : []),
				],
		env: {
			// A preview deploy never creates a database or bucket, and the live ones
			// are not for branches, so previews go without: they prove that a branch
			// builds and uploads, and can't open the site.
			// No database, bucket or namespace has a name or an ID here. The first
			// deploy makes them, named after the Worker, and later ones keep what the
			// Worker already has. A name would connect a second installation in the
			// same account to the first one's data. The binding is what finds them,
			// so renaming DB, FLIGHT_DB, MEDIA or SESSION would start empty.
			DB: !isPreview && bindings.d1(),
			// Every sponsorship record, apart from EmDash's own database.
			FLIGHT_DB: !isPreview && bindings.d1(),
			// The most one reader may ask or count in a minute.
			FLIGHT_LIMIT:
				!isPreview &&
				bindings.rateLimit({
					namespace: "1001",
					simple: { limit: 300, period: 60 },
				}),
			// The same for everyone at one address, such as an office or a mobile network.
			FLIGHT_CROWD:
				!isPreview &&
				bindings.rateLimit({
					namespace: "1003",
					simple: { limit: 3000, period: 60 },
				}),
			// The most pictures and links of one placement's emails that one network may ask for in a minute
			// (src/flight/mail.ts). A mail service loads them for all its readers through a few addresses.
			FLIGHT_MAIL:
				!isPreview &&
				bindings.rateLimit({
					namespace: "1004",
					simple: { limit: 20000, period: 60 },
				}),
			// The setup codes one sender may try in a minute (src/setup.ts).
			SETUP_LIMIT:
				!isPreview &&
				bindings.rateLimit({
					namespace: "1002",
					simple: { limit: 10, period: 60 },
				}),
			MEDIA: !isPreview && bindings.r2(),
			// Sign-in sessions.
			SESSION: !isPreview && bindings.kv(),
			// Emails to the administrators and sponsors, once the operator has set up a domain
			// for them and named the address they come from (docs/emails.md).
			EMAIL: !isPreview && Boolean(process.env.EMAIL_FROM) && bindings.sendEmail(),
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
