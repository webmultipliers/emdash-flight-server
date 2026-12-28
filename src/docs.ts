/** The documents this version came with, as pages of the guide (flight/handbook.ts). Astro turns them into HTML when the server is built. */

import type { MarkdownInstance } from "astro";

import type { Docs } from "./flight/handbook.ts";
import { UPSTREAM, VERSION } from "./flight/updates.ts";

type Page = MarkdownInstance<Record<string, unknown>>;
const pages: Record<string, () => Promise<Page>> = {
	...import.meta.glob<Page>("../docs/*.md"),
	...import.meta.glob<Page>(["../README.md", "../CHANGELOG.md"]),
};
/** The pictures as they are: Astro's own way to them needs a service this server doesn't have. */
const pictures = import.meta.glob<string>("../docs/**/*.png", { query: "?url", import: "default", eager: true });

/** What each is called in the menu, in this order. One that isn't named here comes last, under its own title. */
const NAMES: Record<string, string> = {
	start: "From nothing to a sold ad",
	tour: "One sponsor, screen by screen",
	admin: "The admin",
	ads: "The kinds of ad",
	selling: "Selling to sponsors",
	bookings: "Running a booking",
	payments: "Taking payments",
	accounting: "Invoices, shares and your books",
	emails: "Emails",
	implementation: "For developers",
	client: "Ads without the script",
	wordpress: "WordPress",
	"ghost-and-emdash": "Ghost and EmDash",
	"email-ads": "Ads in your emails",
	importing: "Importing",
	connections: "Connections",
	api: "The API",
	ai: "Run it with AI",
	network: "A network of websites",
	"own-domain": "Your own domain",
	consent: "Consent",
	privacy: "Privacy",
	traffic: "Traffic quality",
	costs: "Costs and limits",
	scaling: "How Flight scales",
	backup: "Backups",
	updating: "Updating",
	never: "What can never happen",
	compare: "Compared with others",
	readme: "Setting up a server",
	changelog: "What changed",
};
const nameOf = (path: string): string => (path.split("/").at(-1) as string).replace(/\.\w+$/, "").toLowerCase();

/** Links and pictures as they work here: a document in the guide, or the file on GitHub. */
function linked(html: string, folder: string, guide: string): string {
	return (
		html
			// A picture for dark pages is in a `source` beside the other one.
			.replace(/<(img\s+src|source\s+media="[^"]*"\s+srcset)="([^"]*)"/g, (all, tag: string, src: string) => {
				const name = /([\w-]+)(?:\.[\w-]+)?\.(?:png|webp)/.exec(
					decodeURIComponent(src)
						.replace(/^.*?href=/, "")
						.split(/[?&]/)[0],
				)?.[1];
				const found = Object.entries(pictures).find(([path]) => nameOf(path) === name)?.[1];
				return found ? `<${tag}="${found}"` : all;
			})
			// One from somewhere else, such as a button's, says its words: the guide loads nothing from others.
			.replace(/<img\s+src="https?:[^>]*?alt="([^"]*)"[^>]*>/g, "$1")
			// Only a link itself: one in an example of code stays as it is written there.
			.replace(/(<a\s[^>]*?)href="(?!https?:|#|mailto:|\/)([^"#]+)(#[^"]*)?"/g, (_, tag: string, path: string, at = "") => {
				const name = nameOf(path);
				if (path.endsWith(".md") && Object.hasOwn(NAMES, name)) return `${tag}href="${guide}${name}${at}"`;
				return `${tag}href="${new URL(path, `https://github.com/${UPSTREAM}/blob/v${VERSION}/${folder}`).href}${at}"`;
			})
	);
}

/** Every document, with links to the others under `guide`. The project's website (website/) shows them too. */
export async function readDocs(guide: string): Promise<Docs> {
	const all = await Promise.all(
		Object.entries(pages).map(async ([path, get]) => {
			const { compiledContent, getHeadings } = await get();
			const [title, ...headings] = getHeadings();
			const html = (await compiledContent()).replace(/<h1[^>]*>.*?<\/h1>/s, "");
			const name = nameOf(path);
			const doc = {
				title: NAMES[name] ?? title?.text ?? name,
				html: linked(html, path.startsWith("../docs/") ? "docs/" : "", guide),
				headings: headings.filter((one) => one.depth === 2).map(({ slug, text }) => ({ slug, text })),
			};
			return [name, doc] as const;
		}),
	);
	const place = (name: string) => (Object.keys(NAMES).indexOf(name) + 1 || 99) as number;
	return Object.fromEntries(all.sort(([one], [other]) => place(one) - place(other)));
}

let read: Docs | undefined;

/** The same, read once for each started Worker. */
export async function docs(): Promise<Docs> {
	read ??= await readDocs("/guide/docs/");
	return read;
}
