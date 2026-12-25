/** Films and recordings: their captions and length, how they are sent in parts, what is wrong with one, and who starts them. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { creativeProblems, served } from "../src/flight/creative.ts";
import { cuesOf, lengthOf } from "../src/flight/film.ts";
import { exampleOf } from "../src/flight/formats.ts";
import { keeps, sized } from "../src/flight/library.ts";
import { save } from "../src/flight/store.ts";
import { ACTOR, NOW, setUp, storage } from "./helpers.ts";
import { rest, shownOn } from "./page.ts";
import "./platform.ts";

const { handleFlight } = await import("../src/flight/router.ts");

const FILM = `${"V".repeat(26)}.webm`;
const SOUND = `${"W".repeat(26)}.mp3`;
const chime = new Uint8Array(readFileSync(new URL("../playground/media/chime.mp3", import.meta.url)));

test("captions are read as video tools write them", () => {
	const text = "WEBVTT\r\n\r\n1\r\n00:00:01,000 --> 01:00:02.500 align:start\r\n<b>Hi</b>\r\nyou\r\n\r\n00:03.000 --> 00:02.000\r\nbackwards\r\n\r\nnothing";
	assert.deepEqual(cuesOf(text), [[1, 3602.5, "Hi\nyou"]]);
	assert.deepEqual(cuesOf("words only"), []);
});

test("a recording's length comes from its file, and what can't be read has none", () => {
	assert.equal(lengthOf(chime.slice().buffer), 4);
	const box = (name: string, content: number[]) => [
		...[24, 16, 8, 0].map((by) => ((content.length + 8) >> by) & 255),
		...[...name].map((one) => one.charCodeAt(0)),
		...content,
	];
	const mvhd = box("mvhd", [...Array(12).fill(0), 0, 0, 3, 232, 0, 0, 117, 48]);
	assert.equal(lengthOf(new Uint8Array([...box("ftyp", [1, 2, 3, 4]), ...box("moov", mvhd)]).buffer), 30);
	for (const odd of [[], [0xff], [0, 0, 0, 1, 0x6d, 0x6f, 0x6f, 0x76], Array(200).fill(0), Array(200).fill(255)])
		assert.equal(lengthOf(new Uint8Array(odd).buffer), 0);
});

test("a film needs captions or to be silent, and stays small", () => {
	const film = exampleOf("video");
	const wrong = (more: object) => creativeProblems({ ...film, ...more });
	assert.match(wrong({ captions: "" })[0], /no captions/);
	assert.deepEqual(wrong({ captions: "", silent: "yes" }), []);
	assert.match(wrong({ captions: "Hello" })[0], /can’t be read/);
	assert.match(wrong({ film_size: "7200000" })[0], /7\.2 MB, and 5 MB is the most/);
	assert.match(wrong({ film: SOUND })[0], /isn’t an MP4 or a WebM/);
	assert.match(creativeProblems({ ...exampleOf("audio"), film: FILM })[0], /isn’t an MP3 or an M4A/);
	assert.deepEqual(served(film).captions, [[0.5, 3.5, "It cuts by itself. Almost."]]);
	assert.equal("film_size" in served(film), false);
});

test("what a file weighs and how long it is are noted as it is chosen, and it stays while an ad plays it", async () => {
	const { db, creative } = await setUp();
	const { sqlite, library, bucket } = storage();
	await bucket.put(SOUND, chime);
	sqlite.prepare("INSERT INTO media (id, filename, mime_type, size, storage_key) VALUES ('1', 'bells.mp3', 'audio/mpeg', ?, ?)").run(chime.length, SOUND);
	const values = await sized(library, bucket, { ...exampleOf("audio"), film: SOUND } as never);
	assert.deepEqual([values.film_size, values.seconds], [chime.length, 4]);
	assert.equal(await keeps(db, SOUND), null);
	await save(db, "creatives", creative, values, ACTOR, NOW);
	assert.match((await keeps(db, SOUND)) ?? "", /can’t be deleted, because an ad uses it/);
});

test("a film is sent whole or in the part that is asked for", async () => {
	const { bucket } = storage();
	await bucket.put(FILM, new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
	const ask = async (range?: string, key = FILM) => {
		const answer = (await handleFlight(new Request(`https://ads.example/v1/film/${key}`, { headers: range ? { Range: range } : {} }), {
			MEDIA: bucket,
		} as never)) as Response;
		return [answer.status, answer.headers.get("Content-Range"), answer.headers.get("Content-Length"), [...new Uint8Array(await answer.arrayBuffer())].join("")];
	};
	assert.deepEqual(await ask(), [200, null, "10", "0123456789"]);
	assert.deepEqual(await ask("bytes=0-1"), [206, "bytes 0-1/10", "2", "01"]);
	assert.deepEqual(await ask("bytes=7-"), [206, "bytes 7-9/10", "3", "789"]);
	assert.deepEqual(await ask("bytes=8-99"), [206, "bytes 8-9/10", "2", "89"]);
	assert.deepEqual(await ask("bytes=-3"), [206, "bytes 7-9/10", "3", "789"]);
	assert.deepEqual(await ask("bytes=0-1,4-5"), [200, null, "10", "0123456789"]);
	for (const odd of ["bytes=10-", "bytes=5-2", "bytes=-0"]) assert.equal((await ask(odd))[0], 416, odd);
	assert.equal((await ask(undefined, SOUND))[0], 404);
	assert.equal((await ask(undefined, `requests/${FILM}`))[0], 404, "a private file has no address here");
});

/** A page whose player does what a browser's does. */
async function playing(format: string, { autoplay = false, media = {} }: { autoplay?: boolean; media?: Record<string, boolean> } = {}) {
	const seen: ((inView: boolean) => void)[] = [];
	const placements = [{ id: "top", selector: "", position: "", sizes: [], onlyBanners: false, autoplay }];
	const its = await shownOn(format, served(exampleOf(format)), {
		media,
		site: { placements },
		prepare(window) {
			const { prototype } = window.HTMLMediaElement;
			let paused = true;
			Object.defineProperty(prototype, "paused", { get: () => paused });
			const turn = (to: boolean, event: string) =>
				function (this: HTMLMediaElement) {
					paused = to;
					this.dispatchEvent(new window.Event(event));
					return Promise.resolve();
				};
			Object.assign(prototype, { play: turn(false, "play"), pause: turn(true, "pause"), addTextTrack: () => ({ addCue() {} }) });
			Object.assign(window, { VTTCue: class {} });
			const Watch = window.IntersectionObserver;
			window.IntersectionObserver = class extends Watch {
				observe(target: Element) {
					if (target.tagName !== "VIDEO") return super.observe(target);
					seen.push((isIntersecting) => (this as unknown as { tell(entries: object[]): void }).tell([{ isIntersecting }]));
				}
			};
		},
	});
	await rest(1050);
	const player = its.root().querySelector("video, audio") as HTMLVideoElement;
	const acts = () => its.sent.map((one) => one.body.act).filter(Boolean);
	return { ...its, player, acts, look: (inView: boolean) => seen.forEach((tell) => tell(inView)) };
}

test("without the placement's word nothing plays by itself, and a reader's play and its end are counted", async () => {
	for (const format of ["video", "audio"]) {
		const { player, acts, look, window, close } = await playing(format);
		assert.deepEqual([player.preload, player.controls, player.muted], ["none", true, false]);
		look(true);
		assert.equal(player.paused, true);
		await player.play();
		player.dispatchEvent(new window.Event("ended"));
		await rest();
		assert.deepEqual(acts(), ["play", "end"], format);
		close();
	}
});

test("where the placement lets it, a film begins without sound while it is in view, until the reader takes over", async () => {
	const { player, acts, look, window, close } = await playing("video", { autoplay: true });
	look(true);
	assert.deepEqual([player.paused, player.muted], [false, true]);
	look(false);
	assert.equal(player.paused, true, "out of view it waits");
	look(true);
	await rest();
	assert.deepEqual(acts(), [], "what began by itself isn't counted as played");
	player.muted = false;
	player.dispatchEvent(new window.Event("volumechange"));
	await rest();
	assert.deepEqual(acts(), ["play"]);
	look(false);
	assert.equal(player.paused, false, "a reader who listens can scroll on");
	close();
	const stopped = await playing("video", { autoplay: true });
	stopped.look(true);
	stopped.player.pause();
	stopped.look(true);
	assert.equal(stopped.player.paused, true, "what a reader stopped stays so");
	stopped.close();
});

test("a reader who asked for less motion or less data starts it themselves", async () => {
	for (const what of ["motion", "data"]) {
		const { player, look, close } = await playing("video", { autoplay: true, media: { [`(prefers-reduced-${what}: reduce)`]: true } });
		look(true);
		assert.deepEqual([player.paused, player.muted], [true, false], what);
		close();
	}
});
