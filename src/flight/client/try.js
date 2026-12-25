/**
 * Opens a page of the website with the ad in its place, before anything is
 * sent. The ad goes from this window to the one it opened, in the sponsor's own
 * browser, and never to a server. Without this, the buttons aren't there.
 */
(() => {
	/** Its sentences in the language of the page, which brings them (SCRIPTS in words.ts). */
	const words = JSON.parse(document.documentElement.dataset.words ?? "{}");
	const t = (said, ...values) => (words[said] ?? said).replace(/\{(\d)\}/g, (_, at) => values[at]);

	const box = document.querySelector("[data-try]");
	const form = box.closest("form");
	const said = box.querySelector("[role=status]");
	const typed = (name) => form.elements.namedItem(name)?.value.trim() ?? "";
	const say = (words) => {
		said.textContent = words;
	};
	const NEEDS = { text: ["sponsored", "desc", "ctatext"], image: ["sponsored", "title"], banner: ["sponsored"] };
	/** The window that shows the ad, the website it is on, and what it gets when it asks. */
	let shown = null;

	/** The pictures as they would be sent. The part that cuts them (cut.js) says so where one was cut. */
	async function pictures() {
		const files = (await form.cuts?.()) ?? [...(form.elements.namedItem("picture")?.files ?? [])];
		const read = files.map(async (file) => {
			const { width, height } = await createImageBitmap(file);
			return { type: file.type, width, height, data: await file.arrayBuffer() };
		});
		return Promise.all(read);
	}

	const plain = (host) => host.replace(/^www\./, "");
	addEventListener("message", ({ source, origin, data }) => {
		// Only the window that was opened gets the ad, and only while it is on the website it was opened for.
		if (!shown?.ad || source !== shown.window || data?.flight !== "ask" || plain(new URL(origin).host) !== shown.host) return;
		source.postMessage(shown.ad, origin);
	});

	async function open(phone) {
		say("");
		const one = typed("package");
		const format = typed("format") || "text";
		if (!one) return say(t("Choose a package first."));
		const missing = NEEDS[format]?.find((name) => !typed(name));
		if (missing) {
			form.elements.namedItem(missing).focus();
			return say(t("Write your ad first, then see it in its place."));
		}
		// Opened at once, because a browser stops a window that opens later than the press.
		shown?.window.close();
		const opened = window.open("", "_blank", phone ? "popup,width=390,height=800" : "");
		if (!opened) return say(t("Your browser stopped the new window. Allow it for this page and press again."));
		shown = { window: opened };
		const stop = (words) => {
			opened.close();
			say(words);
		};
		const wish = new URLSearchParams({ try: one, page: typed(`page-${one}`) });
		const [answer, files] = await Promise.all([
			fetch(`${form.action}?${wish}`)
				.then((response) => (response.ok ? response.json() : null))
				.catch(() => null),
			format === "text" ? [] : pictures().catch(() => null),
		]);
		if (!answer) return stop(t("That didn’t work. Try again in a minute."));
		if (!answer.address) return stop(t("This package isn’t shown on a page of the website, so there is nothing to see there yet."));
		if (format !== "text" && !files?.length) return stop(t("Choose a picture first, then see it in its place."));
		const fields = Object.fromEntries(["sponsored", "title", "desc", "ctatext", "alt", "url"].map((name) => [name, typed(name)]));
		shown.ad = { flight: "ad", format, fields, pictures: files, places: answer.places };
		shown.host = plain(new URL(answer.address).host);
		opened.location.replace(answer.address);
	}

	// On a phone, the first button shows it on a phone's width already.
	for (const button of box.querySelectorAll("[data-width=phone]")) button.hidden = innerWidth < 600;
	for (const button of box.querySelectorAll("button")) button.addEventListener("click", () => open(button.dataset.width === "phone"));
	box.hidden = false;
})();
