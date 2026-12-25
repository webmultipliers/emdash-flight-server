import { documents, whole } from "../site.ts";

export const GET = () => {
	const pages = ["", "playground/", "playground/gallery", "docs", ...Object.keys(documents).map((name) => `docs/${name}`)];
	const urls = pages.map((path) => `<url><loc>${whole(path)}</loc></url>`).join("\n");
	return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
};
