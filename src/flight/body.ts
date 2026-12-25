/** Reading what a stranger sent, without ever holding more of it than it may be. */

/** What was sent, or null when it is too long. It stops reading there, whatever length was claimed. */
export async function readBody(request: Request, most: number): Promise<Uint8Array<ArrayBuffer> | null> {
	const reader = request.body?.getReader();
	const read: Uint8Array[] = [];
	let size = 0;
	while (reader) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > most) {
			await reader.cancel();
			return null;
		}
		read.push(value);
	}
	return joined(read, size);
}

/** The start of what a website answered, up to a size. The rest is never asked for. */
export async function startOf(response: Response, most: number): Promise<Uint8Array<ArrayBuffer>> {
	const reader = response.body?.getReader();
	const read: Uint8Array[] = [];
	let size = 0;
	while (reader && size < most) {
		const { done, value } = await reader.read();
		if (done) break;
		read.push(value.subarray(0, most - size));
		size += Math.min(value.byteLength, most - size);
	}
	if (size >= most) await reader?.cancel().catch(() => {});
	return joined(read, size);
}

function joined(read: Uint8Array[], size: number): Uint8Array<ArrayBuffer> {
	const all = new Uint8Array(size);
	let at = 0;
	for (const one of read) {
		all.set(one, at);
		at += one.byteLength;
	}
	return all;
}
