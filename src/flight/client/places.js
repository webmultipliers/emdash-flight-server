/**
 * The places on a page that are more than a slot beside something: between the
 * items of a list, at the edge of the window, and over the page as a reader
 * leaves. flight.js loads this only where a placement has one of them, and
 * calls place() for each whenever the page changes.
 *
 * An ad at the edge never covers what a page keeps there itself: it goes above
 * it, or away. What a reader closed stays closed until the tab does, and is
 * told to nobody: the browser keeps the placement's key for that long.
 */
(() => {
	/** The most ads in one list. Each is an ad of its own. */
	const MOST = 5;
	/** How much of the window an ad at its edge may take, and how far up it may be moved. */
	const TALLEST = 0.3;
	const HIGHEST = 0.45;
	/** How long someone is on a page before leaving it means anything, and how late the ad for that may come, in milliseconds. */
	const STAYED = 5000;
	const LATE = 3000;
	/** How far apart the points are where the page's own controls are looked for, in pixels. */
	const STEP = 24;
	const CLOSED = "flight:closed";

	const STYLE = `
		:host { display: block; }
		.bar { position: fixed; inset: auto 0 0; z-index: var(--flight-edge-layer, 90); visibility: hidden; display: flex; justify-content: center; align-items: flex-start; box-sizing: border-box; max-height: ${TALLEST * 100}vh; overflow: auto; padding: 0.25rem 0.25rem max(0.25rem, env(safe-area-inset-bottom)); background: inherit; box-shadow: 0 0 0.75rem #0005; }
		.bar.shown { visibility: visible; }
		.bar.away { display: none; }
		.corner { inset-inline: auto 0; width: min(22rem, 100%); }
		.place { flex: 0 1 44rem; min-width: 0; }
		.corner .place { flex-grow: 1; }
		dialog { box-sizing: border-box; width: min(36rem, calc(100vw - 2rem)); max-height: calc(100vh - 2rem); overflow: auto; padding: 0.5rem 1rem 1rem; border: 0; background: var(--flight-paper); color: inherit; font: inherit; box-shadow: 0 0 2rem #0008; }
		dialog::backdrop { background: #0008; }
		.close { position: sticky; top: 0; flex: none; display: block; width: 2.75rem; height: 2.75rem; margin: 0; padding: 0; border: 0; background: var(--flight-paper); color: inherit; font: 1.75rem/1 sans-serif; cursor: pointer; }
		dialog .close { margin-inline-start: auto; }
		.close:focus-visible { outline: 3px solid; outline-offset: -4px; }
		@media print { :host { display: none; } }
	`;

	/** The placements closed in this tab, by key. Null until the first look, because a preview doesn't read them. */
	let closed = null;
	function remembered(previewing) {
		if (closed) {
			return;
		}
		closed = new Set();
		if (!previewing) {
			try {
				const kept = JSON.parse(window.sessionStorage.getItem(CLOSED));
				closed = new Set(Array.isArray(kept) ? kept : []);
			} catch {
				// A browser that keeps nothing forgets with the page.
			}
		}
	}
	function remember(id, previewing) {
		closed.add(id);
		if (!previewing) {
			try {
				window.sessionStorage.setItem(CLOSED, JSON.stringify([...closed]));
			} catch {
				// As above.
			}
		}
	}

	const slotFor = (id, tag = "div") => {
		const slot = document.createElement(tag);
		slot.dataset.flight = id;
		return slot;
	};
	const here = (id) => document.querySelector(`[data-flight="${id}"]`);

	/** The colors and letters of the page itself, for what isn't in its body. */
	function paint(host) {
		const body = getComputedStyle(document.body);
		const painted = [body, getComputedStyle(document.documentElement)]
			.map((one) => one.backgroundColor)
			.find((one) => !/^(?:transparent|rgba\(0, 0, 0, 0\)|)$/.test(one));
		host.style.background = painted ?? "Canvas";
		host.style.setProperty("--flight-paper", painted ?? "Canvas");
		host.style.color = body.color;
		host.style.fontFamily = body.fontFamily;
		host.style.fontSize = body.fontSize;
	}

	/** An element of ours after the page's body, with a look of its own. A list of the page's elements doesn't change with it. */
	function hostOf(name, inside) {
		const host = document.createElement(name);
		const root = host.attachShadow({ mode: "open" });
		try {
			// A shared stylesheet works under a strict content security policy.
			const sheet = new CSSStyleSheet();
			sheet.replaceSync(STYLE);
			root.adoptedStyleSheets = [sheet];
		} catch {
			const style = document.createElement("style");
			style.textContent = STYLE;
			root.append(style);
		}
		root.append(inside);
		paint(host);
		return host;
	}
	function closer(onClick) {
		const button = document.createElement("button");
		button.type = "button";
		button.className = "close";
		button.setAttribute("part", "close");
		button.setAttribute("aria-label", "Close this ad");
		button.title = "Close. It stays closed until you close this tab";
		button.textContent = "\u00d7";
		button.addEventListener("click", onClick);
		return button;
	}

	const typing = () => document.activeElement?.matches("input, textarea, select, [contenteditable]:not([contenteditable=false])") === true;

	/** The items a slot was already put after. A page that takes one out again means it. */
	const after = new WeakSet();

	/** Put a slot after every few items of a list, as it grows, and none after its last. */
	function feed({ id, selector, position }) {
		let list = null;
		try {
			list = document.querySelector(selector);
		} catch {
			// A selector the browser can't read places nothing.
		}
		// A table or a list of terms has no room for anything else.
		if (!list || /^(?:table|thead|tbody|tfoot|tr|dl|select)$/.test(list.localName)) {
			return;
		}
		const every = Number(position.split(":")[1]);
		const isSlot = (one) => one.dataset?.flight !== undefined;
		const isItem = (one) => !isSlot(one) && !/^(?:script|style|template|link)$/.test(one.localName) && one.checkVisibility?.() !== false;
		const all = [...list.children].filter((one) => isSlot(one) || isItem(one));
		let many = all.filter((one) => one.dataset?.flight === id).length;
		let since = 0;
		all.forEach((one, at) => {
			since = isSlot(one) ? 0 : since + 1;
			if (since < every) {
				return;
			}
			if (after.has(one)) {
				since = 0;
				return;
			}
			// One that is already near below would be too close.
			const next = all.slice(at + 1, at + 1 + every);
			if (many >= MOST || next.length === 0 || next.some(isSlot) || next.slice(0, every - 1).some((item) => after.has(item))) {
				return;
			}
			const inList = /^(?:ul|ol|menu)$/.test(list.localName);
			const slot = slotFor(id, inList ? "li" : "div");
			if (inList) {
				slot.style.listStyle = "none";
			}
			after.add(one);
			one.after(slot);
			many++;
			since = 0;
		});
	}

	/** What the page itself keeps on the screen where a box is: its bars, buttons and dialogs. The part that holds the page's own text isn't one. */
	function kept(box, host) {
		const found = new Set();
		// Closer together than the smallest button.
		const steps = (from, size) => Array.from({ length: Math.ceil(size / STEP) + 1 }, (_, at) => from + Math.min(at * STEP + 1, size - 1));
		for (const x of steps(box.left, box.width)) {
			for (const y of steps(box.top, box.height)) {
				for (const element of document.elementsFromPoint?.(x, y) ?? []) {
					if (host.contains(element)) {
						continue;
					}
					for (let one = element; one && one !== document.documentElement; one = one.parentElement) {
						if (stays(one)) {
							found.add(one);
						}
					}
				}
			}
		}
		return [...found].filter((one) => !one.querySelector("main, [role=main]") && !one.closest("main main")).map((one) => one.getBoundingClientRect());
	}
	/** Whether an element stays where it is as the page scrolls. One that is sticky does once it has reached its edge. */
	function stays(element) {
		const { position, top, bottom } = getComputedStyle(element);
		if (position !== "sticky") {
			return position === "fixed";
		}
		const box = element.getBoundingClientRect();
		return Math.abs(box.top - parseFloat(top)) <= 1 || Math.abs(window.innerHeight - box.bottom - parseFloat(bottom)) <= 1;
	}

	/** The one ad at the edge of this page's window: {id, host, check}. */
	let edge = null;

	/** Keep an ad at the bottom of the window, or in its corner, with a button that closes it. */
	function atEdge({ id, position }, previewing) {
		if (edge?.host.isConnected) {
			edge.check();
			return;
		}
		if (closed.has(id) || here(id)) {
			return;
		}
		const bar = document.createElement("div");
		bar.className = "bar" + (position === "edge:corner" ? " corner" : "");
		const place = document.createElement("div");
		place.className = "place";
		place.append(document.createElement("slot"));
		const page = document.documentElement;
		const padding = page.style.scrollPaddingBottom;
		let shown = false;
		let before = null;
		let due = 0;

		/** Room below the page for the ad, so that its last lines and what the keyboard reaches are never under it. */
		const room = (height) => {
			host.style.height = height + "px";
			page.style.scrollPaddingBottom = height ? height + "px" : padding;
		};
		/** Show it above what the page keeps there, or not at all while there is no room, a dialog is open, or someone types on a phone. */
		const check = () => {
			due = 0;
			if (!shown || !host.isConnected) {
				return;
			}
			paint(host);
			bar.classList.remove("away");
			let up = 0;
			let fits = false;
			for (let looks = 0; looks < 4 && !fits && up <= window.innerHeight * HIGHEST; looks++) {
				bar.style.bottom = up + "px";
				const others = kept(bar.getBoundingClientRect(), host);
				if (others.some(({ height }) => height > window.innerHeight / 2)) {
					break;
				}
				fits = others.length === 0;
				up = fits ? up : window.innerHeight - Math.min(...others.map(({ top }) => top));
			}
			const show = fits && !(typing() && window.matchMedia?.("(pointer: coarse)").matches);
			bar.classList.toggle("away", !show);
			bar.classList.toggle("shown", show);
			room(show ? Math.ceil(bar.getBoundingClientRect().height + up) : 0);
		};
		const soon = () => {
			due = due || setTimeout(check, 150);
		};
		const EVENTS = ["scroll", "resize", "click", "focusin", "focusout", "transitionend"];
		const remove = () => {
			EVENTS.forEach((one) => window.removeEventListener(one, soon));
			const had = host.contains(document.activeElement);
			window.flight.destroySlots?.([slot]);
			room(0);
			host.remove();
			edge = null;
			if (had) {
				before?.focus?.({ preventScroll: true });
			}
		};
		const shut = () => {
			remember(id, previewing);
			remove();
		};

		const slot = slotFor(id);
		bar.append(place, closer(shut));
		const host = hostOf("flight-edge", bar);
		host.append(slot);
		slot.addEventListener("flight:render", () => {
			shown = true;
			check();
		});
		slot.addEventListener("flight:empty", () => {
			shown = false;
			bar.classList.remove("shown");
			room(0);
		});
		host.addEventListener("keydown", (event) => event.key === "Escape" && shut());
		host.addEventListener("focusin", ({ relatedTarget }) => {
			before = relatedTarget && !host.contains(relatedTarget) ? relatedTarget : before;
		});
		EVENTS.forEach((one) => window.addEventListener(one, soon, { passive: true }));
		// After the body, so that no selector of the page counts it.
		page.append(host);
		edge = { host, check: soon };
	}

	let since = 0;
	const armed = new Set();

	/** Show an ad over the page once, when the pointer leaves the window at the top. There is no such moment on a phone, so nothing shows there. */
	function onLeaving({ id }, previewing) {
		if (armed.has(id) || closed.has(id) || here(id)) {
			return;
		}
		armed.add(id);
		since = since || Date.now();
		const page = document.documentElement;
		const leave = ({ clientY, relatedTarget }) => {
			if (relatedTarget || clientY > 0 || Date.now() - since < STAYED || typing() || document.querySelector("dialog[open]")) {
				return;
			}
			page.removeEventListener("mouseleave", leave);
			const left = Date.now();
			const dialog = document.createElement("dialog");
			const slot = slotFor(id);
			const remove = () => {
				window.flight.destroySlots?.([slot]);
				host.remove();
			};
			dialog.append(
				closer(() => dialog.close()),
				document.createElement("slot"),
			);
			dialog.addEventListener("close", () => {
				remember(id, previewing);
				remove();
			});
			// A press beside it closes it too.
			dialog.addEventListener("click", ({ target, clientX, clientY: y }) => {
				const box = dialog.getBoundingClientRect();
				if (target === dialog && (clientX < box.left || clientX > box.right || y < box.top || y > box.bottom)) {
					dialog.close();
				}
			});
			const host = hostOf("flight-leaving", dialog);
			host.append(slot);
			slot.addEventListener("flight:render", () => {
				if (dialog.open) {
					return;
				}
				if (Date.now() - left > LATE) {
					remove();
					return;
				}
				dialog.setAttribute("aria-label", slot.querySelector("flight-message")?.getAttribute("aria-label") ?? "");
				dialog.showModal();
			});
			slot.addEventListener("flight:empty", () => dialog.open || remove());
			page.append(host);
			// Closed, it is never near the screen, so it is asked about at once.
			window.flight.request([slot]);
		};
		page.addEventListener("mouseleave", leave);
	}

	document.currentScript.place = (placement, previewing) => {
		remembered(previewing);
		(/^every/.test(placement.position) ? feed : /^edge/.test(placement.position) ? atEdge : onLeaving)(placement, previewing);
	};
})();
