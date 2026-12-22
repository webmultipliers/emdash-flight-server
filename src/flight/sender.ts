/** An address without its last part: three numbers of IPv4, or an IPv6 /64. */
export function shorten(address: string): string {
	if (!address.includes(":")) return address.split(".").slice(0, 3).join(".");
	const [head, tail] = address.split("::");
	const start = head.split(":").filter(Boolean);
	const end = tail === undefined ? [] : tail.split(":").filter(Boolean);
	const zeros = tail === undefined ? 0 : Math.max(0, 8 - start.length - end.length);
	return [...start, ...Array<string>(zeros).fill("0"), ...end].slice(0, 4).join(":");
}
