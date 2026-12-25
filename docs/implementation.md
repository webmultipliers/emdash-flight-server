# Putting ads on a website

Flight works in five steps. You configure the first in the admin and implement the second on the website. Flight does the rest.

1. **Configuration.** In [the admin](admin.md): a site, its placements (which kinds of ad and which sizes each takes), and the orders and flights booked in them.
2. **Implementation.** On the website: one script, and a slot for each placement.
3. **Request.** The page asks what its slots show. It sends each slot's placement, the banner sizes it has room for, and the page's targeting.
4. **Reconciliation.** The server matches the request against what is booked and picks one flight for each slot, or none.
5. **Render.** The page draws the ad, and reports when it was served, seen and clicked.

It works on any website: plain HTML, a CMS or an app. For WordPress there is [a snippet](wordpress.md) that does the website's part.

## The script and the slots

A site's page in the admin has both, ready to copy. The script goes on every page that shows ads:

```html
<script async src="https://sponsors.example.com/example-magazine/flight.js"></script>
```

Give the server an address that ad blockers don't stop by accident. Common lists stop every address that starts with `ads.`, `adserver.`, `adsrv.`, `adv.`, `advert.`, `affiliate.`, `banner.` or `promo.`, and `adverts.`, `affiliates.` and `banners.` too. Some also stop a site whose key is `ads` or `ad`. `sponsors.` and `flight.` weren't on them when this was checked, on December 23, 2026. Flight doesn't work around ad blockers: a reader who blocks it sees no ads.

A slot goes where its ad does. `data-flight` is the placement's key:

```html
<div data-flight="article-sidebar"></div>
```

A placement that names an element in the admin (a CSS selector) needs no slot: the script puts it next to that element. You can choose the element by clicking on the page: the placement's screen makes a link for that, good for an hour. The page it opens shows no ads and changes nothing. What was clicked waits in the admin for approval. A slot on the page wins over a chosen element.

A placement can also go **after a paragraph** of the element, for ads inside articles. Name the part that holds the article's text, such as `.entry-content`. Only its own paragraphs with words count, not those in a list, table, quote, form, figure or aside. When the text goes on into a list or a picture there, or ends with a colon, the ad moves on to the next paragraph where it fits. It needs a paragraph below it, so a short article gets none. Text laid out in several columns gets none either: mark the spot by hand there. A theme that lays its text out on a grid only to let pictures be wider, as Ghost's own does, isn't that: the ad goes in the same column as the paragraph above it.

### Between items, at the edge of the window, and as a reader leaves

Three more places need no slot either. Choose them under **Where it goes** in a placement's settings.

**Between the items of a list**, after every 3, 4 or more of them. Name the list itself, such as `.articles`, or click one of its items on the page. As the list grows, more ads come, up to five in one list. None comes after the last item. In a `ul` or an `ol` the slot is an `li`. Each is an ad of its own, and is counted and [costs](costs.md) as one.

**At the edge of the window**: along the bottom, or in the corner. It needs no element. One such ad shows on a page.

- It has a button that closes it, and Escape closes it too while the keyboard is in it. It then stays closed until the reader closes the tab, also on your other pages, and no question is sent for it.
- It never covers what your page keeps on the screen itself. It goes above a bar or a chat button, and away while a dialog is open, or while someone types on a phone. It leaves room below the page, so your last lines aren't under it.
- It takes three tenths of the window's height at most. A banner that is taller isn't asked for, and anything else scrolls in that room. Text ads, native ads and banners of 320 by 50 or 728 by 90 fit best.

**As a reader leaves**: over the page, once, when the pointer leaves the window at the top after five seconds or more. It is for house ads only, such as your newsletter, and a flight of a sponsor doesn't run there. A phone has no such moment, so nothing shows on one. It doesn't show while someone types either.

**Think twice before you cover a page.** Google can rank a page lower when something hides its text. Chrome can block every ad on a website that keeps breaking the [Better Ads Standards](https://www.betterads.org/standards/), which name large sticky ads and pop-ups. That is why an ad at the edge stays small. One over the page is a pop-up, and may count as one there even as a reader leaves, so use it rarely, for something of your own.

Their looks: `--flight-edge-layer` is the `z-index` of the one at the edge, 90 without it, and `flight-edge::part(close)` and `flight-leaving::part(close)` are the buttons. The colors and the font are your page's own.

What draws these places is loaded only on websites that use one: about 3 KB, once.

| Attribute | What it does |
| --- | --- |
| `data-flight` | The placement's key |
| `data-flight-sizes` | Allows only these sizes of banners and HTML ads here, such as `300x250 320x50` |
| `data-flight-targeting` | This slot's own targeting, such as `topic:travel` |

A banner is asked for only where its width fits, so one placement can hold a wide banner for desktops and a narrow one for phones. Of one order's banners, the widest that fits is shown. An HTML ad with a size follows the same rule, and one without a size fits everywhere.

The script is public, and so is what it holds: the site's label, its placements' keys, elements and sizes, and the page addresses its flights can be for. It holds nothing about sponsors. Browsers keep it for up to five minutes, so a changed placement takes that long to reach everyone. Pausing an order, or turning a flight, a placement or a site off, works at the next request.

A preview link shows its creative on any of your sites, not only where it is booked.

While a sponsor still types an ad, the form can [show it on your website](selling.md#a-sponsor-sees-their-ad-on-your-website-first). The script then loads `/v1/draft.js`, about 3 KB, on that page only, and asks the window with the form for the ad. It listens to nobody but your ad server's own page. A page with a `Cross-Origin-Opener-Policy` of `same-origin` can't reach that window, and a content security policy has to allow `blob:` in `img-src` for the picture.

## Targeting

A flight can be for some pages only. List them on the site's page in the admin, one on a line, then tick them on the flight.

- **By address.** `/blog/*` is the blog and everything in it, `/pricing` is one page, and `/search?type=jobs` needs that part of the query. The page needs nothing added. The browser does the matching, and the address is never sent.
- **By topic.** Most websites already say what an article is about, for search engines: with WordPress an SEO plugin does it, and Ghost and Shopify do it themselves. List a topic as `topic:cooking`, and every page with the tag "Cooking" has it. Nothing is added to the page. Under **What its pages are about**, the site's screen reads the tags of a page you name and offers them for the list. The browser compares them, and sends only the topics of your list that fit. It reads `article:section`, `article:tag`, `keywords`, and the same fields in the page's structured data, but not those of other articles the page only lists.
- **By key and value.** For anything else, or where a page's tags say the wrong thing, the page sets it. Topics a page sets itself win over its tags, and `topic: []` in JavaScript says that it has none:

```html
<meta name="flight-targeting" content="topic:cooking level:beginner">
```

- **By a word on the page.** `word:sourdough` is for every page about sourdough, with nothing to add to it. Write a dash for a space, as in `word:rye-bread`. The browser looks for the words on your list, in the page's title and its text. A word counts when the title has it or the text has it twice, and only whole: `word:rye` isn't in "fryer". Accents and capitals make no difference. The server is told which words of your list were found, and never what the page says.

A flight with several addresses is for any of them. A flight with several keys needs each key to fit, with any of the values ticked for it. A slot's own value for a key replaces the page's. Never put anything about a reader in targeting.

### Who a flight can be for

A flight can have more limits, all of them on its own form. None needs anything from your pages, and an ad costs the same with them.

| Limit | How it is known |
| --- | --- |
| **Language of the page** | From the `lang` of the page's `<html>`, which most websites set |
| **How the reader came** | From a search engine, a social network, another website, another page of yours, or nowhere the browser names. The browser works out which, and sends that one word: never the address the reader came from |
| **Readers who ask for less data** | From the browser's own setting. A flight can be only for them, such as a small text ad, or never for them, such as a film |
| **Country, region and city** | Cloudflare says where a request comes from. The country is mostly right. **A city is often wrong**: it is the city of the reader's network, which can be hours away, so prefer regions |
| **Weekdays and hours** | In your website's time zone, or where the reader is, such as breakfast wherever that is |

A flight never shows where one of its limits can't be known, such as a city Cloudflare can't name. The script asks the browser for the first three only while a flight on your website is for some. Everything is used to choose the ad and kept nowhere: [what the server keeps](privacy.md#your-readers).

**Test a request** sets each of them and says which one kept a flight from showing.

## JavaScript

Everything the markup does can be done from JavaScript, and the two can be mixed. Commands wait in `flight.cmd` until the script has loaded and the page is ready:

```html
<div id="ad"></div>
<script>
	window.flight = window.flight || { cmd: [] };
	flight.cmd.push( () => {
		flight.setConfig( { targeting: { topic: [ 'cooking', 'baking' ] } } );
		flight.defineSlot( { placement: 'article-sidebar', element: '#ad', sizes: [ '300x250' ] } );
		flight.on( 'render', ( ad ) => console.log( ad.placement, ad.sponsor ) );
	} );
</script>
```

Targeting that is set again replaces the same key and leaves the others. So an app that swaps pages without loading them has to clear what the new page doesn't have: `flight.setConfig( { targeting: { topic: [] } } )`.

| Call | What it does |
| --- | --- |
| `flight.setConfig( { targeting, load, consent, ads } )` | Adds to the page's targeting, and sets when slots ask: `lazy` (the default) when a slot is within a screen of being seen, `now` at once, or once someone can see a page that was loaded ahead or in a background tab, `manual` only when the page calls `request()`. `consent` is `true` or `false`: what the reader answered, where the script can't read your [consent tool](consent.md) itself. `ads` is `false` on [a page without ads](#show-members-no-ads) |
| `flight.defineSlot( { placement, element, sizes, targeting } )` | Makes an element, or the first that fits a selector, a slot. Returns the element, or `null` when it or the placement isn't there |
| `flight.request( slots )` | Asks for a new ad, for one slot, a list, or all of them |
| `flight.destroySlots( slots )` | Empties slots and stops using them |
| `flight.reached( name )` | Says that [your own ad led to a result](#say-what-your-own-ads-led-to), such as a sign-up. Returns whether one of your ads opened this page |
| `flight.hidden()` | The names of the sponsors this reader asked not to see on your website, as they saw them |
| `flight.unhide()` | Shows them again, and forgets the list |
| `flight.on( step, listener )` | Calls the listener at each step. Returns a function that stops it |

`request()` counts a new request and a new showing each time. Call it when the page has really changed, not on a timer.

### Show members no ads

Someone who pays you may not want to see ads. Say on the page that it has none, with one line. In its `<head>`:

```html
<meta name="flight-ads" content="off">
```

Or in JavaScript, above the line that loads the script. It wins over the meta tag, and `true` turns ads on again:

```html
<script>
	window.flight = window.flight || { cmd: [] };
	flight.cmd.push( () => flight.setConfig( { ads: false } ) );
</script>
```

The script then places no slot and asks for nothing. Slots in your markup close without leaving room, and each says so once with `flight:empty`. The ad server isn't told who is a member, or that a page was opened without ads. It only sends the script, as on every page. To save that too, leave the script out for members.

Your website decides who that is, so write the line on your server where you can. One that a script adds after the page has loaded takes ads away that already showed. A cache in front of your pages must keep members' pages apart from everyone else's.

A link to preview an ad or to choose a spot still works on such a page, so you can use it while you are signed in.

For [WordPress](wordpress.md#show-members-no-ads) and [Ghost](ghost-and-emdash.md#ghost) the lines are ready.

### Say what your own ads led to

An ad of your own, such as one for your membership, can show what came of its clicks.

1. In the site's settings, list what your ads can lead to under **Results of your own ads**, one on a line: a name for the code, then what reports call it, such as `signup Sign-ups`.
2. Have the ad lead to a page of this website that has the script. When someone signs up there, call:

   ```js
   window.flight = window.flight || { cmd: [] };
   flight.cmd.push( () => flight.reached( 'signup' ) );
   ```

The ad's screen and **Reports**, **What came of it** then show sign-ups beside clicks. The link of the ad says which ad it was, as `flight-from` in the address, the same for every reader, and the script sends that with the result's name. Nothing about the reader is sent, and nothing is kept on their device.

**It counts only on the page the link opened**, once for each time that page is loaded. Someone who first goes on to another page, or comes back tomorrow, isn't in it, so put the form on the page itself, or pass `flight-from` on in the address of the next one. The real number is at least what is shown. Anyone can call it, as with any count in a browser, so a day's total stops at the site's daily limit.

This is for house orders on the site's own domains. A sponsor's sales come [from their own system](connections.md#hear-from-a-sponsor-what-was-sold).

### Steps

Each is also a DOM event on the slot, `flight:render` and so on, that bubbles. Every one has `placement` and `element`.

| Step | When | Also has |
| --- | --- | --- |
| `request` | A slot asks | `targeting`, `sizes` |
| `render` | An ad is drawn: a banner once its picture has loaded, and an HTML ad once its page has | `format`, `sponsor`, and the `size` of a banner or an HTML ad |
| `empty` | Nothing is booked for it, or its ad couldn't be loaded, so the slot is hidden | |
| `seen` | Half of the ad's area was in view for one second | as `render` |
| `click` | The ad's link was used | as `render` |

In an app that changes pages in place, do nothing: the script sees slots come and go, and asks again when a slot's address or targeting changes. An ad in a slot that was taken out of the page no longer keeps a competitor away from the next one.

## Looks

An ad has styles of its own that the page can't break. Change them with CSS variables (`--flight-font`, `--flight-color`, `--flight-background`, `--flight-border`, `--flight-padding`, `--flight-label-color`, `--flight-link-color`, `--flight-image-width`, and `--flight-image-shape` in a native ad) or by part:

```css
flight-message::part(box) { border-radius: 8px; }
```

The parts are `box`, `label`, `ad`, `picture`, `words`, `icon`, `sponsor`, `title`, `desc`, `link`, `frame`, `preview` and `why`, `notice` for who is behind a [political ad](selling.md#sell-a-political-ad), `names` for the names in a [thank-you to sponsors](selling.md#when-nobody-bought-a-place), each a `sponsor`, and in a cards ad `cards` for the row, `card` for each one, `shape` for the box around its picture, and `moves` for the line with its two buttons, each a `move`. A coupon has `coupon` for the line with its `code`, the button `copy` and the word `copied`, and `ends` for its last day. A poll has `answers` for the list, `answer` for each one, with `says` and `percent` in it once the reader chose, and `result` for what is said then. A video and an audio ad have `film` for the player, and `spoken` for the words of a recording. An HTML ad looks as its own code says: from outside you can only style its `frame`.

### An ad in a list of articles

A native ad has no box and no type of its own. Put its slot where one more item of your list would be:

```html
<ul class="articles">
  <li><a href="/crust"><img src="crust.jpg" alt=""><h3>A crust that sings</h3></a><p>Steam, and patience.</p></li>
  <li data-flight="in-the-list"></li>
</ul>
```

Then give its parts what your items have. For a list with pictures of 8rem on the left and bold serif titles:

```css
.articles [data-flight] {
  --flight-image-width: 8rem;
  --flight-image-shape: 4 / 3;
}
.articles flight-message::part(link) { color: inherit; text-decoration: none; }
.articles flight-message::part(title) { font: bold 1.15rem/1.3 Georgia, serif; }
.articles flight-message::part(desc) { color: #555; }
```

The picture is cut to the shape you say, and 1.91 to 1 without one. The label stays: `display`, `visibility` and `opacity` do nothing to it. Give it a color that reads well on your page.

### Dark pages

An ad takes the text color of your page, so words read well on a light page and on a dark one. A picture can't do that. A logo in black with nothing behind it is gone on a dark page. So an image ad and a banner can have a second picture for dark pages, of the same shape. Add it to the creative, as **Image for dark pages**.

You set nothing on the page. The script looks at what is really behind the slot: the first background color it finds, going up from the ad. A page that stays light when the reader's device is dark therefore gets the first picture. When your page changes between light and dark, with a class or an attribute on `html` or `body` or with the device's own setting, the picture changes with it. Where only a picture or a gradient is behind the slot, there is no color to read, and the page's `color-scheme` decides.

A creative without a second picture shows its first one everywhere.

### Keep the page from moving

An ad that arrives after the page is drawn pushes down what is below it, unless its room was kept:

- **Give the placement a height** in the admin, in pixels. The slot to copy then has it too, as `style="min-height: 120px"`, so the room is there before the script is. If you had already placed the slot, copy it again. Choose the height the ad has on a phone, where the words take the most lines.
- **Or use your own CSS**, for one height on phones and another on desktops. Leave the placement's height at 0:

```css
[data-flight="article-sidebar"] { min-height: 10em; }
@media (min-width: 48em) { [data-flight="article-sidebar"] { min-height: 6em; } }
```

- **Banners** need nothing: a slot that takes only banners keeps its tallest banner's height until the answer comes.

A slot with nothing to show closes, and what is below it moves up. Book a house ad in it to fill it. A placement that goes next to an element has no slot in the page, so its room is only there once the script is.

- **HTML ads** with a size have their height as soon as they are drawn. One without a size is as tall as what is in it, which is known once it has loaded, so give its placement a height.

## HTML ads

An ad can be HTML, CSS and scripts of its own, as Google Ad Manager and Revive take them. Tick **HTML ad** in the placement, then add a creative of that kind and paste its HTML, or save it and upload its files: a .zip with one HTML page (or an `index.html`) and its scripts, styles, pictures, fonts and videos. Files are found by the same relative addresses as in the zip. The page can have up to 500,000 characters, and the zip up to 10 MB and 200 files, or 20 MB unpacked.

**The link.** An ad opens the creative's link in any of the ways ad tools write it, so it can be changed in the admin without touching the ad:

- `clickTag` in a script, as Google Web Designer and Adobe Animate do: `window.open(window.clickTag)`. Whatever address the ad gives `clickTag` itself is ignored.
- A macro as an address: `<a href="{{url}}">`. Ad Manager's `%%CLICK_URL_UNESC%%` and `%%DEST_URL%%` and Revive's `{clickurl}` work too.
- Nothing at all: an ad without any link becomes one as a whole.

A link with an address of its own opens that address, so an ad can have several. Every one of them counts as a click, and all open in a new tab. UTM tags are added to the creative's link only.

**The size.** Choose one, or let the ad say it: `<meta name="ad.size" content="width=300,height=250">` sets it when the ad is saved. Without a size, the ad is as wide as its slot and as tall as what is in it, up to 1,200 pixels. Use CSS media queries for phones: they see the frame's width.

**Tags of other companies.** Paste a third-party tag as it is. Scripts, pictures, frames and trackers load from any `https://` address. Where the tag wants a click macro, such as `click=%%CLICK_URL_ESC%%`, it is left empty, so the tag's link goes straight to where it leads, and the click is still counted here. `%%CACHEBUSTER%%`, `={random}` and `=[timestamp]` become a new number each time. Whoever's tag it is learns your readers' IP addresses: [privacy.md](privacy.md#your-readers) says what that means for you.

**Consent.** An ad with another company's code can wait until the reader let that company in, and `${GDPR}`, `${GDPR_CONSENT_755}`, `${GPP_STRING}` and `${GPP_SID}` in a tag become what the reader chose: [consent.md](consent.md).

**What it can't do.** An ad runs in a sandboxed frame. It can't read or change your page, or send readers anywhere without a click. It has no cookies or browser storage of its own, and a script that needs them stops with an error. So a tag that only works with cookies doesn't here. An ad that opens another page in its own frame by itself is taken down.

**A picture for when it can't load.** Choose an image for the creative, and it shows, with the link, where the ad doesn't arrive within ten seconds. Without one, the slot closes.

**If your page has a content security policy**, allow the server's address in `frame-src`, and in `media-src` for videos and recordings, beside `script-src`, `connect-src` and `img-src`.

## Readers can ask why they see an ad

Turn on **Readers can ask why they see an ad** on the site's screen, and the label of each ad becomes a button. It is still the part `label`, with the same words, so your styles hold, and it gets a small "i" in a circle after it. Pressed, it opens a small box over the ad, the part `why`, in small print: who the message is from, and that it was chosen for the page and nothing about the reader is kept. **Report** offers four reasons: it is misleading, it is offensive, it doesn't work, it doesn't belong here. There is no box to type in.

A report reaches you by email, once a day for a flight, and is on the Overview and on the flight's screen with how often each reason came. It changes nothing by itself. Each showing can be reported once, and only totals are kept.

**Hide**, with the sponsor's name, hides that sponsor from this reader on your website. The ad goes when they close the box, and the place gets another sponsor's ad, or none. Their browser remembers it in its local storage, under `flight:hidden`, and the words they press say so. The server is told which sponsors to leave out, never who asked. **Undo** takes it back, and the box behind any other ad's label offers to show them again. So that a reader who hid every sponsor can still undo it, link to something that calls `flight.unhide()` from your privacy page, and use `flight.hidden()` to say which names are hidden. An ad made without `flight.js` can't be hidden this way unless your own code does what the reference below says.

Nothing more is loaded until a label is pressed. Then the script loads `/v1/why.js` from the server, about 3 KB, and a report is one request to `/v1/report`. A preview's label stays as it was.

**If your page has a content security policy**, `why.js` has to be allowed as well, or pressing the label does nothing. A policy that has the server's address in `script-src` already does that, and so does one with `'strict-dynamic'`. One that allows scripts by a nonce alone doesn't: add the server's address. If the policy also has `require-trusted-types-for 'script'`, the page needs a default policy that lets the server's scripts through:

```js
trustedTypes.createPolicy( 'default', {
	createScriptURL: ( url ) => ( url.startsWith( 'https://sponsors.example.com/v1/' ) ? url : null ),
} );
```

## Accessibility

An ad is a group with the site's label as its name. An image ad has one link for the keyboard and screen readers, and its picture keeps its description. An ad isn't replaced while the keyboard is on its link: that waits until it moves on. A film or a recording that is playing isn't replaced either. An HTML ad's frame has its description as its title. What is in it is up to whoever made it, so try it with a keyboard.

Each kind of ad has a list of what it needs so that everyone can use it: a description for a picture, for example. An ad that lacks one of them can be saved, but doesn't show, and the admin says what is missing. Every kind is also checked by a machine before each release, on a light page and on a dark one, with [axe](https://github.com/dequelabs/axe-core). That finds text that is too pale and a frame without a name. It can't tell whether a description is a good one.

## Why does this ad show, or not?

**Test a request** in the admin asks as a page would. Give it a placement, an address, targeting, a device and a width, and it lists every flight in that placement with the reason it wins or loses. It runs the rules a real request runs, and counts nothing.

**Reports** say for each placement what became of every request: sold, your own ads, or nothing. So a slot that asks and stays empty is easy to find. They say how many counts were left out and why: repeats, known bots, or views sooner than a reader could. They also say how many of the counted ones came from networks of hosting companies, from the list in `src/flight/networks.ts`. Those are counted, because VPNs and offices use such networks too.

**Known bots** are told by their `User-Agent`, from a list in `src/flight/bots.ts` that comes with each version. They get an ad and aren't counted, so a test with a headless browser counts nothing unless you give it another name. The `User-Agent` isn't stored.

**UTM tags** come from the site's own setting. Each link gets them when the ad is sent, so the page has nothing to do. `{site}` and `{placement}` are their keys, and `{order}` is the order's campaign, or its number, such as `order-12`. A tag the link already has isn't added again, and a link with a UTM tag of its own gets none of the site's.

### When a slot stays empty

If Test a request shows an ad and the page doesn't, check these:

- **The domain.** The page's address has to be one of the site's domains. `example.com` covers `www.example.com` too, but no other subdomain. A port counts, so a local page needs `localhost:3000` on the list. A page on another domain gets no ads, and the browser's console says that the server refused it.
- **The script's age.** Browsers keep it for up to five minutes, so a new placement can take that long to appear.
- **What the reader said.** A site that waits for a yes asks for nothing until its consent tool says so. In Test a request, choose what the reader said.
- **Who else is on the page.** Two sponsors who sell the same kind of thing are never on one page together, and nobody is beside an order that has the whole page. In Test a request, choose whose ad the page shows already.
- **The size.** A banner, or an HTML ad with a size, needs a slot at least as wide as it is, and a placement that takes that size.
- **An ad blocker.** Try a window without one.

## In an email

An email runs no script. A placement that is [in an email](email-ads.md) has two addresses of its own instead, which its screen in the admin writes as a tag: `GET /v1/e/<site>/<placement>/img` answers with the picture of the ad that is due, and `GET /v1/e/<site>/<placement>/go` opens its link. Both take `e`, a code for the email, and `r`, one for the reader. They are public, like everything on this page, and only grow.

## Without the script

The script uses these addresses, and another client can too. Send JSON as `text/plain`, in a `POST` of at most 20,000 bytes, with an `Origin` header that names one of the site's domains. A client that asks for a reader passes on the reader's `User-Agent`: a program's own name can be a known bot's, and a bot's requests aren't counted.

### Ask for ads

```json
POST /v1/decide
{
	"v": 1,
	"site": "example-magazine",
	"device": "phone",
	"placements": [ { "id": "article-sidebar", "keys": [ "/blog/*", "topic:cooking" ], "sizes": [ "300x250" ] } ],
	"shown": []
}
```

| Field | What it is |
| --- | --- |
| `v` | Always `1` |
| `site` | The site's key |
| `device` | `phone`, `tablet` or `desktop`. Without it, flights for some devices only are left out |
| `placements` | 1 to 20 slots |
| `placements[].id` | The placement's key |
| `placements[].keys` | What the page is: which of the site's listed addresses it is at, which of its listed words it has, and its targeting. At most 40 |
| `placements[].sizes` | The sizes there is room for. Without them, no banner is chosen, and no HTML ad with a size |
| `placements[].token` | When asking again about a slot that shows an ad: that ad's token |
| `consent` | Whom the reader lets in, for ads with another company's code: `"any"`, `"no"`, `"none"` when the page has no consent tool, or a list of the companies' numbers on the IAB's vendor list, such as `[755]`. Without it, it is `"no"`. It matters only where [such ads wait](consent.md), and is kept nowhere |
| `visit` | What else is known of the visit, each of its three parts left out where it isn't: `language`, the page's, such as `"nl"`; `source`, how the reader came: `"search"`, `"social"`, `"link"`, `"site"` or `"direct"`; and `less`, `true` when their browser asks for less data. A flight that is for some shows only where it is told. None is kept |
| `shown` | The tokens of ads in the page's other slots, so the same creative isn't chosen twice while there is another |

Where the reader is isn't sent: the server knows the country, the region, the city and the time there from where the request comes from. So ask from the reader's browser. A request from your own server gets ads for the place that is in.

The answer lists the placements in the order asked:

```json
{
	"ok": true,
	"count": true,
	"again": 300,
	"placements": [ { "keep": false, "token": "...", "format": "text", "fields": { "sponsored": "...", "desc": "...", "ctatext": "...", "url": "https://..." } } ]
}
```

- `again` is how many seconds later to ask about the shown ads again, each with its `token`.
- `"keep": true` means the ad in that slot stays. Draw and count nothing new. An ad stays for a day at most, and then the answer holds a new one.
- `"keep": false` without `fields` means the slot is empty.
- `{ "ok": false }` means the request was refused: it can't be read, the site is unknown or off, the `Origin` isn't one of its domains, or there were too many requests. One browser can send 300 a minute, and one network 3,000.

What `fields` holds depends on `format`:

| Field | `text` | `image` | `banner` | `html` | What it is |
| --- | --- | --- | --- | --- | --- |
| `sponsored` | yes | yes | yes | yes | The sponsor's name. A banner and an HTML ad don't show it |
| `title` | | yes | | | The headline |
| `desc` | yes | yes | | | The message. It can be empty in an image ad |
| `ctatext` | yes | yes | | | The link's text |
| `url` | yes | yes | yes | yes | Where the ad goes |
| `img`, `alt` | | yes | yes | yes | The picture, at `/v1/image/<img>`, and its description. An HTML ad's `img` can be empty: it is for where the ad can't load |
| `dark` | | maybe | maybe | | A second picture, for a page that is dark behind the ad, at `/v1/image/<dark>`. It is left out where the ad has none |
| `icon` | | yes | | | The sponsor's square icon, at `/v1/image/<icon>`, or empty |
| `size` | | | yes | yes | The size to show it in, such as `300x250`. A banner's picture may be twice as large. Empty for an HTML ad that is as wide as its slot |
| `code` | | | | yes | The ad's page, at `/v1/html/<code>#?clickTag=<url, encoded>`. For a tag that asks for the reader's choice, add `&gdpr=`, `&gdpr_consent=`, `&gpp=` and `&gpp_sid=` behind it |

`native` has `sponsored`, `title`, maybe `desc`, `url`, `img`, `alt` and maybe `dark`. Its headline is the link.

`cards` has `sponsored`, and the first card's `title`, `url`, `img`, `alt` and maybe `dark`. The other cards are in `cards`, a list with the same five for each.

A text ad, an image ad, a native ad or a coupon that counts down has `countdown`, with the `days` left and the `seconds` until midnight where the site is, and `after`. Its `title` or its `desc` has `{countdown}` where the days left go. Once no day is left, `after` takes that text's place.

`coupon` has `sponsored`, `title`, maybe `desc`, `ctatext` and `url`, with the code in `coupon` and maybe its last day in `coupon_ends`, such as `2027-03-01`.

`poll` has `sponsored`, `title`, maybe `desc`, `ctatext` and `url`, and its answers in `answers`, a list of words. Send what a reader chose [as below](#answers-to-a-poll).

`video` has `sponsored`, `title`, maybe `desc`, `ctatext` and `url`, its first picture in `img` and `alt`, and the film in `film`, at `GET /v1/film/<film>`, which also answers for a part of it (`Range`). `captions` is a list of `[from, to, words]`, in seconds, and `silent` is `yes` when nothing is said in it. Play it by itself only without sound, and not for a reader who asked for less motion.

`audio` has the same without a picture, with `seconds` for its length and the words that are said in `spoken`.

**A political ad**, of any kind, has two more fields. `words` is what to show in place of the label, such as “Political advertisement”. `notice` has `by`, a line that says who is behind the ad, and `link`, the words of a link to `/notice/<key>` on this server, with the `key` beside it. Show both with the ad, as the law asks for: see [Sell a political ad](selling.md#sell-a-political-ad).

One more `format`, `thanks`, comes only where a placement [thanks its sponsors](selling.md#when-nobody-bought-a-place). It is no ad: `fields` has `words`, to show in place of the label, and `sponsors`, each with a `name` and a `url` that can be empty. Its `token` keeps it in place when you ask again. Send no counts for it.

Show an HTML ad only in a frame with `sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-top-navigation-by-user-activation"`. It sends your page messages, each `{ "flight": 1, "step": "..." }`: `ready` once it has loaded, which is when it counts as served, `height` with its `height` in pixels, and `click`. Take them only from that frame's own window.

Put a label such as "Sponsored" over every ad. The answer doesn't hold the site's label. Write the words as text, never as HTML, and give the link `rel="sponsored"`.

### Hide a sponsor

Where a site turned on **Readers can ask why they see an ad**, each placement that got an ad also has `"sponsor"`: a code of 16 characters for the ad's sponsor, the same for every reader and every ad of theirs. Send the ones a reader chose not to see with the next questions, as `"hidden": ["..."]` beside `placements`, at most 30. Their ads are left out, also one that would have stayed. Keep the list only for a reader who asked for it, and say where it is kept.

### Report an ad

```json
POST /v1/report
{ "v": 1, "token": "...", "reason": "misleading" }
```

Only for a site that turned on **Readers can ask why they see an ad**. The reasons are `misleading`, `offensive`, `broken` and `unsuitable`. A token is taken once, within a day of its answer, and the answer is always `{ "ok": true }`.

### Count what happened

```json
POST /v1/count
{ "v": 1, "token": "...", "events": [ "served", "seen", "click" ] }
```

Send every event so far each time. Repeats count once, and the answer is always `{ "ok": true }`, so it says nothing about whether something counted.

Send `served` once the ad is really drawn, within five minutes of the answer. Each request counts toward your Cloudflare plan, so the script waits up to 30 seconds to send it together with `seen`, and sends it at once when the page or the ad goes. An ad on a page nobody can see, such as in a background tab, isn't served: the script asks for none there, and one that arrives after the reader left counts only once they are back. A `seen` or `click` less than a second after it isn't counted; send it again later if it still holds.

**What a reader did in an ad**, besides opening it, goes with it as `"act"`, one in each message:

| `act` | When |
| --- | --- |
| `card:1` to `card:6` | That card of a cards ad was pressed. Send it with `click` |
| `copy` | A coupon's code was copied. Send it with `seen` |
| `play` | A reader started a film or a recording, or turned on the sound of one that began by itself. Send it with `seen` |
| `end` | They got to its end |
| `answer:1` to `answer:5` | That answer of a poll was chosen. Send it with `seen`, to the address below |

Each counts once for a showing, and only what is in this table counts.

Where the site turned on **Count how long ads stay in view**, add `"time"` to the first message that has `seen`: the whole seconds the ad has been in view, from 1 to 10. The script waits with that message until the ad leaves view, 10 seconds have passed, its link is clicked or the page goes. The page's own `seen` event still comes after one second. A message without `time` counts as seen as before, and a time that comes after an ad was counted as seen isn't added. Everything counts on the day of the answer, in the site's time zone, so an ad served before midnight and clicked after it is one day's.

### Say that a result was reached

```json
POST /v1/reached
{ "v": 1, "site": "my-site", "from": "12-34", "goal": "signup" }
```

`from` is what the page's address has as `flight-from`. The answer is always `{ "ok": true }`, whether it counted or not.

### Answers to a poll

```json
POST /v1/answer
{ "v": 1, "token": "...", "events": [ "served", "seen" ], "act": "answer:2" }
```

The same message as for a count, so it counts what is in it too. The answer says how others answered: `{ "ok": true, "percents": [ 62, 27, 11 ], "of": 1204 }`, one number for each answer in its order, and `of` how many answers that is. A quiz also says which one was `right`, counted from 1. `{ "ok": false }` means that it wasn't taken, and can be sent again.
