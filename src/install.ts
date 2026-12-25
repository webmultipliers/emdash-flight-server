/**
 * The admin as an app of its own, on a phone's home screen or a computer.
 *
 * EmDash's page names no app and has no setting for one, so the lines are added
 * as the page is sent. Where the page has no such place any more, it is sent as
 * it is: the admin works the same, and only can't be installed.
 *
 * There is no service worker, on purpose: nothing is kept for when there is no
 * connection, because old numbers would mislead.
 */

/** What a browser reads to install it (public/flight/). */
export const HEAD = `<link rel="manifest" href="/flight/admin.webmanifest"><link rel="apple-touch-icon" href="/flight/icon-180.png"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Flight"><meta name="theme-color" content="#fafafa" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#060606" media="(prefers-color-scheme: dark)">`;

/** Behind the title, which every version of the page has had in its head. */
export const named = (html: string): string => html.replace(/<\/title>(?=[\s\S]*<\/head>)/, `</title>${HEAD}`);

/** The admin's page with those lines. Anything else is passed on untouched. */
export async function installable(answer: Response): Promise<Response> {
	if (answer.status !== 200 || !answer.headers.get("Content-Type")?.startsWith("text/html")) return answer;
	const headers = new Headers(answer.headers);
	headers.delete("Content-Length");
	return new Response(named(await answer.text()), { status: answer.status, headers });
}
