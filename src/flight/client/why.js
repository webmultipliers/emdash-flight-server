/**
 * What a pressed label opens, on a website whose readers can ask why they see
 * an ad, in a small box over it: who it is from, that nothing about the reader was kept, and a way to
 * report it with one of a few reasons, or to stop seeing its sponsor here.
 * flight.js loads this only when a label is pressed, and gives it what it
 * needs. It sets no cookie, and sends only the showing's own code and the
 * reason. A sponsor the reader hides is remembered by their browser, for this
 * website, and the panel says so.
 */
(() => {
	const STYLE = `
		.why { position: absolute; z-index: 1; box-sizing: border-box; max-width: min(17rem, 100%); margin-top: 0.25rem; padding: 0.5rem 0.625rem; border: 1px solid; border-radius: 0.25rem; background: Canvas; color: CanvasText; font-size: 0.75rem; line-height: 1.4; text-align: start; box-shadow: 0 2px 8px rgb(0 0 0 / 0.2); }
		.why p { margin: 0; }
		.why p + p:not(:empty) { margin-top: 0.375rem; }
		.why button { margin: 0 0.75rem 0 0; padding: 0.125rem 0; border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; cursor: pointer; }
	`;
	/** The reasons the server takes (reports.ts), in the words a reader presses. */
	const REASONS = { misleading: "It is misleading", offensive: "It is offensive", broken: "It doesn’t work", unsuitable: "It doesn’t belong here" };
	const styled = new WeakSet();

	const make = (tag, text) => {
		const element = document.createElement(tag);
		element.textContent = text;
		return element;
	};
	const button = (text, press) => {
		const one = make("button", text);
		one.type = "button";
		one.addEventListener("click", press);
		return one;
	};

	/** Open what is behind a label, or close it when it is open. Every word is written as text. */
	document.currentScript.open = ({ server, site, others, label, box, token, sponsor, code, hidden, keep = () => {}, hide }) => {
		/** What the reader hid while this was open. It is kept at once, because they may leave. Its ad goes when the panel closes, so that what was pressed can be read and undone. */
		let pressed = null;
		const close = () => {
			box.querySelector(".why")?.remove();
			label.setAttribute("aria-expanded", "false");
			if (pressed) {
				hide(pressed);
			}
		};
		if (box.querySelector(".why")) {
			close();
			return;
		}
		const root = box.getRootNode();
		if (!styled.has(root)) {
			styled.add(root);
			try {
				const sheet = new CSSStyleSheet();
				sheet.replaceSync(STYLE);
				root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
			} catch {
				root.append(make("style", STYLE));
			}
		}

		const panel = make("div", "");
		panel.className = "why";
		panel.setAttribute("part", "why");
		panel.setAttribute("role", "group");
		panel.setAttribute("aria-label", "About this message");
		const said = make("p", "");
		said.setAttribute("role", "status");
		const buttons = make("p", "");
		const done = button("Close", () => {
			close();
			label.focus();
		});
		const send = (reason) => {
			buttons.replaceChildren(done);
			fetch(server + "/v1/report", {
				method: "POST",
				credentials: "omit",
				referrerPolicy: "no-referrer",
				cache: "no-store",
				keepalive: true,
				headers: { "Content-Type": "text/plain" },
				body: JSON.stringify({ v: 1, token, reason }),
			}).then(
				() => {
					said.textContent = `Thank you. ${site} was told. Nothing about you was sent.`;
				},
				() => {
					said.textContent = "That couldn’t be sent. Try again later.";
				},
			);
			done.focus();
		};
		const ask = () => {
			said.textContent = "What is wrong with it?";
			buttons.replaceChildren(...Object.entries(REASONS).map(([reason, words]) => button(words, () => send(reason))), done);
			buttons.firstChild.focus();
		};
		const name = sponsor || "this sponsor";
		const first = () => {
			const others = hidden().filter((one) => one.code !== code);
			buttons.replaceChildren(
				button("Report", ask),
				...(code ? [button(`Hide ${name}`, stop)] : []),
				...(others.length > 0 ? [button(others.length === 1 ? `Show ${others[0].name} again` : `Show the ${others.length} I hid again`, again)] : []),
				done,
			);
		};
		const stop = () => {
			const before = hidden();
			pressed = [...before.filter((one) => one.code !== code), { code, name }];
			keep(pressed);
			said.textContent = `You won’t see ${name} on ${site} in this browser. Only your browser remembers that.`;
			buttons.replaceChildren(
				button("Undo", () => {
					pressed = null;
					keep(before);
					said.textContent = "";
					first();
					buttons.firstChild.focus();
				}),
				done,
			);
			buttons.firstChild.focus();
		};
		const again = () => {
			hide([]);
			said.textContent = "Your browser forgot them. They can show again.";
			first();
			done.focus();
		};
		first();
		panel.append(
			make(
				"p",
				`${sponsor ? `From ${sponsor}, a sponsor of ${site}.` : `From a sponsor of ${site}.`} It was chosen without a profile of you: nothing about you is kept, and no cookie is set.${others ? " It can load files from other companies, which then learn your IP address and browser." : ""}`,
			),
			said,
			buttons,
		);
		panel.addEventListener("keydown", (event) => {
			if (event.key === "Escape") {
				close();
				label.focus();
			}
		});
		label.after(panel);
		label.setAttribute("aria-expanded", "true");
	};
})();
