/** Says once that somebody began to fill in the form of the page for sponsors, and nothing of what they type. */
document
	.querySelector("form")
	?.addEventListener("input", () => fetch(`${location.pathname}?begun`, { method: "POST", keepalive: true }).catch(() => {}), { once: true });
