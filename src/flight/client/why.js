/**
 * What a pressed label opens, on a website whose readers can ask why they see
 * an ad, in a small box over it: who it is from, that nothing about the reader was kept, and a way to
 * report it with one of a few reasons. flight.js loads this only when a label
 * is pressed, and gives it what it needs. It sets no cookie, stores nothing,
 * and sends only the showing's own code and the reason.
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
	document.currentScript.open = ({ server, site, label, box, token, sponsor }) => {
		const close = () => {
			box.querySelector(".why")?.remove();
			label.setAttribute("aria-expanded", "false");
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
		buttons.append(button("Report", ask), done);
		panel.append(
			make(
				"p",
				`${sponsor ? `From ${sponsor}, a sponsor of ${site}.` : `From a sponsor of ${site}.`} Chosen for this page, not for you: nothing about you is kept, and no cookie is set.`,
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
