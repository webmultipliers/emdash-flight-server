/** The kinds of ad this page can show, each with a made-up one, and the places they can go. A new kind in formats.ts is here by itself. Pure. */

import type { Ad } from "../src/flight/creative.ts";
import { exampleOf, type Format, KINDS_OF_AD } from "../src/flight/formats.ts";
import { addDays } from "../src/flight/time.ts";

export interface Kind extends Format {
	key: keyof typeof NEEDS;
	ad: Ad;
}

/** Each kind, and an ad that counts down, which any ad with words can. */
export function kindsOn(today: string): Kind[] {
	const counting = { desc: "20% off every bread knife. It ends {countdown}.", counts_to: addDays(today, 12), after: "The sale is over." };
	return [
		...(Object.entries(KINDS_OF_AD) as [keyof typeof KINDS_OF_AD, Format][]).map(([key, format]) => ({ ...format, key, ad: exampleOf(key) })),
		{
			...KINDS_OF_AD.text,
			key: "countdown" as const,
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

const ANYWHERE = "Any place on a page that takes this kind.";
/** What each kind needs besides the sponsor's name, and where it can go. docs/ads.md has all of it. */
export const NEEDS: Record<keyof typeof KINDS_OF_AD | "countdown", { needs: string; goes: string }> = {
	text: { needs: "A message, a link and its text.", goes: ANYWHERE },
	image: { needs: "A picture and a description of it, a headline, a link and its text.", goes: ANYWHERE },
	native: {
		needs: "A picture and a description of it, a headline and a link.",
		goes: "A list of articles, where it looks like one of them and says that it is sponsored.",
	},
	cards: { needs: "Two to six pictures, each with a description, a headline and a link.", goes: ANYWHERE },
	coupon: { needs: "A headline, a code, a link and its text.", goes: ANYWHERE },
	poll: { needs: "A question, two to five answers, a link and its text.", goes: ANYWHERE },
	video: {
		needs: "A film of up to 5 MB, its first picture and a description, a headline, a link and its text. Captions too, if anything is said.",
		goes: ANYWHERE,
	},
	audio: { needs: "A recording of up to 5 MB, every word that is said in it, a headline, a link and its text.", goes: ANYWHERE },
	banner: {
		needs: "A picture in exactly one of the place’s sizes, a description of it and a link.",
		goes: "A place with a fixed size, and an email. It is the only kind that an email can show.",
	},
	html: { needs: "Its own page, as HTML or a zip, a link and a description.", goes: "A place with a fixed size." },
	countdown: { needs: "What a text ad needs, the last day, and what it says afterwards.", goes: "Wherever a text ad can go." },
};
