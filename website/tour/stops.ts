/**
 * The seven stops of the tour: who looks at each page, and what it shows of the one booking. Its numbers are the
 * story's. The notes name no date: the pages the server made have those of the made-up week, and a note reads the
 * same whenever someone comes by.
 */

import type { Surface, tour } from "./surfaces.ts";

type Facts = Awaited<ReturnType<typeof tour>>["facts"];

/** A page of the product in a frame. */
interface Shown {
	surface: Surface;
	/** What the frame is called. */
	shows: string;
	/** What is on it, in words, for whoever can't or won't look into the frame. */
	sees: string;
	/** Its frame is tall, when what matters isn't on top of the page. */
	tall?: boolean;
}

export interface Stop extends Omit<Shown, "surface"> {
	key: string;
	/** In the row of all stops. */
	name: string;
	/** Who does what there. */
	turn: string;
	title: string;
	surface?: Surface;
	who: string;
	what: string;
	rule: string;
	next: string;
	/** A second page that belongs to the stop. */
	also?: Shown & { title: string; says: string };
	/** Whether something it says hasn't been tried with real money or real readers. */
	untried?: string;
	deeper: Partial<Shown> & { says: string; links: [string, string][] };
}

const many = (count: number): string => count.toLocaleString("en-US");
const list = (all: string[]): string => `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;

export const stopsOf = (facts: Facts): Stop[] => {
	const chances = facts.chances.filter(({ chance }) => chance > 0).map(({ name, chance }) => `${name} ${Math.round(chance * 100)}%`);
	return [
		{
			...{ key: "offer", name: "Offer", turn: "The website says what it sells", title: "A website puts its ad space on a page", surface: "kit" },
			shows: `The media kit of ${facts.site}`,
			sees: `The page says what ${facts.site} is about and lets a visitor try out an ad. Under that are its packages: ${list(facts.packs.map(({ name, share, price }) => `“${name}”, ${share}% of the views for a week, for ${price}`))}. It says when each is free, and what an ad needs.`,
			who: `Someone at ${facts.sponsor}, a business that would like to reach people who bake. They have never heard of this server, and have no account.`,
			what: `They look at “${facts.pack}”: ${facts.share}% of the views in articles for a week, for ${facts.price}. That is one view in four, however many readers come.`,
			rule: "What is sold is a share of the views for some days, not a number of them. The media kit, which is the page that tells sponsors what a website offers, is made from the website’s own records. So it never shows an old price or a week that is taken.",
			next: `${facts.sponsor} picks a week and asks for it.`,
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
			sees: `One form: the three packages with their prices, the first day, the words of the ad, and an email address for the answer. A button shows the ad on the website itself before anything is sent. The last line says that sending isn’t a purchase.`,
			who: `${facts.sponsor}, still without an account.`,
			what: `They choose “${facts.pack}” and a Monday, and write their ad: “${facts.words.desc}” In this story they have sent it already, so the form here sends nothing.`,
			rule: "Asking books nothing and costs nothing. A stranger wrote the request, so it waits apart from the real bookings until someone at the website has read it and said yes.",
			next: `${facts.site} reads the request and answers.`,
			deeper: {
				...{ surface: "asked", shows: `The private page ${facts.sponsor} got after asking` },
				sees: "It says that the request waits for an answer, and shows the ad, the package, the days and the price.",
				says: "After sending, the sponsor has one link that is theirs alone. Whoever has it can see where the request stands, so they keep it to themselves. A discount code can take something off the price, and a week that is taken has a waiting list.",
				links: [["docs/selling", "Selling to sponsors"]],
			},
		},
		{
			...{
				key: "agree",
				name: "Agree and pay",
				turn: "Both sides agree, and the sponsor pays",
				title: "They agree on the words, and the sponsor pays",
				surface: "agreed",
			},
			shows: `The agreement ${facts.sponsor} accepted`,
			sees: `A document of one page, called an insertion order: who sells and who buys, the week, ${facts.share}% of the views in the place “${facts.where}”, and ${facts.price}. Under it is the name of the person who accepted it, and when.`,
			who: `${facts.sponsor}, on their private page. ${facts.site} said yes and asked them to accept the booking.`,
			what: `The booking is written down once, as a document their finance department can file. Someone at ${facts.sponsor} typed their name under it. The server kept the exact words with a fingerprint of them, so any change would show.`,
			rule: `An ad that was approved to run does so on its days, even if the sponsor pays an invoice later. A website can also choose that an ad waits for its payment. Either way the server never stops a running ad over money: that conversation is between ${facts.site} and ${facts.sponsor}.`,
			next: `${facts.site} approves the ad to run. From its first day, the server counts ${facts.sponsor} in whenever a page asks for an ad.`,
			also: {
				...{ surface: "pay", tall: true, title: "Then they pay", shows: `The private page of ${facts.sponsor}, with what is left to pay` },
				says: `${facts.sponsor} presses Pay and pays ${facts.price} on a page of Stripe, a payment service. The money goes into the Stripe account of ${facts.site}, less Stripe’s fee. The server never touches it. It asks Stripe whether the money came, and marks the booking as paid.`,
				sees: `The same private page as before. The week is on hold until it is paid. It has a button that says “Pay ${facts.price}”, a line that says who gets the money, the accepted agreement, and the ad.`,
			},
			untried: "Paying was tried in tests, and not yet for real, with real money",
			deeper: {
				...{ surface: "proposed", shows: `The proposal ${facts.site} sent before` },
				sees: `The same offer on one page: the place, the share, the week and ${facts.price}, with a note and the day it holds until.`,
				says: "Before that, the website sent this proposal: the same booking, held for a few days, at an address only its reader has.",
				links: [
					["docs/payments", "Taking payments"],
					["docs/selling#write-a-proposal", "Write a proposal"],
					["docs/bookings", "Running a booking"],
				],
			},
		},
		{
			...{ key: "run", name: "Run", turn: "The server decides, reader by reader", title: "What was sold decides which ad shows", surface: "test", tall: true },
			shows: `“Test a request” in the admin of ${facts.site}, in the middle of the week`,
			sees: `A form that asks for an ad as a page would, here a recipe on a phone. Under it is a list of the five bookings with the chance each has: ${list(chances)}. The website’s own ad is out, because sponsors have all of this one.`,
			who: `Whoever runs ${facts.site}, signed in to the admin: the pages where they run it.`,
			what: "Five bookings want this place. The server splits the chance by what each bought, for this page, this hour and this device. Then it draws one. That happens again for every reader.",
			rule: `${facts.sponsor} was sold ${facts.share}% of the views, so it has that chance every time, however many readers come. Others bought a share of some pages or some hours only. What nobody bought goes to the website’s own ad.`,
			next: "A reader opens an article.",
			deeper: {
				...{ surface: "overview", shows: "The Overview of the same admin, that afternoon" },
				sees: "It lists what is live and with which share, what needs attention, and what ends soon.",
				says: "The Overview is what opens first. Its chart is drawn by a script, so it is left out here, and nothing on these two screens can be pressed. In the playground you can watch this very week reader by reader, and try harder ones: a competitor on the page, one sponsor with the whole page, a goal that is reached, and a reader who didn’t let another company in.",
				links: [
					["playground/#day", "Watch the first day"],
					["playground/#hard", "Try a harder day"],
					["docs/tour", "One sponsor, screen by screen"],
				],
			},
		},
		{
			...{ key: "read", name: "Read", turn: "A reader sees the ad", title: "A reader gets one ad, and no cookie" },
			shows: `An article of ${facts.site} with the ad of ${facts.sponsor}`,
			sees: `An article about bread. Between two of its paragraphs, under the word “Sponsored”, is a small ad: “${facts.words.sponsored}. ${facts.words.desc} ${facts.words.ctatext}.” Press “Sponsored” to ask why you see it, to report it, or to hide its sponsor.`,
			who: `A reader of ${facts.site}, who came for the article.`,
			what: "The page asks the server once and gets the ad that was drawn, and nothing else: no other sponsor, share or price leaves the server. The script that websites load draws it here.",
			rule: "The ad sets no cookie for the reader, and the server keeps no profile of them. It counts as shown once it is on the page, and as seen once half of it was in view for a second. If a reader hides a sponsor, their own browser remembers that choice, and here not even that. A report is one of four reasons, never typed words.",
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
			sees: `It begins with the answer: “As sold”. ${facts.sponsor} bought ${facts.share}% of the views and got ${facts.got}. Then come a bar for each day, and a table of how often the ad was served, which means shown, seen and clicked.`,
			who: `${facts.sponsor}, or anyone they pass this page on to. It holds no price and names no other sponsor.`,
			what: `Articles asked for an ad ${many(facts.readers)} times that week, and ${facts.sponsor} was shown ${many(facts.served)} times. That is ${facts.got} of the views, for the ${facts.share}% they bought. Their ad was seen ${many(facts.seen)} times: half of it was in view for a second. It was clicked ${facts.clicks} times.`,
			rule: "The server checks its own work, so neither side has to trust the other’s spreadsheet. A small difference is chance, because every view is drawn. When a booking really falls short, the server says why, and suggests what to give back as credit.",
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
			sees: `A plain invoice from ${facts.site} to ${facts.sponsor}: the week, the share, ${facts.price}, and that all of it was paid already, so nothing is left to pay.`,
			who: `Whoever keeps the books at ${facts.sponsor}, by a private link to this one document.`,
			what: `Invoice ${facts.invoice} is the paper for the ${facts.price} they paid when they agreed. The booking got what it was sold, so there is no credit to take off. Had they not paid yet, the same page would say what is due, and how to pay it.`,
			rule: "An invoice is written once, with the next number, and nothing changes it afterwards. The server writes it and never holds the money.",
			next: "The sponsor’s own page keeps their ad, and booking again takes one form.",
			deeper: {
				...{ surface: "booking", shows: `The private page of ${facts.sponsor} after the week` },
				sees: "It says that the ad has run and was paid, and has the results, the ad, and a button to sponsor the website again.",
				says: "This is the same private page as at the second stop, now that the week is over.",
				links: [
					["docs/payments", "Taking payments"],
					["docs/accounting", "Invoices, shares and your books"],
				],
			},
		},
	];
};
