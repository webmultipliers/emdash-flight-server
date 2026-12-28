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
 * A flood from everywhere at once is asked the same of the whole hour: did far
 * more come than ever, and did it go another way? Readers of a story that is
 * read everywhere can do that too. But each of them does something else, and a
 * program does the same thing over and over, so what came on top must also be
 * less varied than any readers there ever were.
 *
 * Only the two together flag anything, and only what is over the network's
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

/** How sure it has to be, unless the operator chose otherwise: by chance alone, a server would flag something once in so many years. */
const YEARS = 100;
const HOURS_A_YEAR = 8766;

/** A week has every hour of every day once. With less, nothing says what is usual. */
export const LEARNS = 7 * 24;

export interface Finding {
	/** The networks it is about, or none where it came from everywhere. */
	networks: number[];
	/** What came from there in that hour, and what usually would have. */
	came: number;
	usual: number;
	/** How many of each network's showings to flag, for each way they went. */
	aside: Map<number, number[]>;
	/** Whether it is over a limit that the operator set, whatever it looks like. */
	limit?: true;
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

/** The logarithm of the chance of so many showings or more in an hour, where hours have `usual` with this variance: a negative binomial. */
export function lnRush(came: number, usual: number, strays: number): number {
	if (came <= usual) return 0;
	const size = usual ** 2 / (strays - usual);
	const goes = usual / (size + usual);
	const ln = lgamma(came + size) - lgamma(size) - lgamma(came + 1) + size * Math.log(1 - goes) + came * Math.log(goes);
	let [term, so] = [1, 1];
	for (let k = came; term > so * 1e-9 && k < came + 1e6; k++) {
		term *= ((k + size) / (k + 1)) * goes;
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
	/** How many an hour brings, and how far that strays from hour to hour, as a variance. */
	hourly: number;
	hourlyStrays: number;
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
	/** Of the hours with two showings or more: how many hours, all of their showings, squared, and each with each other one. */
	hours: number;
	many: number;
	squared: number;
	pairs: number;
	/** The same for each network's part of an hour that is two or more: how often, all of those, and by way, squared and as a part of its hour. */
	groups: number;
	members: number;
	byWay: number[];
}

export const noSums = (): Sums => ({ of: new Map(), hours: 0, many: 0, squared: 0, pairs: 0, groups: 0, members: 0, byWay: nothing() });

/** Add an hour, or with -1 take out one that is in it. */
export function tally(sums: Sums, hour: Hour, sign: 1 | -1 = 1): Sums {
	const many = sum([...hour.values()].map(sum));
	const counts = many < 2 ? 0 : sign;
	sums.hours += counts;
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
	const hourly = sums.many / Math.max(1, sums.hours);
	return {
		all,
		hourly,
		// Never less than chance alone.
		hourlyStrays: Math.max(1.01 * hourly, sums.squared / Math.max(1, sums.hours) - hourly ** 2),
		of,
		ways,
		partStrays,
		waysStray,
		stranger: Math.max(0.5, once) / Math.max(1, all),
		scale: spread / (2 * mean),
		degrees: (2 * mean ** 2) / spread,
	};
}

/** Fisher's way to ask two questions at once. Neither says enough alone, so each counts for no more than the other three times over. */
function both(one: number, other: number): number {
	const [less, more] = [Math.max(one, other), Math.min(one, other)];
	return Math.min(0, lnChi(-2 * (less + Math.max(more, 3 * less)), 4));
}

/** How many networks are new in an hour, and what they brought. */
function newcomers(hour: Hour, usual: Usual): { networks: number; came: number } {
	const its = [...hour].filter(([network]) => !usual.of.has(network));
	return { networks: its.length, came: sum(its.map(([, ways]) => sum(ways))) };
}

/** How unlike readers a group is, as the logarithm of the chance that they are some: never above 0. */
function unlike(
	networks: number[],
	hour: Hour,
	many: number,
	fresh: ReturnType<typeof newcomers>,
	usual: Usual,
): { ln: number; came: number; part: number; ways: number[] } {
	const its = nothing();
	const before = nothing();
	for (const network of networks) {
		add(its, hour.get(network) ?? []);
		add(before, usual.of.get(network) ?? []);
	}
	const came = sum(its);
	const known = sum(before);
	// A crowd from many new places makes one more of them nothing odd: it is compared with what each of the others brought.
	const others = known > 0 ? 0 : fresh.networks - networks.length;
	const part = Math.min(0.999, known > 0 ? known / usual.all : Math.max(usual.stranger, others > 0 ? (fresh.came - came) / others / many : 0));
	// A network that is known is compared with itself, as far as it says more than everyone does together.
	const weight = 1 / usual.waysStray;
	const ways = usual.ways.map((one, way) => (before[way] + weight * one) / (known + weight));
	const sure = 1 / (1 / Math.max(1, came) + usual.waysStray);
	const share = lnShare(came, many, part, usual.partStrays);
	const went = lnChi((2 * sure * distance(its, ways)) / usual.scale, usual.degrees);
	return { ln: both(share, went), came, part, ways };
}

/** The same for all that came in an hour together, from wherever: how many, and how they went. */
function flooded(hour: Hour, usual: Usual): number {
	const its = nothing();
	for (const ways of hour.values()) add(its, ways);
	const came = sum(its);
	if (came === 0) return 0;
	const sure = 1 / (1 / came + usual.waysStray);
	return both(lnRush(came, usual.hourly, usual.hourlyStrays), lnChi((2 * sure * distance(its, usual.ways)) / usual.scale, usual.degrees));
}

/**
 * How many readers were in an hour that a flood came into: what most of the
 * ways say, each against its usual part. A program goes few ways, and its own
 * readers are still in all the others. Never less than an hour usually has.
 */
function readersIn(its: number[], usual: Usual): number {
	const says = its.map((came, way) => ({ many: came / usual.ways[way], part: usual.ways[way] })).sort((a, b) => a.many - b.many);
	let so = 0;
	const middle = says.find((one) => {
		so += one.part;
		return so >= 0.5;
	});
	return Math.max(usual.hourly, middle?.many ?? 0);
}

/** How varied some showings are, from 0 where each went the same way (Shannon's entropy). */
function variety(its: number[]): number {
	const many = sum(its);
	return -sum(its.map((one) => (one > 0 ? (one / many) * Math.log(one / many) : 0)));
}

/**
 * Whether what an hour has over its usual goes fewer ways than the readers of any network ever
 * did. Readers of another kind of article see less or stay longer, and still
 * each does something else. A program does the same thing over and over.
 */
function isAlike(its: number[], usual: Usual): boolean {
	const more = variety(its.map((came, way) => Math.max(0, came - usual.hourly * usual.ways[way])));
	const readers = [...usual.of.values()].filter((one) => sum(one) >= WAYS).map(variety);
	if (readers.length === 0) return false;
	// As far below the least varied network, in proportion, as that one is below them all: a new crowd can be a little further out than any there was.
	const least = Math.min(...readers);
	return more < least ** 2 / (sum(readers) / readers.length);
}

/** What is over in each way that some networks' showings went. A part of one is carried on to the next network, so that a thousand that brought one each add up. */
function over(networks: number[], hour: Hour, should: number, ways: number[]): Map<number, number[]> {
	const its = nothing();
	for (const network of networks) add(its, hour.get(network) ?? []);
	const parts = its.map((came, way) => (came > 0 ? Math.max(0, came - should * ways[way]) / came : 0));
	const carried = nothing();
	return new Map(
		networks.map((network) => [
			network,
			(hour.get(network) ?? nothing()).map((came, way) => {
				const some = came * parts[way] + carried[way];
				const whole = Math.min(came, Math.floor(some + 1e-9));
				carried[way] = some - whole;
				return whole;
			}),
		]),
	);
}

/** How much more than any hour before it an hour can teach. A website that grows still doubles what is usual with every hour. */
const TEACHES = 2;

/**
 * What an hour teaches a placement: a flood that nobody noticed would otherwise
 * be the most usual of all, and hide the next. Each network and way keeps its part.
 *
 * @param most The most that any hour before it brought.
 */
export function lesson(hour: Hour, most: number): Hour {
	const all = sum([...hour.values()].map(sum));
	const keep = (TEACHES * most) / all;
	if (!(keep > 0 && keep < 1)) return hour;
	const carried = nothing();
	const so = [...hour].map(([network, ways]): [number, number[]] => [
		network,
		ways.map((came, way) => {
			const some = came * keep + carried[way];
			const whole = Math.floor(some + 1e-9);
			carried[way] = some - whole;
			return whole;
		}),
	]);
	return new Map(so.filter(([, ways]) => sum(ways) > 0));
}

const groupsOf = (hour: Hour, isHost: (network: number) => boolean): number[][] => {
	const hosts = [...hour.keys()].filter(isHost);
	return [...(hosts.length > 1 ? [hosts] : []), ...[...hour.keys()].map((one) => [one])];
};

/** How odd something has to be: so odd that chance alone would bring it only once in so many years, however many networks and placements are asked about. */
const barOf = (hour: Hour, isHost: (network: number) => boolean, asked: number, years: number): number =>
	-Math.log(years * HOURS_A_YEAR * asked * (groupsOf(hour, isHost).length + 1));

function oddIn(hour: Hour, usual: Usual, isHost: (network: number) => boolean, bar: number) {
	const many = sum([...hour.values()].map(sum));
	const fresh = newcomers(hour, usual);
	return groupsOf(hour, isHost)
		.map((networks) => ({ networks, ...unlike(networks, hour, many, fresh, usual) }))
		.filter((one) => one.ln < bar);
}

/** Whether an hour needs a closer look, for which each of the hours before is read. */
export function isOdd(hour: Hour, before: Sums, isHost: (network: number) => boolean, asked = 1, years = YEARS): boolean {
	const usual = learn(before);
	if (usual.all === 0) return false;
	const bar = barOf(hour, isHost, asked, years);
	return flooded(hour, usual) < bar || oddIn(hour, usual, isHost, bar).length > 0;
}

/**
 * What to flag of one hour: first what single networks brought, and then
 * what is a flood from everywhere in all that is left.
 *
 * @param before The hours before, without what was flagged in them.
 * @param asked How many placements are looked at each hour, because whoever asks more often finds more by chance.
 * @param years How rare it has to be by chance alone, as once in so many years.
 */
export function judge(hour: Hour, before: Hour[], isHost: (network: number) => boolean, asked = 1, years = YEARS): Finding[] {
	const sums = before.reduce((so, one) => tally(so, one), noSums());
	if (!isOdd(hour, sums, isHost, asked, years)) return [];
	const usual = learn(sums);
	const bar = barOf(hour, isHost, asked, years);
	// Nor is it odd for this placement when its own readers were ever as odd.
	let [worst, worstFlood] = [bar, bar];
	for (const past of before) {
		const its = sum([...past.values()].map(sum));
		const fresh = newcomers(past, usual);
		for (const networks of groupsOf(past, isHost)) worst = Math.min(worst, unlike(networks, past, its, fresh, usual).ln);
		worstFlood = Math.min(worstFlood, flooded(past, usual));
	}
	const found: Finding[] = [];
	const odd = oddIn(hour, usual, isHost, worst);
	const strange = new Set(odd.flatMap((one) => one.networks));
	const rest = sum([...hour].map(([network, ways]) => (strange.has(network) ? 0 : sum(ways))));
	const restPart = 1 - Math.min(0.999, sum([...strange].map((one) => sum(usual.of.get(one) ?? []) / usual.all)));
	const left: Hour = new Map(hour);
	const taken = new Set<number>();
	const take = (one: Finding) => {
		if (sum([...one.aside.values()].map(sum)) === 0) return;
		found.push(one);
		for (const [network, ways] of one.aside) {
			taken.add(network);
			left.set(
				network,
				(left.get(network) ?? []).map((came, way) => came - ways[way]),
			);
		}
	};
	for (const { networks, came, part, ways } of odd.sort((a, b) => a.ln - b.ln)) {
		if (networks.some((network) => taken.has(network))) continue;
		// What usually comes from there while the others bring what they did now.
		const should = (rest * part) / restPart;
		if (came > should) take({ networks, came, usual: Math.round(should), aside: over(networks, hour, should, ways) });
	}
	if (flooded(left, usual) < worstFlood) {
		const its = nothing();
		for (const ways of left.values()) add(its, ways);
		const should = readersIn(its, usual);
		if (isAlike(its, usual)) take({ networks: [], came: sum(its), usual: Math.round(should), aside: over([...left.keys()], left, should, usual.ways) });
	}
	return together(found, hour);
}

/** What to leave of some findings, where some networks always count. */
export function without(found: Finding[], trusted: number[]): Finding[] {
	if (trusted.length === 0) return found;
	return found.flatMap((one) => {
		const aside = new Map([...one.aside].filter(([network]) => !trusted.includes(network)));
		const networks = one.networks.filter((network) => !trusted.includes(network));
		return (one.networks.length > 0 && networks.length === 0) || sum([...aside.values()].map(sum)) === 0 ? [] : [{ ...one, networks, aside }];
	});
}

/**
 * What an hour has over the limits that the operator set: first of each
 * network, and then of the placement, in what is left. Each way it went and
 * each network gives its part. A limit of 0 is none.
 */
export function overLimits(hour: Hour, limits: { network: number; placement: number }, trusted: number[] = []): Finding[] {
	const found: Finding[] = [];
	const left: Hour = new Map(hour);
	/** So many of some networks' showings, spread over all of them. */
	const spread = (networks: number[], many: number, all: number): Map<number, number[]> => {
		let carried = 0;
		return new Map(
			networks.map((network) => [
				network,
				(left.get(network) ?? nothing()).map((came) => {
					const some = (came * many) / all + carried;
					const whole = Math.min(came, Math.floor(some + 1e-9));
					carried = some - whole;
					return whole;
				}),
			]),
		);
	};
	const take = (networks: number[], limit: number, those: number[]) => {
		const came = sum([...left.values()].map(sum));
		const its = sum(those.map((network) => sum(left.get(network) ?? [])));
		const all = networks.length === 0 ? came : its;
		if (limit === 0 || all <= limit || its === 0) return;
		const aside = spread(those, Math.min(its, all - limit), its);
		found.push({ networks, came: all, usual: limit, aside, limit: true });
		for (const [network, ways] of aside)
			left.set(
				network,
				(left.get(network) ?? []).map((one, way) => one - ways[way]),
			);
	};
	const others = [...hour.keys()].filter((network) => !trusted.includes(network));
	for (const network of others) take([network], limits.network, [network]);
	take([], limits.placement, others);
	return found;
}

/** What several networks brought in one hour is one thing to be told of, and a flood where it came from everywhere. */
function together(found: Finding[], hour: Hour): Finding[] {
	if (found.length < 2) return found;
	const flood = found.find((one) => one.networks.length === 0);
	const aside = new Map<number, number[]>();
	for (const one of found) for (const [network, ways] of one.aside) aside.set(network, add(aside.get(network) ?? nothing(), ways));
	return [
		{
			networks: flood ? [] : found.flatMap((one) => one.networks),
			came: flood ? sum([...hour.values()].map(sum)) : sum(found.map((one) => one.came)),
			usual: flood ? flood.usual : sum(found.map((one) => one.usual)),
			aside,
		},
	];
}
