# Consent

In many countries a website has to ask its readers before it lets other companies learn about them. Some ads do that and most don't. This page says which ones, and how the server holds those back until a reader says yes.

The asking is up to your website, with a consent tool: the banner that readers answer. This server isn't one. It shows no banner, asks nobody and keeps no answer. The script on your pages only reads what your tool says.

What the law wants of you depends on where your readers are and on what you run, and it changes. This isn't legal advice: have someone who knows your law read what you decide.

## What each kind of ad uses

| Ad | What it loads, and from whom | What about the reader is used |
| --- | --- | --- |
| **Every kind but an HTML ad**: text, image, native, cards, coupon, poll, video, audio and banner | Words, pictures, films and recordings, from your server only | Nothing is stored on their device. Their IP address and browser name are used for a moment, and totals are counted |
| **HTML ad without another company's code** | Its page and files, from your server only | The same |
| **HTML ad with another company's code**, such as a tag, a tracker or a font | Whatever that company sends | That company learns the IP address and browser, and may set out to learn more. It has no cookies of its own in the frame an ad runs in |
| **Another company's tag as a step**, [where nobody bought a place](selling.md#when-nobody-bought-a-place) | The same | The same |
| **A flight for some pages or topics** | Nothing more | Only what the page is |
| **A flight for some places, devices, hours, kinds of visit or readers who ask for less data** | Nothing more | More than the page: where Cloudflare says the reader is, the kind of device, the time, the kind of website they came from, or their browser's setting |

Some laws, such as those of Europe on what is read from a device, may ask for consent for more than cookies. So none of these rows says that you need none.

## Ads with another company's code wait

On a site's screen, under **Settings**, **Consent**, there is **Ads with another company's code wait for consent**. It is on for a site you add now. A site from before version 0.67.0 goes on as it was until you turn it on, and the Overview tells you when such ads are live there.

When it is on:

- Such an ad shows only to a reader who let its companies in. For anyone else the next ad has its turn. **No reader waits for an ad**, and no request is added.
- When a reader says yes later, the ads asked for from then on can be such ads. When they say no, or take a yes back, those that are on the page go.
- A sponsor who booked such an ad gets less than their share where many readers say no. [Their report and yours](bookings.md#did-they-get-what-they-bought) name that as the reason.

What counts as a yes:

| What the reader's page says | An ad with another company's code |
| --- | --- |
| The consent tool allows each of its companies | Shows |
| The reader said no, or nothing yet | Waits |
| The browser sends [Global Privacy Control](https://globalprivacycontrol.org/) | Waits, whatever the tool says |
| There is no consent tool, and the reader is in the European Economic Area, the United Kingdom or Switzerland, or nobody knows where | Waits |
| There is no consent tool, and the reader is somewhere else | Shows |

A consent tool that hasn't loaded yet looks like none. Outside Europe such an ad can therefore show for a moment before the tool says no and takes it away. To have none before that, put the tool's own line above the script, or turn on [No ad before the reader agrees](#ask-for-no-ad-at-all-before-a-yes).

### Say whose code it is

Consent tools that follow Europe's [Transparency and Consent Framework](https://iabeurope.eu/transparency-consent-framework/) say yes or no for each company, by its number on the [vendor list](https://iabeurope.eu/vendor-list-tcf/). The creative's screen, under **Settings**, names the websites an ad's code loads from. Under **Companies its code loads from**, write the number of each: `ads.example 755`. Write `none` for one that needs no consent, such as a website of your own: `fonts.example none`.

- **Without a number**, an ad shows only where the reader allows everyone: your page said yes, or no such law is in force where they are.
- **A company can be missing.** The server reads the names in the ad's own HTML. A script can load more when it runs, and nobody can see that beforehand. Ask whoever made the ad, and add those companies too: you can name any website, also one the server didn't find.

A tag as a step waits by itself, whatever the site says. Its placement has a switch for that.

## Ask for no ad at all before a yes

**No ad before the reader agrees**, under **Consent** too, goes further: the script asks your server for nothing until the reader said yes, and asks at once when they do. It is off unless you turn it on. Choose it if you were told that your own ads need consent as well.

It needs a consent tool the script can read, or your page to say it. Without either, no ad ever shows.

## Which tools the script reads

### By itself

Any tool that speaks one of the two common standards of the advertising industry, whoever makes it.

- **TCF**, the Transparency and Consent Framework, for Europe and the United Kingdom, through `__tcfapi`. A yes is one to storing on the device and to simple ads, purposes 1 and 2, and to each company by its number. "Legitimate interest" isn't taken for a yes.
- **GPP**, the Global Privacy Platform, through `__gpp`, for the same, Canada and the states of the USA. There a reader who opted out of selling, sharing or targeted ads has said no.

Many consent tools have these as an option that has to be turned on. With both, both have to allow it.

### Any other tool

Your page passes its answer on, with one line:

```js
window.flight = window.flight || { cmd: [] };
flight.cmd.push( () => flight.setConfig( { consent: true } ) ); // or false
```

Call it with every answer, also a later one. It counts for all companies at once, and goes before what the standards say. Global Privacy Control still holds back other companies' code.

Here are the lines for four common ones. They follow what the makers of each tool say in December 2026. Tools change, so try it: say no, reload the page, and look whether an ad with another company's code stays away.

### Cookiebot

```html
<script>
	window.flight = window.flight || { cmd: [] };
	window.addEventListener( 'CookiebotOnConsentReady', () =>
		flight.cmd.push( () => flight.setConfig( { consent: Cookiebot.consent.marketing } ) )
	);
</script>
```

### CookieYes

In WordPress, CookieYes tells your page about answers only when its plugin is connected to the CookieYes web app.

```html
<script>
	window.flight = window.flight || { cmd: [] };
	const tell = ( yes ) => flight.cmd.push( () => flight.setConfig( { consent: yes } ) );
	document.addEventListener( 'cookieyes_banner_load', ( event ) => tell( event.detail.categories.advertisement ) );
	document.addEventListener( 'cookieyes_consent_update', ( event ) => tell( event.detail.accepted.includes( 'advertisement' ) ) );
</script>
```

### OneTrust

OneTrust calls a function named `OptanonWrapper` when it has loaded and with each answer. If your page has one, add the last line to it. `C0004` is what OneTrust calls targeting unless you changed it.

```html
<script>
	window.flight = window.flight || { cmd: [] };
	function OptanonWrapper() {
		const yes = window.OnetrustActiveGroups.split( ',' ).includes( 'C0004' );
		flight.cmd.push( () => flight.setConfig( { consent: yes } ) );
	}
</script>
```

### WordPress

Many consent plugins for WordPress tell others through the [WP Consent API](https://wordpress.org/plugins/wp-consent-api/), a small plugin of its own. With it active, this works with any of them:

```html
<script>
	window.flight = window.flight || { cmd: [] };
	const tell = () => flight.cmd.push( () => flight.setConfig( { consent: wp_has_consent( 'marketing' ) } ) );
	window.addEventListener( 'load', tell );
	document.addEventListener( 'wp_listen_for_consent_change', tell );
</script>
```

## Tags that ask for the choice

Some tags want to know what the reader chose. They write it as the industry does, and the script fills it in when the ad is shown:

| In the tag | Becomes |
| --- | --- |
| `${GDPR}` | `1` or `0`, as the TCF tool says |
| `${GDPR_CONSENT_755}` | The reader's choice as TCF writes it. The number is the company's |
| `${GPP_STRING}` | The same for GPP. `${GPP_STRING_755}` works too |
| `${GPP_SID}` | Which of GPP's sections are in force |

Without a tool that says it, they become empty. The choice goes from the page straight into the ad's frame, so your server never gets it. A tag that asks the consent tool itself, from inside its frame, can do that too.

## See what would happen

**Test a request**, under **Delivery**, has **What the reader said about other companies' code** under **The reader and the slot**, where it matters. It shows which ads are left out for a reader who said no.

## What next

- [Privacy](privacy.md) says what the server keeps, with words for your privacy policy.
- [HTML ads](implementation.md#html-ads) says how another company's tag gets into an ad.
- [When nobody bought a place](selling.md#when-nobody-bought-a-place) has what shows instead.
