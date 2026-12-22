/** Sites: who is asking, and whether their domain may. */

export interface Site {
	id: number;
	key: string;
	name: string;
	domains: string[];
	time_zone: string;
	label: string;
	enabled: boolean;
}

export type SiteRow = Omit<Site, "domains" | "enabled"> & { domains: string; enabled: number };

export const KEY = /^[a-z][a-z0-9-]{0,39}$/;

export function toSite(row: SiteRow): Site {
	return { ...row, domains: JSON.parse(row.domains) as string[], enabled: row.enabled === 1 };
}

/**
 * Whether a browser's Origin header names one of the site's domains. A script
 * outside a browser can fake it, so this is one layer, not proof.
 */
export function allows(site: Site, origin: string | null): boolean {
	if (!origin) return false;
	try {
		return site.domains.includes(new URL(origin).host);
	} catch {
		return false;
	}
}
