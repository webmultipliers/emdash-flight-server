/** The seven stops of the tour: who looks at each page, and what it shows of the one booking. Its numbers are the story's. */

import { brief } from "../../src/flight/time.ts";
import type { Surface, tour } from "./surfaces.ts";

type Facts = Awaited<ReturnType<typeof tour>>["facts"];

export interface Stop {
	key: string;
	/** In the row of all stops. */
	name: string;
	/** Who does what there. */
	turn: string;
	title: string;
	/** The product's page, and what a frame around it is called. */
	surface?: Surface;
	/** Where in that page its frame opens, when what matters isn't on top. */
	at?: string;
	shows: string;
	who: string;
	what: string;
	rule: string;
	next: string;
	deeper?: { surface?: Surface; shows?: string; says: string; links: [string, string][] };
}

export const stopsOf = (facts: Facts): Stop[] => {
	const days = `${brief(facts.first)} to ${brief(facts.last)}`;
	return [
		{
			...{ key: "offer", name: "Offer", turn: "The website says what it sells", title: "A website puts its ad space on a page", surface: "kit" },
			shows: `The media kit of ${facts.site}`,
			who: `Someone at ${facts.sponsor}, who has never heard of this server and has no account.`,
			what: `${facts.site} sells three parts of the views under its articles. ${facts.sponsor} looks at “${facts.pack}”: ${facts.share}% of the views for a week, for ${facts.price}.`,
			rule: "A package is a share of the views for some days, not a number of them. The kit is made from the server’s records, so it never says an old price or a day that is taken.",
			next: `${facts.sponsor} asks for the week of ${days}.`,
			deeper: {
				says: "A price can depend on the days: less for booking early, more in a season or when little is left. Every sentence a sponsor reads comes in the language of the website.",
				links: [
					["docs/selling#prices-that-depend-on-the-days", "Prices that depend on the days"],
					["docs/selling#the-media-kit", "The media kit"],
				],
			},
		},
		{
			...{ key: "ask", name: "Ask", turn: "The sponsor asks for a week", title: "The sponsor writes the ad and asks", surface: "shop" },
			shows: `The page for sponsors of ${facts.site}, with its form`,
			who: `${facts.sponsor}, still without an account.`,
			what: `They choose “${facts.pack}”, the first day and the words of their ad. In this story the request is already sent, so the form here sends nothing.`,
			rule: "A request is no booking. A stranger wrote it, so it stays out of the sponsors, ads and orders until someone at the website books it, and then it is a draft.",
			next: `${facts.site} reads the request and answers.`,
			deeper: {
				...{ surface: "asked", shows: `The private page ${facts.sponsor} got after asking` },
				says: "After sending, the sponsor has one private page. Its address is its only key, and it says where the request stands. A code can take something off the price, and days that are taken have a waiting list.",
				links: [["docs/selling", "Selling to sponsors"]],
			},
		},
		{
			...{ key: "agree", name: "Agree", turn: "Both sides agree on the words", title: "What was agreed is written down once", surface: "agreed" },
			shows: `The insertion order ${facts.sponsor} accepted`,
			who: `${facts.sponsor}, on their private page. ${facts.site} asked them to accept the booking.`,
			what: `The same booking as a document: ${facts.share}% of the views in “${facts.where}”, ${days}, ${facts.price}. Someone typed their name under it, and the exact words were kept with a fingerprint.`,
			rule: "Accepted words never change. If the booking changes later, this document stays and a new one can be asked for. A missing acceptance never stops an ad, and the document claims no more than it proves.",
			next: "The order is authorized. From its first day, the server reads it whenever a page asks for an ad.",
			deeper: {
				...{ surface: "proposed", shows: `The proposal ${facts.site} sent before` },
				says: "Before that, the website sent this proposal: the same booking, held for a few days, at an address only its reader has.",
				links: [
					["docs/selling#write-a-proposal", "Write a proposal"],
					["docs/bookings", "Running a booking"],
				],
			},
		},
		{
			...{ key: "run", name: "Run", turn: "The server decides, reader by reader", title: "The order is what the server reads", surface: "test", at: "answer" },
			shows: `“Test a request” in the admin of ${facts.site}, on the fourth day`,
			who: `Whoever runs ${facts.site}, signed in to the admin.`,
			what: `Five bookings want the place in the article that week. This screen asks for an ad as a recipe page would, on a phone, and says what each booking gets of such a request and why. Every time a page asks, the server splits the chance this way and draws one.`,
			rule: `${facts.sponsor} was sold ${facts.share}% of the views, so it gets that chance on every request, however many readers come. Others have a share of some pages or some hours only, and the website’s own ad has what nobody bought.`,
			next: "A reader opens an article.",
			deeper: {
				...{ surface: "overview", shows: `The Overview of the same admin, that afternoon` },
				says: "The Overview is what opens first: what is live, what needs attention and what ends soon, with the counts so far. Its chart is drawn by a script, so it is left out here, and nothing on these two screens can be pressed. The playground decides this very week reader by reader, with the server’s own code, and plays the harder cases: a competitor on the page, one sponsor with the whole page, a goal that is reached, and a reader who didn’t let another company in.",
				links: [
					["playground/#day", "Watch the first day"],
					["playground/#hard", "Try a harder day"],
					["docs/tour", "The admin’s screens, as pictures"],
				],
			},
		},
		{
			...{ key: "read", name: "Read", turn: "A reader sees the ad", title: "A reader gets one ad, and no cookie" },
			shows: `An article of ${facts.site} with the ad of ${facts.sponsor}`,
			who: `A reader of ${facts.site}.`,
			what: `The article asks the server once and gets the ad that won, and nothing else: no other candidate, share or price leaves the server. The script that websites load draws it here. Press “Sponsored”: this website lets its readers ask why they see an ad, report it, or hide its sponsor.`,
			rule: "The ad is written as text, under the word “Sponsored”, and sets no cookie. It counts as served once it is on the page, and as seen once it was in view. A report is one of four reasons and never typed words. A hidden sponsor is remembered by the reader’s browser alone, and here not even there.",
			next: `After the last day, ${facts.sponsor} wants to know what they got.`,
			deeper: {
				says: "Hide the sponsor, and the article asks again and gets the website’s own ad. An ad with another company’s code waits for the reader’s yes in the website’s own consent tool, which the server reads and never keeps. Every kind of ad is drawn live in the gallery, on a light page and a dark one.",
				links: [
					["docs/consent", "Consent"],
					["playground/gallery", "Every kind of ad"],
					["docs/privacy", "What is kept about readers"],
				],
			},
		},
		{
			...{ key: "prove", name: "Prove", turn: "The sponsor sees what they got", title: "The sponsor sees what they got", surface: "results" },
			shows: `The results page of ${facts.sponsor}`,
			who: `${facts.sponsor}, or anyone they pass this page on to. It holds no price and names no other sponsor.`,
			what: `Of ${facts.readers.toLocaleString("en-US")} times the place was asked for an ad that week, theirs was served ${facts.served.toLocaleString("en-US")} times: ${facts.got}, for the ${facts.share}% they were sold. It was seen ${facts.seen.toLocaleString("en-US")} times and clicked ${facts.clicks}.`,
			rule: "The server checks its own work. It looks back at days that are over, splits each one again as it was sold, and says “As sold” or gives the reason for less. A small difference is chance, because every view is drawn.",
			next: `${facts.site} sends the invoice.`,
			deeper: {
				says: "In the playground you can book this week yourself and see the same check, and what a competitor or a whole-page order does to it.",
				links: [
					["playground/#result", "See what you got"],
					["docs/bookings#did-they-get-what-they-bought", "Did they get what they bought?"],
				],
			},
		},
		{
			...{ key: "settle", name: "Settle and renew", turn: "An invoice, and the next week", title: "The invoice, and the way back", surface: "invoice" },
			shows: `Invoice ${facts.invoice}`,
			who: `${facts.sponsor}, by a private link to this one document.`,
			what: `Invoice ${facts.invoice} over ${facts.price}, for the booking of the first stop. The booking got what it was sold, so there is no credit to take off.`,
			rule: "The server never touches money. An invoice is written once, with the next number, and nothing changes it afterwards. Nothing about a payment ever stops an ad.",
			next: "The sponsor’s own page keeps their words for the next booking, and the tour is back at its first stop.",
			deeper: {
				...{ surface: "booking", shows: `The private page of ${facts.sponsor} after the week` },
				says: "This is the same private page as at the second stop, now that the week is over: the results, the ad, and a way to book again with the same words.",
				links: [
					["docs/payments", "Getting paid"],
					["docs/accounting", "Accounting"],
				],
			},
		},
	];
};
