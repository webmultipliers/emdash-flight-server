/** The script of the page about pricing: works the cost out again with every key. */

import { MOST_ADS, MOST_VIEWS, numberIn, type Tiers, told } from "./cost.ts";

const at = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const tiers = JSON.parse(at("tiers").textContent as string) as Tiers;
const [density, views] = [at<HTMLInputElement>("density"), at<HTMLInputElement>("views")];

/** What a field holds, or nothing, with what to type instead under it. */
function read(field: HTMLInputElement, least: number, most: number): number | undefined {
	const number = field === density ? field.valueAsNumber : numberIn(field.value);
	const right = number !== undefined && number >= least && number <= most;
	field.setAttribute("aria-invalid", String(!right));
	at(`${field.id}-wrong`).hidden = right;
	return right ? number : undefined;
}
function show(): void {
	const [each, all] = [read(density, 1, MOST_ADS), read(views, 0, MOST_VIEWS)];
	const said = each === undefined || all === undefined ? undefined : told(tiers, all, each);
	for (const key of ["price", "ads", "name", "room"] as const) at(key).textContent = said?.[key] ?? "–";
	at("summary").textContent = said?.summary ?? "Fill in both numbers to see your cost.";
	document.querySelectorAll("#plans tbody tr").forEach((row, plan) => {
		if (plan === said?.plan) row.setAttribute("aria-current", "true");
		else row.removeAttribute("aria-current");
	});
}
density.addEventListener("input", show);
views.addEventListener("input", show);
views.addEventListener("change", () => {
	const number = numberIn(views.value);
	if (number !== undefined) views.value = number.toLocaleString("en-US");
});
// A browser may bring back what was typed before.
show();
