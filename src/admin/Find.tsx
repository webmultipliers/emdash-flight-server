/**
 * Finding any record from the keyboard, and the keys for what is done most.
 * EmDash's own palette (Ctrl or Command and K) lists pages and takes no
 * results from a plugin, so this is a search of its own.
 */

import { Button, CommandPalette, Switch } from "@cloudflare/kumo";
import type { Block, BlockResponse } from "@emdash-cms/blocks";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import { useEffect, useRef, useState } from "react";

import type { Found } from "../flight/screens/find.ts";
import { fitting, keyed, type Press } from "./keys.ts";
import type { Send } from "./Table.tsx";

/** How long after the last letter a search starts, in milliseconds. */
const TYPING = 200;
/** Where a browser remembers that someone wants no single keys: whoever speaks to their computer can set one off by accident. */
const KEYS = "flight:keys";

async function ask(words: string): Promise<Found[]> {
	const response = await apiFetch("/_emdash/api/plugins/flight/admin", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ type: "block_action", action_id: "find", value: { words } }),
	});
	return (await parseApiResponse<BlockResponse & { found?: Found[] }>(response, "The server didn’t answer.")).found ?? [];
}

interface Group {
	label: string;
	items: Found[];
}

export function Find({ blocks, send }: { blocks: Block[]; send: Send }) {
	const [open, setOpen] = useState(false);
	const [words, setWords] = useState("");
	const [can, setCan] = useState<Found[]>([]);
	const [found, setFound] = useState<{ words: string; records: Found[]; failed?: boolean }>({ words: "", records: [] });
	const [keys, setKeys] = useState(() => localStorage.getItem(KEYS) !== "off");
	const waits = useRef<ReturnType<typeof setTimeout>>(undefined);
	const latest = useRef("");

	const start = () => {
		setWords("");
		setFound({ words: "", records: [] });
		setOpen(true);
		if (can.length === 0) ask("").then(setCan, () => {});
	};
	const type = (typed: string) => {
		setWords(typed);
		clearTimeout(waits.current);
		const asked = typed.trim();
		latest.current = asked;
		// One letter finds nearly everything, and one digit can be a record.
		if (asked.length < 2 && !/^\d$/.test(asked)) return;
		waits.current = setTimeout(() => {
			ask(asked)
				.then(
					(records) => ({ words: asked, records }),
					() => ({ words: asked, records: [], failed: true }),
				)
				// An older answer that comes late is dropped.
				.then((answer) => latest.current === asked && setFound(answer));
		}, TYPING);
	};
	const go = ({ place }: Found) => {
		setOpen(false);
		send({ type: "block_action", action_id: `go:${place.view}`, value: place });
	};

	const press = useRef<(what: Press) => void>(() => {});
	press.current = (what) => {
		if (what === "find") start();
		else {
			const place = what === "add" ? fitting(blocks).add : fitting(blocks).back;
			if (place) send(place);
		}
	};
	useEffect(() => {
		if (!keys) return;
		const listen = (event: KeyboardEvent) => {
			const what = keyed(event, document.querySelector("[role=dialog], [role=menu], [role=listbox]") !== null);
			if (!what) return;
			event.preventDefault();
			press.current(what);
		};
		document.addEventListener("keydown", listen);
		return () => document.removeEventListener("keydown", listen);
	}, [keys]);
	useEffect(() => () => clearTimeout(waits.current), []);

	const asked = words.trim();
	const current = found.words === asked;
	// A page is found by its folder too: “AI” has Apps and Activity.
	const does = can.filter((one) =>
		(one.about === "Do" || one.about === "Page" ? one.label : `${one.about} ${one.label}`).toLowerCase().includes(asked.toLowerCase()),
	);
	const groups: Group[] = [
		{ label: "Records", items: asked === "" ? [] : found.records },
		{ label: "Do", items: does.filter((one) => one.about === "Do").slice(0, asked === "" ? 4 : 9) },
		{ label: "Pages", items: does.filter((one) => one.about !== "Do").slice(0, asked === "" ? 6 : 9) },
	].filter((one) => one.items.length > 0);
	const { add, back } = fitting(blocks);

	return (
		<>
			<Button className="flight-find" icon={MagnifyingGlassIcon} onClick={start} aria-keyshortcuts={keys ? "/" : undefined}>
				Find {keys && <span aria-hidden="true">/</span>}
			</Button>
			<CommandPalette.Root
				open={open}
				onOpenChange={setOpen}
				items={groups}
				value={words}
				onValueChange={type}
				itemToStringValue={(group: Group) => group.label}
				getSelectableItems={(all: Group[]) => all.flatMap((one) => one.items)}
				onSelect={go}
			>
				<CommandPalette.Input placeholder="A sponsor, an order, a flight, or #12" aria-label="Find anything" />
				<CommandPalette.List>
					<CommandPalette.Results>
						{(group: Group) => (
							<CommandPalette.Group key={group.label} items={group.items}>
								<CommandPalette.GroupLabel>{group.label}</CommandPalette.GroupLabel>
								<CommandPalette.Items>
									{(one: Found) => (
										<CommandPalette.Item key={`${one.place.view}-${one.place.id ?? ""}`} value={one} onClick={() => go(one)}>
											<span className="flight-found">
												{one.label}
												{group.label !== "Do" && one.about !== "Page" && <small>{one.about}</small>}
											</span>
										</CommandPalette.Item>
									)}
								</CommandPalette.Items>
							</CommandPalette.Group>
						)}
					</CommandPalette.Results>
					<CommandPalette.Empty>
						{found.failed && current ? "The server didn’t answer. Try again in a moment." : current ? `Nothing has “${asked}” in its name.` : "Looking…"}
					</CommandPalette.Empty>
				</CommandPalette.List>
				<CommandPalette.Footer>
					<div className="flight-keys">
						<Switch
							size="sm"
							label="Keys"
							checked={keys}
							onCheckedChange={(on: boolean) => {
								setKeys(on);
								localStorage.setItem(KEYS, on ? "on" : "off");
							}}
						/>
						{keys && (
							<>
								<span>
									<kbd>/</kbd> Find
								</span>
								{add && (
									<span>
										<kbd>N</kbd> Add here
									</span>
								)}
								{back && (
									<span>
										<kbd>U</kbd> Back to the list
									</span>
								)}
							</>
						)}
					</div>
				</CommandPalette.Footer>
			</CommandPalette.Root>
		</>
	);
}
