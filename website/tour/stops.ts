/**
 * The seven stops of the tour, and what each shows of the one booking. Its numbers are the story's. The notes name
 * no date: the pages the server made have those of the week, and a note reads the same whenever someone comes by.
 */

import type { Surface, tour } from "./surfaces.ts";

type Facts = Awaited<ReturnType<typeof tour>>["facts"];

/** A page of the product in a frame. */
interface Shown {
	surface: Surface;
	/** What the frame is called, for whoever can't see it. The page in it can be read as any other. */
	shows: string;
	/** Its frame is tall, when what matters isn't on top of the page. */
	tall?: boolean;
}

export interface Stop extends Omit<Shown, "surface"> {
	key: string;
	/** In the row of all stops. */
	name: string;
	title: string;
	surface?: Surface;
	/** What happens there. */
	what: string;
	/** What that means for whoever owns the website. */
	means: string;
	/** A second page that belongs to the stop. */
	also?: Shown & { title: string; says: string };
	deeper: Partial<Shown> & { says: string; links: [string, string][] };
}

const many = (count: number): string => count.toLocaleString("en-US");

export const stopsOf = (facts: Facts): Stop[] => [
	{
		...{ key: "offer", name: "Offer", title: "A website shows what it sells", surface: "kit" },
		shows: `The media kit of ${facts.site}`,
		what: `${facts.sponsor} wants to reach people who bake, and finds this page. It has each package with its price, and the weeks that are free. They like “${facts.pack}”: one ad view in four, for a week.`,
		means:
			"You set the prices. This page, called a media kit, always shows the current offer, never an old price or a week that is already taken. You sell a share of your views, so you never have to promise how many readers will come.",
		deeper: {
			says: "A price can depend on the days: less for booking early, more in a season or when little is left.",
			links: [
				["docs/selling#prices-that-depend-on-the-days", "Prices that depend on the days"],
				["docs/selling#the-media-kit", "The media kit"],
			],
		},
	},
	{
		...{ key: "ask", name: "Ask", title: "The sponsor writes an ad and asks", surface: "shop" },
		shows: `The page for sponsors of ${facts.site}, with its form`,
		what: `${facts.sponsor} picks “${facts.pack}” and a Monday, and writes the ad: “${facts.words.desc}” They can see it on the website before they send it, and they need no account.`,
		means: "Asking costs the sponsor nothing and books nothing. You read the request, and then you say yes or no.",
		deeper: {
			...{ surface: "asked", shows: `The private page ${facts.sponsor} got after asking` },
			says: "After sending, the sponsor has a private link that shows where the request stands. A discount code can take something off the price, and a week that is taken has a waiting list.",
			links: [["docs/selling", "Selling to sponsors"]],
		},
	},
	{
		...{ key: "agree", name: "Agree and pay", title: "They agree, and the sponsor pays", surface: "agreed" },
		shows: `The agreement ${facts.sponsor} accepted`,
		what: `${facts.site} says yes, and ${facts.sponsor} accepts. The booking is written down once: the week, the spot, the share, the price, and who accepted it when. Publishers call this an insertion order.`,
		means:
			"You and the sponsor both have the same words to go back to. An approved ad runs on its days even if the sponsor pays an invoice later, unless you chose to wait for the money.",
		also: {
			...{ surface: "pay", tall: true, title: "Then they pay", shows: `The private page of ${facts.sponsor}, with what is left to pay` },
			says: `${facts.sponsor} presses Pay, and ${facts.price} goes into ${facts.site}’s own Stripe account, less Stripe’s fee. Flight never touches the money. It asks Stripe whether it came, and marks the booking as paid.`,
		},
		deeper: {
			...{ surface: "proposed", shows: `The proposal ${facts.site} sent before` },
			says: `Before that, ${facts.site} sent this proposal, and held the week for a few days.`,
			links: [
				["docs/payments", "Taking payments"],
				["docs/selling#write-a-proposal", "Write a proposal"],
				["docs/bookings", "Running a booking"],
			],
		},
	},
	{
		...{ key: "run", name: "Run", title: "A reader comes, and one ad is picked", surface: "test", tall: true },
		shows: `A test of the ads, in the admin of ${facts.site}, in the middle of the week`,
		what: "Several sponsors bought this spot. When a page opens, the server picks one of them by what each bought. Here the website’s owner looks up who can show on a recipe page.",
		means: "You don’t switch ads by hand. The page and the hour decide, not who the reader is, and what nobody bought goes to your own ad.",
		deeper: {
			...{ surface: "overview", shows: "The Overview of the same admin, that afternoon" },
			says: "The Overview is what you see first when you sign in: what is running, what needs your attention and what ends soon.",
			links: [
				["playground/#day", "Watch a day of readers"],
				["docs/tour", "One sponsor, screen by screen"],
			],
		},
	},
	{
		...{ key: "read", name: "Read", title: "A reader sees one ad, and nobody follows them" },
		shows: `An article of ${facts.site} with the ad of ${facts.sponsor}`,
		what: "The page gets one ad and nothing else. Who else bought this spot, and for how much, stays with the website. Press “Sponsored” to ask why you see the ad, to report it, or to hide its sponsor.",
		means:
			"Your readers aren’t followed around the internet. The ad sets no cookie, and the server keeps no profile of anyone. So it can’t know who saw an ad before, and the same reader may see the same one more than once.",
		deeper: {
			says: "An ad with another company’s code waits until the reader says yes in the website’s own consent tool.",
			links: [
				["docs/consent", "Consent"],
				["playground/gallery", "Every kind of ad"],
				["docs/privacy", "What is kept about readers"],
			],
		},
	},
	{
		...{ key: "prove", name: "Prove", title: "The sponsor sees what they got", surface: "results" },
		shows: `The results page of ${facts.sponsor}`,
		what: `${facts.sponsor} bought ${facts.share}% of the views and got ${facts.got}: ${many(facts.served)} of ${many(facts.readers)}. Readers saw the ad ${many(facts.seen)} times, which means that half of it was in view for a second, and clicked it ${facts.clicks} times.`,
		means:
			"You and the sponsor read the same numbers. This page holds no price and names no other sponsor, so they can pass it on. When a booking falls short, the server says why and suggests a credit.",
		deeper: {
			says: "In the playground you can book this week yourself, and see the same check.",
			links: [
				["playground/#result", "See what you got"],
				["docs/bookings#did-they-get-what-they-bought", "Did they get what they bought?"],
			],
		},
	},
	{
		...{ key: "settle", name: "Settle and renew", title: "The invoice, and the next week", surface: "invoice" },
		shows: `Invoice ${facts.invoice}`,
		what: `${facts.sponsor} gets an invoice for their books. It says what they bought, that they paid ${facts.price}, and that nothing is left to pay.`,
		means: "Invoices are numbered for you, and one never changes after it is written. The sponsor’s page keeps their ad, so another week takes one form.",
		deeper: {
			...{ surface: "booking", shows: `The private page of ${facts.sponsor} after the week` },
			says: "The sponsor’s private page now has the results, and a button to sponsor the website again.",
			links: [
				["docs/payments", "Taking payments"],
				["docs/accounting", "Invoices, shares and your books"],
			],
		},
	},
];
