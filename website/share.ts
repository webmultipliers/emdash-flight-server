/**
 * The picture that shows where someone shares a page of the website, one for each page. scripts/website.mjs draws them
 * once the pages are made, from the title each one gives for sharing, so a page that is renamed has a new picture.
 */

import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { DRAWN } from "./day.ts";

/** Astro's own. */
const sharp = createRequire(createRequire(import.meta.url).resolve("astro/package.json"))("sharp");
/** The website's typeface as a file of the kind that sharp reads: it knows no woff2. */
const FONT = fileURLToPath(new URL("./type/schibsted-grotesk.ttf", import.meta.url));
/** What Page.astro and the playground's pages say of a picture's size. GitHub asks for the same for a repository. */
const [WIDE, HIGH] = [1280, 640];
const EDGE = 40;
/** The sponsors' colors on white, as in style.css. */
const TONES = ["#ff4a1c", "#2337ff", "#ffc21a", "#00a58e", "#c9c5c0"];

interface Drawn {
	data: Buffer;
	info: { width: number; height: number };
}
const esc = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const words = (markup: string, size: number, width?: number): Promise<Drawn> =>
	sharp({
		text: { text: `<span foreground="#111">${markup}</span>`, font: `Schibsted Grotesk ${size}`, fontfile: FONT, dpi: 72, rgba: true, ...(width && { width }) },
	})
		.png()
		.toBuffer({ resolveWithObject: true });

/** A title as large as fits, in lines of about the same length. */
async function headline(title: string, width: number, height: number): Promise<Drawn> {
	for (let size = 100; size >= 40; size -= 4) {
		const at = (wide: number) =>
			words(`<span weight="800" letter_spacing="${Math.round(size * -0.03 * 1024)}" line_height="0.88">${esc(title)}</span>`, size, wide);
		let best = await at(width);
		if (best.info.width > width || best.info.height > height) continue;
		for (let narrower = width - 20; narrower > width / 2; narrower -= 20) {
			const next = await at(narrower);
			// Another line, or a word that is wider than the line.
			if (next.info.height > best.info.height + size / 2 || next.info.width > narrower) break;
			best = next;
		}
		return best;
	}
	throw new Error(`"${title}" is too long for the picture of its page.`);
}

/** The thousand readers of the home page, by the sponsor whose ad each one saw. */
function squares(columns: number, side: number): Buffer {
	const rows = DRAWN.saw.length / columns;
	const sorted = DRAWN.order.flatMap((id) => [...DRAWN.saw].filter((one) => one === String(id)));
	const drawn = sorted.map(
		(id, at) =>
			`<rect x="${Math.floor(at / rows) * side}" y="${(at % rows) * side}" width="${side - 1}" height="${side - 1}" fill="${TONES[Number(id) - 1]}"/>`,
	);
	return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${columns * side}" height="${rows * side}">${drawn.join("")}</svg>`);
}

const MARK = Buffer.from(
	'<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36"><rect width="36" height="36" rx="6" fill="#111"/><path d="M0 13.5h36v9H0z" fill="#ff4a1c"/></svg>',
);

/** What a page's picture says, from the title it has for sharing: the title without the product's name, and what kind of page it is. */
export function saidOn(path: string, title: string): { kind: string; title: string } {
	const own = title.replace(/: Flight$/, "");
	const [, tour, rest] = /^(Tour[^:]*): (.+)$/.exec(own) ?? [];
	if (tour) return { kind: tour, title: rest[0].toUpperCase() + rest.slice(1) };
	return { kind: path.startsWith("docs/") ? "Guide" : "", title: own };
}

export async function share(path: string, shared: string): Promise<Buffer> {
	const { kind, title } = saidOn(path, shared);
	const name = await words("<b>Flight</b>, an ad server built with EmDash and Cloudflare", 28);
	const layers: { input: Buffer; left: number; top: number }[] = [
		{ input: MARK, left: EDGE, top: EDGE },
		{ input: name.data, left: EDGE + 50, top: EDGE + 6 },
	];
	if (path === "") {
		const { data, info } = await headline(title, 560, 400);
		layers.push({ input: data, left: EDGE, top: 150 + Math.round((375 - info.height) / 2) }, { input: squares(40, 15), left: WIDE - EDGE - 600, top: 150 });
	} else {
		const { data, info } = await headline(title, WIDE - 2 * EDGE, 250);
		const top = 170 + Math.round((250 - info.height) / 2);
		layers.push({ input: data, left: EDGE, top }, { input: squares(100, 12), left: EDGE, top: HIGH - EDGE - 120 });
		if (kind) layers.push({ input: (await words(kind, 32)).data, left: EDGE, top: top - 56 });
	}
	return sharp({ create: { width: WIDE, height: HIGH, channels: 3, background: "#fff" } })
		.composite(layers)
		.png({ palette: true })
		.toBuffer();
}
