/** Whatever someone does in the admin, an AI app can do too, or it is said here why not. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { TOOLS } from "../src/flight/tools.ts";

/** Each action of the admin, by its name in plugin.ts, under the tool that does it. */
const DONE_BY: Record<string, string> = {
	book: "book",
	report: "report finances",
	activity: "activity",
	test: "test_request",
	trial: "try_change",
	check: "check_page address-check",
	note: "notes note-done note-drop",
	template: "change_templates template-keep template-take template-drop",
	many: "change_many many-do",
	import: "import_bookings import-now import-pictures import-drop import-undo",
	connect: "connections connect-test connect-on connect-off connect-delete",
	preview: "preview_link preview-off",
	tags: "add_topics topics",
	pick: "pick_spot pick-drop",
	renew: "renew",
	save: "save ads notice stage",
	"archive-old": "archive_old",
	payment: "record_payment",
	"payment-off": "remove_payment",
	"take-out": "set_aside",
	"are-readers": "set_aside",
	figure: "own_numbers figure-off",
	credit: "credit credit-use credit-back credit-end",
	split: "order_prices prices",
	invoice: "invoice invoice-note invoice-new invoice-off",
	books: "accounting",
	change: "answer_change choose change-use",
	amend: "answer_order_change",
	talk: "write_to_sponsor",
	redeemed: "coupon_redeemed",
	take: "take_pictures",
	letter: "answer_email letter-skip",
	answer: "answer_request",
	propose: "proposal proposal-new proposal-off proposal-drop",
	agree: "agreement agree-stop",
	touch: "prospect enlist",
	unlist: "answer_waiting offered",
	"tags-off": "drop_tags",
	pause: "pause resume",
	"test-ad": "own_ad advertise open-page",
	"steps-hide": "settings steps-show on-plan",
	traffic: "traffic_quality traffic-drop",
	move: "move_booking",
	"link-new": "order_link link-off teller-new teller-off",
	"show-ask": "public_results show-off",
	archive: "archive bring-back",
	"link-again": "check_links link-works",
	delete: "delete",
};

/** What stays with a person, and why (docs/ai.md says so too). */
const STAYS: Record<string, string> = {
	...Object.fromEntries(
		["staff", "account", "account-link", "account-invite", "account-on", "account-off", "account-unlink", "account-delete"].map((one) => [
			one,
			"It decides who gets in.",
		]),
	),
	...Object.fromEntries(
		["api", "api-key", "api-on", "api-off", "api-delete", "key-new", "connect-key", "stripe", "stripe-off"].map((one) => [one, "It is about a secret."]),
	),
	...Object.fromEntries(["share", "payee-forget"].map((one) => [one, "What other people are due is for administrators only."])),
	forget: "It takes someone's details away for good.",
	"pick-use": "A person has to see the spot.",
	"view-save": "A view is how one person left a list. The list tool takes the same choices.",
	"view-drop": "The same.",
	asked: "It looks through what AI apps asked for, which is there to check on them.",
};

test("every action of the admin has a tool, or a reason not to", () => {
	const source = readFileSync(new URL("../src/flight/plugin.ts", import.meta.url), "utf8");
	const act = source.slice(source.indexOf("async function act("));
	const named = [...act.matchAll(/case "([a-z-]+)":|(?:verb|action) === "([a-z-]+)"|action\.startsWith\("([a-z-]+):"\)/g)].map(
		(one) => one[1] ?? one[2] ?? one[3],
	);
	const actions = [...new Set(named)].filter((one) => one !== "go");
	assert.ok(actions.length > 80, "the actions are found in the source");
	const covered = new Set(Object.entries(DONE_BY).flatMap(([first, [...rest]]) => [first, ...rest.join("").split(" ").slice(1)]));
	for (const one of actions)
		assert.ok(covered.has(one) || Object.hasOwn(STAYS, one), `“${one}” (plugin.ts) has no tool. Add one, or say in STAYS why it stays with a person.`);
	for (const one of [...covered, ...Object.keys(STAYS)]) assert.ok(actions.includes(one), `“${one}” is no action any more.`);
	for (const [action, tools] of Object.entries(DONE_BY))
		assert.ok(Object.hasOwn(TOOLS, tools.split(" ")[0]), `${action}: there is no tool ${tools.split(" ")[0]}`);
});
