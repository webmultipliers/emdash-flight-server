/** The Requests screen: what sponsors asked for, and the answers to one request. */

import { noting } from "./activity.ts";
import type { Block, FormField } from "@emdash-cms/blocks/server";

import { onPage } from "../load.ts";
import { held, type Spot, taken, within } from "../availability.ts";
import { FORMATS, IMAGE_KEY, saying } from "../creative.ts";
import { voiceOf } from "../engine.ts";
import { priceIn } from "../orders.ts";
import { parts } from "../pages.ts";
import { ASKED_KEY, type Cut, readSizes, shownIn } from "../pictures.ts";
import { type Agreed, FORGET, HOLD, isPost, rivalsOf, sayPost } from "../requests.ts";
import { nameKey } from "../same.ts";
import type { Details, Place } from "../screens.ts";
import { homeOf } from "../sites.ts";
import { contactsOf, type Records, type SponsorRequest, type Waiting } from "../store.ts";
import { addDays, brief, dayIn } from "../time.ts";
import { placeInLine } from "../waiting.ts";
import { emailAdOf } from "../needs.ts";
import { byWhom, clashing, EMAILS, go, heading, type Listing, listing, looking, named, open, opens, pageNames, table, today, when } from "./shared.ts";

const ANSWERED: Record<SponsorRequest["status"], string> = { new: "Waiting", booked: "Booked", declined: "Declined" };

export function requestTable(requests: SponsorRequest[], all: Records, list?: Listing): Block {
	return table(
		[
			opens("From"),
			{ key: "status", label: "Status", format: "badge" },
			{ key: "package", label: "Package" },
			{ key: "site", label: "Site" },
			{ key: "dates", label: "Dates" },
			{ key: "at", label: "Sent", format: "relative_time" },
		],
		requests.map((one) => ({
			open: open("requests", one.id, one.sponsored),
			status: ANSWERED[one.status],
			package: one.package,
			site: all.sites.find((site) => site.id === one.site_id)?.name ?? "",
			dates: when(one.starts, one.ends),
			by: { dates: one.starts },
			at: new Date(one.at * 1000).toISOString(),
		})),
		"No requests yet.",
		"requests",
		list,
	);
}

/** Who waits for days that were taken: the ones to write to now, then everyone. */
function waitingList(all: Records, server: string, now: number): Block[] {
	if (all.waiting.length === 0) return [];
	const siteFor = (one: Waiting) => all.sites.find((each) => each.id === one.site_id);
	const packed = (one: Waiting) => all.packages.find((each) => each.id === one.package_id);
	const pages = pageNames(all);
	const wants = (one: Waiting) => `${packed(one)?.name ?? "A package"}${one.page ? `, on ${pages.get(one.page) ?? one.page}` : ""}`;
	const days = (one: Waiting) => when(one.starts, packed(one)?.placements === "" ? "" : one.ends);
	const stands = (one: Waiting) => placeInLine(one, all, dayIn(now, siteFor(one)?.time_zone ?? "UTC"));
	return [
		heading("Waiting list"),
		{
			type: "context",
			text: `They wanted days that were taken. When those come free, the first who asked is named here, and you get an email. Nothing is sent to them, and nobody holds the days for them. An address deletes itself ${FORGET} days after you offered the days, or after the first day they wanted.`,
		},
		...all.waiting
			.filter((one) => stands(one) === "Free now")
			.flatMap((one): Block[] => {
				const site = siteFor(one);
				// An address can be long, so on a phone the button needs a line of its own.
				return [
					{
						type: "section",
						text: `Free now: ${wants(one)}, ${days(one)}. Write to ${one.email}${site ? ` and send them ${sponsorAddress(site, server)}` : ""}`,
					},
					{ type: "actions", elements: [{ type: "button", action_id: "offered", label: "I offered it", style: "primary", value: one.id }] },
				];
			}),
		table(
			[
				{ key: "email", label: "Email" },
				{ key: "state", label: "Status", format: "badge" },
				{ key: "wants", label: "Wants" },
				{ key: "dates", label: "Dates" },
				{ key: "site", label: "Site" },
				{ key: "at", label: "Asked", format: "relative_time" },
			],
			all.waiting.map((one) => ({
				email: one.email,
				state: stands(one),
				wants: wants(one),
				dates: days(one),
				site: siteFor(one)?.name ?? "",
				by: { dates: one.starts },
				at: new Date(one.at * 1000).toISOString(),
			})),
			"",
			"waiting",
		),
		{
			type: "accordion",
			label: "Remove from the waiting list",
			block_id: `unlist-${all.version}`,
			default_open: false,
			blocks: [
				{
					type: "form",
					block_id: `unlisting-${all.version}`,
					fields: [
						{
							type: "checkbox",
							action_id: "waiting",
							label: "Their address is deleted, and they aren’t told",
							options: all.waiting.map((one) => ({ value: String(one.id), label: `${one.email}: ${wants(one)}, ${days(one)}` })),
						},
					],
					submit: { label: "Remove these", action_id: "unlist" },
				},
			],
		} as Block,
	];
}

/** Where a site tells its readers who sponsors it. */
export const namedAddress = (site: Records["sites"][number], server: string): string => `${homeOf(site, server)}/${site.key}/sponsors`;

/** Where sponsors ask, for a site that takes requests. */
export const sponsorAddress = (site: Records["sites"][number], server: string): string => `${homeOf(site, server)}/${site.key}/sponsor`;

/** What sponsors asked for, or one request and the two answers to it. */
export function requests(
	id: Place["id"],
	all: Records,
	{ changes, emails, followed, notes }: Details,
	given: Record<string, string>,
	server: string,
	now: number,
): Block[] {
	const one = all.requests.find((each) => each.id === id);
	const site = all.sites.find((each) => each.id === one?.site_id);
	if (!one || !site) {
		const open = all.sites.filter((each) => each.enabled && each.selling);
		const waiting = all.requests.filter((each) => each.status === "new");
		return [
			{ type: "header", text: "Requests" },
			{
				type: "context",
				text:
					open.length > 0
						? `Sponsors ask here: ${open.map((each) => sponsorAddress(each, server)).join(", ")}`
						: "No site has a page for sponsors yet. Add a package, then turn the page on in the site’s own screen.",
			},
			...(emails?.error
				? [
						{
							type: "banner",
							variant: "alert",
							title: "An email about a request couldn’t be sent",
							description: `Flight tries again for two days. The mail service said: ${emails.error}`,
						} as Block,
					]
				: []),
			{
				type: "context",
				text: emails?.on ? "New requests are emailed to every administrator." : "New requests aren’t emailed yet, so look here.",
			},
			...(emails?.on ? [] : [EMAILS]),
			requestTable(onPage(all.requests, all.part), all, listing(all)),
			...(waiting.length > 1
				? [
						{
							type: "accordion",
							label: "Decline several",
							block_id: `several-${all.version}`,
							default_open: false,
							blocks: [
								{
									type: "form",
									block_id: `declining-${all.version}`,
									fields: [
										{
											type: "checkbox",
											action_id: "requests",
											label: `Their private pages say no, without a note. They delete themselves after ${FORGET} days`,
											options: waiting.map((each) => ({ value: String(each.id), label: `#${each.id} ${each.sponsored}: ${saying(each)}` })),
										},
									],
									submit: { label: "Decline these", action_id: "answer:several:all" },
								},
							],
						} as Block,
					]
				: []),
			...waitingList(all, server, now),
		];
	}
	const known = all.sponsors.find((each) => nameKey(each.name) === nameKey(one.sponsored));
	// Someone else may have been booked since it was sent. Its own sponsor's bookings are in nobody's way.
	const full = all.placements
		.filter((placement) => one.status !== "booked" && parts(one.placements).includes(String(placement.id)))
		.flatMap((placement) => {
			const spot: Spot = {
				sponsor: known?.id ?? one.sent_by,
				placement: placement.id,
				tier: "paid",
				voice: one.voice,
				pages: parts(one.pages),
				except: [],
				devices: [],
			};
			const day = today(placement, all, now);
			const spans = within(taken(spot, held(all, day)), {
				starts: one.starts > day ? one.starts : day,
				ends: one.placed_until || one.ends,
			});
			return spans.length > 0 ? [clashing(spans, voiceOf(spot), placement, all)] : [];
		});
	const pages = pageNames(all);
	const address = `${sponsorAddress(site, server)}/${one.key}`;
	const rivals = rivalsOf(one, all.requests);
	const wants = (each: SponsorRequest) =>
		[
			when(each.starts, each.ends),
			parts(each.pages)
				.map((key) => pages.get(key) ?? key)
				.join(", "),
			each.placements !== "" && each.voice > 0 ? `${each.voice}%` : "",
			each.amount === null ? "" : priceIn(each.amount, each.currency),
		]
			.filter(Boolean)
			.join(", ");
	const mail = emailAdOf(one);
	const pictures = shownIn(one).flatMap((cut: Cut, at) =>
		ASKED_KEY.test(cut.img)
			? [`${server}/${site.key}/sponsor/${one.key}?picture${at === 0 ? "" : `=${at}`}`]
			: IMAGE_KEY.test(cut.img)
				? [`${server}/v1/image/${cut.img}`]
				: [],
	);
	const [picture] = pictures;
	/** Whose private page it came from, which nobody else has. */
	const by = all.sponsors.find((each) => each.id === one.sent_by);
	const note: FormField = {
		type: "text_input",
		action_id: "reply",
		label: "Note to the sponsor (optional). It shows on their private page",
		multiline: true,
		initial_value: given.reply ?? "",
	};
	const answer: Block[] = [
		...(by ? [{ type: "context", text: `It was sent from the private page of one of ${by.name}’s bookings, so whoever sent it has that link.` } as Block] : []),
		...(known && known !== by
			? [
					{
						type: "banner",
						variant: "default",
						title: "You already have a sponsor with this name",
						description: `Anyone can type any name. Before you book it under ${known.name}, compare the email with the contact you have: ${
							contactsOf(known.contact)
								.map((each) => each.email || each.who)
								.join(", ") || "none"
						}.`,
					} as Block,
				]
			: []),
		{
			type: "form",
			block_id: `book-${one.id}-${all.version}`,
			fields: [
				{
					type: "select",
					action_id: "sponsor",
					label: "Book it for",
					options: [{ value: "new", label: `A new sponsor: ${one.sponsored}` }, ...all.sponsors.map((each) => ({ value: String(each.id), label: each.name }))],
					initial_value: given.sponsor ?? (by ? String(by.id) : "new"),
				},
				{
					type: "date_input",
					action_id: "held_until",
					label: "Hold its days until, while it is a draft (leave empty for no end)",
					initial_value: given.held_until ?? addDays(dayIn(now, site.time_zone), HOLD),
				},
				note,
				...(rivals.length > 0
					? [
							{
								type: "checkbox",
								action_id: "others",
								label: `Turn these offers down with it. Their pages say no, without a reason. The ticked ones want some of the same days on the same pages`,
								options: rivals.map(({ offer }) => ({ value: String(offer.id), label: `#${offer.id} ${offer.sponsored}: ${wants(offer)}` })),
								// One that was unticked stays so when the form comes back with a problem.
								initial_value:
									given.sponsor === undefined ? rivals.filter(({ meets }) => meets).map(({ offer }) => String(offer.id)) : parts(given.others ?? ""),
							} as FormField,
						]
					: []),
			],
			submit: { label: "Make it a draft booking", action_id: `answer:book:${one.id}` },
		},
		...(one.status === "new"
			? [
					{
						type: "accordion",
						label: "Decline it",
						block_id: `no-${one.id}-${all.version}`,
						default_open: false,
						blocks: [
							{
								type: "form",
								block_id: `decline-${one.id}-${all.version}`,
								fields: [{ ...note, label: `${note.label}. A declined request deletes itself after ${FORGET} days` }],
								submit: { label: "Decline", action_id: `answer:decline:${one.id}` },
							},
						],
					} as Block,
				]
			: []),
	];
	return [
		{ type: "header", text: `${one.offers_until ? "Offer" : "Request"} from ${one.sponsored}` },
		{
			type: "actions",
			elements: [
				go("All requests", { view: "requests" }),
				...(one.order_id !== null && all.orders.some((each) => each.id === one.order_id)
					? [go("Open its order", { view: "orders", id: one.order_id }, "primary")]
					: []),
			],
		},
		{ type: "context", text: `${ANSWERED[one.status]}. Someone wrote this on ${site.name}’s page for sponsors, and nobody has checked who they are.` },
		...(one.offers_until && one.status === "new"
			? [
					{
						type: "context",
						text: `This is an offer for “${one.package}”. ${
							one.offers_until < dayIn(now, site.time_zone)
								? `They ended on ${brief(one.offers_until)}, so choose one.`
								: `More can come until ${brief(one.offers_until)}. You can choose before that.`
						} No sponsor learns who else made one, or for how much.`,
					} as Block,
				]
			: []),
		...(rivals.length > 0
			? [
					table(
						[
							opens("Offer from"),
							{ key: "price", label: "Price", format: "number" },
							{ key: "share", label: "Share", format: "number" },
							{ key: "dates", label: "Dates" },
							{ key: "pages", label: "Pages", long: true },
							{ key: "at", label: "Sent", format: "relative_time" },
						],
						[one, ...rivals.map(({ offer }) => offer)].map((each) => ({
							open: open("requests", each.id, each.id === one.id ? `${each.sponsored} (this one)` : each.sponsored),
							price: each.amount === null ? "" : priceIn(each.amount, each.currency),
							share: each.placements !== "" && each.voice > 0 ? `${each.voice}%` : "",
							dates: when(each.starts, each.ends),
							pages: parts(each.pages)
								.map((key) => pages.get(key) ?? key)
								.join(", "),
							by: { price: each.amount ?? 0, share: each.voice, dates: each.starts },
							at: new Date(each.at * 1000).toISOString(),
						})),
						"",
						"offers",
					),
				]
			: []),
		...(full.length > 0 ? [{ type: "banner", variant: "alert", title: "Its days are no longer free", description: full.join(" ") } as Block] : []),
		table(
			[
				{ key: "what", label: "" },
				{ key: "said", label: "" },
			],
			[
				["Package", one.package],
				[
					"Where",
					all.sites.length > 1 && one.placements !== ""
						? `${one.network ? "The entire network. Now that is " : ""}${all.placements
								.filter((each) => parts(one.placements).includes(String(each.id)))
								.map(named(all).placement)
								.join(", ")}`
						: "",
				],
				[
					"Pages",
					parts(one.pages)
						.map((key) => pages.get(key) ?? key)
						.join(", "),
				],
				["Dates", when(one.starts, one.ends)],
				["Post or episode", one.post && sayPost(one.post, one.starts)],
				["What it should be about", one.brief],
				["Share of the views", one.offers_until && one.placements !== "" && one.voice > 0 ? `${one.voice}%` : ""],
				[one.offers_until ? "Price they offer" : "Price", one.amount === null ? "On request" : priceIn(one.amount, one.currency)],
				["From your proposal", one.agreed && (JSON.parse(one.agreed) as Agreed).proposal ? "Accepted as you sent it" : ""],
				["How it came about", ((one.agreed && (JSON.parse(one.agreed) as Agreed).steps) || []).join("; ")],
				["Kind of ad", isPost(one) ? "" : FORMATS[one.format]],
				["Headline", one.title],
				["Message", one.desc],
				["Link text", one.ctatext],
				["Opens", one.url],
				[
					pictures.length > 1 ? "Pictures" : "Picture",
					one.img_width ? [one, ...readSizes(one.sizes)].map((cut: Cut) => `${cut.img_width} × ${cut.img_height}`).join(", ") : "",
				],
				["Picture shows", one.alt],
				["Kind of ad in emails", mail ? FORMATS.banner : ""],
				["Picture for emails", mail ? [mail, ...readSizes(mail.sizes)].map((cut: Cut) => `${cut.img_width} × ${cut.img_height}`).join(", ") : ""],
				["It shows", mail?.alt ?? ""],
				["Email", one.email],
				["Website", one.website],
				["They added", one.note],
				["Terms", one.agreed && (JSON.parse(one.agreed) as Agreed).terms ? "Accepted. The summary has the exact words" : ""],
				["You answered", one.reply],
			]
				.filter(([, said]) => said !== "")
				.map(([what, said]) => ({ what, said })),
			"",
		),
		...pictures.slice(0, 1).map((url) => ({ type: "image", url, alt: one.alt }) as Block),
		...(pictures.length > 1
			? [
					{
						type: "accordion",
						label: `Its other sizes (${pictures.length - 1})`,
						block_id: `sizes-${one.id}`,
						default_open: false,
						blocks: pictures.slice(1).map((url) => ({ type: "image", url, alt: one.alt }) as Block),
					} as Block,
				]
			: []),
		...(picture && one.status === "new"
			? [
					{
						type: "context",
						text:
							pictures.length > 1
								? "Only you and they can open these pictures. Booking it puts them in your media library, each as an ad where its size fits."
								: "Only you and they can open this picture. Booking it puts it in your media library.",
					} as Block,
				]
			: []),
		...(one.status === "new" && one.format !== "" && !isPost(one)
			? [
					heading("Worth a look before you book it"),
					looking(
						{ ...one, icon: "" },
						null,
						all.placements.filter((each) => parts(one.placements).includes(String(each.id))).flatMap((each) => parts(each.sizes)),
						followed,
					),
				]
			: []),
		...(one.status === "booked" ? [] : answer),
		...(one.status === "booked"
			? [
					{
						type: "context",
						text: "Its order’s screen has the links for the sponsor. The order link’s page has a summary of what was agreed, to print.",
					} as Block,
				]
			: ([
					{ type: "section", text: site.letters ? "Their private page:" : "Their private page. Nothing is emailed to them, so send it again if they lose it:" },
					{ type: "code", language: "jsonc", code: address },
				] as Block[])),
		...(notes ? noting("requests", one.id, notes, given) : []),
		...(changes.length > 0
			? [
					{
						type: "context",
						text: changes.map((each) => `${each.what} by ${byWhom(each)}, ${new Date(each.at * 1000).toISOString().slice(0, 10)}.`).join(" "),
					} as Block,
				]
			: []),
		{
			type: "actions",
			elements: [
				{
					type: "button",
					action_id: "delete",
					label: "Delete this request",
					style: "danger",
					value: { view: "requests", id: one.id },
					confirm: {
						title: "Delete this request?",
						text: "What they sent is deleted and their private page stops working. A booking made from it stays, and its screen can make a new link.",
						confirm: "Delete",
						deny: "Cancel",
						style: "danger",
					},
				},
			],
		},
	];
}
