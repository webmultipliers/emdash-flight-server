/**
 * The kinds of ad that are more than words and a picture. flight.js loads this
 * file when the first one of them comes, so that no other ad gets any larger.
 * Each function gets the ad’s fields, the ad’s own link and tools of flight.js, and returns what
 * goes under the label.
 */
(() => {
	const { currentScript } = document;

	currentScript.looks = `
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
		.ends { font-size: 0.9em; }
	`;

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

	/** A day in the page's language. */
	function dated(day) {
		const say = (language) => new Date(day).toLocaleDateString(language, { timeZone: "UTC", dateStyle: "long" });
		try {
			return say(document.documentElement.lang || undefined);
		} catch {
			return say();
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
			...(ends ? [make("span", `Until ${dated(ends)}`, "ends")] : []),
			link,
		);
		return ad;
	}

	currentScript.kinds = { cards, coupon };
})();
