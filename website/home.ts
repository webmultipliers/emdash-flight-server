/** The home page's script: the readers of the day as squares, the one that is pressed, and the ads further down. */

import type { DAY } from "./day.ts";

const at = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const { readers, splits, order: ORDER, names, ads, pages } = JSON.parse(at("data").textContent as string) as typeof DAY;

const WIDE = 40;
const HIGH = readers.length / WIDE;
const canvas = at<HTMLCanvasElement>("squares");
const pen = canvas.getContext("2d") as CanvasRenderingContext2D;
const slider = at<HTMLInputElement>("which");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where each square is once they are sorted: column by column, so that a sponsor's part is as wide as their share. */
const sorted: number[] = [];
readers
	.map(([winner], index) => ({ winner, index }))
	.sort((a, b) => ORDER.indexOf(a.winner) - ORDER.indexOf(b.winner) || a.index - b.index)
	.forEach(({ index }, place) => {
		sorted[index] = place;
	});

let colors: string[] = [];
let size = 0;
/** How many readers have come, and how far the squares are on their way from their order of coming to the sorted one. */
let [come, way] = [readers.length, 1];
let chosen = 0;

const spot = (index: number): [number, number] => {
	const from = [index % WIDE, Math.floor(index / WIDE)];
	const to = [Math.floor(sorted[index] / HIGH), sorted[index] % HIGH];
	// Each sets off a little after the one before.
	const late = (index / readers.length) * 0.4;
	const part = Math.min(1, Math.max(0, (way - late) / 0.6));
	const eased = part * part * (3 - 2 * part);
	return [from[0] + (to[0] - from[0]) * eased, from[1] + (to[1] - from[1]) * eased];
};

function draw(): void {
	pen.clearRect(0, 0, canvas.width, canvas.height);
	const gap = Math.max(1, Math.round(size * 0.08));
	for (let index = 0; index < come; index++) {
		const [x, y] = spot(index);
		pen.fillStyle = colors[readers[index][0]];
		const [left, top] = [Math.round(x * size), Math.round(y * size)];
		pen.fillRect(left, top, Math.round((x + 1) * size) - left - gap, Math.round((y + 1) * size) - top - gap);
	}
	if (come <= chosen) return;
	const [x, y] = spot(chosen);
	pen.lineWidth = Math.max(4, size * 0.28);
	pen.strokeStyle = colors[0];
	pen.strokeRect(x * size - gap, y * size - gap, size + gap, size + gap);
}

function measure(): void {
	const style = getComputedStyle(canvas);
	colors = ["--ink", "--tone-1", "--tone-2", "--tone-3", "--tone-4", "--tone-5"].map((name) => {
		pen.fillStyle = "#000";
		canvas.style.color = `var(${name})`;
		return getComputedStyle(canvas).color;
	});
	canvas.style.color = "";
	const width = Math.round(Number.parseFloat(style.width) * devicePixelRatio);
	size = width / WIDE;
	canvas.width = width;
	canvas.height = Math.round(size * HIGH);
	draw();
}

/** Say what one reader saw, and what each sponsor's chance was. */
function show(index: number): void {
	chosen = index;
	const [winner, ad, minute, page, device, split] = readers[index];
	const words = ads[ad];
	slider.value = String(index + 1);
	const which = `Reader ${(index + 1).toLocaleString("en-US")}, at ${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, "0")}, on a ${device ? "computer" : "phone"}`;
	at("reader").textContent = which;
	slider.setAttribute("aria-valuetext", which);
	at("title").textContent = pages[page].title;
	at("sponsor").textContent = words.sponsored;
	at("desc").textContent = words.desc;
	at("cta").textContent = words.ctatext;
	at("ad").className = `ad tone-${winner}`;
	document.querySelectorAll<HTMLElement>("#chances li").forEach((row, place) => {
		const { part, why } = splits[split][ORDER[place] - 1];
		const won = ORDER[place] === winner;
		row.classList.toggle("won", won);
		(row.querySelector("i") as HTMLElement).style.width = part;
		(row.querySelector("b") as HTMLElement).textContent = part;
		(row.querySelector("small") as HTMLElement).textContent = won ? "Drawn" : why;
	});
	at("said").textContent = `${names[winner - 1]} was drawn, with ${splits[split][winner - 1].part} of the chances.`;
	at("saw").textContent = names[winner - 1];
	at("whose").textContent = (index + 1).toLocaleString("en-US");
	draw();
}

// The day comes in, and then falls into place.

let moving = 0;
function move(steps: { takes: number; does: (part: number) => void }[]): void {
	cancelAnimationFrame(moving);
	let began = 0;
	const step = (now: number) => {
		began ||= now;
		const part = Math.min(1, (now - began) / steps[0].takes);
		steps[0].does(part);
		draw();
		if (part === 1) {
			steps.shift();
			began = 0;
		}
		if (steps.length > 0) moving = requestAnimationFrame(step);
	};
	moving = requestAnimationFrame(step);
}
function mark(isSorted: boolean): void {
	at("came").setAttribute("aria-pressed", String(!isSorted));
	at("sort").setAttribute("aria-pressed", String(isSorted));
}
function arrange(to: number): void {
	const from = way;
	come = readers.length;
	mark(to === 1);
	const does = (part: number) => {
		way = from + (to - from) * part;
	};
	if (still) {
		cancelAnimationFrame(moving);
		does(1);
		draw();
	} else move([{ takes: 1400, does }]);
}

at("came").addEventListener("click", () => arrange(0));
at("sort").addEventListener("click", () => arrange(1));
at("another").addEventListener("click", () => show(Math.floor(Math.random() * readers.length)));
slider.addEventListener("input", () => show(Number(slider.value) - 1));
canvas.addEventListener("click", ({ offsetX, offsetY }) => {
	const cell = canvas.clientWidth / WIDE;
	const [x, y] = [Math.min(WIDE - 1, Math.floor(offsetX / cell)), Math.min(HIGH - 1, Math.floor(offsetY / cell))];
	const index = way < 0.5 ? y * WIDE + x : sorted.indexOf(x * HIGH + y);
	if (index >= 0) show(index);
});
new ResizeObserver(measure).observe(canvas.parentElement as HTMLElement);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", measure);
measure();
show(Number(slider.value) - 1);
if (!still) {
	way = 0;
	come = 0;
	mark(false);
	move([
		{
			takes: 2600,
			does: (part) => {
				come = Math.round(part * readers.length);
			},
		},
		{ takes: 700, does: () => {} },
		{
			takes: 1600,
			does: (part) => {
				way = part;
				if (part === 1) mark(true);
			},
		},
	]);
}

// The ads, once someone gets near them: each is drawn by the script that websites load.

const wall = at("ads");
new IntersectionObserver(
	async ([{ isIntersecting }], observer) => {
		if (!isIntersecting) return;
		observer.disconnect();
		const [{ website }, { kindsOn }] = await Promise.all([import("../playground/website.ts"), import("../playground/kinds.ts")]);
		const dark = matchMedia("(prefers-color-scheme: dark)");
		const kinds = kindsOn(new Date().toISOString().slice(0, 10));
		for (const frame of wall.querySelectorAll("iframe")) {
			const site = website(frame);
			const kind = kinds.find(({ key }) => key === frame.dataset.kind);
			if (!kind) continue;
			const drawIt = () => site.draw(kind.ad, dark.matches);
			drawIt();
			dark.addEventListener("change", drawIt);
		}
	},
	{ rootMargin: "600px" },
).observe(wall);
