/**
 * Tallies without an end. Each row written is billed, and whoever knows a
 * website's address can send what is written here. A tally that stops at some
 * number would be wrong from there on. This one goes on: every one is written
 * up to a number, and past it one in so many, which then counts for so many.
 *
 * So the number stays right, within a percent or so, and a flood of millions
 * writes a few thousand rows. What an ad did is never kept this way: each of
 * those is written (count.ts).
 */

/** How many refusals of one reason and flight are written one by one on a day. After that, a number is within 1%. */
export const REFUSED_EXACT = 10_000;
/** The same for how often a placement was asked for an ad. After that, it is within half a percent. */
export const ASKED_EXACT = 100_000;

/** In SQL: how many the next one that is written counts for. */
export const steps = (column: string, exact: number): string => `(1 + ${column} / ${exact})`;

/** In SQL: whether the next one is written. */
export const counts = (column: string, exact: number): string => `(${column} < ${exact} OR abs(random() % ${steps(column, exact)}) = 0)`;
