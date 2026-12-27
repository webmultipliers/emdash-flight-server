/** The guides for language models (llmstxt.org), each as the Markdown it is written in. */

import { stopsOf } from "../tour/stops.ts";
import { tour } from "../tour/surfaces.ts";
import { about, documents, NAME, opening, SHORT, searched, WHAT, whole } from "../site.ts";

export const GET = async () => {
	const stops = stopsOf((await tour()).facts).map(({ key, name, what }) => `- [Tour, ${name}](${whole(`tour/${key}`)}): ${what}`);
	const guides = Object.keys(documents).map((name) => `- [${searched(name)}](${whole(`docs/${name}.md`)}): ${about(name)}`);
	return new Response(
		`# ${NAME}\n\n> ${opening().claim} ${SHORT} is ${WHAT}: free, self-hosted, and for websites that sell their own sponsorships. Open source, MIT.\n\n## Guides\n\n${guides.join("\n")}\n\n## A made-up booking, page by page\n\n${stops.join("\n")}\n\n## Try it\n\n- [Run it by asking an AI](${whole("ai")}): A made-up conversation with a server through its MCP tools, with what each tool really answered.\n- [Playground](${whole("playground/")}): Buy a made-up ad and watch a day of readers decide who sees it. The page also tells the whole story in words and numbers.\n- [Every kind of ad](${whole("playground/gallery")}): What each looks like, what it needs and where it can go, live and in words.\n`,
	);
};
