/**
 * How Flight's screens look in the admin. EmDash draws every plugin's screens the same
 * way, with no setting for a table on a phone, the color of a state or a title in a screen.
 *
 * So its code is changed as the server is built: each part of a screen says what it is, and
 * src/admin.css, which comes along, draws it. Nothing a screen says or does depends on it:
 * where a newer EmDash is written differently, its own look comes back. tests/look.test.ts
 * says so first.
 */

import { fileURLToPath } from "node:url";

const STYLES = fileURLToPath(new URL("../src/admin.css", import.meta.url));

const CHANGES = [
	// Each block says its kind, and its ID when it has one.
	[
		/className: "flex flex-col gap-4",(\s*children: blocks\.map\(\(block, i\) => \/\* @__PURE__ \*\/ jsx\("div", \{) children: renderBlock\(/,
		'className: "flight-screen flex flex-col gap-4",$1 "data-block": block.type, "data-name": block.block_id, children: renderBlock(',
	],
	// The title of a part of a screen is one for screen readers too (heading() in screens/shared.ts).
	[
		/(className: "flex-1 text-kumo-default",)(\s*children: block\.text\s*\}\), block\.accessory)/,
		'$1 ...(block.block_id?.startsWith("heading-") && { role: "heading", "aria-level": 3 }),$2',
	],
	// What is below the first line of a cell is drawn smaller (lines() in screens/shared.ts).
	[
		/children: (col\.format === "element" \? )(row\[col\.key\] != null && renderElement\()row\[col\.key\](, onAction, void 0, resolveLinkTarget\) : formatCell\()row\[col\.key\](, col\.format\))/,
		"children: flightLines(row[col.key], (value) => $1$2value$3value$4)",
	],
	// A cell says its column, how that is written, and what it holds first.
	[/(className: cn\("px-3 py-2 text-start text-sm font-medium text-kumo-subtle",)/, '"data-format": col.format, "data-label": col.label, $1'],
	[
		/(className: cn\("px-3 py-2 text-kumo-default", col\.format === "element" && "text-end"\),)/,
		'"data-format": col.format, "data-label": col.label, "data-value": typeof row[col.key] === "object" ? undefined : String(row[col.key] ?? "").split("\\n")[0], $1',
	],
	// The button that saves a form is the main one. A search has none.
	[
		/(jsx\(Button, \{\s*type: "button",)(\s*onClick: handleClick,\s*children: block\.submit\.label)/,
		'$1 variant: block.submit.action_id.startsWith("find:") ? "secondary" : "primary",$2',
	],
	// A button says whether it stops or deletes something.
	[/(jsx\(Button, \{)(\s*variant: element\.style === "primary")/, '$1 "data-style": element.style,$2'],
];

/** Draws the first line of a cell as EmDash does, and the others below it. */
const LINES = `
function flightLines(value, draw) {
	const said = typeof value === "string" ? value : value?.label;
	if (typeof said !== "string" || !said.includes("\\n")) return draw(value);
	const [first, ...more] = said.split("\\n");
	return jsxs("div", { className: "flight-lines", children: [
		jsx("div", { children: draw(typeof value === "string" ? first : { ...value, label: first }) }, "first"),
		more.map((line, at) => jsx("div", { className: "flight-more", "data-value": line, children: line }, at)),
	] });
}
`;

/** EmDash's blocks with those changes, or null when any part isn't as expected. */
export function dressed(code) {
	let changed = code;
	for (const [from, to] of CHANGES) {
		if (!from.test(changed)) return null;
		changed = changed.replace(from, to);
	}
	return changed + LINES;
}

/** For Vite, when it builds. While developing, EmDash's own look is shown. */
export const flightLook = {
	name: "flight-look",
	apply: "build",
	transform(code, id) {
		if (!id.includes("@emdash-cms/blocks/") || !code.includes("function BlockRenderer(")) return;
		const changed = dressed(code);
		if (changed === null) this.warn("EmDash’s blocks changed, so Flight’s screens have EmDash’s own look. See scripts/look.mjs.");
		return changed === null ? undefined : { code: `import ${JSON.stringify(STYLES)};\n${changed}`, map: null };
	},
};
