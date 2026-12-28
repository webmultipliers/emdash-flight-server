/**
 * Flight's script: finds a site's placements, asks what each shows, and draws
 * it: words as text, pictures from the server, and an ad with HTML of its own
 * only in a sandboxed frame. It decides nothing, and is never told what else could have run.
 * It sets no cookies. The one thing it keeps on a reader's device is what the
 * reader pressed: the sponsors they asked not to see on this website, where the
 * site lets them (unwanted). It asks for no consent: it reads what the site's
 * own consent tool was told, and says no more than whom that lets in (consent).
 *
 * Served as /<site>/flight.js with the site's own settings written in. A page
 * marks its slots (data-flight), or defines them with window.flight:
 * docs/implementation.md.
 */
(() => {
	const config = __FLIGHT_CONFIG__;
	// The script may be on a page twice. The first one does the work.
	if (window.flight?.site) {
		return;
	}
	window.flight = { cmd: [], ...window.flight, site: config.site };

	/** How long a decision may take before its placements close, and what draws the larger ads before their slots do, in milliseconds. */
	const TIME_LIMIT = 3000;
	/** How long half a message must stay in view to count as seen. */
	const SEEN_AFTER = 1000;
	/** How long what was served waits for seen, so that both are one request, in milliseconds. */
	const TOGETHER = 30000;
	/** The longest a message's time in view is measured, where the site counts it. */
	const MOST_TIME = 10000;
	/** The most placements one request asks about. */
	const MOST = 20;

	/** How long the page must rest after a change before it is looked at again. */
	const REST = 100;
	const MOST_KEYS = 40;
	/** How long an HTML ad may take to show, in milliseconds. */
	const FRAME_LIMIT = 10000;
	/** How long after a page loads in its frame it has to say that it is still the ad. */
	const FRAME_ANSWER = 1500;
	/** The tallest an HTML ad without a size may make itself, in pixels. */
	const TALLEST = 1200;
	/** What a showing owes while nobody could see its page. */
	const UNSEEN = -1;
	/** How often an HTML ad that the keyboard was in is looked at again: a frame doesn't say when it left. */
	const LOOK_BACK = 60000;

	const EVENTS = ["served", "seen", "click"];

	const STYLE = `
		:host { display: block; font: var(--flight-font, inherit); color: var(--flight-color, inherit); }
		.box { padding: var(--flight-padding, 0.75em 1em); border: var(--flight-border, 1px solid currentColor); background: var(--flight-background, transparent); line-height: 1.5; }
		.preview { display: block; margin-bottom: 0.5em; padding: 0.25em 0.5em; background: #ffe08a; color: #000; }
		.label, .notice { display: block; font-size: 0.8em; color: var(--flight-label-color, inherit); }
		button.label { padding: 0; border: 0; background: none; font-family: inherit; text-align: inherit; cursor: pointer; }
		button.label::after { content: "i"; display: inline-block; box-sizing: border-box; width: 1.25em; height: 1.25em; margin-inline-start: 0.375em; border: 1px solid; border-radius: 50%; font: italic bold 0.75em/1.1 Georgia, serif; text-align: center; vertical-align: 0.1em; }
		.ad { display: flex; flex-wrap: wrap; gap: 0.75em 1em; margin-top: 0.25em; }
		.picture { position: relative; flex: 1 1 10em; max-width: var(--flight-image-width, 20em); }
		.picture img { display: block; width: 100%; height: auto; aspect-ratio: 1.91; object-fit: cover; }
		.picture a { position: absolute; inset: 0; }
		.words { flex: 2 1 12em; min-width: 0; }
		.words > * { display: block; }
		.icon { width: 1.25em; height: 1.25em; margin-right: 0.4em; object-fit: cover; vertical-align: middle; }
		a { color: var(--flight-link-color, inherit); }
		.box.banner { padding: 0; border: 0; background: none; }
		.banner a { display: block; width: fit-content; max-width: 100%; }
		.banner img { display: block; max-width: 100%; height: auto; }
		.notice a { display: inline; color: inherit; font-weight: bold; }
		.frame { display: block; max-width: 100%; border: 0; color-scheme: light; }
	`;

	/** What each placement shows: {token, creative's element, when it was drawn, events counted, steps told, whether served is still to be sent, due}. */
	const showings = new Map();
	const waiting = new Set();
	/** Each placement found, and what it is: its name and keys, the address it was asked about at, and the listed words found there. */
	const known = new WeakMap();
	/** The elements a placement was already put next to. */
	const anchors = new WeakSet();
	/** What the page set with flight.setConfig(). Load is lazy, now or manual, and consent and ads are true or false where the page says so itself. */
	const settings = { targeting: {}, load: "lazy" };
	let looking = 0;
	let busy = false;
	let timer = 0;

	/** The keys in a list separated by spaces. */
	const read = (list) => list.split(/\s+/).filter(Boolean).slice(0, MOST_KEYS);

	const addresses = config.pages.map(([key, path, query]) => [key, new RegExp(path), Object.entries(query).map(([name, value]) => [name, new RegExp(value)])]);

	/** Which of the site's listed addresses this page is at. The address itself stays here. */
	function places() {
		const { pathname, search } = window.location;
		const asked = new URLSearchParams(search);
		return addresses
			.filter(([, path, query]) => path.test(pathname) && query.every(([name, value]) => asked.has(name) && value.test(asked.get(name))))
			.map(([key]) => key);
	}

	/** Targeting as it is sent: { topic: [ 'Home cooking' ] } is topic:home-cooking. */
	const pairs = (targeting) =>
		Object.entries(targeting).flatMap(([key, values]) =>
			[values]
				.flat()
				.filter((value) => value !== null && value !== undefined)
				.map((value) =>
					[key, value]
						.map((one) =>
							String(one)
								.toLowerCase()
								.trim()
								.replace(/[^a-z0-9_-]+/g, "-"),
						)
						.join(":"),
				),
		);
	const kind = (pair) => pair.split(":")[0];

	/** Text without accents and case. */
	const plain = (text) =>
		text
			.normalize("NFD")
			.replace(/[\u0300-\u036f]/g, "")
			.normalize("NFC")
			.toLowerCase();
	/** Reads something once for everyone who asks in the same moment, because a page with many slots settles all at once. */
	function shared(read) {
		let has = false;
		let kept;
		return () => {
			if (!has) {
				has = true;
				queueMicrotask(() => {
					has = false;
				});
				kept = read();
			}
			return kept;
		};
	}
	const finders = (config.words ?? []).map(([key, pattern]) => [key, new RegExp(pattern, "gu")]);
	let wrote;
	let said = [];
	/** Which of the site's listed words this page is about: one in its title, or twice in its text. The text stays here. */
	const words = shared(() => {
		if (finders.length === 0) {
			return said;
		}
		const main = document.querySelector("main, [role=main]") ?? document.querySelector("article") ?? document.body;
		const now = document.title + "\n" + main.textContent;
		if (now !== wrote) {
			wrote = now;
			const [title, text] = [document.title, main.textContent].map(plain);
			said = finders.filter(([, word]) => title.search(word) >= 0 || (text.match(word) ?? []).length > 1).map(([key]) => key);
		}
		return said;
	});

	const topics = new Set(config.topics ?? []);
	let tagged;
	let filed = [];
	/** Names as they are written for search engines: a list with commas, several, or a term with a name. */
	const names = (value) => [value].flat().flatMap((one) => (typeof one === "string" ? one.split(",") : one?.name ? names(one.name) : []));
	/** The tags in a page's structured data, but for those of other articles it lists. */
	const tags = (node) =>
		node === null || typeof node !== "object"
			? []
			: Object.entries(node).flatMap(([key, value]) =>
					["articleSection", "keywords"].includes(key) ? names(value) : ["itemListElement", "blogPost", "hasPart"].includes(key) ? [] : tags(value),
				);
	/** Which of the site's listed topics are among the tags this page has for search engines. The others stay here. */
	const filedUnder = shared(() => {
		if (topics.size === 0) {
			return filed;
		}
		const said = [...document.querySelectorAll('meta[property="article:section"], meta[property="article:tag"], meta[name="keywords" i]')].map(
			(one) => one.content,
		);
		const data = [...document.querySelectorAll('script[type^="application/ld+json" i]')].map((one) => one.textContent);
		const now = JSON.stringify([said, data]);
		if (now !== tagged) {
			tagged = now;
			for (const text of data) {
				try {
					said.push(...tags(JSON.parse(text)));
				} catch {
					// Search engines can't read it either.
				}
			}
			const found = names(said).map((name) =>
				plain(name)
					.replace(/[^a-z0-9_]+/g, "-")
					.replace(/^[-_]+|-+$/g, ""),
			);
			filed = [...topics].filter((topic) => found.includes(topic)).map((topic) => `topic:${topic}`);
		}
		return filed;
	});

	/** What a request says about its page: the addresses it is at and its targeting. A slot's own value for a key replaces the page's. */
	function keys(element) {
		return [...told(element), ...words()].slice(0, MOST_KEYS);
	}
	/** The same without the words in its text, which can change as someone reads. */
	function told({ dataset }) {
		const own = read(dataset.flightTargeting ?? "");
		const page = [...read(document.querySelector('meta[name="flight-targeting"]')?.content ?? ""), ...pairs(settings.targeting)];
		// A page that says its topics itself knows better, also where it says that it has none.
		if (!("topic" in settings.targeting) && !page.some((pair) => kind(pair) === "topic")) {
			page.push(...filedUnder());
		}
		return [...places(), ...page.filter((pair) => !own.some((one) => kind(one) === kind(pair))), ...own];
	}

	/** The sizes a placement takes that its slot has room for, and allows. */
	function sizes(element) {
		const room = element.clientWidth || element.parentElement?.clientWidth || 0;
		const { sizes: all = [], position } = config.placements.find(({ id }) => id === element.dataset.flight) ?? {};
		const own = element.dataset.flightSizes;
		// At the edge of the window an ad takes a third of its height at most.
		const tall = /^edge/.test(position) ? window.innerHeight * 0.3 : Infinity;
		return all.filter((size) => parseInt(size, 10) <= room && Number(size.split("x")[1]) <= tall && (own === undefined || read(own).includes(size)));
	}

	/** By the width of the window. */
	function device() {
		return window.innerWidth < 768 ? "phone" : window.innerWidth <= 1024 ? "tablet" : "desktop";
	}

	/** How the reader got here, by a kind of website and never its address. */
	function source() {
		if (!document.referrer) {
			return "direct";
		}
		const { hostname } = new URL(document.referrer);
		const same = [hostname, window.location.hostname].map((host) => host.replace(/^www\./, ""));
		return same[0] === same[1] ? "site" : (config.visit.source.find(([, hosts]) => new RegExp(hosts).test(hostname))?.[0] ?? "link");
	}
	/** What else a question says about the visit: only what an ad of this site is chosen by. */
	function visit() {
		const { language, less, source: came } = config.visit;
		return {
			...(language && { language: document.documentElement.lang.toLowerCase().split("-")[0] }),
			...(came && { source: source() }),
			...(less && { less: navigator.connection?.saveData === true || window.matchMedia("(prefers-reduced-data: reduce)").matches }),
		};
	}

	/** Where this browser keeps the sponsors its reader asked not to see on this website. */
	const HIDDEN = "flight:hidden";
	const MOST_HIDDEN = 30;
	/** Those sponsors, each with the name the server gave for it and the one the reader saw. Read only where the site lets readers hide one. */
	let unwanted = [];
	if (config.why) {
		try {
			const kept = JSON.parse(window.localStorage.getItem(HIDDEN)) ?? [];
			unwanted = kept.filter((one) => typeof one?.code === "string" && typeof one.name === "string").slice(0, MOST_HIDDEN);
		} catch {
			// A browser that keeps nothing hides them until the page goes.
		}
	}
	/** Remember another list of them. */
	function keep(list) {
		unwanted = list.slice(-MOST_HIDDEN);
		try {
			if (unwanted.length > 0) {
				window.localStorage.setItem(HIDDEN, JSON.stringify(unwanted));
			} else {
				window.localStorage.removeItem(HIDDEN);
			}
		} catch {
			// As above.
		}
	}
	/** Remember another list, and ask again for the ads of the ones in it. */
	function hide(list) {
		keep(list);
		const gone = [...showings].filter(([, showing]) => unwanted.some((one) => one.code === showing.code)).map(([element]) => element);
		if (gone.length > 0) {
			api.request(gone);
		}
	}

	/** What each consent tool of the page said last, by the name of its function: null until it says something. */
	const heard = {};
	/** Hear what the page's consent tools were told, now and whenever that changes. One can come later than this script. */
	function listen() {
		for (const [tool, ...version] of [["__tcfapi", 2], ["__gpp"]]) {
			if (tool in heard || typeof window[tool] !== "function") {
				continue;
			}
			heard[tool] = null;
			const hear = (data) => {
				heard[tool] = data?.pingData ?? data;
				answered();
			};
			try {
				window[tool]("addEventListener", ...version, hear);
			} catch {
				// A tool that fails has said nothing, so nobody is let in.
			}
		}
	}

	/** Whom an answer lets in: any company or some of them, and whether it is a yes to ads at all. */
	const ALL = { any: true, some: [], ads: true };
	const NOBODY = { any: false, some: [], ads: false };
	/** Tools write a list as numbers, as a yes or no for each in turn, or by number. */
	const has = (list, number) =>
		Array.isArray(list) && typeof list[0] !== "boolean" ? list.includes(number) : list?.[Array.isArray(list) ? number - 1 : number] === true;
	/** TCF: storing on the device and simple ads, 1 and 2 of its purposes, and then each company by its number. */
	function allowed(purposes, companies) {
		const said = (lists, number) => lists.some((list) => has(list, number));
		return said(purposes, 1) && said(purposes, 2) ? { any: false, some: (config.consent ?? []).filter((one) => said(companies, one)), ads: true } : NOBODY;
	}
	/** What each tool's words come to, or null while it waits for the reader. */
	const READ = {
		__tcfapi(data) {
			if (data?.gdprApplies === false) {
				return ALL;
			}
			return data?.gdprApplies && ["tcloaded", "useractioncomplete"].includes(data.eventStatus)
				? allowed([data.purpose?.consents], [data.vendor?.consents])
				: null;
		},
		__gpp(ping) {
			if (ping?.signalStatus !== "ready") {
				return null;
			}
			const { applicableSections = [], parsedSections = {} } = ping;
			// -1 says that no law it knows is in force.
			if (applicableSections.includes(-1)) {
				return ALL;
			}
			const sections = (name) => [parsedSections[name] ?? []].flat();
			const answers = applicableSections
				.filter((one) => one > 0)
				.map((one) => {
					const parts =
						one === 2
							? sections("tcfeuv2")
							: one === 5
								? sections("tcfcav1")
								: Object.keys(parsedSections)
										.filter((name) => /^us/.test(name))
										.flatMap(sections);
					if (parts.length === 0) {
						return null;
					}
					if (one === 2 || one === 5) {
						const [its] = parts;
						return allowed(
							[its.PurposeConsents, its.PurposeConsent, its.PurposesExpressConsent, its.PurposesImpliedConsent],
							[its.VendorConsents, its.VendorConsent, its.VendorExpressConsent, its.VendorImpliedConsent],
						);
					}
					// In the United States a reader says no: to selling or sharing what is known of them, or to ads made for them.
					const out = parts.some(
						(its) => its.Gpc === true || its.OptOutSale === "Y" || [its.SaleOptOut, its.SharingOptOut, its.TargetedAdvertisingOptOut].includes(1),
					);
					return out ? { ...NOBODY, ads: true } : ALL;
				});
			return answers.length === 0 || answers.includes(null) ? null : answers.reduce(both);
		},
	};
	/** Two answers together let in only whom both do. */
	function both(one, other) {
		const some = (config.consent ?? []).filter((company) => [one, other].every((each) => each.any || each.some.includes(company)));
		return { any: one.any && other.any, some, ads: one.ads && other.ads };
	}
	/** Whom the reader lets in so far, by the page's own word or its consent tools', or null when there is neither. */
	function consent() {
		if (typeof settings.consent === "boolean") {
			return settings.consent ? ALL : NOBODY;
		}
		listen();
		const answers = Object.keys(heard).map((tool) => READ[tool](heard[tool]));
		return answers.length === 0 ? null : answers.includes(null) ? NOBODY : answers.reduce(both);
	}
	/** The same as it is sent: any, none for a page without a tool, no, or the companies by number. */
	function word() {
		const its = consent();
		return navigator.globalPrivacyControl ? "no" : its === null ? "none" : its.any ? "any" : its.some.length > 0 ? its.some : "no";
	}
	/** Whether the page may ask for ads now. Only a site that waits for a yes has it any other way. */
	const may = () => !config.wait || previewing !== undefined || consent()?.ads === true;

	/** Whether this page shows no ads, such as to a member. The page says so, and the server is told nothing. A preview link still shows its ad. */
	const adFree = () =>
		previewing === undefined && (settings.ads === undefined ? document.querySelector('meta[name="flight-ads"]')?.content === "off" : !settings.ads);

	/** Until a tool says anything, an ad with code of its own can show. So a first answer can let fewer in, too. */
	let last = ALL;
	/** An answer came or changed. One that lets fewer in takes the ads with code of their own away, and asks again. */
	function answered() {
		// One that is open again, or still changes, has said nothing new yet.
		if (settings.consent === undefined && Object.keys(heard).some((tool) => READ[tool](heard[tool]) === null)) {
			return;
		}
		const now = consent();
		const before = last;
		last = now ?? ALL;
		const fewer = now && ((before.any && !now.any) || before.some.some((one) => !now.any && !now.some.includes(one)));
		const gone = [...showings].filter(([, showing]) => (config.wait && !may()) || (config.consent && fewer && showing.about.format === "html"));
		if (gone.length > 0) {
			api.request(gone.map(([element]) => element));
		}
		work();
	}

	function ask(element) {
		return { id: element.dataset.flight, token: showings.get(element)?.token, keys: keys(element), sizes: sizes(element) };
	}

	/** The link from the admin this page was opened with, to preview an ad or to pick a spot, taken out of the address so that it isn't shared by accident. */
	function opened() {
		const [, what, token] = /^#flight-(preview|pick)=([0-9a-f.-]+)$/.exec(window.location.hash) ?? [];
		if (token) {
			window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
		}
		return { [what]: token };
	}
	const { preview: previewing, pick: picking } = opened();

	/** Let someone click where a placement goes. The page shows no ads meanwhile, so nothing is counted. */
	function choose() {
		const picker = document.createElement("script");
		Object.assign(picker.dataset, { server: config.server, site: config.site, token: picking });
		Object.assign(picker, { paragraphsOf, putAfter, spotAfter });
		picker.referrerPolicy = "no-referrer";
		picker.src = config.server + "/v1/pick.js";
		document.head.append(picker);
	}
	/** Which of the website's own ads opened this page, as its link says, and what was reached here so far. It is the same for every reader. */
	const from = new URLSearchParams(window.location.search).get("flight-from");
	const reached = new Set();
	let previewed;
	/** What a sponsor is still typing, by placement (client/draft.js). */
	let drafted;
	/** Whether the console was told that the server refused this page. */
	let refused = false;

	/** What a preview link shows: the same creative in every placement. A link that has ended shows nothing. */
	async function preview(elements) {
		previewed =
			previewed ??
			fetch(config.server + "/v1/preview", {
				method: "POST",
				credentials: "omit",
				cache: "no-store",
				referrerPolicy: "no-referrer",
				body: JSON.stringify({ v: 1, site: config.site, token: previewing }),
			})
				.then((response) => response.json())
				.catch(() => null);
		const shown = await previewed;
		if (shown?.draft) {
			drafted =
				drafted ??
				load("draft").then(
					({ draft }) => draft({ server: config.server, from: shown.from, token: previewing }),
					() => ({}),
				);
			const its = await drafted;
			return { again: 86400, placements: elements.map((element) => its[element.dataset.flight] ?? {}) };
		}
		return shown?.ok === true ? { again: 86400, placements: elements.map(() => ({ format: shown.format, fields: shown.fields })) } : null;
	}

	/** Ask what some placements show, within the time limit. A late answer is no answer. */
	async function decide(elements) {
		const stop = new AbortController();
		const limit = setTimeout(() => stop.abort(), TIME_LIMIT);
		// An app that swaps pages in place takes slots out: their ads are beside nothing any more.
		const others = [...showings].filter(([element]) => element.isConnected && !elements.includes(element));
		try {
			const response = await fetch(config.server + "/v1/decide", {
				method: "POST",
				credentials: "omit",
				cache: "no-store",
				referrerPolicy: "no-referrer",
				signal: stop.signal,
				body: JSON.stringify({
					v: 1,
					site: config.site,
					device: device(),
					...(config.visit && { visit: visit() }),
					placements: elements.map(ask),
					shown: others.map(([, showing]) => showing.token),
					...(config.consent && { consent: word() }),
					...automated,
					...(unwanted.length > 0 && { hidden: unwanted.map((one) => one.code) }),
				}),
			});
			const answer = await response.json();
			if (answer.ok !== true && !refused) {
				refused = true;
				console.warn(
					`Flight: the ad server refused this page, so it shows no ads. Check that ${window.location.host} is one of the site’s domains there, and that the site is on.`,
				);
			}
			return answer.ok === true && answer.placements.length === elements.length ? answer : null;
		} catch {
			return null;
		} finally {
			clearTimeout(limit);
		}
	}

	/** What a browser that a program runs says of itself, by the WebDriver standard. */
	const automated = navigator.webdriver === true && { automated: true };

	/** Send everything that has happened to a showing so far, and what a reader did in it, such as pressing its second card. A preview counts nothing, and neither does a thank-you. */
	function count(showing, event, act, to = "count") {
		if (!showing.token || showing.about.format === "thanks") {
			return;
		}
		clearTimeout(showing.owed);
		showing.owed = 0;
		// A click before the second in view is up was still seen.
		const events = EVENTS.slice(0, EVENTS.indexOf(event) + 1);
		if (events.every((one) => showing.events.has(one)) && (!act || showing.acts.has(act))) {
			return;
		}
		// The server may refuse a click this soon after its answer, so it isn't kept as counted: what comes later is sent again.
		const early = (event === "click" || act) && Date.now() - showing.drawn < SEEN_AFTER;
		// How long it has been in view, with the message that says it was seen.
		const timed = showing.since && !early && !showing.events.has("seen") && events.includes("seen");
		const time = timed ? Math.max(1, Math.floor(Math.min(MOST_TIME, Date.now() - showing.since) / 1000)) : 0;
		(early ? ["served"] : events).forEach((one) => showing.events.add(one));
		if (act && !early) {
			showing.acts.add(act);
		}
		return fetch(config.server + "/v1/" + to, {
			method: "POST",
			keepalive: true,
			credentials: "omit",
			referrerPolicy: "no-referrer",
			body: JSON.stringify({
				v: 1,
				token: showing.token,
				events: [...new Set([...showing.events, ...events])],
				...(time && { time }),
				...(act && { act }),
				...automated,
			}),
		}).catch(() => {});
	}

	/** Whether someone can see the page: not in a tab behind another, nor loaded ahead by the browser. */
	const open = () => document.visibilityState === "visible";
	/** Count that a message was served: with what comes next, or alone after a while, or when it or the page goes. One drawn on a page nobody sees waits until someone does. */
	function owe(showing) {
		showing.owed = open() ? setTimeout(() => count(showing, "served"), TOGETHER) : UNSEEN;
	}
	// One that was seen and is still timed says so now.
	const settle = (showing) => (showing?.since && !showing.events.has("seen") ? count(showing, "seen") : showing?.owed > 0 && count(showing, "served"));
	const settleAll = () => showings.forEach(settle);

	/** Tell the page about a step: request, render, empty, seen or click. */
	function tell(element, step, detail) {
		element.dispatchEvent(new CustomEvent("flight:" + step, { bubbles: true, detail: { placement: element.dataset.flight, element, ...detail } }));
	}

	/** Count what happened and tell the page, the first time. A preview does neither. */
	function happened(showing, event, act) {
		count(showing, event, act);
		if (showing.token && !showing.told.has(event)) {
			showing.told.add(event);
			tell(showing.element, event, showing.about);
		}
	}

	/** Watch a message until half of it has been in view, in a visible tab, for one second. */
	function watch(showing) {
		let visible = false;
		let second = 0;
		const check = () => {
			if (visible && document.visibilityState === "visible") {
				second = second || setTimeout(done, SEEN_AFTER);
			} else if (showing.since) {
				// It was seen, and now it is out of view: that is how long it stayed.
				sent();
			} else {
				clearTimeout(second);
				second = 0;
			}
		};
		const observer = new IntersectionObserver(
			(entries) => {
				const { intersectionRect, boundingClientRect } = entries[entries.length - 1];
				// Half of its area, cut off at the sides or not. One larger than the screen needs to fill half of the screen.
				const whole = Math.min(boundingClientRect.width, window.innerWidth) * Math.min(boundingClientRect.height, window.innerHeight);
				visible = whole > 0 && intersectionRect.width * intersectionRect.height >= whole / 2;
				check();
			},
			{ threshold: Array.from({ length: 21 }, (_, step) => step / 20) },
		);
		showing.unwatch = () => {
			clearTimeout(second);
			observer.disconnect();
			document.removeEventListener("visibilitychange", check);
		};
		const sent = () => {
			showing.unwatch();
			happened(showing, "seen");
		};
		/** Seen. Where the site counts how long, the page hears it now and the server once it leaves view, or after a while. */
		const done = () => {
			if (!config.time || !showing.token) {
				sent();
				return;
			}
			showing.since = Date.now() - SEEN_AFTER;
			showing.told.add("seen");
			tell(showing.element, "seen", showing.about);
			second = setTimeout(sent, MOST_TIME - SEEN_AFTER);
		};
		document.addEventListener("visibilitychange", check);
		observer.observe(showing.message);
	}

	function make(tag, text, className) {
		const element = document.createElement(tag);
		element.textContent = text;
		if (className) {
			// A site styles each by its name: flight-message::part(box).
			element.className = className;
			element.setAttribute("part", className);
		}
		return element;
	}

	/** A color's lightness from 0 to 1, or null when it lets through what is behind it. */
	function lightness(color) {
		const [one = 0, two = 0, three = 0, alpha = 1] = (color.replace(/^color\(\S+/, "").match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
		if (alpha < 0.5) {
			return null;
		}
		const mixed = 0.3 * one + 0.59 * two + 0.11 * three;
		return /^ok/.test(color) ? one : /^l/.test(color) ? one / 100 : /^rgb/.test(color) ? mixed / 255 : mixed;
	}
	/** Whether what is really behind an element is dark, whatever the reader's device is set to: many sites have no dark version. */
	function onDark(element) {
		for (let one = element; one; one = one.parentElement ?? one.getRootNode().host) {
			const light = lightness(getComputedStyle(one).backgroundColor);
			if (light !== null) {
				return light < 0.5;
			}
		}
		// Nothing is painted, so it is the browser's own page, which is dark where its words are light.
		return lightness(getComputedStyle(document.documentElement).color) > 0.5;
	}
	/** Give each picture that has one for dark pages the right one, now and whenever the page changes its colors. */
	const dress = (root) => root.querySelectorAll("img").forEach((image) => image.dress?.());
	let dressing = 0;
	function redress() {
		clearTimeout(dressing);
		dressing = setTimeout(() => showings.forEach(({ message }) => dress(message.shadowRoot)), REST);
	}
	let minding = false;
	function mind() {
		if (minding) {
			return;
		}
		minding = true;
		window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener("change", redress);
		const colors = new MutationObserver(redress);
		[document.documentElement, document.body].forEach((one) => colors.observe(one, { attributes: true }));
		// A page can fade from one to the other.
		document.body.addEventListener("transitionend", ({ propertyName }) => propertyName === "background-color" && redress());
	}

	/** A picture from the server, with another one for a dark page or none. One that can't be loaded leaves the words. One for `later` waits for its start(). */
	function picture(key, alt, onError, dark, later) {
		const image = document.createElement("img");
		const show = (one) => {
			image.shows = one;
			image.src = one.startsWith("blob:") ? one : config.server + "/v1/image/" + encodeURIComponent(one);
		};
		image.alt = alt;
		image.decoding = "async";
		image.referrerPolicy = "no-referrer";
		image.addEventListener("error", () => {
			if (image.shows === key) {
				(onError ?? (() => image.remove()))();
			} else {
				dark = key;
				show(key);
			}
		});
		const start = () => {
			if (!dark) {
				show(key);
				return;
			}
			mind();
			// Which one it is can only be told once it is on the page.
			image.dress = () => {
				const now = onDark(image) ? dark : key;
				if (now !== image.shows) {
					show(now);
				}
			};
		};
		if (later) {
			image.start = () => {
				start();
				image.dress?.();
			};
		} else {
			start();
		}
		return image;
	}

	/** A message's one line: who, what and the link. */
	function textAd({ sponsored, desc }, link) {
		const line = document.createDocumentFragment();
		line.append(make("strong", sponsored, "sponsor"), " ", make("span", desc, "desc"), " ", link);
		return line;
	}

	/** The picture beside the words, or above them where there is no room. */
	function imageAd({ sponsored, title, desc, img, alt, icon, dark }, link) {
		const ad = make("div", "", "ad");
		const frame = make("div", "", "picture");
		// The picture goes where the link does, by a second link over it. The keyboard and screen readers have the first one, and the picture's description.
		const over = document.createElement("a");
		over.href = link.href;
		over.rel = link.rel;
		over.tabIndex = -1;
		over.setAttribute("aria-hidden", "true");
		frame.append(
			picture(img, alt, () => frame.remove(), dark),
			over,
		);
		const by = make("span", sponsored, "sponsor");
		if (icon) {
			const mark = picture(icon, "");
			mark.className = "icon";
			mark.setAttribute("part", "icon");
			by.prepend(mark);
		}
		const words = make("div", "", "words");
		words.append(by, make("strong", title, "title"), ...(desc ? [make("span", desc, "desc")] : []), link);
		ad.append(frame, words);
		return ad;
	}

	/** A picture in its own size, or narrower where there is less room. draw() waits for it. */
	function bannerAd({ img, alt, size, dark }, link) {
		const image = picture(img, alt, () => image.failed?.(), dark);
		if (size) {
			[image.width, image.height] = size.split("x").map(Number);
		}
		link.append(image);
		return link;
	}

	/**
	 * An ad with its own HTML, in a frame it can't leave: it has no cookies, can't
	 * reach the page, and moves it only when a reader clicks. The link is after the #, so
	 * it is sent to no server. run() waits for it.
	 */
	function htmlAd({ code, alt, url, size }) {
		const frame = document.createElement("iframe");
		frame.className = "frame";
		frame.setAttribute("part", "frame");
		frame.setAttribute("sandbox", "allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-top-navigation-by-user-activation");
		frame.setAttribute("scrolling", "no");
		frame.referrerPolicy = "no-referrer";
		frame.title = alt || config.label;
		const [width, height] = size ? size.split("x") : ["100%", "150"];
		Object.assign(frame, { width, height });
		frame.src = config.server + "/v1/html/" + code + "#?clickTag=" + encodeURIComponent(url) + choice();
		return frame;
	}

	/** What the reader chose, in the consent tools' own strings, for a tag that asks for it. It is after the #, so this server never gets it. */
	function choice() {
		listen();
		const { gdprApplies, tcString } = heard.__tcfapi ?? {};
		const { gppString, applicableSections } = heard.__gpp ?? {};
		return Object.entries({
			gdpr: gdprApplies === undefined ? "" : Number(gdprApplies),
			gdpr_consent: tcString,
			gpp: gppString,
			gpp_sid: applicableSections?.filter((one) => one > 0).join(),
		})
			.filter(([, value]) => value !== undefined && value !== "")
			.map(([name, value]) => `&${name}=${encodeURIComponent(value)}`)
			.join("");
	}

	/** Listen to an HTML ad: that it is there, its height, and clicks. gone() is called when it doesn't come, or leaves for another page. */
	function run(showing, frame, size, drawn, gone) {
		let loaded = 0;
		let ready = 0;
		const limit = setTimeout(() => ready === 0 && gone(), FRAME_LIMIT);
		const hear = ({ source, data }) => {
			if (!source || source !== frame.contentWindow || data?.flight !== 1) {
				return;
			}
			if (data.step === "ready" && ++ready === 1) {
				drawn();
			}
			if (data.step === "height" && !size && data.height > 0) {
				frame.height = Math.min(TALLEST, Math.ceil(data.height));
			}
			// The ad says itself that it was clicked. On a page where nobody pressed anything yet, in it or around it, that can't be.
			if (data.step === "click" && ready > 0 && navigator.userActivation?.hasBeenActive !== false) {
				happened(showing, "click");
			}
		};
		frame.addEventListener("load", () => {
			const now = ++loaded;
			setTimeout(() => showing.frame === frame && ready < now && gone(), FRAME_ANSWER);
		});
		window.addEventListener("message", hear);
		showing.frame = frame;
		showing.stop = () => {
			clearTimeout(limit);
			window.removeEventListener("message", hear);
			showing.frame = null;
		};
	}

	const loading = {};
	/** A script of the server's that few pages need, once. What it brings is on its element. One that didn't come is asked for again the next time. */
	function load(name) {
		loading[name] =
			loading[name] ??
			new Promise((loaded, failed) => {
				const script = document.createElement("script");
				script.referrerPolicy = "no-referrer";
				script.src = config.server + "/v1/" + name + ".js";
				script.addEventListener("load", () => loaded(script));
				script.addEventListener("error", failed);
				document.head.append(script);
			});
		loading[name].catch(() => {
			loading[name] = undefined;
		});
		return loading[name];
	}

	/** Open what is behind a label. What does it is loaded when the first one is pressed (why.js). */
	function explain(about) {
		load("why").then(
			({ open }) => open({ server: config.server, ...about }),
			() => {},
		);
	}

	/** The names of a site's sponsors, each a link to their website. The words before them are its label. */
	function thanksOf({ sponsors }) {
		const line = make("div", "", "names");
		sponsors.forEach(({ name, url }, index) => {
			const one = make(url ? "a" : "span", name, "sponsor");
			if (url) {
				one.href = url;
				one.rel = "sponsored nofollow noopener";
			}
			line.append(index > 0 ? " · " : "", one);
		});
		return line;
	}

	/** What draws each kind of ad. The larger ones come with kinds.js, once a page gets the first of them. */
	const DRAWN = { text: textAd, image: imageAd, banner: bannerAd, html: htmlAd, thanks: thanksOf };
	let more = "";
	async function learn(answer) {
		if (answer?.placements.some(({ format }) => format && !Object.hasOwn(DRAWN, format))) {
			try {
				// One that neither comes nor fails would keep every other placement waiting.
				const { kinds, looks } = await Promise.race([load("kinds"), new Promise((_, failed) => setTimeout(failed, TIME_LIMIT))]);
				Object.assign(DRAWN, kinds);
				more = looks;
			} catch {
				// Without it the slot closes, as where nothing is sold.
			}
		}
		return answer;
	}

	/** A link to what an ad is for. */
	function linkTo(words, url) {
		const link = make("a", words);
		link.setAttribute("part", "link");
		link.href = url;
		link.rel = "sponsored nofollow noopener";
		return link;
	}

	const LEFT = "{countdown}";
	/** Days from today as the page's language says them, such as “in 12 days”, “tomorrow” or “today”. */
	function relative(days, element) {
		const say = (language) => new Intl.RelativeTimeFormat(language, { numeric: "auto" }).format(days, "day");
		try {
			return say(element.closest("[lang]")?.lang || undefined);
		} catch {
			return say();
		}
	}

	/** Draw a message: the label first, every word as text, in styles of its own. */
	function draw(element, { token, format, fields, sponsor: code }) {
		const message = document.createElement("flight-message");
		message.setAttribute("role", "group");
		const says = fields.words ?? config.label;
		message.setAttribute("aria-label", says);
		const root = message.attachShadow({ mode: "open" });
		try {
			// A shared stylesheet works under a strict content security policy.
			const sheet = new CSSStyleSheet();
			sheet.replaceSync(STYLE + more);
			root.adoptedStyleSheets = [sheet];
		} catch {
			root.append(make("style", STYLE + more));
		}

		const link = linkTo(fields.ctatext ?? "", fields.url ?? "");
		const box = make("div", "", "box");
		box.classList.toggle("banner", format === "banner" || format === "html");
		// Where the site lets readers ask why they see it, the label is what they press.
		const asks = config.why && token && format !== "thanks";
		const label = make(asks ? "button" : "span", says, "label");
		if (asks) {
			label.type = "button";
			label.title = "Why am I seeing this?";
			label.setAttribute("aria-expanded", "false");
			label.addEventListener("click", () =>
				explain({ site: config.why, others: format === "html", label, box, token, sponsor: fields.sponsored ?? "", code, hidden: () => unwanted, keep, hide }),
			);
		}
		const tools = {
			make,
			picture,
			/** A link of the ad's, and what its press is counted as besides a click. */
			link: (words, url, act) => Object.assign(linkTo(words, url), { act }),
			/** Something else a reader did in the ad. */
			did: (act) => count(showing, "seen", act),
			/** Where a film or a recording is, and whether the placement lets one begin by itself. */
			film: (key) => `${config.server}/v1/film/${encodeURIComponent(key)}`,
			poster: (key) => `${config.server}/v1/image/${encodeURIComponent(key)}`,
			autoplay: config.placements.some(({ id, autoplay }) => autoplay && id === element.dataset.flight),
			/** The same for an answer to a poll, which brings how others answered. A preview has nobody's, and a failure can be tried again. */
			async answer(act) {
				if (!token) {
					return { percents: [], of: 0 };
				}
				const its = await (await count(showing, "seen", act, "answer"))?.json();
				if (!its?.ok) {
					showing.acts.delete(act);
					throw new Error("Flight: that answer wasn’t taken.");
				}
				return its;
			},
		};
		box.append(label, DRAWN[format](fields, link, tools));
		root.append(box);
		if (!token) {
			box.prepend(make("span", `Preview: only ${drafted ? "you see" : "this link shows"} it, and nothing is counted.`, "preview"));
		}

		// A political ad says who is behind it, on every kind of ad, and links to the public notice. That isn't a click on the ad.
		const { notice } = fields;
		if (notice) {
			const line = make("span", notice.by + " ", "notice");
			const more = make("a", notice.link);
			more.href = config.server + "/notice/" + notice.key;
			line.append(more);
			label.after(line);
		}

		const about = { format, sponsor: fields.sponsored ?? "", size: fields.size };
		const showing = {
			token,
			code,
			message,
			element,
			about,
			drawn: Date.now(),
			events: new Set(),
			acts: new Set(),
			told: new Set(),
			owed: 0,
			due: 0,
			unwatch() {},
			stop() {},
		};
		const { countdown } = fields;
		if (countdown) {
			// Whichever of its words has it, wherever this kind of ad draws them.
			const every = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
			const texts = [];
			while (every.nextNode()) {
				const { data } = every.currentNode;
				if (data.includes(LEFT)) {
					texts.push([every.currentNode, data]);
				}
			}
			const tick = () => {
				const left = countdown.days - Math.floor((Date.now() - showing.drawn) / 1000 / 86400 + 1 - countdown.seconds / 86400);
				for (const [text, said] of texts) {
					const now = left < 0 ? (fields.after ?? "") : said.replaceAll(LEFT, relative(left, element));
					if (text.data !== now) {
						text.data = now;
					}
				}
			};
			tick();
			const ticking = setInterval(tick, 60000);
			showing.stop = () => clearInterval(ticking);
		}
		// A click, the keyboard, or the middle button, on the words or the picture.
		const listen = (one) => {
			one.addEventListener("click", () => happened(showing, "click", one.act));
			one.addEventListener("auxclick", (event) => event.button === 1 && happened(showing, "click", one.act));
		};
		root.querySelectorAll("a:not(.notice a)").forEach(listen);

		element.append(message);
		element.hidden = false;
		dress(root);
		showings.set(element, showing);
		const drawn = () => {
			owe(showing);
			tell(element, "render", about);
			watch(showing);
		};
		// It may be gone again by the time it has loaded.
		const still = () => showings.get(element) === showing;
		const fail = () => {
			if (still()) {
				takeDown(element);
				close(element);
			}
		};
		/** A banner is only its picture: until that is here, nothing was shown. */
		const pictured = () => {
			const image = link.querySelector("img");
			image.addEventListener("load", () => still() && drawn(), { once: true });
			image.failed = fail;
		};
		if (format === "html") {
			const frame = box.querySelector("iframe");
			let shown = false;
			run(
				showing,
				frame,
				fields.size,
				() => {
					shown = true;
					drawn();
				},
				() => {
					// One that showed and then left is no longer the ad that was sold.
					if (shown || !fields.img) {
						fail();
						return;
					}
					showing.stop();
					bannerAd(fields, link);
					frame.replaceWith(link);
					listen(link);
					pictured();
				},
			);
		} else if (format === "banner") {
			pictured();
		} else {
			drawn();
		}
		return showing;
	}

	/** What an ad plays, while it does. */
	const playing = (showing) => [...showing.message.shadowRoot.querySelectorAll("video, audio")].find((one) => !one.paused && !one.ended);
	/** Whether the keyboard is on an ad's link, or it is playing something. */
	const inUse = (showing) => showing !== undefined && (document.activeElement === showing.message || Boolean(playing(showing)));

	/** Leave an ad that is in use where it is, and ask about it once the keyboard has moved on and what it plays is over. */
	function hold(showing) {
		if (showing.frame) {
			showing.due = Date.now() + LOOK_BACK;
			clearTimeout(timer);
			timer = setTimeout(again, LOOK_BACK);
			return;
		}
		showing.due = Infinity;
		if (showing.held) {
			return;
		}
		showing.held = true;
		const left = () => {
			// The window going out of focus isn't the keyboard moving on.
			if (inUse(showing)) {
				return;
			}
			showing.message.removeEventListener("focusout", soon);
			player?.removeEventListener("pause", soon);
			showing.held = false;
			if (showings.get(showing.element) === showing) {
				waiting.add(showing.element);
				work();
			}
		};
		const soon = () => setTimeout(left);
		const player = playing(showing);
		showing.message.addEventListener("focusout", soon);
		player?.addEventListener("pause", soon);
	}

	/** Keep the keyboard's place when the page itself changes an ad that is in use: on the slot, until it moves on. */
	function keepPlace(element) {
		const had = element.getAttribute("tabindex");
		element.tabIndex = -1;
		element.focus({ preventScroll: true });
		element.addEventListener(
			"blur",
			() => {
				if (had === null) {
					element.removeAttribute("tabindex");
				} else {
					element.setAttribute("tabindex", had);
				}
			},
			{ once: true },
		);
	}

	function takeDown(element) {
		const showing = showings.get(element);
		if (inUse(showing) && element.isConnected) {
			keepPlace(element);
		}
		settle(showing);
		showing?.unwatch();
		showing?.stop();
		showing?.message.remove();
		showings.delete(element);
	}

	/** Hide a slot that has nothing to show. */
	function close(element) {
		const hide = () => {
			element.hidden = !showings.has(element);
		};
		if (document.activeElement === element) {
			element.addEventListener("blur", hide, { once: true });
		} else {
			hide();
		}
		tell(element, "empty", {});
	}

	/** Put an answer on the page. */
	function put(elements, answer) {
		const due = Date.now() + (answer ? answer.again : 300) * 1000;
		elements.forEach((element, index) => {
			release(element);
			if (!element.isConnected) {
				// The page took it out while the answer came. If it comes back, it is a new one.
				takeDown(element);
				known.delete(element);
				return;
			}
			const one = answer?.placements[index];
			const showing = showings.get(element);
			// No answer about something already shown says nothing new: it stays.
			if (showing && (!one || one.keep)) {
				showing.due = due;
				return;
			}
			if (inUse(showing)) {
				hold(showing);
				return;
			}
			takeDown(element);
			if (one?.fields && Object.hasOwn(DRAWN, one.format) && (one.format === "thanks" || /^https?:\/\//i.test(one.fields.url))) {
				try {
					draw(element, one).due = due;
					return;
				} catch (error) {
					// Only its own slot is closed, and the others go on.
					console.error(error);
					takeDown(element);
				}
			}
			close(element);
		});
		clearTimeout(timer);
		const next = Math.min(...[...showings.values()].map((showing) => showing.due));
		if (Number.isFinite(next)) {
			timer = setTimeout(again, Math.max(1000, next - Date.now()));
		}
	}

	/** Ask again about what is shown, now or once the tab is in view. */
	function again() {
		if (document.visibilityState !== "visible") {
			document.addEventListener("visibilitychange", again, { once: true });
			return;
		}
		if (previewing) {
			return;
		}
		for (const [element, showing] of showings) {
			if (inUse(showing)) {
				hold(showing);
			} else if (element.isConnected) {
				waiting.add(element);
			} else {
				// Off the page. If it comes back, it is a new one.
				takeDown(element);
				known.delete(element);
			}
		}
		work();
	}

	/** One request at a time, so each knows what the ones before it put up. None while nobody can see the page. */
	async function work() {
		if (busy) {
			return;
		}
		busy = true;
		while (waiting.size && may() && open() && !adFree()) {
			try {
				await next();
			} catch (error) {
				console.error(error);
			}
		}
		busy = false;
	}

	/** Ask about the next placements that wait, and show what they get. */
	async function next() {
		const elements = [...waiting].slice(0, MOST);
		elements.forEach((element) => waiting.delete(element));
		const were = elements.map(signature);
		elements.filter((element) => !showings.has(element)).forEach((element) => tell(element, "request", { targeting: keys(element), sizes: sizes(element) }));
		const answer = await learn(await (previewing ? preview(elements) : decide(elements)));
		// One that changed while the answer came is asked about again as what it is now.
		const same = elements.filter((element, index) => signature(element) === were[index] && !adFree());
		if (settings.load === "manual" && !adFree()) {
			// Nothing else would: the page asked for these itself.
			elements.filter((element) => element.isConnected && !same.includes(element)).forEach((element) => waiting.add(element));
		}
		put(same, answer && { ...answer, placements: answer.placements.filter((_, index) => same.includes(elements[index])) });
	}

	/** Decide a placement once it is on the screen or within one screen of it. */
	const near = new IntersectionObserver(
		(entries) => {
			entries
				.filter((entry) => entry.isIntersecting)
				.forEach(({ target }) => {
					near.unobserve(target);
					waiting.add(target);
				});
			work();
		},
		{ rootMargin: "100% 0px" },
	);

	/** The slots whose height is ours to take away again, once the answer is here. */
	const reserved = new WeakSet();

	/** Keep room in a slot: its placement's height for good, or a banner's until the answer. A height the page gave it stays the page's. */
	function reserve(element, height, banner) {
		if (element.style.minHeight && !reserved.has(element)) {
			return;
		}
		if (banner > height) {
			reserved.add(element);
		}
		if (banner || height) {
			element.style.minHeight = Math.max(banner, height) + "px";
		}
	}
	function release(element) {
		if (reserved.delete(element)) {
			const height = config.placements.find(({ id }) => id === element.dataset.flight)?.height;
			element.style.minHeight = height ? height + "px" : "";
		}
	}

	/** The places that places.js puts slots in: between a list's items, at the window's edge, and as a reader leaves. */
	const PLACED = /^(?:every:|edge:|leaving$)/;
	let placer;

	const signature = (element) => JSON.stringify([element.dataset.flight, element.dataset.flightSizes, told(element)]);

	/** Note what a placement is now. Returns whether that is new: a word in the page's text is so once at an address, however often it comes and goes. */
	function note(element) {
		const [was, now, at] = [known.get(element), signature(element), window.location.href];
		const before = was?.at === at ? was.words : [];
		const listed = words();
		if (was?.now === now && (was.at === at ? listed.every((one) => before.includes(one)) : listed.join() === was.listed.join())) {
			return false;
		}
		known.set(element, { now, at, listed, words: [...before, ...listed] });
		return true;
	}

	/** What an ad never goes into, however many paragraphs it holds. */
	const APART = "li, dl, table, blockquote, form, fieldset, figure, aside, details, nav, header, footer, pre, a, button, [data-flight], [hidden]";

	/** An article's own paragraphs, in order: with words, and not part of something else in it. */
	function paragraphsOf(article) {
		return [...article.querySelectorAll("p")].filter((one) => {
			const box = one.closest(APART);
			return (!box || box.contains(article)) && one.textContent.trim() && one.checkVisibility?.() !== false;
		});
	}

	/** Whether one element is right below another, in the same column. Many themes lay an article out on a grid only to let pictures be wider. */
	function isUnder(next, above) {
		if (!next) {
			return false;
		}
		const [one, other] = [above.getBoundingClientRect(), next.getBoundingClientRect()];
		return one.height > 0 && other.top >= one.bottom - 1 && Math.abs(other.left - one.left) <= 1;
	}

	/** Put an element after another, in the same column where they are on a grid. */
	function putAfter(beside, element) {
		if (/grid/.test(getComputedStyle(beside.parentElement).display)) {
			const { gridColumnStart, gridColumnEnd } = getComputedStyle(beside);
			element.style.gridColumn = `${gridColumnStart} / ${gridColumnEnd}`;
		}
		beside.insertAdjacentElement("afterend", element);
	}

	/**
	 * The element an ad goes after, to come after a paragraph of an article. When
	 * the text goes on into a list or a picture there, the next paragraph that
	 * doesn't is taken. Null when no paragraph would be left below the ad.
	 */
	function spotAfter(article, number) {
		const all = paragraphsOf(article);
		for (let at = number - 1; at < all.length - 1; at++) {
			let beside = all[at];
			while (!beside.nextElementSibling && beside.parentElement !== article) {
				beside = beside.parentElement;
			}
			const next = beside.nextElementSibling;
			const follows = next && !next.matches(APART) && (next.matches("p, h2, h3, h4, h5, h6") || next.contains(all[at + 1]));
			// Beside other columns it would become one.
			const { display, flexDirection, gridTemplateColumns = "" } = getComputedStyle(beside.parentElement);
			const columns =
				(/flex/.test(display) && !/^column/.test(flexDirection)) || (/grid/.test(display) && !/^\S+$/.test(gridTemplateColumns) && !isUnder(next, beside));
			if (follows && !columns && !/:\s*$/.test(all[at].textContent)) {
				return beside;
			}
		}
		return null;
	}

	/**
	 * Find the placements marked by hand, and insert the ones placed by
	 * element. Runs again as the page changes: a placement that is new, or
	 * now about something else, is asked about.
	 */
	function look() {
		looking = 0;
		if (adFree()) {
			empty(slots());
			return;
		}
		for (const { id, selector, position, onlyBanners, height } of config.placements) {
			const marked = () => [...document.querySelectorAll(`[data-flight="${id}"]`)];
			if (PLACED.test(position)) {
				// Once it can't be loaded, it isn't tried again on this page.
				placer = placer ?? load("places");
				placer.then(
					({ place }) => place({ id, selector, position }, previewing !== undefined),
					() => {},
				);
			} else if (selector && !marked().length) {
				try {
					const anchor = document.querySelector(selector);
					const [, paragraph] = position.split(":");
					// A short page has no spot. It is looked for again as the page grows.
					const beside = !anchor || anchors.has(anchor) ? null : paragraph ? spotAfter(anchor, Number(paragraph)) : anchor;
					// Once for each: a page that takes it out again means it.
					if (beside) {
						anchors.add(anchor);
						const element = document.createElement("div");
						element.dataset.flight = id;
						if (paragraph) {
							putAfter(beside, element);
						} else {
							beside.insertAdjacentElement(position, element);
						}
					}
				} catch {
					// A selector the browser can't read places nothing.
				}
			}
			for (const element of marked()) {
				if (!note(element)) {
					continue;
				}
				if (settings.load === "manual") {
					// The page asks for this one itself.
					continue;
				}
				takeDown(element);
				// A copy of a filled placement holds an empty message.
				element.querySelectorAll("flight-message").forEach((message) => message.remove());
				element.hidden = false;
				// Keep the room the ad takes, so the page doesn't move when it comes.
				reserve(element, height, onlyBanners ? Math.max(0, ...sizes(element).map((size) => Number(size.split("x")[1]))) : 0);
				near.unobserve(element);
				if (settings.load === "now") {
					waiting.add(element);
				} else {
					near.observe(element);
				}
			}
		}
		work();
	}

	/** Look again soon, once the page has come to rest. */
	const later = () => {
		looking = looking || setTimeout(look, REST);
	};

	const find = (element) => (typeof element === "string" ? document.querySelector(element) : element);
	/** The slots named, or every slot on the page. Only this site's: a page can use data-flight for something else. */
	const ours = (element) => config.placements.some(({ id }) => id === element.dataset.flight);
	const slots = (some) => (some === undefined ? [...document.querySelectorAll("[data-flight]")].filter(ours) : [some].flat().map(find).filter(Boolean));

	/** Close slots on a page without ads, each once. They are looked at as new when the page shows ads again. */
	function empty(some) {
		for (const element of some.filter((one) => known.get(one) !== "none")) {
			near.unobserve(element);
			waiting.delete(element);
			takeDown(element);
			release(element);
			known.set(element, "none");
			close(element);
		}
	}

	/** What a page can call. Each does what the markup does, so the two can be mixed. */
	const api = {
		site: config.site,
		setConfig({ targeting, load, consent: said, ads }) {
			Object.assign(settings.targeting, targeting);
			if (["lazy", "now", "manual"].includes(load)) {
				settings.load = load;
			}
			if (ads !== undefined) {
				settings.ads = Boolean(ads);
			}
			if (said !== undefined) {
				settings.consent = said;
				answered();
			}
			later();
		},
		/** Make an element a slot of a placement. Returns the element, or null when it isn't on the page. */
		defineSlot({ placement, element: which, sizes: own, targeting }) {
			const element = find(which);
			if (!element || !config.placements.some(({ id }) => id === placement)) {
				console.warn(`Flight: ${element ? `this site has no placement “${placement}”` : `no element is “${which}”`}.`);
				return null;
			}
			element.dataset.flight = placement;
			if (own) {
				element.dataset.flightSizes = [own].flat().join(" ");
			}
			if (targeting) {
				element.dataset.flightTargeting = pairs(targeting).join(" ");
			}
			later();
			return element;
		},
		/** Ask for a new ad, for some slots or all of them. */
		request(some) {
			if (adFree()) {
				empty(slots(some));
				return;
			}
			for (const element of slots(some)) {
				near.unobserve(element);
				note(element);
				takeDown(element);
				element.hidden = false;
				waiting.add(element);
			}
			work();
		},
		/**
		 * Say that this website's own ad led to one of the results on the site's list, such as a sign-up. It counts once,
		 * on the page the ad's link opened. Returns whether this is that page. Nothing about the reader is sent or kept.
		 */
		reached(goal) {
			if (!from || !may() || reached.has(goal)) {
				return Boolean(from);
			}
			reached.add(goal);
			fetch(config.server + "/v1/reached", {
				method: "POST",
				keepalive: true,
				credentials: "omit",
				referrerPolicy: "no-referrer",
				body: JSON.stringify({ v: 1, site: config.site, from, goal }),
			}).catch(() => {});
			return true;
		},
		/** The sponsors this reader asked not to see here, as the reader saw their names. */
		hidden: () => unwanted.map((one) => one.name),
		/** Show them again. */
		unhide: () => hide([]),
		/** Take slots out of use, before the page removes them or for good. */
		destroySlots(some) {
			for (const element of slots(some)) {
				near.unobserve(element);
				waiting.delete(element);
				takeDown(element);
				known.delete(element);
				delete element.dataset.flight;
			}
		},
		/** Hear about each step: request, render, empty, seen or click. Returns a function that stops it. */
		on(step, listener) {
			const hear = ({ detail }) => listener(detail);
			document.addEventListener("flight:" + step, hear);
			return () => document.removeEventListener("flight:" + step, hear);
		},
	};

	/** Run what the page queued, and from now on anything it adds at once. One that fails doesn't stop the rest. */
	function take() {
		const run = (command) => {
			try {
				command();
			} catch (error) {
				console.error(error);
			}
		};
		const queued = window.flight.cmd;
		window.flight = { ...api, cmd: { push: (...commands) => commands.forEach(run) } };
		queued.forEach(run);
	}

	function start() {
		if (picking) {
			choose();
			return;
		}
		take();
		look();
		if (previewing?.startsWith("d")) {
			// Also where the page has no slot, to say so.
			preview([]);
		}
		if (config.wait || config.consent) {
			// The tool may still be on its way.
			let looks = 0;
			const search = setInterval(() => {
				listen();
				if (++looks >= 60) {
					clearInterval(search);
				}
			}, 500);
		}
		// Lists that change without a page load, and sites that move between pages in place.
		window.addEventListener("popstate", later);
		// The last moments a page can be sure to send from.
		window.addEventListener("pagehide", settleAll);
		document.addEventListener("visibilitychange", () => {
			if (open()) {
				showings.forEach((showing) => showing.owed === UNSEEN && owe(showing));
				work();
			} else {
				settleAll();
			}
		});
		window.navigation?.addEventListener("currententrychange", later);
		new MutationObserver(later).observe(document.documentElement, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ["data-flight", "data-flight-targeting", "data-flight-sizes", "content"],
		});
	}

	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", start);
	} else {
		start();
	}
})();
