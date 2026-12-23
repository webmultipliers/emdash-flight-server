/**
 * An ad as something to paste into a newsletter: the one piece of HTML that
 * mail apps show alike. Pure.
 *
 * Mail apps are old browsers: classic Outlook draws with Word, and Gmail on a
 * phone can drop a <style>. So it is a table with every style in its tags, and
 * it sets no color, so that dark mode has nothing to get wrong. The picture is
 * not counted when it loads: many mail apps load all of them ahead.
 */

import { goAddress, TRAP } from "./clicks.ts";
import { type Ad, bannerSize, IMAGE_KEY, SIZES } from "./creative.ts";

/** The widest a newsletter usually is, in pixels. */
const WIDEST = 600;

const esc = (value: string): string => value.replace(/[&<>"']/g, (one) => `&#${one.charCodeAt(0)};`);

/** What to know before an ad is sent by email. Outlook on Windows shows only the older kinds of picture. */
export function mailProblems(ad: Ad): string[] {
	return ad.format !== "text" && /\.(webp|avif)$/i.test(ad.img)
		? ["Some mail apps, such as Outlook, can’t show a WebP or AVIF picture. Use a PNG or JPEG in a newsletter."]
		: [];
}

/** The size its picture is drawn in. */
function drawn(ad: Ad): { width: number; height: number } {
	const [width, height] =
		ad.format === "banner"
			? (bannerSize(ad, Object.keys(SIZES)) || `${ad.img_width}x${ad.img_height}`).split("x").map(Number)
			: [WIDEST, Math.round((WIDEST * ad.img_height) / (ad.img_width || 1))];
	return width > WIDEST ? { width: WIDEST, height: Math.round((height * WIDEST) / width) } : { width, height };
}

/** The HTML for a newsletter. The empty link at its end is for programs: a reader never sees it (clicks.ts). */
export function mailHtml(ad: Ad, key: string, label: string, server: string): string {
	const to = goAddress(server, key);
	const open = (style: string) => `<a href="${to}" target="_blank" rel="sponsored noopener"${style ? ` style="${style}"` : ""}>`;
	const line = (style: string, words: string) => `<p style="margin:0 0 8px;${style}">${words}</p>`;
	const pictured = ad.format !== "text" && IMAGE_KEY.test(ad.img);
	const { width, height } = drawn(ad);
	const rows = [
		line("font-size:12px;line-height:16px;", esc(label)),
		pictured &&
			`<p style="margin:0 0 8px;">${open("")}<img src="${server}/v1/image/${ad.img}" width="${width}" height="${height}" alt="${esc(ad.alt)}" border="0" style="display:block;width:100%;max-width:${width}px;height:auto;border:0;"></a></p>`,
		ad.format === "image" && ad.title && line("font-size:20px;line-height:26px;font-weight:bold;", esc(ad.title)),
		ad.format !== "banner" && line("", `<strong>${esc(ad.sponsored)}</strong>${ad.desc ? ` ${esc(ad.desc)}` : ""}`),
		ad.format !== "banner" && `<p style="margin:0;">${open("font-weight:bold;text-decoration:underline;")}${esc(ad.ctatext || ad.sponsored)}</a></p>`,
		`<a href="${to}/${TRAP}" aria-hidden="true" tabindex="-1" style="display:none;font-size:0;line-height:0;mso-hide:all;"></a>`,
	].filter(Boolean);
	return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
<tr><td style="padding:16px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;">
${rows.join("\n")}
</td></tr></table>`;
}

/** The same in words, for a tool that takes no HTML. */
export const mailText = (ad: Ad, key: string, label: string, server: string): string =>
	[
		label,
		ad.format === "banner" ? ad.alt : [ad.format === "image" ? ad.title : "", `${ad.sponsored}: ${ad.desc}`].filter(Boolean).join("\n"),
		`${(ad.format !== "banner" && ad.ctatext) || "Read more"}: ${goAddress(server, key)}`,
	].join("\n");
