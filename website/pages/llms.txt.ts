/** The guides for language models (llmstxt.org), each as the Markdown it is written in. */

import { UPSTREAM } from "../../src/flight/updates.ts";
import { about, documents, fileOf, NAME, opening, whole } from "../site.ts";

export const GET = () => {
	const guides = Object.entries(documents).map(
		([name, { title }]) => `- [${title}](https://raw.githubusercontent.com/${UPSTREAM}/main/${fileOf(name)}): ${about(name)}`,
	);
	return new Response(
		`# ${NAME}\n\n> ${opening().claim} A self-hosted ad server, on Cloudflare, for websites that sell their own sponsorships. Open source, MIT.\n\n## Guides\n\n${guides.join("\n")}\n\n## Try it\n\n- [Playground](${whole("playground/")}): Buy a made-up ad and watch a day of readers decide who sees it. It needs JavaScript.\n- [Every kind of ad](${whole("playground/gallery")}): Each one live on a website, with what it costs, the places it can go, and which of them an email can carry. It needs JavaScript.\n`,
	);
};
