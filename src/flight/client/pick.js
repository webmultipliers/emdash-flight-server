/**
 * Choosing where a placement goes by clicking on the page itself. flight.js
 * loads this only on a page opened with a link from the admin, and shows no
 * ads there. It changes nothing on the website: it sends the spot to the ad
 * server, where someone approves it (pick.ts).
 *
 * Its own <script> says which server, site and link it is for.
 */
(() => {
	const { server, site, token } = document.currentScript.dataset;
	// flight.js gives these, so that the box is where the ad will be. One kept from before has none.
	const { paragraphsOf = () => [], putAfter = (beside, element) => beside.after(element), spotAfter } = document.currentScript;

	const STYLE = `
		:host { all: initial; display: block; height: 16rem; }
		.bar { position: fixed; inset: auto 0 0; z-index: 2147483647; box-sizing: border-box; max-height: 60vh; overflow: auto; padding: 1rem; background: #14213d; color: #fff; font: 1rem/1.5 system-ui, sans-serif; box-shadow: 0 -0.25rem 1rem #0006; }
		.bar > * { display: block; max-width: 44rem; margin: 0 auto 0.75rem; }
		.bar > :last-child { margin-bottom: 0; }
		.bar > .row { display: flex; flex-wrap: wrap; gap: 0.5rem; padding: 0; border: 0; }
		.bar > .row[hidden] { display: none; }
		legend { padding: 0; margin-bottom: 0.25rem; }
		label { display: flex; gap: 0.4rem; align-items: center; min-height: 2.75rem; margin-right: 0.75rem; }
		label[hidden] { display: none; }
		button { min-height: 2.75rem; padding: 0.5rem 1rem; border: 1px solid #fff; border-radius: 0.375rem; background: transparent; color: #fff; font: inherit; cursor: pointer; }
		button.main { background: #fff; color: #14213d; font-weight: 600; }
		button:disabled { opacity: 0.6; cursor: default; }
		:focus-visible { outline: 3px solid #ffd166; outline-offset: 2px; }
		.frame { position: fixed; z-index: 2147483646; pointer-events: none; box-sizing: border-box; border: 3px solid #d1495b; background: #d1495b26; }
		.frame[hidden] { display: none; }
	`;

	const POSITIONS = { beforebegin: "Before it", afterend: "After it", afterbegin: "Inside it, first", beforeend: "Inside it, last", paragraph: "", every: "" };
	/** How many items of a list are between two ads. Another number is chosen in the admin. */
	const EVERY = 4;
	/** A name someone chose, not one a build tool made: words, without numbers or capitals. */
	const CHOSEN = /^[a-z]{2,}(?:[-_]+[a-z]+)*$/;
	/** Names that say how an element is now, not what it is. */
	const PASSING = /^(?:is|has|js|no)-|^(?:active|current|open|closed|selected|visible|hidden|loaded|loading|show|focus|hover)$/;

	const host = document.createElement("div");
	const root = host.attachShadow({ mode: "open" });
	const frame = document.createElement("div");
	/** Where the ad would go, shown on the page. */
	const sample = document.createElement("div");
	let chosen = null;
	let position = "afterend";
	/** The article the chosen part is a paragraph of, and which one it is, or null. */
	let article = null;
	/** The list the chosen part is an item of, or is in one, and where its first ad goes, or null. */
	let list = null;
	/** The elements inside the chosen one that "Smaller" goes back to. */
	let smaller = [];

	const only = (selector) => document.querySelectorAll(selector).length === 1;

	/** What an element can be called by itself, the most lasting name first. */
	function names(element) {
		const tag = CSS.escape(element.localName);
		const classes = [...element.classList].filter((one) => CHOSEN.test(one) && !PASSING.test(one)).slice(0, 6);
		return [...(CHOSEN.test(element.id) ? [`#${element.id}`] : []), ...classes.map((one) => `${tag}.${one}`), tag];
	}

	/** The element by its place among its own kind. */
	function nth(element) {
		const same = [...element.parentElement.children].filter((one) => one.localName === element.localName);
		return CSS.escape(element.localName) + (same.length > 1 ? `:nth-of-type(${same.indexOf(element) + 1})` : "");
	}

	/** A selector for one element, as short as it can be, so that it fits the site's other pages of the same kind too. */
	function selectorFor(element) {
		if (element === document.body) {
			return "body";
		}
		const own = names(element);
		const alone = own.find(only);
		if (alone) {
			return alone;
		}
		let path = nth(element);
		for (let parent = element.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) {
			for (const outer of names(parent).filter(only)) {
				const found = [...own.map((one) => `${outer} ${one}`), `${outer} > ${path}`].find(only);
				if (found) {
					return found;
				}
			}
			if (parent !== document.body) {
				path = `${nth(parent)} > ${path}`;
			}
		}
		return `body > ${path}`;
	}

	function make(tag, text = "", className = "") {
		const element = document.createElement(tag);
		element.textContent = text;
		element.className = className;
		return element;
	}
	function button(text, onClick, className = "") {
		const element = make("button", text, className);
		element.type = "button";
		element.addEventListener("click", onClick);
		return element;
	}

	const said = make("p", "Click the part of the page that the ad goes next to.");
	said.setAttribute("role", "status");
	const where = make("fieldset", "", "row");
	where.append(make("legend", "Where does the ad go?"));
	for (const [value, label] of Object.entries(POSITIONS)) {
		const choice = make("label");
		const input = make("input");
		input.type = "radio";
		input.name = "position";
		input.value = value;
		input.checked = value === position;
		input.addEventListener("change", () => {
			position = value;
			show();
		});
		choice.append(input, label);
		where.append(choice);
	}
	const inArticle = where.querySelector('[value="paragraph"]').parentElement;
	const inList = where.querySelector('[value="every"]').parentElement;
	inList.lastChild.textContent = `Between the items of this list, after every ${EVERY}`;
	const wider = button("Larger part", () => {
		smaller.push(chosen);
		choose(chosen.parentElement, smaller);
	});
	const narrower = button("Smaller part", () => {
		const back = smaller.pop();
		choose(back, smaller);
	});
	const use = button("Use this spot", send, "main");
	const actions = make("div", "", "row");
	actions.append(use, wider, narrower, button("Stop", stop));

	/** An element that something can be put next to. */
	const usable = (element) => element instanceof Element && element !== document.documentElement && document.body.contains(element) && element !== sample;

	/** The article a paragraph is in: the nearest part of the page that holds it and at least two more. */
	function articleOf(element) {
		const paragraph = element.closest("p");
		for (let parent = paragraph?.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) {
			const number = paragraphsOf(parent).indexOf(paragraph) + 1;
			if (number > 0 && number < 100 && paragraphsOf(parent).length > 2) {
				return spotAfter(parent, number) && { parent, number };
			}
		}
		return null;
	}

	/** The list an element is in: the nearest part of the page that holds a few of the same kind, or that is one itself. */
	function listOf(element) {
		for (let item = element; item?.parentElement && item !== document.body; item = item.parentElement) {
			const parent = item.parentElement;
			const same = [...parent.children].filter((one) => one.localName === item.localName && !one.dataset.flight && one.checkVisibility?.() !== false);
			if (
				same.length > 2 &&
				!/^(?:p|h[1-6]|script|style|link|br|dt|dd|td|th|tr|option|span|a|b|i|em|strong)$/.test(item.localName) &&
				!/^(?:tbody|dl)$/.test(parent.localName)
			) {
				return { parent, item: same[Math.min(EVERY, same.length - 1) - 1] };
			}
		}
		return null;
	}

	function choose(element, inside = []) {
		// The box is a paragraph's neighbour while it is there.
		sample.remove();
		chosen = element;
		smaller = inside;
		where.hidden = actions.hidden = false;
		use.disabled = false;
		// Nothing can go beside the body, or into an image.
		const outside = element !== document.body;
		const holds = !/^(?:img|picture|video|iframe|input|textarea|select|br|hr|svg|canvas|table|ul|ol|tr|tbody)$/.test(element.localName);
		article = articleOf(element);
		inArticle.hidden = !article;
		inArticle.lastChild.textContent = article ? `After paragraph ${article.number}, in every article like this` : "";
		list = listOf(element);
		inList.hidden = !list;
		const allowed = { beforebegin: outside, afterend: outside, afterbegin: holds, beforeend: holds, paragraph: Boolean(article), every: Boolean(list) };
		if (!allowed[position]) {
			position = outside ? "afterend" : "afterbegin";
		}
		for (const input of where.querySelectorAll("input")) {
			input.disabled = !allowed[input.value];
			input.checked = input.value === position;
		}
		wider.disabled = !outside;
		narrower.disabled = smaller.length === 0;
		said.textContent = "The box on the page shows where the ad goes. Move it, click another part, or use this spot.";
		show();
	}

	/** Put the sample where the ad would go. */
	function show() {
		sample.remove();
		sample.style.gridColumn = "";
		if (chosen?.isConnected) {
			if (position === "paragraph") {
				const beside = spotAfter(article.parent, article.number);
				if (beside) {
					putAfter(beside, sample);
				}
			} else if (position === "every") {
				list.item.after(sample);
			} else {
				chosen.insertAdjacentElement(position, sample);
			}
		}
		outline(chosen);
	}

	function outline(element) {
		frame.hidden = !element?.isConnected;
		if (!frame.hidden) {
			const { left, top, width, height } = element.getBoundingClientRect();
			Object.assign(frame.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
		}
	}

	async function ask(body) {
		try {
			const response = await fetch(`${server}/v1/pick`, {
				method: "POST",
				credentials: "omit",
				cache: "no-store",
				referrerPolicy: "no-referrer",
				body: JSON.stringify({ v: 1, site, token, ...body }),
			});
			return await response.json();
		} catch {
			return { ok: false };
		}
	}

	async function send() {
		if (!chosen.isConnected) {
			use.disabled = true;
			said.textContent = "That part of the page has changed. Click it again.";
			outline(null);
			return;
		}
		// Named without the sample, which isn't there on a real page.
		sample.remove();
		const inside = { paragraph: () => [article.parent, `paragraph:${article.number}`], every: () => [list.parent, `every:${EVERY}`] };
		const [element, spot] = inside[position]?.() ?? [chosen, position];
		const selector = selectorFor(element);
		show();
		use.disabled = true;
		said.textContent = "Sending…";
		const { ok } = await ask({ selector, position: spot, page: window.location.pathname });
		if (!ok) {
			use.disabled = false;
			said.textContent = "It couldn’t be sent. The link may have ended: make a new one in the ad server.";
			return;
		}
		quiet();
		where.remove();
		actions.replaceChildren(button("Close", stop, "main"));
		said.textContent = "Sent. Go back to the ad server to approve this spot. Nothing on your website changes until you do.";
	}

	const ours = (event) => event.composedPath().includes(host);
	const over = (event) => {
		if (!ours(event) && usable(event.target)) {
			outline(event.target);
		}
	};
	/** A click chooses, and does nothing else: no link opens and nothing is sent. */
	const pick = (event) => {
		if (ours(event)) {
			return;
		}
		event.preventDefault();
		event.stopImmediatePropagation();
		if (event.type === "click" && usable(event.target)) {
			choose(event.target);
		}
	};
	const again = () => outline(chosen);
	const leave = (event) => event.key === "Escape" && stop();
	const CLICKS = ["click", "auxclick", "dblclick", "pointerdown", "pointerup", "mousedown", "mouseup", "submit"];

	function quiet() {
		CLICKS.forEach((one) => window.removeEventListener(one, pick, true));
		window.removeEventListener("pointerover", over, true);
	}
	/** Leave the page as it was. */
	function stop() {
		quiet();
		window.removeEventListener("scroll", again, true);
		window.removeEventListener("resize", again);
		window.removeEventListener("keydown", leave, true);
		sample.remove();
		host.remove();
	}

	function style(target) {
		try {
			// A shared stylesheet works under a strict content security policy.
			const sheet = new CSSStyleSheet();
			sheet.replaceSync(STYLE);
			target.adoptedStyleSheets = [sheet];
		} catch {
			target.append(make("style", STYLE));
		}
	}

	async function start() {
		const bar = make("section", "", "bar");
		bar.setAttribute("aria-label", "Choose a spot for an ad");
		style(root);
		frame.className = "frame";
		frame.hidden = true;
		root.append(frame, bar);
		// After the body, so that no selector counts it, with room below the page for the bar.
		document.documentElement.append(host);
		sample.textContent = "Your ad goes here";
		// Set this way, it works under a strict content security policy too.
		sample.style.cssText =
			"box-sizing: border-box; min-height: 5rem; margin: 0.5rem 0; padding: 1.5rem; border: 3px dashed #d1495b; background: #fff3f4; color: #14213d; font: 600 1rem/1.5 system-ui, sans-serif; text-align: center;";

		const { ok, name } = await ask({});
		if (!ok) {
			bar.append(make("p", "This link has ended, or it isn’t for this website. Make a new one in the ad server."), button("Close", stop, "main"));
			return;
		}
		where.hidden = true;
		wider.disabled = narrower.disabled = use.disabled = true;
		bar.append(make("strong", `Choose a spot for “${name}”`), said, where, actions);
		CLICKS.forEach((one) => window.addEventListener(one, pick, true));
		window.addEventListener("pointerover", over, true);
		window.addEventListener("scroll", again, true);
		window.addEventListener("resize", again);
		window.addEventListener("keydown", leave, true);
	}
	start();
})();
