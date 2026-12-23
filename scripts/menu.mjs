/**
 * The admin's menu, with Flight's pages first. EmDash lists its own dashboard and
 * settings above them, under "Plugins", and has no setting for that order.
 *
 * So its code is changed as the server is built: Flight's pages come before EmDash's,
 * neither has a heading, and the dashboard, which says what the Overview does, isn't
 * listed. Where a newer EmDash is written differently, its own order comes back and
 * nothing else changes. tests/menu.test.ts says so first.
 */

const CHANGES = [
	// The dashboard's place is for the plugins' pages.
	[/\["top", flatEntries\(visibleLinks\(topItems\)\)\],/, '["plugins", groupNavItems(visibleLinks(pluginItems))],'],
	[/(\["admin", flatEntries\(visibleLinks\(adminItems\)\)\]),\s*\["plugins", groupNavItems\(visibleLinks\(pluginItems\)\)\]/, "$1"],
	// No headings.
	[/(const NAV_GROUP_LABELS = \{[^;]*?\badmin: )\{[^{}]*\}(,\s*plugins: )\{[^{}]*\}/, "$1null$2null"],
	// The name above the menu opens the Overview.
	[/(jsxs\(Link\$?\d*, \{\s*to: )"\/"(,\s*className: "flex w-\[calc\(var\(--sidebar-width\))/, '$1"/plugins/flight/overview"$2'],
];

/** EmDash's admin with that menu, or null when any part of it isn't as expected. */
export function arranged(code) {
	let changed = code;
	for (const [from, to] of CHANGES) {
		if (!from.test(changed)) return null;
		changed = changed.replace(from, to);
	}
	return changed;
}

/** For Vite, when it builds. While developing, EmDash's own order is shown, with the same folders. */
export const flightFirst = {
	name: "flight-menu",
	apply: "build",
	transform(code, id) {
		if (!id.includes("@emdash-cms/admin/") || !code.includes("const NAV_GROUP_LABELS")) return;
		const changed = arranged(code);
		if (changed === null) this.warn("EmDash’s menu changed, so Flight’s pages are listed below EmDash’s. See scripts/menu.mjs.");
		return changed === null ? undefined : { code: changed, map: null };
	},
};
