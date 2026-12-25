/**
 * Shows an ad that a sponsor is still typing, in its place on this page. The
 * script (flight.js) loads this only on a page that their form opened.
 *
 * What they typed was never sent anywhere: the form's own window hands it over,
 * from one window of their browser to the other. So the link shows nothing
 * without that window, and what another website says here isn't listened to.
 */
(() => {
	const PATIENCE = 8000;
	/** The words each kind of ad has. Its form can hold others too, from a kind that was looked at before. */
	const WORDS = {
		text: ["sponsored", "desc", "ctatext"],
		image: ["sponsored", "title", "desc", "ctatext", "alt"],
		banner: ["sponsored", "alt"],
	};
	const PICTURES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

	/** Say something over the page, where an ad can't. */
	function say(words) {
		const host = document.createElement("flight-note");
		host.setAttribute("role", "status");
		const root = host.attachShadow({ mode: "open" });
		const box = document.createElement("div");
		// Set one by one, which a page's content security policy lets a script do.
		Object.assign(box.style, {
			...{ position: "fixed", insetInline: "16px", bottom: "16px", zIndex: "2147483000", maxWidth: "32rem", margin: "0 auto", padding: "12px 16px" },
			...{ background: "#1c1c1c", color: "#fff", font: "16px/1.5 system-ui, sans-serif", borderRadius: "8px", boxShadow: "0 4px 24px #0006" },
		});
		root.append(box);
		document.body.append(host);
		// Filled in after it is there, so that a screen reader says it.
		setTimeout(() => {
			box.textContent = words;
		}, 100);
	}

	/** Ask the window this page was opened from for the ad. Only the ad server's own pages are believed, at any of its addresses. */
	const ask = (servers) =>
		new Promise((done) => {
			const { opener } = window;
			if (!opener) {
				done(null);
				return;
			}
			const heard = ({ source, origin, data }) => {
				if (source === opener && servers.includes(origin) && data?.flight === "ad") {
					stop(data);
				}
			};
			const stop = (ad) => {
				clearTimeout(waiting);
				window.removeEventListener("message", heard);
				done(ad);
			};
			const waiting = setTimeout(() => stop(null), PATIENCE);
			window.addEventListener("message", heard);
			// A browser gives it only to the one that the window is on.
			for (const server of servers) {
				opener.postMessage({ flight: "ask" }, server);
			}
		});

	/** A link that opens a website, or this page: never one that runs something. */
	function safe(url) {
		try {
			const { protocol, href } = new URL(url);
			return ["http:", "https:"].includes(protocol) ? href : window.location.href;
		} catch {
			return window.location.href;
		}
	}

	/** What each placement shows, by its key. */
	function shownIn({ format, fields, places, pictures }) {
		const words = Object.fromEntries(WORDS[format].map((name) => [name, String(fields[name] ?? "")]));
		const files = pictures
			.filter(({ type }) => PICTURES.includes(type))
			.map(({ type, data, width, height }) => ({ img: URL.createObjectURL(new Blob([data], { type })), width, height }));
		const shown = {};
		for (const { key, formats, sizes } of places) {
			if (!formats.includes(format)) {
				continue;
			}
			const ad = { ...words, url: safe(fields.url) };
			if (format === "image" && files[0]) {
				ad.img = files[0].img;
			}
			if (format === "banner") {
				const fits = sizes
					.map((size) => {
						const [width, height] = size.split("x").map(Number);
						const file = files.find((one) => [1, 2].some((times) => one.width === width * times && one.height === height * times));
						return file && { size, img: file.img };
					})
					.find(Boolean);
				if (!fits) {
					continue;
				}
				Object.assign(ad, fits);
			}
			shown[key] = { format, fields: ad };
		}
		return shown;
	}

	/** Bring the ad into view, or say that this page has no place for it. */
	function find(keys, tries = 20) {
		const slots = [...document.querySelectorAll("[data-flight]")].filter(({ dataset }) => keys.includes(dataset.flight));
		if (slots.some((slot) => slot.querySelector("flight-message"))) {
			slots.find((slot) => slot.querySelector("flight-message")).scrollIntoView({ block: "center" });
			return;
		}
		const beside = slots.map((slot) => (slot.getClientRects().length > 0 ? slot : slot.parentElement)).find((one) => one?.getClientRects().length > 0);
		beside?.scrollIntoView({ block: "center" });
		if (tries > 0) {
			setTimeout(find, 250, keys, tries - 1);
		} else if (slots.length === 0) {
			say("This page has no place for your ad. Open another page here, such as an article, and your ad shows there.");
		}
	}

	document.currentScript.draft = async ({ server, from = [], token }) => {
		const ad = await ask([...new Set([server, ...from])]);
		if (!ad || !Object.hasOwn(WORDS, ad.format)) {
			say("This link shows an ad only when it is opened from the form where the ad was typed. Go back to that form and open it from there.");
			return {};
		}
		const shown = shownIn(ad);
		const keys = Object.keys(shown);
		// Whoever goes on to another page of the website sees their ad there too.
		document.addEventListener(
			"click",
			({ target }) => {
				const link = target.closest?.("a[href]");
				if (link && link.origin === window.location.origin && !link.hash) {
					link.hash = `flight-preview=${token}`;
				}
			},
			true,
		);
		if (keys.length > 0) {
			find(keys);
		} else {
			say("Your picture has none of the sizes that this place takes.");
		}
		return shown;
	};
})();
