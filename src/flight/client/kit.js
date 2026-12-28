/** The media kit's own script: an ad in place while it is typed, and what each day of the chart says. Without it, the page still shows everything and the form still works. */
(() => {
	/** Its sentences in the language of the page, which brings them (SCRIPTS in words.ts). */
	const words = JSON.parse(document.documentElement.dataset.words ?? "{}");
	const t = (said, ...values) => (words[said] ?? said).replace(/\{(\d)\}/g, (_, at) => values[at]);

	const form = document.querySelector("[data-try]");
	const chart = document.querySelector("[data-chart]");

	if (chart) {
		const said = document.querySelector("[data-day]");
		const first = said.textContent;
		const bars = [...chart.querySelectorAll("[data-said]")];
		const mark = (one) => {
			bars.forEach((bar) => bar.toggleAttribute("data-on", bar === one));
			said.textContent = one ? one.dataset.said : first;
		};
		chart.addEventListener("pointermove", ({ target }) => mark(target.closest("[data-said]")));
		chart.addEventListener("pointerdown", ({ target }) => mark(target.closest("[data-said]")));
		chart.addEventListener("pointerleave", ({ pointerType }) => pointerType === "mouse" && mark(null));
	}

	if (!form) return;
	const packages = JSON.parse(form.dataset.try);
	const stage = document.querySelector("[data-stage]");
	const part = (name) => stage.querySelector(`[data-part=${name}]`);
	const field = (name) => form.elements.namedItem(name);
	const examples = Object.fromEntries(["sponsored", "title", "desc", "ctatext"].map((name) => [name, part(name).textContent]));
	const picture = document.getElementById("try-picture");
	const image = part("picture").querySelector("img");
	/** The picture for emails, where a package is on the website too, and which of the two is looked at. */
	const mailed = document.getElementById("try-mail");
	const channels = document.querySelector("[data-channels]");
	const files = { web: "", email: "" };
	let channel = "web";

	function show() {
		const chosen = packages[field("package").value] ?? Object.values(packages)[0];
		const kinds = [...form.querySelectorAll("[name=format]")];
		for (const kind of kinds) {
			const takes = chosen.formats.includes(kind.value);
			kind.disabled = !takes;
			kind.closest("label").hidden = !takes;
		}
		if (!kinds.some((kind) => kind.checked && !kind.disabled)) kinds.find((kind) => !kind.disabled).checked = true;
		const both = chosen.mail !== undefined;
		const inMail = both && channel === "email";
		if (channels) channels.hidden = !both;
		if (mailed) mailed.closest("[data-mailed]").hidden = !both;
		// An email shows an ad as nothing but its picture.
		const format = inMail ? "banner" : kinds.find((kind) => kind.checked).value;
		stage.dataset.format = format;
		stage.dataset.in = inMail || chosen.alone ? "email" : "web";
		const { sizes, where } = inMail ? chosen.mail : chosen;
		const file = files[inMail ? "email" : "web"];
		part("where").textContent = where;

		for (const [name, example] of Object.entries(examples)) {
			const input = field(name);
			if (!input) continue;
			part(name).textContent = input.value.trim() || example;
			const left = form.querySelector(`[data-left=${name}]`);
			left.textContent = t("{0} characters left", input.maxLength - input.value.length);
		}
		const [width, height] = (sizes[0] ?? "300x250").split("x").map(Number);
		image.hidden = file === "";
		if (file) image.src = file;
		const empty = part("empty");
		empty.hidden = file !== "";
		empty.textContent = format === "banner" ? `${width} × ${height}` : t("Your picture");
		part("picture").style.width = format === "banner" ? `${width}px` : "";
		part("picture").style.aspectRatio = format === "banner" ? `${width} / ${height}` : "";
	}

	form.addEventListener("input", show);
	for (const [name, input] of Object.entries({ web: picture, email: mailed }))
		input?.addEventListener("change", () => {
			if (files[name]) URL.revokeObjectURL(files[name]);
			files[name] = input.files[0] ? URL.createObjectURL(input.files[0]) : "";
			// Whoever chooses the one for emails wants to see it there.
			if (name === "email") look("email");
			show();
		});
	const look = (at) => {
		channel = at;
		for (const other of document.querySelectorAll("[data-channel]")) other.setAttribute("aria-pressed", String(other.dataset.channel === at));
	};
	for (const button of document.querySelectorAll("[data-channel]"))
		button.addEventListener("click", () => {
			look(button.dataset.channel);
			show();
		});
	for (const button of document.querySelectorAll("[data-width]")) {
		button.addEventListener("click", () => {
			stage.dataset.screen = button.dataset.width;
			for (const other of document.querySelectorAll("[data-width]")) other.setAttribute("aria-pressed", String(other === button));
		});
	}
	document.querySelector("[data-screens]").hidden = false;
	show();
})();
