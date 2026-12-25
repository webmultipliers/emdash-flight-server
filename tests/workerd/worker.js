/** What the tests ask Cloudflare's own runtime: how many decimals each currency has there, but for the usual two. */
export default {
	async fetch() {
		const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
		const found = {};
		for (const a of letters)
			for (const b of letters)
				for (const c of letters) {
					const currency = a + b + c;
					const places = new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
					if (places !== 2) found[currency] = places;
				}
		return Response.json(found);
	},
};
