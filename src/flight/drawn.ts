/**
 * What was decided for a flight with a goal, and not served yet. A page says a
 * moment later that its ad was served, so a goal that counted only what was
 * served would be passed by everyone who asked in between. A row is a flight's
 * minute: a decision adds one to it, and its showing takes that one off again.
 * What is never served, because the page was closed, counts until its token
 * can't be served any more.
 */

import { SERVED_WITHIN } from "./tokens.ts";

/** The minute that something decided at a moment is added up in. */
export const minuteOf = (at: number): number => Math.floor(at / 60);

/** The first minute that can still hold something that is served later. */
export const openSince = (now: number): number => minuteOf(now - SERVED_WITHIN);

/** In SQL: how many of a flight may still be served, from a minute on. */
export const DRAWN = (flight: string, since: string): string => `(SELECT COALESCE(SUM(so), 0) FROM drawn WHERE flight_id = ${flight} AND minute >= ${since})`;

/** Forget the minutes that are over. */
export const forgetDrawn = (db: D1Database, now: number): Promise<unknown> => db.prepare("DELETE FROM drawn WHERE minute < ?").bind(openSince(now)).run();
