/**
 * Two screens of the admin, for the tour: the blocks the made-up server answers with (story.ts), drawn by the
 * parts that draw them in a server's admin, with the admin's own styles. Nothing here is pressed: the page has
 * no script, so it shows a screen as it opens.
 */

import kumo from "@cloudflare/kumo/styles/standalone?inline";
import type { Block } from "@emdash-cms/blocks";
import { renderToStaticMarkup } from "react-dom/server";

import look from "../../src/admin/admin.css?inline";
import { Blocks } from "../../src/admin/Blocks.tsx";

const nothing = async () => {};

/** A screen as a page of its own. EmDash's menu around it is left out, and the styles keep their notice without its address: a page of the tour names no real website. */
export function drawn(title: string, all: Block[]): string {
	// A chart is drawn by a script, which a page of the tour doesn't have. An empty frame would say that nothing was counted, so it is left out with its caption.
	const blocks = all.filter((one, at) => (one.type as string) !== "chart" && !(one.type === "context" && (all[at + 1]?.type as string) === "chart"));
	// A list asks the browser which columns its reader chose. Here nobody chose any, so it shows the usual ones.
	const kept = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
	Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => null, setItem: () => {} } });
	let screen: string;
	try {
		screen = renderToStaticMarkup(<Blocks blocks={blocks} send={nothing} />);
	} finally {
		if (kept) Object.defineProperty(globalThis, "localStorage", kept);
		else Reflect.deleteProperty(globalThis, "localStorage");
	}
	// A menu gets its name from its label by a script, which isn't here either.
	const named = screen.replace(/id="([^"]+)" role="combobox"/g, (tag, id: string) => (screen.includes(`id="${id}-label"`) ? `${tag} aria-labelledby="${id}-label ${id}"` : tag));
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>${kumo.replace(" | https://tailwindcss.com", "")}</style><style>${look}</style><style>body { margin: 0; padding: 1.25rem; } button, input, select, textarea { pointer-events: none; }</style></head><body class="bg-kumo-base text-kumo-default"><main>${named}</main></body></html>`;
}
