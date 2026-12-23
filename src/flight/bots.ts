/**
 * Bots that say what they are. Their requests and counts are left out.
 *
 * A browser names itself in every request, and so do most crawlers, link
 * checkers and monitors. This catches only those: one that calls itself a
 * browser looks like a reader here. Reports say so.
 */

/** What crawlers call themselves, most of them. */
const KINDS = ["bot", "crawler", "spider", "crawling", "scraper", "archiver", "slurp"];

/** Ones whose names hold none of those: previews of links, monitors, browsers run by a program, and what programs send by themselves. */
const NAMES = [
	...["bingpreview", "facebookexternalhit", "meta-externalagent", "meta-externalfetcher", "google-inspectiontool", "google-read-aloud", "googleother"],
	...["mediapartners-google", "apis-google", "feedfetcher", "google favicon", "google page speed", "storebot-google", "chatgpt-user", "claude-user"],
	...["perplexity-user", "mistralai-user", "duckassist", "embedly", "skypeuripreview", "whatsapp/", "vkshare", "iframely", "quora link preview"],
	...["chrome-lighthouse", "headlesschrome", "phantomjs", "puppeteer", "playwright", "selenium", "ptst/", "gtmetrix", "pingdom", "catchpoint", "checkly"],
	...["statuscake", "site24x7", "uptime", "datadogsynthetics", "newrelicsynthetics", "dareboost", "screaming frog", "siteimprove", "ia_archiver"],
	...["w3c_validator", "censysinspect", "zgrab", "curl/", "wget/", "python-requests", "python-urllib", "python-httpx", "aiohttp", "scrapy", "okhttp"],
	...["go-http-client", "java/", "libwww-perl", "node-fetch", "axios/", "apache-httpclient", "guzzlehttp"],
];

/** Phones and apps that people use, whose names hold one of the words above. */
const PEOPLE = /cubot/g;

const KNOWN = new RegExp([...KINDS, ...NAMES].map((name) => name.replace(/[/.\\]/g, "\\$&")).join("|"));

/** Whether a browser's name for itself, its User-Agent, is a known bot's. */
export const isBot = (agent: string | null): boolean => KNOWN.test((agent ?? "").toLowerCase().replace(PEOPLE, ""));
