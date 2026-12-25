/** Pictures for the made-up ads, drawn here, because this page loads nothing. What plays is part of the page too. */

import chime from "./media/chime.mp3?inline";
import loaf from "./media/loaf.webm?inline";

/** A knife that cuts a loaf, for a film, or four seconds of two bells, for a recording. */
export const playable = (key: string): string => (key.endsWith(".mp3") ? chime : loaf);

/** What an HTML ad's own code can be. */
export const HTML = `<style>
	a { display: grid; place-content: center; height: 250px; background: #7a2e0e; color: #fff3e4; font: 700 1.5rem/1.2 system-ui, sans-serif; text-align: center; text-decoration: none; }
	b { display: block; height: 0.4rem; margin-bottom: 1rem; border-radius: 1rem; background: #ffc27a; transform-origin: left; animation: cut 2s ease-in-out infinite alternate; }
	@keyframes cut { from { transform: scaleX(0.1); } }
	@media (prefers-reduced-motion: reduce) { b { animation: none; } }
</style><a href="{{click}}"><span><b></b>Cuts clean.<br>Every loaf.</span></a>`;

/** The colors of each drawing: its ground, its loaf and its knife. The names are the first letters of the keys in formats.ts. */
const COLORS: Record<string, [string, string, string]> = {
	A: ["#ffe7c7", "#b8692e", "#3f4a50"],
	B: ["#b53408", "#ffe7c7", "#ffe7c7"],
	C: ["#2a1c12", "#d98a4b", "#c9d4da"],
	D: ["#ffd9a8", "#a4561f", "#37424a"],
	E: ["#1c2a30", "#e09a58", "#dfe8ec"],
	G: ["#e4efd8", "#8a5a2b", "#46603a"],
	H: ["#dce8f0", "#c07a3c", "#2f4d63"],
	F: ["#7a2e0e", "#ffc27a", "#fff3e4"],
};

/** A loaf and a knife, in the shape the ad shows it in. */
export function drawing(key: string): string {
	const [ground, loaf, knife] = COLORS[key[0]] ?? COLORS.A;
	const [width, height] = key.startsWith("D") || key.startsWith("E") ? [300, 250] : key.startsWith("B") ? [100, 100] : [382, 200];
	const across = width / 382;
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${ground}"/><g transform="translate(0 ${height / 2 - 100 * across}) scale(${across})"><path d="M60 140q-20-80 60-80h120q80 0 60 80z" fill="${loaf}"/><path d="M130 62l-14 36M180 60l-14 38M230 62l-14 36" stroke="${ground}" stroke-width="6" stroke-linecap="round"/><path d="M70 164h190v10q-120 14-190-10zM266 162h70v14h-70z" fill="${knife}"/></g></svg>`;
	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
