/** Zip files: written without compressing, as a stream, and read as any program makes them. Pure. */

import { crc32, inflateRawSync } from "node:zlib";

export interface Entry {
	name: string;
	data: Uint8Array;
}

const encoder = new TextEncoder();
/** What a zip can hold without its 64-bit extension. */
const MOST = 0xffffffff;

function header(signature: number, size: number, fields: [at: number, bytes: 2 | 4, value: number][], name: Uint8Array): Uint8Array {
	const bytes = new Uint8Array(size + name.length);
	const view = new DataView(bytes.buffer);
	view.setUint32(0, signature, true);
	for (const [at, width, value] of fields) width === 2 ? view.setUint16(at, value, true) : view.setUint32(at, value, true);
	bytes.set(name, size);
	return bytes;
}

/** A zip of these files, one in memory at a time. `done` is told its size in bytes once all of it was read. */
export function zip(entries: AsyncIterable<Entry>, done?: (size: number) => Promise<void>): ReadableStream<Uint8Array> {
	async function* parts(): AsyncGenerator<Uint8Array> {
		const index: Uint8Array[] = [];
		let at = 0;
		for await (const { name, data } of entries) {
			const named = encoder.encode(name);
			const [check, size] = [crc32(data), data.length];
			// Names are UTF-8, the date is January 1, 1980, and nothing is compressed.
			const start = header(
				0x04034b50,
				30,
				[
					[4, 2, 20],
					[6, 2, 0x0800],
					[12, 2, 0x21],
					[14, 4, check],
					[18, 4, size],
					[22, 4, size],
					[26, 2, named.length],
				],
				named,
			);
			index.push(
				header(
					0x02014b50,
					46,
					[
						[4, 2, 20],
						[6, 2, 20],
						[8, 2, 0x0800],
						[14, 2, 0x21],
						[16, 4, check],
						[20, 4, size],
						[24, 4, size],
						[28, 2, named.length],
						[42, 4, at],
					],
					named,
				),
			);
			at += start.length + size;
			if (at > MOST || index.length > 0xffff) throw new Error("This is more than one zip file can hold.");
			yield start;
			yield data;
		}
		const length = index.reduce((sum, one) => sum + one.length, 0);
		yield* index;
		yield header(
			0x06054b50,
			22,
			[
				[8, 2, index.length],
				[10, 2, index.length],
				[12, 4, length],
				[16, 4, at],
			],
			new Uint8Array(),
		);
		await done?.(at + length + 22);
	}
	const running = parts();
	return new ReadableStream({
		async pull(controller) {
			const { done: over, value } = await running.next();
			if (over) controller.close();
			else controller.enqueue(value);
		},
		async cancel() {
			await running.return(undefined);
		},
	});
}

/** The files in a zip, or null when it is anything else, cut short, damaged, locked with a password or larger inside than it may be. */
export function unzip(file: Uint8Array, most = 200_000_000): Map<string, Uint8Array> | null {
	const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
	let end = file.length - 22;
	try {
		// A comment can follow, of 65,535 bytes at most.
		while (end > 0 && end > file.length - 22 - 0xffff && view.getUint32(end, true) !== 0x06054b50) end--;
		if (end < 0 || view.getUint32(end, true) !== 0x06054b50) return null;
		let room = most;
		const files = new Map<string, Uint8Array>();
		let at = view.getUint32(end + 16, true);
		for (let left = view.getUint16(end + 10, true); left > 0; left--) {
			const how = view.getUint16(at + 10, true);
			if (view.getUint32(at, true) !== 0x02014b50 || ![0, 8].includes(how) || view.getUint16(at + 8, true) & 1) return null;
			const [check, packed, size, long, start] = [
				view.getUint32(at + 16, true),
				view.getUint32(at + 20, true),
				view.getUint32(at + 24, true),
				view.getUint16(at + 28, true),
				view.getUint32(at + 42, true),
			];
			const name = new TextDecoder().decode(file.subarray(at + 46, at + 46 + long));
			const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
			room -= size;
			if (room < 0) return null;
			const kept = file.subarray(from, from + packed);
			// What it says of its size is the most that is unpacked.
			const data = how === 0 || size === 0 ? kept.subarray(0, size) : new Uint8Array(inflateRawSync(kept, { maxOutputLength: size }));
			if (data.length !== size || crc32(data) !== check) return null;
			files.set(name, data);
			at += 46 + long + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
		}
		return files;
	} catch {
		return null;
	}
}
