/** Draws a form from Kumo's own fields: a short name over each, what explains it under it, and long forms in named groups. */

import { Button, Checkbox, Collapsible, Input, InputArea, Select, Switch } from "@cloudflare/kumo";
import { type FormBlock, type FormField, renderElement } from "@emdash-cms/blocks";
import { type KeyboardEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { grouped, said, sayWhat } from "./form.ts";
import { Places } from "./Places.tsx";
import type { Bound, Pick } from "./places.ts";
import type { Send } from "./Table.tsx";

type Values = Record<string, unknown>;
/** A field as Flight's screens send it: the group it stands in, and what a toggle explains. */
type Field = FormField & {
	group?: string;
	folds?: boolean;
	description?: string;
	/** Placements to pick, and the field for the entire network that is chosen in the same place. */
	places?: Pick[];
	bound?: Bound;
	/** The choices of a select under headings, by their values. */
	groups?: { label: string; options: string[] }[];
	/** Drawn by the field of this name. */
	within?: string;
};

/** Kinds of input where Enter sends the form. */
const SENDS = ["text", "number", "email", "url", "password", "search", "tel", "date"];

const shows = (field: Field, values: Values): boolean => {
	const asks: (NonNullable<Field["condition"]> & { in?: string[] }) | undefined = field.condition;
	if (!asks) return true;
	if (asks.in) return asks.in.includes(String(values[asks.field]));
	if (asks.eq !== undefined) return values[asks.field] === asks.eq;
	if (asks.neq !== undefined) return values[asks.field] !== asks.neq;
	return true;
};

function One({
	field,
	set,
	send,
	values,
	put,
}: {
	field: Field;
	set: (value: unknown) => void;
	send: Send;
	values: Values;
	put: (field: string, value: unknown) => void;
}) {
	const { label, hint } = said(field.label, field.description);
	const description = hint || undefined;
	switch (field.type) {
		case "text_input":
			return field.multiline ? (
				<InputArea
					form=""
					label={label}
					description={description}
					placeholder={field.placeholder}
					defaultValue={field.initial_value}
					autoResize
					minRows={3}
					maxRows={12}
					onChange={(event) => set(event.target.value)}
				/>
			) : (
				<Input
					form=""
					label={label}
					description={description}
					placeholder={field.placeholder}
					defaultValue={field.initial_value}
					onChange={(event) => set(event.target.value)}
				/>
			);
		case "number_input":
			return (
				<Input
					form=""
					type="number"
					inputMode="decimal"
					step="any"
					label={label}
					description={description}
					min={field.min}
					max={field.max}
					defaultValue={field.initial_value}
					// Emptied is said as well: what isn't sent stays as it was.
					onChange={(event) => set(event.target.value === "" ? "" : Number(event.target.value))}
				/>
			);
		case "date_input":
			return (
				<Input form="" type="date" label={label} description={description} defaultValue={field.initial_value} onChange={(event) => set(event.target.value)} />
			);
		case "select":
			return (
				<Select
					form=""
					className="w-full"
					label={label}
					description={description}
					defaultValue={field.initial_value}
					onValueChange={(value) => set(value)}
					items={field.options}
				>
					{field.groups
						? field.groups.map((group) => (
								<Select.Group key={group.label}>
									<Select.GroupLabel>{group.label}</Select.GroupLabel>
									{choices(
										field.options
											.filter((one) => group.options.includes(one.value))
											.map((one) => ({ ...one, label: one.label.replace(`${group.label}: `, "") })),
									)}
								</Select.Group>
							))
						: choices(field.options)}
				</Select>
			);
		case "checkbox":
			if (field.places)
				return (
					<Places
						label={label}
						description={description}
						options={field.places}
						bound={field.bound}
						picked={(values[field.action_id] as string[] | undefined) ?? []}
						network={field.bound && values[field.bound.field]}
						set={set}
						setNetwork={(value) => field.bound && put(field.bound.field, value)}
					/>
				);
			return <Boxes field={field} label={label} description={description} set={set} />;
		case "toggle":
			return <Toggle field={field} label={label} description={description} set={set} />;
	}
	// What Kumo's fields don't cover here, such as a key that is never shown again, EmDash draws.
	return <>{renderElement(field, send, (_, value) => set(value))}</>;
}

const choices = (options: { value: string; label: string }[]) =>
	options.map((one) => (
		<Select.Option key={one.value} value={one.value}>
			{one.label}
		</Select.Option>
	));

type Drawn<T> = { field: T; label: string; description?: string; set: (value: unknown) => void };

function Boxes({ field, label, description, set }: Drawn<Extract<FormField, { type: "checkbox" }>>) {
	const [ticked, setTicked] = useState(field.initial_value ?? []);
	return (
		<Checkbox.Group
			legend={label}
			description={description}
			orientation="horizontal"
			value={ticked}
			onValueChange={(now) => {
				setTicked(now);
				set(now);
			}}
		>
			{field.options.map((one) => (
				<Checkbox.Item key={one.value} value={one.value} label={one.label} />
			))}
		</Checkbox.Group>
	);
}

function Toggle({ field, label, description, set }: Drawn<Extract<FormField, { type: "toggle" }>>) {
	const [on, setOn] = useState(field.initial_value ?? false);
	return (
		<>
			<Switch
				label={label}
				checked={on}
				onCheckedChange={(now) => {
					setOn(now);
					set(now);
				}}
			/>
			{description && <p className="flight-hint">{description}</p>}
		</>
	);
}

/** What takes a row of its own: a few lines of text, boxes to tick and switches. */
const wide = (field: Field): boolean => field.type === "checkbox" || field.type === "toggle" || (field.type === "text_input" && field.multiline === true);

export function Form({ block, send, main }: { block: FormBlock; send: Send; main: boolean }) {
	const all = block.fields as Field[];
	const within = useRef<HTMLDivElement>(null);
	const [opened, setOpened] = useState<Record<string, boolean>>({});
	const [values, setValues] = useState<Values>(() =>
		Object.fromEntries(
			all
				.filter((one) => "initial_value" in one && one.initial_value !== undefined)
				.map((one) => [one.action_id, (one as { initial_value: unknown }).initial_value]),
		),
	);
	const [began] = useState(values);
	// Someone who leaves is asked first (index.tsx).
	const changed = [...new Set([...Object.keys(began), ...Object.keys(values)])].some(
		(one) => JSON.stringify(values[one] || "") !== JSON.stringify(began[one] || ""),
	);

	// The browser says what is wrong with a number or a day, at the field.
	const fits = () => {
		const wrong = [...(within.current?.querySelectorAll<HTMLInputElement>("input, select, textarea") ?? [])].find((one) => !one.checkValidity());
		// It can't say so in a part that is closed.
		const part = wrong?.closest<HTMLElement>("[data-part]")?.dataset.part;
		if (part) flushSync(() => setOpened((old) => ({ ...old, [part]: true })));
		wrong?.reportValidity();
		return !wrong;
	};
	const save = () => {
		if (fits()) send({ type: "form_submit", action_id: block.submit.action_id, block_id: block.block_id, values });
	};
	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const input = event.target;
		if (event.key !== "Enter" || event.defaultPrevented || event.nativeEvent.isComposing) return;
		if (!(input instanceof HTMLInputElement) || input.getAttribute("role") === "combobox" || !SENDS.includes(input.type)) return;
		event.preventDefault();
		event.stopPropagation();
		save();
	};

	// A few choices over what a screen shows, such as a report's days, stand in one row with their button.
	const row = !main && all.length <= 4 && !all.some(wide);
	const put = (field: string, value: unknown) => setValues((old) => ({ ...old, [field]: value }));
	const groups = grouped(all.filter((one) => !one.within && shows(one, values)));
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset in a fieldset reads its name twice, and the parts below are fieldsets.
		<div
			ref={within}
			role="group"
			aria-label={block.submit.label}
			className="flight-form"
			data-row={row || undefined}
			data-changed={changed || undefined}
			onKeyDown={onKeyDown}
		>
			{groups.map((group, at) => {
				const fields = group.fields.map((field) => (
					<div key={field.action_id} className="flight-field" data-wide={wide(field) || undefined} data-kind={field.type}>
						<One field={field} send={send} set={(value) => put(field.action_id, value)} values={values} put={put} />
					</div>
				));
				if (group.title && group.fields.some((one) => one.folds)) {
					const open = opened[group.title] ?? false;
					return (
						<Collapsible.Root
							key={group.title}
							className="flight-fold"
							data-part={group.title}
							open={open}
							onOpenChange={(now) => setOpened((old) => ({ ...old, [group.title]: now }))}
						>
							<Collapsible.DefaultTrigger>{group.title}</Collapsible.DefaultTrigger>
							{!open && <p className="flight-hint">{sayWhat(group.fields, values)}</p>}
							{/* What was typed in it stays, and is saved, while it is closed. */}
							<Collapsible.Panel keepMounted>
								<div className="flight-fields">{fields}</div>
							</Collapsible.Panel>
						</Collapsible.Root>
					);
				}
				return group.title ? (
					<fieldset key={group.title} className="flight-group">
						<legend>{group.title}</legend>
						<div className="flight-fields">{fields}</div>
					</fieldset>
				) : (
					<div key={`plain-${at}`} className="flight-fields">
						{fields}
					</div>
				);
			})}
			<div className="flight-save">
				<Button type="button" variant={main ? "primary" : "secondary"} onClick={save}>
					{block.submit.label}
				</Button>
			</div>
		</div>
	);
}
