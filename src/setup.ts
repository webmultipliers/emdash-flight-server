/**
 * The setup code. EmDash makes the first person who finishes its setup the
 * administrator, and a new installation is on the open internet from its first
 * deploy. Until there is an administrator, this answers every address except
 * Flight's own, and lets through only someone who knows the code its operator
 * saved in Cloudflare as the secret SETUP_CODE.
 *
 * Flight's own addresses are left open because an empty server has nothing
 * behind them: no site to ask about, no picture, and a count without a token
 * of ours adds to one tally a day. Guarding them would cost every ad a read.
 *
 * It looks at no address, so there is none to slip past it. Without a code, a
 * new installation stays closed. Once there is an administrator, it does
 * nothing, and the secret can be deleted.
 */

import { shorten } from "./flight/sender.ts";
import { stoppedWord } from "./flight/sites.ts";
import { hex, sign, signed } from "./flight/tokens.ts";

export interface SetupEnv {
	/** EmDash's database. A branch preview has none. */
	DB?: D1Database;
	SETUP_CODE?: string;
	/** The codes one sender may try in a minute. */
	SETUP_LIMIT: RateLimit;
}

/** Long enough that a random one can't be guessed. */
export const SHORTEST = 16;

const COOKIE = "flight_setup";
const SETUP = "/_emdash/admin/setup";

/** The databases that have an administrator. That is never undone, so one read is enough for each Worker. */
const claimed = new WeakSet<D1Database>();

/** Whether EmDash's setup is finished, by its own two signs: its flag, and a user. */
async function isClaimed(db: D1Database): Promise<boolean> {
	if (claimed.has(db)) return true;
	try {
		const row = await db
			.prepare("SELECT (SELECT value FROM options WHERE name = 'emdash:setup_complete') AS done, EXISTS (SELECT 1 FROM users) AS someone")
			.first<{ done: string | null; someone: number }>();
		if (!row?.someone || !["true", '"true"'].includes(row.done ?? "")) return false;
	} catch (error) {
		// Before the first setup there are no tables. Anything else is a fault, not a new installation.
		if (String(error).includes("no such table")) return false;
		throw error;
	}
	claimed.add(db);
	return true;
}

/** What the cookie holds: proof of the code, not the code. */
async function proof(code: string): Promise<string> {
	return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`flight-setup:${code}`)));
}

/** The answer to a request while there is no administrator, or null to let it through. */
export async function guardSetup(request: Request, env: SetupEnv): Promise<Response | null> {
	if (!env.DB || (await isClaimed(env.DB))) return null;

	const url = new URL(request.url);
	const code = env.SETUP_CODE?.trim() ?? "";
	const ready = code.length >= SHORTEST;
	// A code this short lets no one in, so a stranger can be told about it.
	const short = !ready && code ? `The <code>SETUP_CODE</code> saved in Cloudflare is too short. Give it ${SHORTEST} characters or more.` : "";
	const expected = await proof(code);
	const cookies = (request.headers.get("Cookie") ?? "").split(";").map((one) => one.trim());
	if (ready && cookies.includes(`${COOKIE}=${expected}`)) return null;

	const isForm = request.method === "POST" && (request.headers.get("Content-Type") ?? "").startsWith("application/x-www-form-urlencoded");
	if (ready && isForm) {
		const sender = shorten(request.headers.get("CF-Connecting-IP") ?? "");
		if (!(await env.SETUP_LIMIT.limit({ key: sender })).success) return page(url, ready, "Too many tries. Wait a minute, then try again.", 429);
		const given = new URLSearchParams(await request.text()).get("code")?.trim() ?? "";
		// Compared as signatures, which takes as long whatever was wrong.
		if (!(await signed(await proof(given), await sign(expected, code), code))) return page(url, ready, "That isn’t the setup code.");
		const secure = url.protocol === "https:" ? "; Secure" : "";
		return new Response(null, {
			status: 303,
			headers: {
				Location: SETUP,
				"Set-Cookie": `${COOKIE}=${expected}; Path=/; Max-Age=3600; HttpOnly; SameSite=Strict${secure}`,
				"Cache-Control": "no-store",
			},
		});
	}
	if (request.method !== "GET" && request.method !== "HEAD" && !isForm)
		return Response.json(
			{ error: { code: "SETUP_CODE_REQUIRED", message: "Enter the setup code first." } },
			{ status: 403, headers: { "Cache-Control": "no-store" } },
		);
	return page(url, ready, short);
}

/** Everything here is written by us: nothing from the request is put in the page. */
function page(url: URL, ready: boolean, wrong = "", status = wrong || !ready ? 403 : 200): Response {
	const temporary = url.hostname.endsWith(".workers.dev")
		? `<p><strong>Will this server have its own domain?</strong> Add it in Cloudflare first, under the Worker’s Settings, Domains &amp; Routes, and set up there. Your passkey works only at the address where you make it, and this one is the Worker’s temporary address.</p>`
		: "";
	// One of a few words of ours, never the address as it was sent.
	const word = stoppedWord(url.hostname);
	const stopped = word
		? `<p role="alert"><strong>Ad blockers stop this address.</strong> Common lists stop addresses that start with <code>${word}.</code>, so many readers would get no ads. Add another in Cloudflare, such as <code>sponsors.example.com</code>, and set up there: your passkey works only at the address where you make it.</p>`
		: "";
	const body = ready
		? `<p>Enter the setup code saved in Cloudflare as the runtime secret <code>SETUP_CODE</code>.</p>
			<form method="post" action="${SETUP}">
				<label for="code">Setup code</label>
				<input id="code" name="code" type="password" autocomplete="off" required autofocus${wrong ? ` aria-invalid="true" aria-describedby="wrong"` : ""}>
				${wrong ? `<p id="wrong" role="alert">${wrong}</p>` : ""}
				<button>Continue</button>
			</form>`
		: `${wrong ? `<p role="alert"><strong>${wrong}</strong></p>` : ""}
			<p>To make sure that only you can claim it, choose a setup code:</p>
			<ol>
				<li>In the Cloudflare dashboard, open this Worker, then Settings, Variables and Secrets. Don’t use the build secrets: they don’t reach the server.</li>
				<li>Add a <strong>runtime secret</strong> named <code>SETUP_CODE</code> with a random value of ${SHORTEST} characters or more, such as one from a password manager. Choose the type Secret, because a deploy can remove plain text, and press Deploy.</li>
				<li>Reload this page and enter it.</li>
			</ol>`;
	return new Response(
		`<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8">
		<meta name="viewport" content="width=device-width, initial-scale=1">
		<meta name="robots" content="noindex">
		<title>Set up this ad server</title>
		<style>
			:root { color-scheme: light dark; }
			body { margin: 0; font: 1rem/1.5 system-ui, sans-serif; }
			main { max-width: 36rem; margin-inline: auto; padding: 15vh 1.5rem 3rem; }
			h1 { font-size: 2rem; line-height: 1.2; }
			li { margin-block: 0.5rem; }
			label { display: block; font-weight: 600; }
			input { box-sizing: border-box; width: 100%; padding: 0.625rem; margin-block: 0.25rem 1rem; font: inherit; }
			button { padding: 0.625rem 1.25rem; border: 0; border-radius: 0.375rem; background: CanvasText; color: Canvas; font: inherit; cursor: pointer; }
		</style>
	</head>
	<body>
		<main>
			<h1>Set up this ad server</h1>
			${body}
			${temporary}
			${stopped}
		</main>
	</body>
</html>
`,
		{
			status,
			headers: {
				"Content-Type": "text/html; charset=utf-8",
				"Cache-Control": "no-store",
				"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
				"Referrer-Policy": "same-origin",
				"X-Content-Type-Options": "nosniff",
			},
		},
	);
}
