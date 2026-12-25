/** Days and clocks in a site's own time zone. Pure. */

import { locale, t } from "./words.ts";

const formats = new Map<string, Intl.DateTimeFormat>();

function parts(now: number, timeZone: string): Record<string, string> {
	let format = formats.get(timeZone);
	if (!format) {
		format = new Intl.DateTimeFormat("en-US", {
			timeZone,
			hourCycle: "h23",
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			second: "2-digit",
		});
		formats.set(timeZone, format);
	}
	return Object.fromEntries(format.formatToParts(now * 1000).map((part) => [part.type, part.value]));
}

/** The day it is there, as YYYY-MM-DD. */
export function dayIn(now: number, timeZone: string): string {
	const { year, month, day } = parts(now, timeZone);
	return `${year}-${month}-${day}`;
}

/** The moment a day starts there, in seconds. */
export function startOf(day: string, timeZone: string): number {
	const wanted = Date.parse(`${day}T00:00:00Z`) / 1000;
	let at = wanted;
	// Twice, because the clocks can change between the first guess and the day.
	for (let turn = 0; turn < 2; turn++) {
		const { year, month, day: its, hour, minute, second } = parts(at, timeZone);
		at += wanted - Date.parse(`${year}-${month}-${its}T${hour}:${minute}:${second}Z`) / 1000;
	}
	return at;
}

/** The hour of the day it is there, from 0 to 23. */
export const hourIn = (now: number, timeZone: string): number => Number(parts(now, timeZone).hour);

/** The hour of the week it is there, from 0, midnight on Monday, to 167. */
export const weekHourIn = (now: number, timeZone: string): number => weekday(dayIn(now, timeZone)) * 24 + hourIn(now, timeZone);

/** A day's place in its week, from 0, Monday, to 6. */
export const weekday = (day: string): number => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;

/** Seconds until that hour ends. */
export function leftThisHour(now: number, timeZone: string): number {
	const { minute, second } = parts(now, timeZone);
	return 3600 - (Number(minute) * 60 + Number(second));
}

/** Seconds until that day ends. */
export function leftToday(now: number, timeZone: string): number {
	const { hour, minute, second } = parts(now, timeZone);
	return 86400 - (Number(hour) * 3600 + Number(minute) * 60 + Number(second));
}

export function isTimeZone(value: string): boolean {
	try {
		new Intl.DateTimeFormat("en-US", { timeZone: value });
		return value !== "";
	} catch {
		return false;
	}
}

/** Whether a value is a real day written YYYY-MM-DD. */
export function isDay(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const time = Date.parse(`${value}T00:00:00Z`);
	return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

export function addDays(day: string, days: number): string {
	return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

/** A day as people read it, such as January 5, 2027. */
export const written = (day: string): string =>
	new Date(`${day}T00:00:00Z`).toLocaleDateString(locale(), { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" });

/** Some days as people read them. */
export const span = (starts: string, ends: string): string =>
	ends === "" ? t`from ${written(starts)}` : starts === ends ? written(starts) : t`${written(starts)} to ${written(ends)}`;

/** A day in a list, such as Jan 5, 2027. */
export const brief = (day: string, year = true): string =>
	new Date(`${day}T00:00:00Z`).toLocaleDateString(locale(), { timeZone: "UTC", month: "short", day: "numeric", ...(year && { year: "numeric" }) });

/** A month's name, from 1 on. */
export const monthName = (month: number): string => new Date(Date.UTC(2027, month - 1, 1)).toLocaleDateString(locale(), { timeZone: "UTC", month: "long" });

/** A month as people write it, from the first letters of a day: 2027-01 is January 2027. */
export const inMonth = (month: string): string =>
	new Intl.DateTimeFormat(locale(), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
