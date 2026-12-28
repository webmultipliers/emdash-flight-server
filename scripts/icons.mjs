/**
 * The icons of the admin's menu, without the thousands nobody sees. EmDash has a
 * few icons at hand. For any other name it loads every icon there is, about a
 * third of all the code of the admin, to draw one.
 *
 * So its code is changed as the server is built: the icons that Flight's pages name
 * are a small file of their own, and only a name that isn't there, such as another
 * plugin's, still loads them all. Where a newer EmDash is written differently,
 * nothing changes. tests/menu.test.ts says so first.
 */

const ALL = "@phosphor-icons/react/ssr";
const SOME = "virtual:flight-icons";
const LOADS = `await import("${ALL}")`;

/** An icon's name as the set of icons spells it, as EmDash works it out. */
const spelled = (name) =>
	name
		.split("-")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join("");

/** Where one icon is. Taken from the whole set, it would bring the others along. */
export const fileOf = (name) => `@phosphor-icons/react/dist/ssr/${name}`;

/** EmDash's admin, which looks among some icons before it loads all, or null when it isn't as expected. */
export function sparing(code) {
	if (code.split(LOADS).length !== 2 || !code.includes("Object.hasOwn(mod, componentName)")) return null;
	return code.replace(LOADS, `await import("${SOME}").then((some) => (Object.hasOwn(some, componentName) ? some : import("${ALL}")))`);
}

/** The icons that EmDash doesn't have at hand, for the file that holds them. */
export function lacking(code, icons) {
	const [, its = ""] = /const PLUGIN_NAV_ICON_MAP = \{([^}]*)\}/.exec(code) ?? [];
	const known = [...its.matchAll(/^\s*"?([\w-]+)"?:/gm)].map(([, name]) => name);
	return [...new Set(icons.filter((name) => !known.includes(name)).map(spelled))].sort();
}

/** For Vite, when it builds. While developing, all of them are loaded. */
export function fewIcons(icons) {
	let admin;
	let names = [];
	return {
		name: "flight-icons",
		apply: "build",
		resolveId(source, importer) {
			if (source === SOME) return `\0${SOME}`;
			// They come with EmDash's admin, and only there are they found.
			if (importer === `\0${SOME}`) return this.resolve(source, admin, { skipSelf: true });
		},
		load(id) {
			if (id === `\0${SOME}`) return names.map((name) => `export { ${name} } from "${fileOf(name)}";`).join("\n");
		},
		transform(code, id) {
			if (!id.includes("@emdash-cms/admin/") || !code.includes("const PLUGIN_NAV_ICON_MAP")) return;
			const changed = sparing(code);
			if (changed === null) this.warn("EmDash loads its icons another way now, so the admin loads all of them. See scripts/icons.mjs.");
			if (changed === null) return;
			admin = id;
			names = lacking(code, icons);
			return { code: changed, map: null };
		},
	};
}
