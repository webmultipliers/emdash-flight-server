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
import { formatOf } from "./formats.ts";

/** The widest a newsletter usually is, in pixels. */
const WIDEST = 600;

const esc = (value: string): string => value.replace(/[&<>"']/g, (one) => `&#${one.charCodeAt(0)};`);

/** What to know before an ad is sent by email. Outlook on Windows shows only the older kinds of picture. */
export function mailProblems(ad: Ad): string[] {
	if (ad.format === "html" && !IMAGE_KEY.test(ad.img))
		return ["Mail apps can’t run an HTML ad, so a newsletter shows its picture instead, and it has none. Choose one on its creative."];
	return /\.(webp|avif)$/i.test(stillOf(ad).img)
		? ["Some mail apps, such as Outlook, can’t show a WebP or AVIF picture. Use a PNG or JPEG in a newsletter."]
		: [];
}

/** What a kind of ad loses in an email, for whoever is about to paste one. Empty for a kind that goes as it is. */
export function mailLoss(ad: Ad): string {
	const { name, mail } = formatOf(ad.format);
	return mail === true ? "" : `An email can’t carry this kind of ad (${name}) as it is. A newsletter gets this of it: ${mail[0].toLowerCase()}${mail.slice(1)}`;
}

/** What stands for an ad in a newsletter. */
const stillOf = (ad: Ad) => formatOf(ad.format).still(ad);

/** The size its picture is drawn in. */
function drawn(ad: Ad): { width: number; height: number } {
	const [width, height] =
		stillOf(ad).fits === "own"
			? (bannerSize(ad, Object.keys(SIZES)) || `${ad.img_width}x${ad.img_height}`).split("x").map(Number)
			: [WIDEST, Math.round((WIDEST * ad.img_height) / (ad.img_width || 1))];
	return width > WIDEST ? { width: WIDEST, height: Math.round((height * WIDEST) / width) } : { width, height };
}

/** The HTML for a newsletter. The empty link at its end is for programs: a reader never sees it (clicks.ts). */
export function mailHtml(ad: Ad, key: string, label: string, server: string): string {
	const to = goAddress(server, key);
	const open = (style: string) => `<a href="${to}" target="_blank" rel="sponsored noopener"${style ? ` style="${style}"` : ""}>`;
	const line = (style: string, words: string) => `<p style="margin:0 0 8px;${style}">${words}</p>`;
	const { img, alt, alone, title, says, ctatext } = stillOf(ad);
	const pictured = IMAGE_KEY.test(img);
	const { width, height } = drawn(ad);
	// An ad without words and without its picture says what the picture would show.
	const spoken = !alone || !pictured;
	const rows = [
		line("font-size:12px;line-height:16px;", esc(label)),
		pictured &&
			`<p style="margin:0 0 8px;">${open("")}<img src="${server}/v1/image/${img}" width="${width}" height="${height}" alt="${esc(alt)}" border="0" style="display:block;width:100%;max-width:${width}px;height:auto;border:0;"></a></p>`,
		title && line("font-size:20px;line-height:26px;font-weight:bold;", esc(title)),
		spoken && line("", `<strong>${esc(ad.sponsored)}</strong>${says ? ` ${esc(says)}` : ""}`),
		spoken && `<p style="margin:0;">${open("font-weight:bold;text-decoration:underline;")}${esc(ctatext || ad.sponsored)}</a></p>`,
		`<a href="${to}/${TRAP}" aria-hidden="true" tabindex="-1" style="display:none;font-size:0;line-height:0;mso-hide:all;"></a>`,
	].filter(Boolean);
	return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
<tr><td style="padding:16px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;">
${rows.join("\n")}
</td></tr></table>`;
}

/** The same in words, for a tool that takes no HTML. */
export function mailText(ad: Ad, key: string, label: string, server: string): string {
	const { alone, title, says, ctatext } = stillOf(ad);
	return [label, alone ? says : [title, `${ad.sponsored}: ${says}`].filter(Boolean).join("\n"), `${ctatext || "Read more"}: ${goAddress(server, key)}`].join(
		"\n",
	);
}
