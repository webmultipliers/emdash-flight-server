/** Draws a screen. EmDash's own blocks draw each part, but for tables, titles, buttons and what holds other parts. */

import { ClipboardText, Collapsible, Tabs } from "@cloudflare/kumo";
import { type AccordionBlock, type Block, BlockRenderer, type LinkTarget, renderElement, type TabBlock } from "@emdash-cms/blocks";
import { type ReactNode, useState } from "react";

import { isBoard } from "../flight/board.ts";
import type { CalendarBlock } from "../flight/calendar.ts";
import { Board } from "./Board.tsx";
import { Calendar } from "./Calendar.tsx";
import { Form } from "./Form.tsx";
import { type Send, Table, type TableBlock } from "./Table.tsx";
import { wordsOf } from "./table.ts";

/** Flight's screens only link to other websites, and to this server by its whole address. */
const addressOf = (target: LinkTarget): string | null => (target.kind === "external" && /^https?:\/\//.test(target.url) ? target.url : null);

function Panels({ block, send }: { block: TabBlock; send: Send }) {
	// By its name, because a tab can come or go while another one is open.
	const [named, setNamed] = useState((block.panels[block.default_tab ?? 0] ?? block.panels[0])?.label);
	const at = block.panels.some((one) => one.label === named) ? named : block.panels[0]?.label;
	// A record's tabs stay as they were left, so that what was typed in one is there after a look at another.
	const [seen, setSeen] = useState<(string | undefined)[]>([at]);
	const show = (label: string) => {
		setNamed(label);
		setSeen((old) => (old.includes(label) ? old : [...old, label]));
	};
	// What was just saved can lead to another tab. Without a name, whoever saved stays where they are.
	const [led, setLed] = useState(block.default_tab);
	if (block.default_tab !== led) {
		setLed(block.default_tab);
		const next = block.default_tab && block.panels[block.default_tab]?.label;
		if (next) show(next);
	}
	const stays = block.block_id?.startsWith("tabs-");
	return (
		<div className="flight-screen">
			<Tabs variant="underline" className="flight-views" value={at} onValueChange={show} tabs={block.panels.map(({ label }) => ({ value: label, label }))} />
			{block.panels
				.filter((one) => one.label === at || (stays && seen.includes(one.label)))
				.map((one) => (
					<div key={one.label} hidden={one.label !== at}>
						<Blocks blocks={one.blocks} send={send} />
					</div>
				))}
		</div>
	);
}

function Accordion({ block, send }: { block: AccordionBlock; send: Send }) {
	const [open, setOpen] = useState(block.default_open ?? false);
	return (
		<Collapsible.Root open={open} onOpenChange={setOpen}>
			<Collapsible.DefaultTrigger>{block.label}</Collapsible.DefaultTrigger>
			<Collapsible.DefaultPanel>
				<Blocks blocks={block.blocks} send={send} />
			</Collapsible.DefaultPanel>
		</Collapsible.Root>
	);
}

function Part({ block, send }: { block: Block; send: Send }) {
	// It is Flight's own, so EmDash's kinds of block don't have it.
	if ((block.type as string) === "calendar") return <Calendar block={block as unknown as CalendarBlock} send={send} />;
	if (isBoard(block)) return <Board block={block} send={send} />;
	switch (block.type) {
		case "table": {
			const { columns, rows } = block as TableBlock;
			// What something is, part by part, has no heads.
			if (columns.every((one) => one.label === ""))
				return (
					<dl className="flight-said">
						{rows.map((row, at) => {
							const [what, said] = columns.map((one) => wordsOf(row[one.key]));
							return (
								<div key={`${what}-${at}`}>
									<dt>{what}</dt>
									<dd>{said}</dd>
								</div>
							);
						})}
					</dl>
				);
			return <Table block={block as TableBlock} send={send} />;
		}
		case "code":
			// One line, such as a link or a key, is there to be copied.
			if (!block.code.includes("\n")) return <ClipboardText className="flight-copy" size="base" text={block.code} />;
			break;
		case "form":
			return <Form block={block} send={send} main={!["report", "finances", "test", "trial"].includes(block.submit.action_id)} />;
		case "tab":
			return <Panels block={block} send={send} />;
		case "accordion":
			return <Accordion block={block} send={send} />;
		case "actions":
			return (
				<div className="flight-buttons">
					{block.elements.map((one, at) => (
						<span key={"action_id" in one ? `${one.action_id}-${at}` : at} data-style={"style" in one ? one.style : undefined}>
							{renderElement(one, send, undefined, addressOf)}
						</span>
					))}
				</div>
			);
		case "section":
			if (block.block_id?.startsWith("heading-"))
				return (
					<div className="flight-heading">
						<h3>{block.text}</h3>
						{block.accessory && renderElement(block.accessory, send, undefined, addressOf)}
					</div>
				);
	}
	return <BlockRenderer blocks={[block]} onAction={send} resolveLinkTarget={addressOf} />;
}

export function Blocks({ blocks, send, beside }: { blocks: Block[]; send: Send /** What every screen has beside its title. */; beside?: ReactNode }) {
	const [title, can] = blocks;
	const acts = can?.type === "actions";
	const top = title?.type === "header" && (acts || beside !== undefined);
	return (
		<div className="flight-screen">
			{top && (
				<div className="flight-top" data-block="header">
					<Part block={title} send={send} />
					<div className="flight-acts">
						{acts && <Part block={can} send={send} />}
						{beside}
					</div>
				</div>
			)}
			{blocks.slice(top ? (acts ? 2 : 1) : 0).map((block, at) => (
				<div
					// A form keeps what was typed for as long as its ID stays the same.
					key={block.type === "table" ? `table-${at}` : (block.block_id ?? at)}
					data-block={block.type}
					data-heading={block.block_id?.startsWith("heading-") || undefined}
					data-mail={block.block_id?.startsWith("mail-") || undefined}
				>
					<Part block={block} send={send} />
				</div>
			))}
		</div>
	);
}
