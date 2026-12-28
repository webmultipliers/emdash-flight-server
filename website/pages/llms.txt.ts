/** The guides for language models (llmstxt.org), each as the Markdown it is written in. */

import { stopsOf } from "../tour/stops.ts";
import { tour } from "../tour/surfaces.ts";
import { about, documents, NAME, opening, searched, WHAT, whole } from "../site.ts";

export const GET = async () => {
	const stops = stopsOf((await tour()).facts).map(({ key, name, what }) => `- [Tour, ${name}](${whole(`tour/${key}`)}): ${what}`);
	const guides = Object.keys(documents).map((name) => `- [${searched(name)}](${whole(`docs/${name}.md`)}): ${about(name)}`);
	return new Response(
		`# ${NAME}\n\n> ${opening().claim} ${NAME} is ${WHAT}: free, self-hosted, and for websites that sell their own sponsorships. Open source, MIT.\n\n## Guides\n\n${guides.join("\n")}\n\n## One booking, page by page\n\n${stops.join("\n")}\n\n## Try it\n\n- [What it costs](${whole("pricing")}): A calculator of the monthly cost, by pageviews and ads on each page.\n- [Run it by asking an AI](${whole("ai")}): A conversation with a server through its MCP tools, with what each tool really answered.\n- [Playground](${whole("playground/")}): Buy an ad and watch a day of readers decide who sees it.\n- [Every kind of ad](${whole("playground/gallery")}): What each looks like, what it needs and where it can go, live and in words.\n`,
	);
};
