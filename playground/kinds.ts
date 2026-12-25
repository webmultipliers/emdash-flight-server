/** The kinds of ad this page can show, each with a made-up one, and the places they can go. A new kind in formats.ts is here by itself. Pure. */

import type { Ad } from "../src/flight/creative.ts";
import { exampleOf, type Format, KINDS_OF_AD } from "../src/flight/formats.ts";
import { addDays } from "../src/flight/time.ts";

export interface Kind extends Format {
	key: string;
	ad: Ad;
}

/** Each kind, and an ad that counts down, which any ad with words can. */
export function kindsOn(today: string): Kind[] {
	const counting = { desc: "20% off every bread knife. It ends {countdown}.", counts_to: addDays(today, 12), after: "The sale is over." };
	return [
		...Object.entries(KINDS_OF_AD as Record<string, Format>).map(([key, format]) => ({ ...format, key, ad: exampleOf(key) })),
		{
			...KINDS_OF_AD.text,
			key: "countdown",
			name: "Countdown",
			what: "a text ad that says how many days are left, and changes at midnight",
			good: "For anything with a last day. Any ad with words of its own can count down, and nobody has to be awake for it.",
			ad: { ...exampleOf("text"), ...counting },
		},
	];
}

/** Where an ad can go besides next to something on the page, each with a kind of ad that suits it. */
export const PLACES = [
	{
		...{ name: "Between the items of a list", position: "every:3", selector: ".articles", kind: "native" },
		says: "After every few articles, up to five times. An item for a list belongs here.",
	},
	{
		...{ name: "Along the bottom of the window", position: "edge:bottom", selector: "", kind: "countdown" },
		says: "It stays while the reader scrolls, never covers what the page keeps there, and stays closed once it is closed.",
	},
	{
		...{ name: "In the corner of the window", position: "edge:corner", selector: "", kind: "text" },
		says: "The same in a corner, where there is room for one.",
	},
	{
		...{ name: "As a reader leaves", position: "leaving", selector: "", kind: "poll" },
		says: "Once, on computers only, and only for the website’s own ads: nobody can buy a place that is in a reader’s way.",
	},
];

/** An ad in an email, which no script draws: a picture in a link, which the server chooses as the email is opened. */
export const EMAIL = {
	name: "In an email",
	says: "A newsletter runs no script, so the ad is a picture in a link. The server chooses it each time the email is opened, and a click opens the ad that reader saw. Nothing is pasted that stays as it was.",
};
