/** Says what a package costs on the days chosen, as they are chosen. Every number comes from the server. Without this, the form says it once it is sent, before anything is kept. */
(() => {
	const box = document.querySelector("[data-quote]");
	const form = box.closest("form");
	const its = (name) => form.elements.namedItem(name);
	const wrong = document.querySelector("[data-code]");
	let asked = 0;

	async function show() {
		const now = ++asked;
		const days = new URLSearchParams({ price: its("package").value, starts: its("starts").value });
		const page = its(`page-${days.get("price")}`)?.value;
		if (page) days.set("page", page);
		box.hidden = true;
		its("quoted").value = "";
		wrong.hidden = true;
		if (its("code")?.value.trim()) days.set("code", its("code").value);
		if (!days.get("price") || !days.get("starts")) return;
		const answer = await fetch(`${form.action}?${days}`).catch(() => null);
		const quote = answer?.ok ? await answer.json().catch(() => null) : null;
		// Another day was chosen while this one was on its way.
		if (now !== asked || !quote) return;
		its("quoted").value = quote.quoted;
		box.replaceChildren(
			...quote.lines.map((line, at) => {
				const row = document.createElement(at === 0 ? "strong" : "span");
				row.textContent = line;
				return row;
			}),
		);
		box.hidden = false;
		wrong.textContent = quote.problem ?? "";
		wrong.hidden = !quote.problem;
	}

	form.addEventListener("change", ({ target }) => (["package", "starts", "code"].includes(target.name) || target.name.startsWith("page-")) && show());
	// A browser that goes back can bring other answers than the page came with.
	addEventListener("pageshow", () => its("starts").value && show());
})();
