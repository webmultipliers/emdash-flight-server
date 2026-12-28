/** Every page for people. llms.txt isn't one: the page about AI links to it, and it only leads to these. */

import { changed, documents, whole } from "../site.ts";
import { stopsOf } from "../tour/stops.ts";
import { tour } from "../tour/surfaces.ts";

export const GET = async () => {
	const stops = stopsOf((await tour()).facts).map(({ key }) => `tour/${key}`);
	const pages = ["", "tour", ...stops, "playground/", "playground/gallery", "ai", "pricing", "docs", ...Object.keys(documents).map((name) => `docs/${name}`)];
	const urls = pages
		.map((path) => {
			const [, name] = /^docs\/(.+)$/.exec(path) ?? [];
			const day = name && changed(name);
			return `<url><loc>${whole(path)}</loc>${day ? `<lastmod>${day}</lastmod>` : ""}</url>`;
		})
		.join("\n");
	return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
};
