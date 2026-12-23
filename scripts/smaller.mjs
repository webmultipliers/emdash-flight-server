/** Flight's scripts for websites, without their comments and spaces: about half as much for a reader to load. */

import { readFileSync } from "node:fs";

import { minifySync } from "vite";

/** A script as a website gets it. */
export function smaller(file) {
	const { code, errors } = minifySync(String(file), readFileSync(file, "utf8"));
	if (errors.length > 0) throw new Error(`${file} can’t be made smaller: ${errors[0].message}`);
	return `/* EmDash Flight Server */\n${code}`;
}

/** For Vite, when it builds. While developing, a script is served as it is written. */
export const smallerScripts = {
	name: "flight-smaller-scripts",
	apply: "build",
	enforce: "pre",
	load(id) {
		const file = /^(.*\/src\/flight\/client\/\w+\.js)\?raw$/.exec(id)?.[1];
		return file && `export default ${JSON.stringify(smaller(file))}`;
	},
};
