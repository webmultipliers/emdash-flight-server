/** The tour's article: the ad of its booking, drawn by the script that websites load, in a page that asks nobody for anything. */

import { website } from "../../playground/website.ts";

const frame = document.querySelector<HTMLIFrameElement>("#reader");
// This website lets its readers ask why they see an ad, so the label is a button: it reports the ad, or hides its sponsor, as on a real page.
if (frame)
	website(frame, undefined, ["article"], { code: "made-up-name", instead: JSON.parse(frame.dataset.house as string) }).show(
		"recipes",
		JSON.parse(frame.dataset.words as string),
	);
