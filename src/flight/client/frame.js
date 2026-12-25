/**
 * What runs first in an HTML ad's own frame. It gives the ad the sponsor's link
 * in the ways ad tools expect it, opens links in a new tab, and tells the page
 * that the ad is there, how tall it is, and that it was clicked.
 *
 * The frame is sandboxed: it can't reach the page, and has no cookies or
 * storage. The link comes after the #, so the ad's file is the same for
 * everyone and the server never hears where it leads.
 */
(() => {
	/** Whether a click anywhere is the link, for an ad that has no way to open one. */
	const everywhere = __FLIGHT_EVERYWHERE__;
	/** What the server wrote where the ad had another ad server's click macro. */
	const PLACE = "https://flight-click.invalid/";
	/** How long the ad waits for the last of its files, in milliseconds. */
	const PATIENCE = 5000;
	const NAMES = ["clickTag", "clickTAG", "ClickTag", "clicktag"];

	const sent = new URLSearchParams(window.location.hash.slice(2));
	const given = sent.get("clickTag") ?? "";
	// Opened by itself, it is nobody's ad and leads nowhere.
	const url = window.parent !== window && /^https?:\/\//i.test(given) ? given : "";
	const tell = (step, more) => window.parent.postMessage({ flight: 1, step, ...more }, "*");
	const real = (to) => (String(to ?? "").startsWith(PLACE) ? url : String(to ?? "") || url);

	/** A script that opens a window by itself is no click. */
	const clicked = () => navigator.userActivation?.isActive !== false && tell("click");

	// The ad's own value is a stand-in, so it is ignored. It can still be declared again.
	for (const name of NAMES) {
		Object.defineProperty(window, name, { configurable: true, enumerable: true, get: () => url, set() {} });
	}
	const open = window.open.bind(window);
	window.open = (to) => {
		const address = real(to);
		if (!/^https?:\/\//i.test(address)) {
			return null;
		}
		clicked();
		return open(address, "_blank", "noopener");
	};

	const isWeb = (link) => /^https?:\/\//i.test(link.getAttribute("href") ?? link.getAttribute("xlink:href") ?? "");
	const lead = (link) => {
		if ((link.getAttribute("href") ?? "").startsWith(PLACE)) {
			link.setAttribute("href", url);
		}
	};
	const follow = (event) => {
		const link = event.composedPath().find((one) => one.localName === "a");
		if (!link || (event.type === "auxclick" && event.button !== 1)) {
			return;
		}
		lead(link);
		if (isWeb(link)) {
			link.setAttribute("target", "_blank");
			link.setAttribute("rel", "sponsored nofollow noopener");
			clicked();
		}
	};
	window.addEventListener("click", follow, true);
	window.addEventListener("auxclick", follow, true);

	/**
	 * A click in another company's frame isn't heard here. It takes the focus
	 * there, though, together with the reader's first press. The keyboard brings
	 * the focus alone: then it is a click if a press follows and the page is left.
	 */
	let within = false;
	const look = () => {
		const now = document.activeElement?.localName === "iframe";
		if (now && navigator.userActivation?.hasBeenActive && (!within || document.visibilityState === "hidden")) {
			tell("click");
		}
		within = now;
	};
	setInterval(look, 100);
	document.addEventListener("visibilitychange", look);

	/** It is there once all of it has loaded, or most of it: a tracker can take its time. */
	let there = false;
	const arrive = () => {
		if (!there) {
			there = true;
			tell("ready");
		}
	};
	document.addEventListener("DOMContentLoaded", () => {
		setTimeout(arrive, PATIENCE);
		document.querySelectorAll("a[href]").forEach(lead);
		if (everywhere && url) {
			const link = document.createElement("a");
			link.href = url;
			link.setAttribute("aria-label", new URL(url).host);
			link.style.cssText = "position:fixed;inset:0;z-index:2147483647";
			document.body.append(link);
		}
	});
	window.addEventListener("load", () => {
		const page = document.documentElement;
		const measure = () => tell("height", { height: Math.ceil(page.getBoundingClientRect().height) });
		measure();
		new ResizeObserver(measure).observe(page);
		arrive();
	});

	/** The ad's own page, where the reader's choice goes into it, or null when it follows this script as it is. */
	const page = __FLIGHT_PAGE__;
	if (page !== null) {
		// Nothing but what those strings are made of, because this becomes HTML.
		const choice = (name) => (sent.get(name) ?? "").replace(/[^\w.~,-]/g, "");
		document.write(
			page
				.replace(/\$\{GDPR\}/g, () => choice("gdpr"))
				.replace(/\$\{GDPR_CONSENT_\d+\}/g, () => choice("gdpr_consent"))
				.replace(/\$\{GPP_STRING(?:_\d+)?\}/g, () => choice("gpp"))
				.replace(/\$\{GPP_SID\}/g, () => choice("gpp_sid")),
		);
	}
})();
