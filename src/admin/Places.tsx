/**
 * Where an ad runs: the entire network, or placements looked through by website.
 * As ad servers do it, a website is ticked as a whole or opened for some of its placements.
 */

import { Button, Checkbox, Collapsible, Input, Radio, Select } from "@cloudflare/kumo";
import { CaretDownIcon } from "@phosphor-icons/react";
import { useId, useState } from "react";

import { type Bound, bySite, FEW, found, type Pick, sayPicked, tickOf } from "./places.ts";

interface Props {
	label: string;
	description?: string;
	options: Pick[];
	/** The field that sells the entire network, where that can be chosen (screens/forms.ts). */
	bound?: Bound;
	picked: string[];
	/** What that other field says now. */
	network: unknown;
	set: (picked: string[]) => void;
	setNetwork: (value: unknown) => void;
}

export function Places({ label, description, options, bound, picked, network, set, setNetwork }: Props) {
	const kind = bound?.kinds.find((one) => one.value === network);
	// Going back to it finds the kind of ad that was chosen before.
	const [last, setLast] = useState(kind ?? bound?.kinds[0]);
	return (
		<div className="flight-places">
			{bound ? (
				<Radio.Group
					className="flight-reach"
					legend="Where it runs"
					appearance="card"
					value={kind ? "network" : "some"}
					onValueChange={(now) => setNetwork(now === "network" && last ? last.value : bound.none)}
				>
					<Radio.Item value="some" label="Placements you choose" description="On one website or on several." />
					<Radio.Item value="network" label="The entire network" description="On every website, and on those you add later." />
				</Radio.Group>
			) : null}
			{kind && bound ? (
				<Network
					bound={bound}
					kind={kind}
					options={options}
					choose={(value) => {
						setLast(bound.kinds.find((one) => one.value === value));
						setNetwork(value);
					}}
				/>
			) : (
				<Some label={label} description={description} options={options} picked={picked} set={set} />
			)}
		</div>
	);
}

/** What the entire network is today, for one kind of ad. */
function Network({ bound, kind, options, choose }: { bound: Bound; kind: Bound["kinds"][number]; options: Pick[]; choose: (value: string) => void }) {
	const its = options.filter((one) => kind.places.includes(one.value));
	return (
		<>
			{bound.kinds.length > 1 && (
				<div className="flight-kind">
					<Select
						label="Kind of ad"
						value={String(kind.value)}
						onValueChange={(value) => choose(String(value))}
						items={bound.kinds.map((one) => ({ value: String(one.value), label: one.label }))}
					>
						{bound.kinds.map((one) => (
							<Select.Option key={String(one.value)} value={String(one.value)}>
								{one.label}
							</Select.Option>
						))}
					</Select>
				</div>
			)}
			<div className="flight-tree">
				<ul>
					{bySite(its).map(({ site, places }) => (
						<li key={site.id} className="flight-network">
							<span>{site.name}</span>
							<span className="flight-of">{places.map((one) => one.label).join(", ")}</span>
						</li>
					))}
				</ul>
				<p className="flight-picked">{its.length > 0 ? `Today: ${sayPicked(its)}` : "No placement of your network takes this kind of ad yet."}</p>
			</div>
		</>
	);
}

function Some({ label, description, options, picked, set }: Omit<Props, "bound" | "network" | "setNetwork">) {
	const legend = useId();
	const [words, setWords] = useState("");
	const sites = bySite(options);
	const flat = sites.length < 2;
	// A short list is open. In a long one, a website that something is ticked on is.
	const [open, setOpen] = useState(() =>
		sites.filter(({ places }) => options.length <= FEW || places.some((one) => picked.includes(one.value))).map(({ site }) => site.id),
	);
	// In a long list, only what is chosen, which is where a saved package starts. One that is unticked there stays in sight.
	const long = options.length > FEW;
	const [only, setOnly] = useState<string[] | null>(long && picked.length > 0 ? picked : null);
	const shown = bySite(only ? options.filter((one) => only.includes(one.value)) : found(options, words));
	const chosen = options.filter((one) => picked.includes(one.value));
	const tick = (ids: string[], on: boolean) =>
		// In the order they are listed, so that the same choice is always saved the same.
		set(options.map((one) => one.value).filter((id) => (ids.includes(id) ? on : picked.includes(id))));
	const place = (one: Pick, name: string, more = "", alone = false) => (
		<div className="flight-place" data-alone={alone || undefined}>
			<Checkbox label={name} checked={picked.includes(one.value)} onCheckedChange={(on) => tick([one.value], on)} />
			<span className="flight-of">{[one.off && "Off", more].filter(Boolean).join(". ")}</span>
		</div>
	);
	const row = (one: Pick) => <li key={one.value}>{place(one, one.label, one.hint)}</li>;
	return (
		// biome-ignore lint/a11y/useSemanticElements: the parts of a form are fieldsets, and one in another reads its name twice.
		<div role="group" aria-labelledby={legend}>
			<p id={legend} className="flight-legend">
				{label}
			</p>
			<div className="flight-tree">
				{long && (
					<div className="flight-seek">
						<Input
							type="search"
							aria-label="Find a website or a placement"
							placeholder="Find a website or a placement"
							value={words}
							onChange={(event) => {
								setOnly(null);
								setWords(event.target.value);
							}}
							// Enter looks something up here, and doesn't save the form.
							onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
						/>
					</div>
				)}
				{shown.length === 0 && <p className="flight-none">{words ? "Nothing has this name." : "There is no placement to choose yet."}</p>}
				<ul>
					{flat
						? shown.flatMap(({ places }) => places.map(row))
						: shown.map(({ site, places }) => {
								const ids = places.map((one) => one.value);
								const all = options.filter((one) => one.site.id === site.id);
								// Its tick speaks for all of its placements, and pressing it is about those in sight.
								const state = tickOf(
									all.map((one) => one.value),
									picked,
								);
								// A website with one placement is one thing to tick.
								if (all.length === 1) return <li key={site.id}>{place(all[0], site.name, all[0].label, true)}</li>;
								return (
									<li key={site.id}>
										<Collapsible.Root
											open={only !== null || words !== "" || open.includes(site.id)}
											onOpenChange={(now) => setOpen((old) => (now ? [...old, site.id] : old.filter((one) => one !== site.id)))}
										>
											<div className="flight-site">
												<Checkbox
													label={site.name}
													checked={state === "all"}
													indeterminate={state === "some"}
													onCheckedChange={() => tick(ids, tickOf(ids, picked) !== "all")}
												/>
												<Collapsible.Trigger className="flight-open" aria-label={`Placements of ${site.name}`}>
													<span>
														{all.filter((one) => picked.includes(one.value)).length} of {all.length}
													</span>
													<CaretDownIcon aria-hidden />
												</Collapsible.Trigger>
											</div>
											<Collapsible.Panel>
												<ul>{places.map(row)}</ul>
											</Collapsible.Panel>
										</Collapsible.Root>
									</li>
								);
							})}
				</ul>
				<div className="flight-picked">
					<span aria-live="polite">{chosen.length > 0 ? sayPicked(chosen) : "Nothing chosen yet."}</span>
					<span className="flight-picks">
						{long && (only || chosen.length > 0) && (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								onClick={() => {
									setWords("");
									setOnly(only ? null : picked);
								}}
							>
								{only ? "Show all" : "Show chosen"}
							</Button>
						)}
						{chosen.length > 0 && (
							<Button type="button" variant="ghost" size="sm" onClick={() => set([])}>
								Clear
							</Button>
						)}
					</span>
				</div>
			</div>
			{description && <p className="flight-hint">{description}</p>}
		</div>
	);
}
