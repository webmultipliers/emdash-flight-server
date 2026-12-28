/**
 * Whether what was counted looks like a placement's own readers.
 *
 * There is no number here that says how much traffic is too much. Each
 * placement is compared with itself: which networks its readers came from in
 * the last weeks, and what they did with its ads there. How far a usual hour
 * strays from that is measured from those same hours, so a website whose
 * traffic jumps about needs more to stand out than one that is always the same.
 *
 * Two questions are asked of every network in every hour:
 *
 * 1. Did it bring far more of that hour's showings than its part? A popular
 *    article brings readers from everywhere, so every network rises with it and
 *    no part grows. A program runs somewhere, and only that part grows.
 * 2. Did its showings go another way than readers' do: how soon each was
 *    counted, and whether it was seen and clicked?
 *
 * Only the two together set anything aside, and only what is over the network's
 * usual part. So real readers on the same network stay counted, and so does a
 * new crowd that behaves as readers do. Pure.
 */

/** How a showing went: how soon its page told of it, in steps that double, and what came of it. */
const STEPS = 7;
const ENDS = 3;
export const WAYS = STEPS * ENDS;

/** @param after The seconds between the decision and the first word about it. */
export function wayOf(after: number, seen: boolean, clicked: boolean): number {
	const step = Math.min(STEPS - 1, Math.floor(Math.log2(Math.max(0, after) + 1)));
	return step * ENDS + (clicked ? 2 : seen ? 1 : 0);
}

/** What one hour of a placement had: for each network, how many showings went each way. */
export type Hour = Map<number, number[]>;

/** How sure it has to be: by chance alone, a server would set something aside once in so many years. */
const YEARS = 100;
const HOURS_A_YEAR = 8766;

/** A week has every hour of every day once. With less, nothing says what is usual. */
export const LEARNS = 7 * 24;

export interface Finding {
	/** The networks it is about: one, or those of hosting companies together. */
	networks: number[];
	/** What came from there in that hour, and what usually would have. */
	came: number;
	usual: number;
	/** How many of each network's showings to set aside, for each way they went. */
	aside: Map<number, number[]>;
}

const sum = (all: Iterable<number>): number => {
	let so = 0;
	for (const one of all) so += one;
	return so;
};
const add = (to: number[], more: number[]): number[] => {
	for (let at = 0; at < WAYS; at++) to[at] += more[at] ?? 0;
	return to;
};
const nothing = (): number[] => new Array(WAYS).fill(0);

/** The logarithm of the gamma function, by Lanczos. */
function lgamma(x: number): number {
	if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
	const parts = [
		676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.507343278686905, -0.13857109526572012, 9.984369578019572e-6,
		1.5056327351493116e-7,
	];
	let so = 0.9999999999998099;
	for (const [at, one] of parts.entries()) so += one / (x + at);
	const t = x + parts.length - 1.5;
	return 0.5 * Math.log(2 * Math.PI) + (x - 0.5) * Math.log(t) - t + Math.log(so);
}

/** The logarithm of the chance that a chi-square with so many degrees is at least this, by its series of gamma. */
export function lnChi(value: number, degrees: number): number {
	const [a, x] = [degrees / 2, value / 2];
	if (x <= 0) return 0;
	const front = a * Math.log(x) - x - lgamma(a);
	if (x < a + 1) {
		let [term, so] = [1 / a, 1 / a];
		for (let n = 1; n < 1000 && term > so * 1e-12; n++) {
			term *= x / (a + n);
			so += term;
		}
		return Math.log(Math.max(1e-300, 1 - Math.exp(front) * so));
	}
	// Lentz's continued fraction, which stays exact far out.
	let b = x + 1 - a;
	let c = 1e300;
	let d = 1 / b;
	let h = d;
	for (let n = 1; n < 1000; n++) {
		const an = -n * (n - a);
		b += 2;
		d = 1 / (an * d + b);
		c = b + an / c;
		h *= d * c;
		if (Math.abs(d * c - 1) < 1e-10) break;
	}
	return front + Math.log(h);
}

/** The logarithm of the chance that a part whose usual size is `part` brings `came` or more of `all`, where parts stray as `stray` says. */
export function lnShare(came: number, all: number, part: number, stray: number): number {
	const many = 1 / stray - 1;
	const [a, b] = [part * many, (1 - part) * many];
	// The beta-binomial: each next chance follows from the one before.
	let ln = lgamma(all + 1) - lgamma(came + 1) - lgamma(all - came + 1) + lgamma(came + a) + lgamma(all - came + b) - lgamma(all + a + b);
	ln += lgamma(a + b) - lgamma(a) - lgamma(b);
	let [term, so] = [1, 1];
	for (let k = came; k < all && term > so * 1e-9; k++) {
		term *= ((all - k) * (k + a)) / ((k + 1) * (all - k - 1 + b));
		so += term;
	}
	return Math.min(0, ln + Math.log(so));
}

/** What is usual for a placement. */
export interface Usual {
	all: number;
	/** Each network's showings, by the way they went. */
	of: Map<number, number[]>;
	/** Everyone's together, as parts of one. */
	ways: number[];
	/** How far a network's part strays from hour to hour, and how far its ways stray from everyone's: from 0, not at all, to 1. */
	partStrays: number;
	waysStray: number;
	/** The part of a network that nobody came from before. */
	stranger: number;
	/** How far its own networks are from everyone's ways, as a chi-square that is stretched to their mean and spread. */
	scale: number;
	degrees: number;
}

/** How far some showings are from the ways others went, for each of them (Kullback and Leibler's measure). */
function distance(its: number[], ways: number[]): number {
	const many = sum(its);
	let far = 0;
	for (let way = 0; way < WAYS; way++) if (its[way] > 0) far += (its[way] / many) * Math.log(its[way] / many / ways[way]);
	return Math.max(0, far);
}

const within = (value: number): number => Math.min(0.99, Math.max(1e-6, Number.isFinite(value) ? value : 0.99));

/**
 * What there is to learn from many hours, as sums. An hour is added to them or
 * taken from them, so that two weeks of a placement needn't be read each hour.
 */
export interface Sums {
	/** For each network: its showings by the way they went, their number squared, and times all that came in the same hour, each summed over the hours. */
	of: Map<number, { ways: number[]; squared: number; beside: number }>;
	/** Of the hours with two showings or more: all of those, squared, and each with each other one. */
	many: number;
	squared: number;
	pairs: number;
	/** The same for each network's part of an hour that is two or more: how often, all of those, and by way, squared and as a part of its hour. */
	groups: number;
	members: number;
	byWay: number[];
}

export const noSums = (): Sums => ({ of: new Map(), many: 0, squared: 0, pairs: 0, groups: 0, members: 0, byWay: nothing() });

/** Add an hour, or with -1 take out one that is in it. */
export function tally(sums: Sums, hour: Hour, sign: 1 | -1 = 1): Sums {
	const many = sum([...hour.values()].map(sum));
	const counts = many < 2 ? 0 : sign;
	sums.many += counts * many;
	sums.squared += counts * many ** 2;
	sums.pairs += counts * many * (many - 1);
	for (const [network, its] of hour) {
		const came = sum(its);
		if (came === 0) continue;
		const so = sums.of.get(network) ?? { ways: nothing(), squared: 0, beside: 0 };
		for (let way = 0; way < WAYS; way++) so.ways[way] += sign * its[way];
		so.squared += counts * came ** 2;
		so.beside += counts * came * many;
		if (sum(so.ways) > 0) sums.of.set(network, so);
		else sums.of.delete(network);
		if (came < 2) continue;
		sums.groups += sign;
		sums.members += sign * came;
		for (let way = 0; way < WAYS; way++) sums.byWay[way] += (sign * its[way] ** 2) / came;
	}
	return sums;
}

/** Learn from the hours before what is usual. */
export function learn(sums: Sums): Usual {
	const of = new Map([...sums.of].map(([network, one]) => [network, one.ways]));
	const sizes = new Map([...of].map(([network, ways]) => [network, sum(ways)]));
	const all = sum(sizes.values());
	// Half a showing for each way, so that one nobody took yet is rare and not impossible.
	const ways = nothing();
	for (const its of of.values()) add(ways, its);
	const taken = ways.flatMap((many, way) => (many > 0 ? [way] : []));
	for (let way = 0; way < WAYS; way++) ways[way] = (ways[way] + 0.5) / (all + WAYS / 2);

	// By chance alone, the square of what a part differs from its usual size would be `even`. What it is more than that is how far parts stray.
	const evenPart = sum([...sizes.values()].map((size) => (size / all) * (1 - size / all)));
	let square = 0;
	for (const [network, { squared, beside }] of sums.of) {
		const part = (sizes.get(network) ?? 0) / all;
		square += squared - 2 * part * beside + part ** 2 * sums.squared;
	}
	const partStrays = within((square - sums.many * evenPart) / (sums.pairs * evenPart));

	// The same for the ways that a network's showings go in an hour, against everyone's.
	const free = sum(taken.map((way) => 1 - ways[way]));
	square = sum(taken.map((way) => sums.byWay[way] / ways[way] + sums.members * ways[way])) - 2 * sums.members;
	const waysStray = within((square - free * sums.groups) / (free * (sums.members - sums.groups)));
	// How far the networks that are here are from everyone's ways, each as if it came for the first time.
	const far: number[] = [];
	for (const its of of.values()) {
		const many = sum(its);
		if (many < WAYS) continue;
		const others = ways.map((part, way) => Math.max(0.5, part * (all + WAYS / 2) - its[way]) / (all - many + WAYS / 2));
		far.push((2 * distance(its, others)) / (1 / many + waysStray));
	}
	const mean = (sum(far) + WAYS - 1) / (far.length + 1);
	const spread = (sum(far.map((one) => (one - mean) ** 2)) + 2 * (WAYS - 1)) / (far.length + 1);
	const once = [...sizes.values()].filter((size) => size === 1).length;
	return {
		all,
		of,
		ways,
		partStrays,
		waysStray,
		stranger: Math.max(0.5, once) / Math.max(1, all),
		scale: spread / (2 * mean),
		degrees: (2 * mean ** 2) / spread,
	};
}

/** How unlike readers a group is, as the logarithm of the chance that they are some: never above 0. */
function unlike(networks: number[], hour: Hour, many: number, usual: Usual): { ln: number; came: number; part: number; ways: number[] } {
	const its = nothing();
	const before = nothing();
	for (const network of networks) {
		add(its, hour.get(network) ?? []);
		add(before, usual.of.get(network) ?? []);
	}
	const came = sum(its);
	const known = sum(before);
	const part = Math.min(0.999, known > 0 ? known / usual.all : usual.stranger);
	// A network that is known is compared with itself, as far as it says more than everyone does together.
	const weight = 1 / usual.waysStray;
	const ways = usual.ways.map((one, way) => (before[way] + weight * one) / (known + weight));
	const sure = 1 / (1 / Math.max(1, came) + usual.waysStray);
	const share = lnShare(came, many, part, usual.partStrays);
	const went = lnChi((2 * sure * distance(its, ways)) / usual.scale, usual.degrees);
	// Fisher's way to ask two questions at once. Neither says enough alone, so each counts for no more than the other three times over.
	const [less, more] = [Math.max(share, went), Math.min(share, went)];
	return { ln: Math.min(0, lnChi(-2 * (less + Math.max(more, 3 * less)), 4)), came, part, ways };
}

const groupsOf = (hour: Hour, isHost: (network: number) => boolean): number[][] => {
	const hosts = [...hour.keys()].filter(isHost);
	return [...(hosts.length > 1 ? [hosts] : []), ...[...hour.keys()].map((one) => [one])];
};

/** What is so odd in an hour that chance alone would bring it only once in so many years. */
function oddIn(hour: Hour, usual: Usual, isHost: (network: number) => boolean, asked: number) {
	const many = sum([...hour.values()].map(sum));
	if (many === 0 || usual.all === 0) return [];
	const groups = groupsOf(hour, isHost);
	const bar = -Math.log(YEARS * HOURS_A_YEAR * asked * groups.length);
	return groups.map((networks) => ({ networks, ...unlike(networks, hour, many, usual) })).filter((one) => one.ln < bar);
}

/** Whether an hour needs a closer look, for which each of the hours before is read. */
export const isOdd = (hour: Hour, before: Sums, isHost: (network: number) => boolean, asked = 1): boolean =>
	oddIn(hour, learn(before), isHost, asked).length > 0;

/**
 * What to set aside of one hour.
 *
 * @param before The hours before, without what was set aside in them.
 * @param asked How many placements are looked at each hour, because whoever asks more often finds more by chance.
 */
export function judge(hour: Hour, before: Hour[], isHost: (network: number) => boolean, asked = 1): Finding[] {
	const usual = learn(before.reduce((sums, one) => tally(sums, one), noSums()));
	const odd = oddIn(hour, usual, isHost, asked);
	if (odd.length === 0) return [];
	// Nor is it odd for this placement when its own readers were ever as odd.
	let worst = 0;
	for (const past of before) {
		const its = sum([...past.values()].map(sum));
		for (const networks of groupsOf(past, isHost)) worst = Math.min(worst, unlike(networks, past, its, usual).ln);
	}
	const found: Finding[] = [];
	const taken = new Set<number>();
	const strange = new Set(odd.flatMap((one) => (one.ln < worst ? one.networks : [])));
	const rest = sum([...hour].map(([network, ways]) => (strange.has(network) ? 0 : sum(ways))));
	const restPart = 1 - Math.min(0.999, sum([...strange].map((one) => sum(usual.of.get(one) ?? []) / usual.all)));
	for (const one of odd.sort((a, b) => a.ln - b.ln)) {
		if (one.ln >= worst || one.networks.some((network) => taken.has(network))) continue;
		// What usually comes from there while the others bring what they did now.
		const should = (rest * one.part) / restPart;
		if (one.came <= should) continue;
		for (const network of one.networks) taken.add(network);
		const aside = new Map<number, number[]>();
		const its = nothing();
		for (const network of one.networks) add(its, hour.get(network) ?? []);
		// What is over in each way they went.
		const over = its.map((came, way) => (came > 0 ? Math.max(0, came - should * one.ways[way]) / came : 0));
		for (const network of one.networks)
			aside.set(
				network,
				(hour.get(network) ?? []).map((came, way) => Math.floor(came * over[way])),
			);
		found.push({ networks: one.networks, came: one.came, usual: Math.round(should), aside });
	}
	return found.filter((one) => sum([...one.aside.values()].map(sum)) > 0);
}
