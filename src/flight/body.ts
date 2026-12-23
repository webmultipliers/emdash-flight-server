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
	const all = new Uint8Array(size);
	let at = 0;
	for (const one of read) {
		all.set(one, at);
		at += one.byteLength;
	}
	return all;
}
