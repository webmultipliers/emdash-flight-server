/** A page of the made-up server, as that server answered it (tour/story.ts), for a frame of the tour. */

import { tour } from "../../../tour/surfaces.ts";

export async function getStaticPaths() {
	const { pages } = await tour();
	return Object.entries(pages).map(([name, html]) => ({ params: { name }, props: { html } }));
}

export const GET = ({ props }: { props: { html: string } }) => new Response(props.html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
