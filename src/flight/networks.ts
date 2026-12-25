/**
 * Networks of companies that rent out computers. Most programs that pretend to
 * be readers run there, so reports say how many showings came from them.
 *
 * Those stay counted: a VPN, an office or a private window can come out of the
 * same networks. The list is never complete and goes out of date, so whatever
 * is said from it begins with "at least".
 *
 * Checked on 2026-12-25 against the public lists of ipverse (asn-info) and
 * X4BNet (lists_vpn). Left out on purpose: Cloudflare, Akamai and Fastly, where
 * the readers of WARP and iCloud Private Relay come out, and Google's own
 * network, which people reach the web through as well.
 */
const HOSTS = new Set([
	...[16509, 14618, 8987], // Amazon
	...[396982, 8075, 31898], // Google Cloud, Microsoft, Oracle
	...[14061, 62567, 63949, 20473], // DigitalOcean, Linode, Vultr
	...[16276, 24940, 213230, 212317], // OVH, Hetzner
	...[51167, 40021, 12876], // Contabo, Scaleway
	...[45102, 37963, 132203, 45090, 136907, 55990], // Alibaba, Tencent, Huawei Cloud
	...[60781, 28753, 30633, 7203, 59253, 16265, 394380, 396190, 395954], // Leaseweb
	...[9009, 60068, 212238], // M247, Datacamp
	...[8560, 47583, 26496, 398101, 8972], // IONOS, Hostinger, GoDaddy, Host Europe
	...[36352, 54290, 40676, 29802], // ColoCrossing, Hostwinds, Psychz, Hivelocity
	...[33070, 27357, 19994, 36351], // Rackspace, IBM
	...[40509, 202053, 49505, 9123, 197540], // Fly.io, UpCloud, Selectel, Timeweb, netcup
	...[21859, 55286, 46844, 53667, 49981, 62240], // Zenlayer, ServerMania, Sharktech, FranTech, Worldstream, Clouvider
	...[54825, 46606, 18450, 23470, 25820, 35916], // Packet, Unified Layer, WebNX, ReliableSite, IT7, Multacom
	...[32097, 46664, 20860, 16125, 42708, 53850, 200019], // WholeSale Internet, VolumeDrive, Iomart, Cherry Servers, Glesys, GorillaServers, AlexHost
]);

/** Whether a network, by its number (ASN), is known to belong to a hosting company. */
export const isHost = (network: unknown): boolean => typeof network === "number" && HOSTS.has(network);
