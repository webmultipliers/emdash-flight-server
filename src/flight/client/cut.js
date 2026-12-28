/**
 * Cuts one picture into every size a package needs, in the sponsor's own
 * browser: they pick the point that stays in view and see each size before
 * anything is sent. The server checks what comes by its bytes, like any file.
 * Without this, the form takes a finished picture for each size.
 */
(() => {
	const inputs = ["#picture", "#mail_picture"].map((one) => document.querySelector(one)).filter(Boolean);
	const form = inputs[0]?.form;
	const canSet = (() => {
		try {
			return new DataTransfer().files !== undefined;
		} catch {
			return false;
		}
	})();
	if (!form || !canSet) return;

	/** Its sentences in the language of the page, which brings them (SCRIPTS in words.ts). */
	const words = JSON.parse(document.documentElement.dataset.words ?? "{}");
	const t = (said, ...values) => (words[said] ?? said).replace(/\{(\d)\}/g, (_, at) => values[at]);

	/** What the server keeps at most: a file's size, and the sides of the whole picture. */
	const MOST = 2_000_000;
	const LONGEST = 2400;
	/** A PNG over this is sent as a JPEG, which is far smaller for a photo. */
	const HEAVY = 200_000;

	/** One picture of the form, with what cuts it. */
	function cutter(input) {
		const box = document.createElement("div");
		box.className = "cutter";
		box.hidden = true;
		box.innerHTML = `
			<p>${t("<strong>Press on what must stay in view.</strong> Your picture is cut into each size below, and only these and the whole picture are sent.")}</p>
			<div class="point"><img alt="${t("Your picture")}"><i></i></div>
			<label><span>${t("Left to right")}</span><input type="range" min="0" max="100" data-x></label>
			<label><span>${t("Top to bottom")}</span><input type="range" min="0" max="100" data-y></label>
			<label><input type="checkbox" data-whole><span>${t("Show the whole picture in each size, with a color beside it")}</span></label>
			<label data-beside hidden><span>${t("Color beside it")}</span><input type="color" value="#ffffff"></label>
			<div data-sizes></div>`;
		input.after(box);
		const plain = input.parentElement.querySelector("[data-plain]");
		if (plain) plain.textContent = t("One good picture is enough: here you cut it into every size. Or choose finished files, one for each size.");
		const its = (what) => box.querySelector(what);
		const [shown, dot, across, down, whole, color, list] = ["img", "i", "[data-x]", "[data-y]", "[data-whole]", "[type=color]", "[data-sizes]"].map(its);
		const hidden = (type, name) => {
			const one = document.createElement("input");
			one.type = type;
			one.name = name;
			one.hidden = true;
			box.append(one);
			return one;
		};
		// Without a name, none of these is sent.
		const [cuts, original, focus] = [hidden("file", ""), hidden("file", ""), hidden("hidden", "")];
		cuts.multiple = true;

		/** The picture to cut, the file it came as, and whether it is one the server has already. */
		let source = null;
		let asked = 0;

		/** What only the picture of the ad itself has: one for emails is always a banner, and always a new one. */
		const mail = input.id === "mail_picture";
		const mine = () => (mail ? null : form.querySelector("[name=mine]:checked"));
		const chosen = () => form.querySelector("[name=package]:checked");
		const format = () => (mail ? "banner" : (form.querySelector("[name=format]:checked") ?? form.querySelector("[name=format]"))?.value);
		const needed = () => {
			const all = JSON.parse(chosen()?.dataset.cuts ?? "{}")[mail ? "mail" : format()] ?? [];
			return all.map(([size, where]) => ({ where, width: Number(size.split("x")[0]), height: Number(size.split("x")[1]) }));
		};
		const load = (from) =>
			new Promise((done) => {
				const image = new Image();
				image.onload = () => done(image);
				image.onerror = () => done(null);
				image.src = URL.createObjectURL(from);
			});

		/** Draw the picture into one size, at so many times its pixels. */
		function draw(canvas, { width, height }, times) {
			const { naturalWidth: across_, naturalHeight: down_ } = source.image;
			canvas.width = width * times;
			canvas.height = height * times;
			const pen = canvas.getContext("2d");
			pen.imageSmoothingQuality = "high";
			if (whole.checked) {
				pen.fillStyle = color.value;
				pen.fillRect(0, 0, canvas.width, canvas.height);
				const scale = Math.min(canvas.width / across_, canvas.height / down_);
				const [w, h] = [across_ * scale, down_ * scale];
				pen.drawImage(source.image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
				return;
			}
			const scale = Math.max(canvas.width / across_, canvas.height / down_);
			const [w, h] = [canvas.width / scale, canvas.height / scale];
			const from = (part, all, some) => Math.min(Math.max((part / 100) * all - some / 2, 0), all - some);
			pen.drawImage(source.image, from(Number(across.value), across_, w), from(Number(down.value), down_, h), w, h, 0, 0, canvas.width, canvas.height);
		}

		/** How much larger the picture is than a size needs. */
		const spare = ({ width, height }) => {
			const { naturalWidth: w, naturalHeight: h } = source.image;
			return whole.checked ? Math.max(w / width, h / height) : Math.min(w / width, h / height);
		};
		const timesOf = (size) => (format() === "banner" && spare(size) >= 2 ? 2 : 1);

		/** Whether a finished file was chosen, which goes as it is. */
		function isFinished(sizes) {
			const { naturalWidth: w, naturalHeight: h } = source.image;
			const fits = ({ width, height }) => (w === width && h === height) || (format() === "banner" && w === 2 * width && h === 2 * height);
			return sizes.length === 1 && fits(sizes[0]);
		}

		function show() {
			input.required = input.dataset.required === "yes" && !mine()?.value;
			input.hidden = Boolean(mine()?.value);
			const sizes = source ? needed() : [];
			box.hidden = sizes.length === 0 || isFinished(sizes);
			if (box.hidden) return;
			dot.style.left = `${across.value}%`;
			dot.style.top = `${down.value}%`;
			its("[data-beside]").hidden = !whole.checked;
			list.replaceChildren(
				...sizes.map((size) => {
					const one = document.createElement("figure");
					const canvas = document.createElement("canvas");
					draw(canvas, size, timesOf(size));
					canvas.style.width = `${size.width}px`;
					canvas.setAttribute("role", "img");
					canvas.setAttribute("aria-label", t("Your picture in {0} × {1}", size.width, size.height));
					const said = document.createElement("figcaption");
					said.className = "hint";
					said.textContent = `${size.width} × ${size.height}${size.where ? `, ${size.where}` : ""}${spare(size) < 0.9 ? `. ${t("Your picture is smaller than this, so it looks soft")}` : ""}`;
					one.append(said, canvas);
					return one;
				}),
			);
		}

		/** Another picture was chosen: a file, or one the sponsor keeps. */
		async function choose() {
			const now = ++asked;
			source = null;
			const own = mine();
			// Several files are finished sizes, and go as they are.
			let file = own?.value ? null : input.files.length === 1 ? input.files[0] : null;
			if (own?.value)
				file = await fetch(own.dataset.src)
					.then((answer) => (answer.ok ? answer.blob() : null))
					.catch(() => null);
			const image = file && (await load(file));
			if (now !== asked) return;
			if (image) {
				source = { image, file, own: Boolean(own?.value) };
				shown.src = image.src;
				[across.value, down.value] = [50, 50];
			}
			show();
		}

		const blob = (canvas, type) => new Promise((done) => canvas.toBlob(done, type, 0.86));
		/** A canvas as a file: a PNG where it came as one and is small, and else a JPEG on white. */
		async function filed(canvas, most) {
			const png = source.file.type === "image/png" ? await blob(canvas, "image/png") : null;
			if (png && png.size <= most) return new File([png], "picture.png", { type: "image/png" });
			const flat = document.createElement("canvas");
			[flat.width, flat.height] = [canvas.width, canvas.height];
			const pen = flat.getContext("2d");
			pen.fillStyle = "#fff";
			pen.fillRect(0, 0, flat.width, flat.height);
			pen.drawImage(canvas, 0, 0);
			return new File([await blob(flat, "image/jpeg")], "picture.jpg", { type: "image/jpeg" });
		}
		/** The whole picture, made smaller where the server wouldn't keep it. */
		async function smaller() {
			const { image, file } = source;
			const longest = Math.max(image.naturalWidth, image.naturalHeight);
			if (file.size <= MOST && longest <= 5000) return file;
			const canvas = document.createElement("canvas");
			const scale = Math.min(1, LONGEST / longest);
			canvas.width = Math.round(image.naturalWidth * scale);
			canvas.height = Math.round(image.naturalHeight * scale);
			canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
			return filed(canvas, MOST);
		}
		const put = (into, files) => {
			const all = new DataTransfer();
			for (const file of files) all.items.add(file);
			into.files = all.files;
		};

		const names = mail ? ["mail_picture", "mail_original", "mail_focus"] : ["picture", "original", "focus"];
		/** Each size, drawn as it is sent. */
		const drawn = () =>
			Promise.all(
				needed().map((size) => {
					const canvas = document.createElement("canvas");
					draw(canvas, size, timesOf(size));
					return filed(canvas, HEAVY);
				}),
			);
		const point = its(".point");
		const move = (event) => {
			const { left, top, width, height } = shown.getBoundingClientRect();
			const part = (at, all) => Math.round(Math.min(Math.max(at / all, 0), 1) * 100);
			[across.value, down.value] = [part(event.clientX - left, width), part(event.clientY - top, height)];
			show();
		};
		point.addEventListener("pointerdown", (event) => {
			event.preventDefault();
			point.setPointerCapture(event.pointerId);
			move(event);
		});
		point.addEventListener("pointermove", (event) => point.hasPointerCapture(event.pointerId) && move(event));

		input.dataset.required = input.required || (!mail && form.querySelector("[name=mine]")) ? "yes" : "";
		box.addEventListener("input", show);
		form.addEventListener("change", ({ target }) => {
			if (target === input || (!mail && target.name === "mine")) choose();
			else if (target.name === "package" || target.name === "format") show();
		});
		// A browser that goes back can bring the file along.
		addEventListener("pageshow", choose);

		return {
			/** Whether a picture is cut here. If not, what was chosen goes as it is. */
			cuts: () => !box.hidden && source !== null,
			/** The pictures as they would be sent. Nothing where they go as they are. */
			async files() {
				if (!source) return null;
				return box.hidden ? [source.file] : drawn();
			},
			async fill() {
				put(cuts, await drawn());
				put(original, source.own ? [] : [await smaller()]);
				focus.value = `${across.value} ${down.value}`;
			},
			/** Send what was cut in place of the file, or the file again. */
			name(cutting) {
				[input.name, cuts.name, original.name, focus.name] = cutting ? ["", ...names] : [names[0], "", "", ""];
			},
		};
	}

	const cutters = inputs.map(cutter);
	const [main] = document.querySelector("#picture") ? cutters : [];

	/** For whoever wants to see the ad in place first (client/try.js). */
	if (main) form.cuts = main.files;

	let busy = false;
	form.addEventListener("submit", async (event) => {
		const cutting = cutters.filter((one) => one.cuts());
		if (cutting.length === 0) return;
		event.preventDefault();
		if (busy) return;
		busy = true;
		try {
			for (const one of cutting) await one.fill();
			for (const one of cutting) one.name(true);
			HTMLFormElement.prototype.submit.call(form);
		} finally {
			// What is sent was read already. Whoever comes back finds the form as it was.
			for (const one of cutting) one.name(false);
			busy = false;
		}
	});
})();
