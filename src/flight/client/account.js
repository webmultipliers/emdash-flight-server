/**
 * What a sponsor's account needs a script for: asking the device for a passkey.
 * The server says what to ask (signin.ts), and checks every answer.
 */
(() => {
	/** Its sentences in the language of the page, which brings them (SCRIPTS in words.ts). */
	const words = JSON.parse(document.documentElement.dataset.words ?? "{}");
	const t = (said, ...values) => (words[said] ?? said).replace(/\{(\d)\}/g, (_, at) => values[at]);

	const bytes = (text) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (one) => one.charCodeAt(0));
	const text = (buffer) =>
		btoa(Array.from(new Uint8Array(buffer), (one) => String.fromCharCode(one)).join(""))
			.replaceAll("+", "-")
			.replaceAll("/", "_")
			.replaceAll("=", "");

	async function ask(body) {
		const response = await fetch("/account/key", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
		const said = await response.json().catch(() => ({ problem: t("Too many tries, or the server didn’t answer. Wait a minute, then try again.") }));
		if (said.problem) throw new Error(said.problem);
		return said;
	}

	async function answer(what, asked) {
		const options = { ...asked, challenge: bytes(asked.challenge) };
		if (what === "in") {
			const { id, type, response } = await navigator.credentials.get({ publicKey: options });
			return {
				id,
				rawId: id,
				type,
				response: { clientDataJSON: text(response.clientDataJSON), authenticatorData: text(response.authenticatorData), signature: text(response.signature) },
			};
		}
		const { id, type, response } = await navigator.credentials.create({
			publicKey: {
				...options,
				user: { ...asked.user, id: bytes(asked.user.id) },
				excludeCredentials: asked.excludeCredentials.map((one) => ({ ...one, id: bytes(one.id) })),
			},
		});
		return { id, rawId: id, type, response: { clientDataJSON: text(response.clientDataJSON), attestationObject: text(response.attestationObject) } };
	}

	/** What a browser's own refusal means, in words. */
	const WHY = {
		NotAllowedError: t("Nothing was chosen, or it took too long. Try again."),
		InvalidStateError: t("This device has a passkey for this account already."),
		SecurityError: t("Passkeys don’t work at this address."),
		NotSupportedError: t("This device can’t make the kind of passkey this needs. Try another one."),
	};

	for (const box of document.querySelectorAll("[data-passkey]")) {
		const { passkey: what, link } = box.dataset;
		const wrong = document.querySelector(`[data-wrong="${what}"]`);
		box.hidden = false;
		if (!window.PublicKeyCredential) {
			box.hidden = true;
			wrong.textContent = t("This browser can’t use passkeys. Open this page in another one.");
			continue;
		}
		const button = box.querySelector("button");
		button.addEventListener("click", async () => {
			button.disabled = true;
			wrong.textContent = "";
			try {
				await ask({ what, link, answer: await answer(what, await ask({ what, link })) });
				// The link is used up, so its page is left. Any other shows what changed.
				if (what === "new") location.replace("/account");
				else location.reload();
			} catch (error) {
				wrong.textContent = WHY[error.name] ?? error.message;
				button.disabled = false;
			}
		});
	}
})();
