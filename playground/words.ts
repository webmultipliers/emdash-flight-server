/** The kinds of ad and the places in words, for whoever runs no script. They are written into the gallery as it is built. Pure. */

import { EMAIL, kindsOn, NEEDS, PLACES } from "./kinds.ts";
import { TODAY } from "./story.ts";

const safe = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const p = (text: string): string => `<p>${safe(text)}</p>`;

/** The kinds of ad. The gallery's script puts live ones in their place. */
export const kindsInWords = (): string =>
	kindsOn(TODAY)
		.map(({ key, name, what, good }) => {
			const { needs, goes } = NEEDS[key];
			return `<article aria-labelledby="${key}"><h3 id="${key}">${safe(name)}</h3>${p(`${what[0].toUpperCase()}${what.slice(1)}. ${good}`)}<p><b>It needs:</b> ${safe(needs)}${goes ? ` <b>Where it can go:</b> ${safe(goes)}` : ""}</p></article>`;
		})
		.join("");

export const placesInWords = (): string => [...PLACES, EMAIL].map(({ name, says }) => `<article><h3>${safe(name)}</h3>${p(says)}</article>`).join("");
