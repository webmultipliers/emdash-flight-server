/**
 * The kinds of ad that are more than words and a picture. flight.js loads this
 * file when the first one of them comes, so that no other ad gets any larger.
 * Each function gets the ad’s fields, the ad’s own link and tools of flight.js, and returns what
 * goes under the label.
 */
(() => {
	const { currentScript } = document;

	currentScript.looks = `
		.box:has(.native) { padding: 0; border: 0; background: none; line-height: inherit; }
		.box:has(.native) :is(.label, .notice) { display: block !important; visibility: visible !important; opacity: 1 !important; }
		.native { display: flex; gap: 0.75em; }
		.native .picture { flex: 0 0 auto; width: var(--flight-image-width, 7em); }
		.native .picture img { aspect-ratio: var(--flight-image-shape, 1.91); }
		.native .title, .native .sponsor { font-weight: inherit; }
		.cards { display: flex; gap: 0.75em; margin: 0.5em 0 0; padding: 0; list-style: none; overflow-x: auto; scroll-snap-type: x mandatory; overscroll-behavior-x: contain; scrollbar-width: none; }
		.cards::-webkit-scrollbar { display: none; }
		.card { flex: 0 0 min(80%, 15em); scroll-snap-align: start; }
		.card a { display: block; height: 100%; }
		.card .shape { display: block; aspect-ratio: 1.91; overflow: hidden; }
		.card img { display: block; width: 100%; height: 100%; object-fit: cover; }
		.card .title { display: block; margin-top: 0.25em; }
		.card a:focus-visible { outline-offset: -2px; }
		.moves { display: flex; align-items: center; gap: 0.5em; margin-top: 0.25em; font-size: 0.8em; }
		.moves[hidden] { display: none; }
		.moves button { min-width: 2em; min-height: 2em; padding: 0; border: 1px solid; border-radius: 50%; background: none; color: inherit; font: inherit; cursor: pointer; }
		.moves button[aria-disabled="true"] { opacity: 0.4; cursor: default; }
		.coupon { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5em; margin: 0.5em 0; }
		.code { padding: 0.35em 0.75em; border: 1px dashed; font: bold 1.1em ui-monospace, monospace; overflow-wrap: anywhere; user-select: all; }
		.copy { min-height: 2em; padding: 0.35em 0.75em; border: 1px solid; background: none; color: inherit; font: inherit; cursor: pointer; }
		video.film { display: block; width: 100%; max-height: 80vh; aspect-ratio: 16 / 9; margin: 0.5em 0; background: #000; object-fit: contain; }
		audio.film { width: 100%; margin: 0.5em 0; }
		.spoken { margin-bottom: 0.5em; }
		.spoken summary { cursor: pointer; }
		.spoken p { margin: 0.25em 0; }
		.answers { margin: 0.5em 0; padding: 0; list-style: none; }
		.answers li { margin: 0.35em 0; }
		.answer { display: flex; justify-content: space-between; gap: 1em; box-sizing: border-box; width: 100%; min-height: 2.25em; padding: 0.35em 0.75em; border: 1px solid; background: none; color: inherit; font: inherit; text-align: start; }
		button.answer { cursor: pointer; }
		span.answer { background: linear-gradient(currentColor, currentColor) left bottom / var(--part) 3px no-repeat; }
		.chosen { font-weight: bold; }
		.result { margin: 0.5em 0; }
		.ends { font-size: 0.9em; }
	`;

	/** An item for a list of articles, without a look of its own. Its label is the one thing a page can't take away. */
	function native({ sponsored, title, desc, img, alt, dark, url }, _link, { make, link, picture }) {
		const ad = make("div", "", "native");
		const frame = make("div", "", "picture");
		const over = link("", url);
		over.removeAttribute("part");
		over.tabIndex = -1;
		over.setAttribute("aria-hidden", "true");
		frame.append(
			picture(img, alt, () => frame.remove(), dark),
			over,
		);
		const words = make("div", "", "words");
		const its = link("", url);
		its.append(make("span", title, "title"));
		words.append(its, ...(desc ? [make("span", desc, "desc")] : []), make("span", sponsored, "sponsor"));
		ad.append(frame, words);
		return ad;
	}

	/** Several cards in a row, which only the reader moves: by touch, with the keyboard, or with two buttons where not all fit. */
	function cards({ sponsored, title, url, img, alt, dark, cards: others = [] }, _link, { make, link, picture }) {
		const ad = document.createElement("div");
		const row = make("ul", "", "cards");
		const all = [{ title, url, img, alt, dark }, ...others];
		// A picture is asked for once its card is in view, so one that nobody looks at costs nothing.
		const look = new IntersectionObserver(
			(entries) =>
				entries.forEach(({ target, isIntersecting }) => {
					if (isIntersecting) {
						look.unobserve(target);
						target.querySelector("img")?.start();
					}
				}),
			{ root: row, rootMargin: "0px 10%" },
		);
		all.forEach((one, at) => {
			const card = make("li", "", "card");
			const its = link("", one.url, `card:${at + 1}`);
			const shape = make("span", "", "shape");
			shape.append(picture(one.img, one.alt, () => shape.remove(), one.dark, true));
			its.append(shape, make("strong", one.title, "title"));
			card.append(its);
			row.append(card);
			look.observe(card);
		});

		const moves = make("div", "", "moves");
		const where = document.createElement("span");
		where.setAttribute("aria-live", "polite");
		const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
		const step = () => row.children[1].offsetLeft - row.children[0].offsetLeft || 1;
		const isAtEnd = () => Math.abs(row.scrollLeft) + row.clientWidth >= row.scrollWidth - 2;
		const now = () => (isAtEnd() && row.scrollLeft !== 0 ? all.length - 1 : Math.round(row.scrollLeft / step()));
		const button = (says, sign, by) => {
			const one = make("button", sign, "move");
			one.type = "button";
			one.setAttribute("aria-label", says);
			one.addEventListener("click", () => {
				const to = Math.max(0, Math.min(all.length - 1, now() + by));
				row.scrollTo({ left: step() * to, behavior: still ? "auto" : "smooth" });
			});
			return one;
		};
		const back = button("Previous card", "‹", -1);
		const on = button("Next card", "›", 1);
		const say = () => {
			moves.hidden = row.scrollWidth <= row.clientWidth + 2;
			const says = `${now() + 1} of ${all.length}`;
			if (where.textContent !== says) {
				where.textContent = says;
			}
			back.setAttribute("aria-disabled", String(row.scrollLeft === 0));
			on.setAttribute("aria-disabled", String(isAtEnd()));
		};
		let timer = 0;
		row.addEventListener("scroll", () => {
			clearTimeout(timer);
			timer = setTimeout(say, 100);
		});
		moves.append(back, where, on);
		new ResizeObserver(say).observe(row);
		ad.append(make("span", sponsored, "sponsor"), row, moves);
		return ad;
	}

	/** The page's language, or the browser's own where the page names none that is one. */
	function language() {
		try {
			return Intl.getCanonicalLocales(document.documentElement.lang)[0];
		} catch {
			return undefined;
		}
	}

	/** An offer, its code with a button that copies it, and the day it ends. */
	function coupon({ sponsored, title, desc, coupon: code, coupon_ends: ends }, link, { make, did }) {
		const ad = make("div", "", "words");
		const row = make("div", "", "coupon");
		const words = make("code", code, "code");
		const copy = make("button", "Copy code", "copy");
		const said = make("span", "", "copied");
		said.setAttribute("role", "status");
		copy.type = "button";
		copy.addEventListener("click", async () => {
			try {
				await navigator.clipboard.writeText(code);
				said.textContent = "Copied";
				did("copy");
			} catch {
				// Where the browser doesn't let a page copy, the code is marked, for the reader to do it.
				getSelection().selectAllChildren(words);
			}
		});
		words.addEventListener("copy", () => did("copy"));
		row.append(words, " ", copy, " ", said);
		ad.append(
			make("span", sponsored, "sponsor"),
			make("strong", title, "title"),
			...(desc ? [make("span", desc, "desc")] : []),
			row,
			...(ends ? [make("span", `Until ${new Date(ends).toLocaleDateString(language(), { timeZone: "UTC", dateStyle: "long" })}`, "ends")] : []),
			link,
		);
		return ad;
	}

	/** One question. An answer is a button, and once one is pressed they all say how many chose them. */
	function poll({ sponsored, title, desc, answers = [] }, link, { make, answer }) {
		const ad = make("div", "", "words");
		const list = make("ul", "", "answers");
		const said = make("p", "", "result");
		list.setAttribute("aria-label", title);
		said.tabIndex = -1;
		said.hidden = true;
		let busy = false;
		const press = async (chosen) => {
			if (busy) {
				return;
			}
			busy = true;
			try {
				const { percents, of, right } = await answer(`answer:${chosen}`);
				answers.forEach((says, at) => {
					const percent = percents[at] ?? 0;
					const line = make("span", "", "answer");
					const mark = right === at + 1 ? " ✓" : "";
					line.append(make("span", says + mark, "says"), " ", make("span", `${percent}%`, "percent"));
					line.style.setProperty("--part", `${percent}%`);
					list.children[at].replaceChildren(line);
					list.children[at].classList.toggle("chosen", chosen === at + 1);
				});
				const judged = right ? (right === chosen ? "That’s right. " : `The right answer is “${answers[right - 1]}”. `) : "";
				said.textContent = `${judged}${desc ? `${desc} ` : ""}(${of === 1 ? "1 answer" : `${of.toLocaleString(language())} answers`})`;
			} catch {
				said.textContent = "Your answer didn’t get through. Try again.";
				busy = false;
			}
			said.hidden = false;
			// The button is gone, and a screen reader goes on with the result.
			said.focus({ preventScroll: true });
		};
		answers.forEach((says, at) => {
			const item = document.createElement("li");
			const button = make("button", says, "answer");
			button.type = "button";
			button.addEventListener("click", () => press(at + 1));
			item.append(button);
			list.append(item);
		});
		ad.append(make("span", sponsored, "sponsor"), make("strong", title, "title"), list, said, link);
		return ad;
	}

	/** Count that a reader played it, and that they heard or saw it to the end. */
	function heard(player, did) {
		let begun = false;
		player.addEventListener("ended", () => begun && did("end"));
		return () => {
			begun = true;
			did("play");
		};
	}

	/** A film in the browser's own player. It begins by itself only without sound, where the placement lets it and the reader asked for no calm. */
	function video({ sponsored, title, desc, img, alt, film, captions = [] }, link, { make, film: where, poster, did, autoplay }) {
		const ad = document.createElement("div");
		const player = make("video", "", "film");
		Object.assign(player, { controls: true, playsInline: true, preload: "none", poster: poster(img), src: where(film) });
		player.setAttribute("aria-label", alt);
		if (captions.length > 0) {
			// The words come with the ad, so that no other file is asked for.
			const track = player.addTextTrack("captions", "", language() ?? "");
			for (const cue of captions) {
				track.addCue(new VTTCue(...cue));
			}
			track.mode = "showing";
		}

		const asks = (what) => window.matchMedia?.(`(prefers-reduced-${what}: reduce)`).matches;
		const itself = autoplay && !asks("motion") && !asks("data") && !navigator.connection?.saveData;
		const played = heard(player, did);
		// What this script does to the player is told apart from what the reader does.
		let ours = false;
		let theirs = !itself;
		const take = () => {
			theirs = true;
			played();
		};
		player.addEventListener("play", () => {
			if (!ours) {
				take();
			}
			ours = false;
		});
		player.addEventListener("pause", () => {
			theirs ||= !ours && !player.ended;
			ours = false;
		});
		player.addEventListener("volumechange", () => !theirs && !player.muted && take());
		if (itself) {
			player.muted = true;
			const watch = new IntersectionObserver(
				(entries) => {
					const inView = entries.at(-1).isIntersecting;
					if (theirs || player.ended) {
						watch.disconnect();
					} else if (inView === player.paused) {
						ours = true;
						if (inView) {
							// A browser can say no. Then the button is there.
							player.play().catch(() => {
								ours = false;
							});
						} else {
							player.pause();
						}
					}
				},
				{ threshold: 0.5 },
			);
			watch.observe(player);
		}

		const words = make("div", "", "words");
		words.append(make("span", sponsored, "sponsor"), make("strong", title, "title"), ...(desc ? [make("span", desc, "desc")] : []), link);
		ad.append(player, words);
		return ad;
	}

	/** A recording. Nothing of it is loaded before its reader presses play. */
	function audio({ sponsored, title, desc, film, seconds, spoken }, link, { make, film: where, did }) {
		const ad = make("div", "", "words");
		const player = make("audio", "", "film");
		Object.assign(player, { controls: true, preload: "none", src: where(film) });
		player.setAttribute("aria-label", title);
		player.addEventListener("play", heard(player, did));
		const said = make("details", "", "spoken");
		const long = Number(seconds) > 0 ? ` (${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")})` : "";
		said.append(make("summary", `What is said${long}`), make("p", spoken));
		ad.append(make("span", sponsored, "sponsor"), make("strong", title, "title"), ...(desc ? [make("span", desc, "desc")] : []), player, said, link);
		return ad;
	}

	currentScript.kinds = { native, cards, coupon, poll, video, audio };
})();
