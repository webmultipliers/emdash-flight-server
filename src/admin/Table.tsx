/**
 * The table of every list in the admin, made of Kumo's parts, which EmDash's own
 * screens are made of too. A list with thousands of records is searched, sorted and
 * paged by the server, and a short one here.
 */

import { Badge, Button, Checkbox, Dialog, DropdownMenu, Input, LayerCard, Pagination, Select, Switch, Table as Kumo, Tabs } from "@cloudflare/kumo";
import { type BlockInteraction, formatRelativeTime } from "@emdash-cms/blocks";
import { ArrowDownIcon, ArrowUpIcon, BookmarkSimpleIcon, ColumnsIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";

import type { Column, Listing } from "../flight/screens/shared.ts";
import {
	canSort,
	type Chosen,
	isAsSaved,
	keptOf,
	namedList,
	nextSort,
	partOf,
	placeOf,
	readChosen,
	type Row,
	canChoose,
	shownOf,
	sortRows,
	tickedOf,
	toneOf,
	wordsOf,
} from "./table.ts";

export type Send = (interaction: BlockInteraction) => void;
export interface TableBlock {
	type: "table";
	block_id?: string;
	columns: Column[];
	rows: Row[];
	empty_text?: string;
	list?: Listing;
}

/** How many rows of a table that came whole show at a time. */
const ROWS = 25;
/** How long after the last letter a search starts, in milliseconds. */
const TYPING = 400;
/** How many records one change can be for, as many.ts has it. */
const MOST = 100;
/** How many records a list needs before it has a search. */
const SHORT = 10;

const columnsKey = (name: string) => `flight:columns:${name}`;

/** The columns someone chose for a list, kept in their browser. */
function useChosen(name: string): [Chosen, (chosen: Chosen) => void] {
	const read = () => ({ name, chosen: name ? readChosen(localStorage.getItem(columnsKey(name))) : {} });
	const [kept, setKept] = useState(read);
	// The same table can become another list, such as the orders that aren't paid.
	const now = kept.name === name ? kept : read();
	if (now !== kept) setKept(now);
	return [
		now.chosen,
		(next) => {
			setKept({ name, chosen: next });
			localStorage.setItem(columnsKey(name), JSON.stringify(next));
		},
	];
}

interface Confirm {
	title: string;
	text: string;
	confirm: string;
	deny: string;
}

/** A row's button that asks before it does something. */
function Asks({ words, confirm, act }: { words: string; confirm: Confirm; act: () => void }) {
	return (
		<Dialog.Root>
			<Dialog.Trigger render={<Button size="sm">{words}</Button>} />
			<Dialog className="flight-dialog">
				<Dialog.Title className="flight-dialog-title">{confirm.title}</Dialog.Title>
				<Dialog.Description className="flight-hint">{confirm.text}</Dialog.Description>
				<div className="flight-dialog-buttons">
					<Dialog.Close render={<Button variant="secondary">{confirm.deny}</Button>} />
					<Dialog.Close
						render={
							<Button variant="primary" onClick={act}>
								{confirm.confirm}
							</Button>
						}
					/>
				</div>
			</Dialog>
		</Dialog.Root>
	);
}

function Cell({ column, value, send }: { column: Column; value: unknown; send: Send }) {
	const words = wordsOf(value);
	if (words === "") return null;
	if (column.format === "element" && typeof value === "object") {
		const { action_id, value: place, confirm } = value as { action_id: string; value: unknown; confirm?: Confirm };
		const act = () => send({ type: "block_action", action_id, value: place });
		if (confirm) return <Asks words={words} confirm={confirm} act={act} />;
		return (
			<button type="button" className="flight-open" onClick={act}>
				{words}
			</button>
		);
	}
	if (column.format === "badge") return <Badge variant={toneOf(words)}>{words}</Badge>;
	if (column.format === "relative_time") return <time dateTime={words}>{formatRelativeTime(words)}</time>;
	const part = column.bar ? partOf(words) : null;
	if (part !== null)
		return (
			<>
				<span className="flight-bar" aria-hidden="true">
					<span style={{ width: `${part}%` }} />
				</span>
				{words}
			</>
		);
	// What is cut off can still be read, by pointing at it.
	if (column.long)
		return (
			<span className="flight-long" title={words}>
				{words}
			</span>
		);
	return column.format === "number" ? (
		words
	) : (
		<span className="flight-short" title={words}>
			{words}
		</span>
	);
}

/** Which columns a list shows. */
function Columns({ columns, chosen, choose }: { columns: Column[]; chosen: Chosen; choose: (chosen: Chosen) => void }) {
	const shown = shownOf(columns, chosen);
	return (
		<DropdownMenu>
			<DropdownMenu.Trigger render={<Button icon={ColumnsIcon}>Columns</Button>} />
			<DropdownMenu.Content>
				<DropdownMenu.Group className="flight-columns">
					{columns.slice(1).map((one) => (
						<DropdownMenu.CheckboxItem
							key={one.key}
							checked={shown.includes(one)}
							onCheckedChange={(checked: boolean) => choose({ ...chosen, [one.key]: checked })}
						>
							{one.label}
						</DropdownMenu.CheckboxItem>
					))}
				</DropdownMenu.Group>
				<DropdownMenu.Separator />
				<DropdownMenu.Item disabled={Object.keys(chosen).length === 0} onClick={() => choose({})}>
					Back to the usual ones
				</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu>
	);
}

/** The saved views of a list, and saving how it is now. */
function Views({ list, chosen, choose, send }: { list: Listing; chosen: Chosen; choose: (chosen: Chosen) => void; send: Send }) {
	const [naming, setNaming] = useState(false);
	const [name, setName] = useState("");
	const [shared, setShared] = useState(false);
	const saved = list.saved ?? [];
	const given = keptOf(list);
	const now = saved.find((one) => isAsSaved(one, given, chosen));
	const open = (one: (typeof saved)[number]) => {
		const its = namedList(list.view, one.given);
		if (its === namedList(list.view, given)) choose(one.columns);
		else localStorage.setItem(columnsKey(its), JSON.stringify(one.columns));
		send({ type: "block_action", action_id: `go:${list.view}`, value: { view: list.view, given: one.given } });
	};
	const save = () => {
		if (name.trim() === "") return;
		setNaming(false);
		send({ type: "block_action", action_id: "view-save", value: { list: list.view, name, given, columns: chosen, shared } });
	};
	const some = (title: string, views: typeof saved) =>
		views.length > 0 && (
			<DropdownMenu.Group>
				<DropdownMenu.Label>{title}</DropdownMenu.Label>
				{views.map((one) => (
					<DropdownMenu.CheckboxItem key={one.id} checked={one === now} onCheckedChange={() => open(one)}>
						{one.name}
					</DropdownMenu.CheckboxItem>
				))}
				<DropdownMenu.Separator />
			</DropdownMenu.Group>
		);
	return (
		<>
			<DropdownMenu>
				<DropdownMenu.Trigger render={<Button icon={BookmarkSimpleIcon}>{now?.name ?? "Views"}</Button>} />
				<DropdownMenu.Content>
					{some(
						"Yours",
						saved.filter((one) => !one.shared),
					)}
					{some(
						"Everyone’s",
						saved.filter((one) => one.shared),
					)}
					<DropdownMenu.Item
						onClick={() => {
							setName(now?.name ?? "");
							setShared(now?.shared ?? false);
							setNaming(true);
						}}
					>
						Save this view
					</DropdownMenu.Item>
					{now?.yours && (
						<DropdownMenu.Item
							variant="danger"
							onClick={() => send({ type: "block_action", action_id: "view-drop", value: { id: now.id, list: list.view, given } })}
						>
							Delete “{now.name}”
						</DropdownMenu.Item>
					)}
				</DropdownMenu.Content>
			</DropdownMenu>
			<Dialog.Root open={naming} onOpenChange={setNaming}>
				<Dialog className="flight-dialog">
					<Dialog.Title className="flight-dialog-title">Save this view</Dialog.Title>
					<Dialog.Description className="flight-hint">It keeps the search, the tab, the sorting and the columns as they are now.</Dialog.Description>
					<Input
						label="Name"
						value={name}
						maxLength={40}
						placeholder="Ends this month"
						onChange={({ target }) => setName(target.value)}
						onKeyDown={({ key }) => {
							if (key === "Enter") save();
						}}
					/>
					{list.shares && (
						<div>
							<Switch label="For everyone here" checked={shared} onCheckedChange={setShared} />
							<p className="flight-hint">Everyone who can open this list gets it, with the words of its search.</p>
						</div>
					)}
					<div className="flight-dialog-buttons">
						<Dialog.Close render={<Button variant="secondary">Cancel</Button>} />
						<Button variant="primary" onClick={save} disabled={name.trim() === ""}>
							Save
						</Button>
					</div>
				</Dialog>
			</Dialog.Root>
		</>
	);
}

function Search({ list, move }: { list: Listing; move: (search: string) => void }) {
	const [typed, setTyped] = useState(list.search);
	const waits = useRef<ReturnType<typeof setTimeout>>(undefined);
	const sent = useRef(list.search);
	useEffect(() => () => clearTimeout(waits.current), []);
	// A saved view, or going back, brings a search nobody typed here. The answer to one that was typed leaves what was typed since.
	useEffect(() => {
		if (list.search !== sent.current) {
			clearTimeout(waits.current);
			setTyped(list.search);
		}
		sent.current = list.search;
	}, [list.search]);
	const now = (search: string) => {
		clearTimeout(waits.current);
		if (search.trim() === list.search) return;
		sent.current = search.trim();
		move(sent.current);
	};
	return (
		<Input
			className="flight-search"
			type="search"
			aria-label="Search, by a name or a number"
			placeholder="Search a name or a number"
			value={typed}
			onChange={({ target: { value } }) => {
				setTyped(value);
				clearTimeout(waits.current);
				waits.current = setTimeout(() => now(value), TYPING);
			}}
			onKeyDown={({ key }) => {
				if (key === "Enter") now(typed);
			}}
		/>
	);
}

export function Table({ block, send }: { block: TableBlock; send: Send }) {
	const { columns, rows, list, block_id: name = "", empty_text: empty } = block;
	const [chosen, choose] = useChosen(name);
	const [own, setOwn] = useState({ sort: "", page: 1 });
	const scroll = useRef<HTMLDivElement>(null);
	// What is ticked stays as the pages turn, until it is another list.
	const [picked, setPicked] = useState({ name, ids: [] as number[] });
	const ticks = picked.name === name ? picked.ids : [];
	const tick = (ids: number[]) => setPicked({ name, ids });

	// The server sorts and pages what is too long to come whole.
	const served = list !== undefined && list.sorts.length > 0;
	const { sort } = served ? list : own;
	const ordered = served ? rows : sortRows(rows, sort);
	const [page, size, total] = served ? [list.page, list.size, list.total] : [own.page, ROWS, rows.length];
	const drawn = served ? ordered : ordered.slice((page - 1) * size, page * size);
	const shown = shownOf(columns, chosen);

	const move = (change: Parameters<typeof placeOf>[1]) => {
		if (!list) return;
		const place = placeOf(list, change);
		send({ type: "block_action", action_id: `go:${place.view}`, value: place });
	};
	const turn = (to: number) => {
		if (served) move({ page: to });
		else setOwn({ ...own, page: to });
		scroll.current?.scrollTo({ top: 0 });
	};
	const by = (column: Column) => {
		const next = nextSort(sort, column);
		if (served) move({ sort: next });
		else setOwn({ sort: next, page: 1 });
	};
	const here = list?.ticks ? drawn.map(tickedOf).filter((id) => id > 0) : [];
	const allHere = here.length > 0 && here.every((id) => ticks.includes(id));
	const change = (given: Record<string, string>) =>
		list && send({ type: "block_action", action_id: `go:${list.view}`, value: { view: list.view, id: "many", given } });
	const all = list?.shows.find((one) => one.key === "")?.many ?? total;
	const choosable = canChoose(columns, name, list !== undefined, total);

	return (
		<div className="flight-list">
			{list && list.shows.length > 0 && (
				<Tabs
					variant="underline"
					className="flight-views"
					value={list.show || "all"}
					onValueChange={(show: string) => move({ show: show === "all" ? "" : show, sort: "" })}
					tabs={list.shows.map(({ key, label, many }) => ({
						value: key || "all",
						label: (
							<>
								{label} <span className="flight-many">{many.toLocaleString("en-US")}</span>
							</>
						),
					}))}
				/>
			)}
			{all > 0 && (list || choosable) && (
				<div className="flight-tools">
					{list && (all > SHORT || list.search !== "") && <Search key={list.show} list={list} move={(search) => move({ search })} />}
					{list && list.sites.length > 0 && (
						<Select
							aria-label="Site"
							value={String(list.site)}
							onValueChange={(site) => move({ site: Number(site) })}
							items={{ 0: "Every site", ...Object.fromEntries(list.sites.map((one) => [one.id, one.name])) }}
						/>
					)}
					{/* No tag has a comma, so that is every one. */}
					{list && (list.tags.length > 0 || list.tag !== "") && (
						<Select
							aria-label="Tag"
							value={list.tag || ","}
							onValueChange={(tag) => move({ tag: tag === "," ? "" : String(tag) })}
							items={{ ",": "Every tag", ...Object.fromEntries([...new Set([...list.tags, ...(list.tag ? [list.tag] : [])])].map((tag) => [tag, tag])) }}
						/>
					)}
					<div className="flight-choose">
						{list?.saved && <Views list={list} chosen={chosen} choose={choose} send={send} />}
						{choosable && <Columns columns={columns} chosen={chosen} choose={choose} />}
					</div>
				</div>
			)}
			{ticks.length > 0 && list && (
				<div className="flight-ticked">
					<span aria-live="polite">{ticks.length === 1 ? "1 ticked" : `${ticks.length} ticked`}</span>
					<Button variant="primary" disabled={ticks.length > MOST} onClick={() => change({ ids: ticks.join(",") })}>
						Change {ticks.length === 1 ? "it" : "them"}
					</Button>
					{allHere && total > ticks.length && total <= MOST && (
						<Button onClick={() => change({ ...keptOf(list), all: "1" })}>Change all {total.toLocaleString("en-US")} in this list</Button>
					)}
					<Button variant="ghost" onClick={() => tick([])}>
						Clear
					</Button>
					{ticks.length > MOST && <span>Change {MOST} at a time.</span>}
				</div>
			)}
			{rows.length === 0 ? (
				<p className="flight-none">
					{list?.search
						? `Nothing here has “${list.search}” in its name.`
						: list && (list.show || list.site || list.tag) && all > 0
							? "Nothing is in this view."
							: empty || "Nothing yet."}
				</p>
			) : (
				<LayerCard className="flight-table">
					<section
						ref={scroll}
						className={list ? "flight-scroll flight-tall" : "flight-scroll"}
						aria-label={columns[0]?.label}
						// biome-ignore lint/a11y/noNoninteractiveTabindex: what scrolls has to be in reach of the keyboard.
						tabIndex={0}
						onScroll={({ currentTarget: it }) => it.toggleAttribute("data-aside", it.scrollLeft > 0)}
					>
						<Kumo>
							<Kumo.Header sticky variant="compact">
								<Kumo.Row>
									{shown.map((column, at) => {
										const on = sort.replace(/^-/, "") === column.key;
										const Arrow = sort.startsWith("-") ? ArrowDownIcon : ArrowUpIcon;
										return (
											<Kumo.Head
												key={column.key}
												data-format={column.format}
												sticky={at === 0 ? "left" : undefined}
												aria-sort={on ? (sort.startsWith("-") ? "descending" : "ascending") : undefined}
											>
												<div className={at === 0 && here.length > 0 ? "flight-tick" : undefined}>
													{at === 0 && here.length > 0 && (
														<Checkbox
															aria-label="Tick all on this page"
															checked={allHere}
															indeterminate={!allHere && here.some((id) => ticks.includes(id))}
															onCheckedChange={() => tick(allHere ? ticks.filter((id) => !here.includes(id)) : [...new Set([...ticks, ...here])])}
														/>
													)}
													{column.label !== "" && canSort(column.key, list) ? (
														<button type="button" className="flight-sort" onClick={() => by(column)}>
															{column.label}
															<Arrow className={on ? "flight-arrow" : "flight-arrow flight-off"} aria-hidden="true" />
														</button>
													) : (
														column.label
													)}
												</div>
											</Kumo.Head>
										);
									})}
								</Kumo.Row>
							</Kumo.Header>
							<Kumo.Body>
								{drawn.map((row, at) => (
									<Kumo.Row key={row.open ? wordsOf(row.open) + String(at) : at}>
										{shown.map((column, first) => (
											<Kumo.Cell key={column.key} data-format={column.format} data-long={column.long} sticky={first === 0 ? "left" : undefined}>
												<div className={first === 0 && list?.ticks ? "flight-tick" : undefined}>
													{first === 0 && list?.ticks && tickedOf(row) > 0 && (
														<Checkbox
															aria-label={`Tick ${wordsOf(row.open)}`}
															checked={ticks.includes(tickedOf(row))}
															onCheckedChange={(on: boolean) => tick(on ? [...ticks, tickedOf(row)] : ticks.filter((id) => id !== tickedOf(row)))}
														/>
													)}
													<Cell column={column} value={row[column.key]} send={send} />
												</div>
											</Kumo.Cell>
										))}
									</Kumo.Row>
								))}
							</Kumo.Body>
						</Kumo>
					</section>
				</LayerCard>
			)}
			{(total > size || page > 1) && <Pagination page={page} setPage={turn} perPage={size} totalCount={total} />}
		</div>
	);
}
