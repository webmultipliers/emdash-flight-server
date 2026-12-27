/** Each guide as the Markdown it is written in, for a program that reads the website. llms.txt leads here. */

import type { APIRoute } from "astro";

import { documents, fileOf, markdownOf } from "../../site.ts";

const texts = import.meta.glob<string>(["../../../docs/*.md", "../../../README.md", "../../../CHANGELOG.md"], {
	query: "?raw",
	import: "default",
	eager: true,
});

export const getStaticPaths = () => Object.keys(documents).map((name) => ({ params: { name } }));

export const GET: APIRoute = ({ params }) => {
	const name = params.name as string;
	return new Response(markdownOf(name, texts[`../../../${fileOf(name)}`]));
};
