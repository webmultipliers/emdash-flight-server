/** The home page's script: the readers of the day as squares, the sponsor of the one that is pointed at, and the ads further down. */

import type { DRAWN } from "./day.ts";

const at = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const { saw, order: ORDER, names } = JSON.parse(at("data").textContent as string) as typeof DRAWN;
/** The number of the sponsor each reader saw. */
const readers = [...saw].map(Number);

const WIDE = 40;
const HIGH = readers.length / WIDE;
const canvas = at<HTMLCanvasElement>("squares");
const pen = canvas.getContext("2d") as CanvasRenderingContext2D;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where each square is once they are sorted: column by column, so that a sponsor's part is as wide as their share. */
const sorted: number[] = [];
readers
	.map((winner, index) => ({ winner, index }))
	.sort((a, b) => ORDER.indexOf(a.winner) - ORDER.indexOf(b.winner) || a.index - b.index)
	.forEach(({ index }, place) => {
		sorted[index] = place;
	});

let colors: string[] = [];
let size = 0;
/** How many readers have come, and how far the squares are on their way from their order of coming to the sorted one. */
let [come, way] = [readers.length, 1];
let chosen = -1;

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
		pen.fillStyle = colors[readers[index]];
		const [left, top] = [Math.round(x * size), Math.round(y * size)];
		pen.fillRect(left, top, Math.round((x + 1) * size) - left - gap, Math.round((y + 1) * size) - top - gap);
	}
	if (chosen < 0 || come <= chosen) return;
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

/** Name the sponsor one reader saw. */
function show(index: number): void {
	chosen = index;
	at("saw").textContent = names[readers[index] - 1];
	at("saw").className = `saw tone-${readers[index]}`;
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
const point = ({ offsetX, offsetY }: MouseEvent) => {
	if (come < readers.length || (way > 0 && way < 1)) return;
	const cell = canvas.clientWidth / WIDE;
	const [x, y] = [Math.min(WIDE - 1, Math.floor(offsetX / cell)), Math.min(HIGH - 1, Math.floor(offsetY / cell))];
	const index = way === 0 ? y * WIDE + x : sorted.indexOf(x * HIGH + y);
	if (index >= 0 && index !== chosen) show(index);
};
canvas.addEventListener("click", point);
canvas.addEventListener("pointermove", point);
new ResizeObserver(measure).observe(canvas.parentElement as HTMLElement);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", measure);
measure();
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
