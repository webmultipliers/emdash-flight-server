/**
 * The table of every list in the admin, made of Kumo's parts, which EmDash's own
 * screens are made of too. A list with thousands of records is searched, sorted and
 * paged by the server, and a short one here.
 */

import { Badge, Button, DropdownMenu, Input, LayerCard, Pagination, Select, Table as Kumo, Tabs } from "@cloudflare/kumo";
import { type BlockInteraction, formatRelativeTime } from "@emdash-cms/blocks";
import { ArrowDownIcon, ArrowUpIcon, ColumnsIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";

import type { Column, Listing } from "../flight/screens/shared.ts";
import { canSort, type Chosen, nextSort, partOf, placeOf, readChosen, type Row, canChoose, shownOf, sortRows, toneOf, wordsOf } from "./table.ts";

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
const ROWS = 50;
/** How long after the last letter a search starts, in milliseconds. */
const TYPING = 400;
/** How many records a list needs before it has a search. */
const SHORT = 10;

/** The columns someone chose for a list, kept in their browser. */
function useChosen(name: string): [Chosen, (chosen: Chosen) => void] {
	const key = `flight:columns:${name}`;
	const [chosen, setChosen] = useState<Chosen>(() => (name ? readChosen(localStorage.getItem(key)) : {}));
	return [
		chosen,
		(next) => {
			setChosen(next);
			localStorage.setItem(key, JSON.stringify(next));
		},
	];
}

function Cell({ column, value, send }: { column: Column; value: unknown; send: Send }) {
	const words = wordsOf(value);
	if (words === "") return null;
	if (column.format === "element") {
		const { action_id, value: place } = value as { action_id: string; value: unknown };
		return (
			<button type="button" className="flight-open" onClick={() => send({ type: "block_action", action_id, value: place })}>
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
			<DropdownMenu.Trigger
				render={
					<Button className="flight-choose" icon={ColumnsIcon}>
						Columns
					</Button>
				}
			/>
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

function Search({ list, move }: { list: Listing; move: (search: string) => void }) {
	const [typed, setTyped] = useState(list.search);
	const waits = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(waits.current), []);
	const now = (search: string) => {
		clearTimeout(waits.current);
		if (search.trim() !== list.search) move(search.trim());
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
					{choosable && <Columns columns={columns} chosen={chosen} choose={choose} />}
				</div>
			)}
			{rows.length === 0 ? (
				<p className="flight-none">
					{list?.search
						? `Nothing here has “${list.search}” in its name.`
						: list && (list.show || list.site) && all > 0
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
												{column.label !== "" && canSort(column.key, list) ? (
													<button type="button" className="flight-sort" onClick={() => by(column)}>
														{column.label}
														<Arrow className={on ? "flight-arrow" : "flight-arrow flight-off"} aria-hidden="true" />
													</button>
												) : (
													column.label
												)}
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
												<Cell column={column} value={row[column.key]} send={send} />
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
