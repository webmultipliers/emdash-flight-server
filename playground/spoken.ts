/**
 * Stands in for Node's AsyncLocalStorage, which src/flight/speaking.ts asks which language is spoken and a browser
 * doesn't have. In the playground only English is, so nothing is remembered. vite.config.mjs puts it in.
 */
export class AsyncLocalStorage<T> {
	getStore(): T | undefined {
		return undefined;
	}
	run<R>(_: T, does: () => R): R {
		return does();
	}
}
