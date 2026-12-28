# Putting ads on a website

One script and one empty element are enough for a first ad from Flight, on any website. The rest of this page is for when you want more: ads for some pages only, ads that look like the page around them, and what to do when one doesn't show.

For WordPress there is [a snippet](wordpress.md) to paste, and an app can ask for ads [without the script](client.md).

## The words

- A **placement** is a place for an ad, as the admin knows it: its key, the kinds of ad it takes and their sizes.
- A **slot** is that place in your page: the element the ad goes in.
- A **flight** is one booking: an ad, in one placement, for some days.
- **Targeting** is what a page says about itself, such as its topic, so that a flight can be for some pages only. It never says anything about the reader.

Each time a page opens, this happens:

1. **The page asks.** It sends the placement of each slot, the banner sizes it has room for, and its targeting.
2. **The server decides.** It holds that against what is booked, and picks one flight for each slot, or none.
3. **The page draws the ad**, and reports when it was served, seen and clicked.

## The script and the slots

Your website's screen in the admin has both, ready to copy. The script goes on every page that shows ads:

```html
<script async referrerpolicy="no-referrer" src="https://sponsors.example.com/example-magazine/flight.js"></script>
```

A slot goes where its ad does. `data-flight` is the placement's key:

```html
<div data-flight="article-sidebar"></div>
```

| Attribute | What it does |
| --- | --- |
| `data-flight` | The placement's key |
| `data-flight-sizes` | Allows only these sizes of banners and HTML ads here, such as `300x250 320x50` |
| `data-flight-targeting` | This slot's own targeting, such as `topic:travel` |

A banner is asked for only where its width fits, so one placement can hold a wide banner for desktops and a narrow one for phones. Of one order's banners, the widest that fits is shown. An HTML ad with a size follows the same rule, and one without a size fits everywhere.

### Choose an address ad blockers let through

Give the server an address that ad blockers don't stop by accident. Common lists stop every address that starts with `ads.`, `adserver.`, `adsrv.`, `adv.`, `advert.`, `affiliate.`, `banner.` or `promo.`, and `adverts.`, `affiliates.` and `banners.` too. Some also stop a site whose key is `ads` or `ad`. `sponsors.` and `flight.` weren't on them when this was checked, on December 23, 2026. Flight doesn't work around ad blockers: a reader who blocks it sees no ads.

### Place an ad without a slot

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

### What the script holds, and when it changes

Browsers keep the script for up to five minutes, so a changed placement takes that long to reach everyone. Pausing an order, or turning a flight, a placement or a site off, works at the next request.

<details>
<summary>What is in the script, and what a sponsor's preview loads</summary>

The script is public, and so is what it holds: the site's label, its placements' keys, elements and sizes, and the page addresses its flights can be for. It holds nothing about sponsors. 

A preview link shows its creative on any of your sites, not only where it is booked.

While a sponsor still types an ad, the form can [show it on your website](selling.md#a-sponsor-sees-their-ad-on-your-website-first). The script then loads `/v1/draft.js`, about 3 KB, on that page only, and asks the window with the form for the ad. It listens to nobody but your ad server's own page. A page with a `Cross-Origin-Opener-Policy` of `same-origin` can't reach that window, and a content security policy has to allow `blob:` in `img-src` for the picture.

</details>

## Ads for some pages only

A flight can be for some pages only, such as a mill's for the bread pages. List them on the site's page in the admin, one on a line, then tick them on the flight.

- **By address.** `/blog/*` is the blog and everything in it, `/pricing` is one page, and `/search?type=jobs` needs that part of the query. The page needs nothing added. The browser does the matching, and the address is never sent.
- **By topic.** Most websites already say what an article is about, for search engines: with WordPress an SEO plugin does it, and Ghost and Shopify do it themselves. List a topic as `topic:cooking`, and every page with the tag "Cooking" has it. Nothing is added to the page. Under **What its pages are about**, the site's screen reads the tags of a page you name and offers them for the list. The browser compares them, and sends only the topics of your list that fit. It reads `article:section`, `article:tag`, `keywords`, and the same fields in the page's structured data, but not those of other articles the page only lists.
- **By key and value.** For anything else, or where a page's tags say the wrong thing, the page sets it. Topics a page sets itself win over its tags, and `topic: []` in JavaScript says that it has none:

```html
<meta name="flight-targeting" content="topic:cooking level:beginner">
```

- **By a word on the page.** `word:sourdough` is for every page about sourdough, with nothing to add to it. Write a dash for a space, as in `word:rye-bread`. The browser looks for the words on your list, in the page's title and its text. A word counts when the title has it or the text has it twice, and only whole: `word:rye` isn't in "fryer". Accents and capitals make no difference. The server is told which words of your list were found, and never what the page says. A word that comes and goes while someone reads asks for no new ad: each counts once at an address.

A flight with several addresses is for any of them. A flight with several keys needs each key to fit, with any of the values ticked for it. A slot's own value for a key replaces the page's. Never put anything about a reader in targeting.

### Who a flight can be for

The mill may also want mornings only, or readers in its own region. A flight can have such limits, all on its own form, and your pages need nothing for them.

| Limit | How it is known |
| --- | --- |
| **Language of the page** | From the `lang` of the page's `<html>`, which most websites set |
| **How the reader came** | From a search engine, a social network, another website, another page of yours, or nowhere the browser names. The browser works out which, and sends that one word: never the address the reader came from |
| **Readers who ask for less data** | From the browser's own setting. A flight can be only for them, such as a small text ad, or never for them, such as a film |
| **Country, region and city** | Cloudflare says where a request comes from. The country is mostly right. **A city is often wrong**: it is the city of the reader's network, which can be hours away, so prefer regions |
| **Weekdays and hours** | In your website's time zone, or where the reader is, such as breakfast wherever that is |

A flight never shows where one of its limits can't be known, such as a city Cloudflare can't name. The script asks the browser for the first three only while a flight on your website is for some. Everything is used to choose the ad and kept nowhere: [what the server keeps](privacy.md#your-readers).

**Testing**, **Ads** sets each of them and says which one kept a flight from showing.

## JavaScript

You need this only for an app, or for a page that decides late what it shows. It does everything the markup does. Commands wait in `flight.cmd` until the script has loaded and the page is ready:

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
| `flight.setConfig( { targeting, load, consent, ads } )` | Adds to the page's targeting, and sets when slots ask: `lazy` (the default) when a slot is within a screen of being seen, `now` at once, or once someone can see a page that was loaded ahead or in a background tab, `manual` only when the page calls `request()`. Each request then ends in `flight:render` or `flight:empty`, also when the targeting changed while the answer was on its way: the slot is asked about again as it is now. `consent` is `true` or `false`: what the reader answered, where the script can't read your [consent tool](consent.md) itself. `ads` is `false` on [a page without ads](#show-members-no-ads) |
| `flight.defineSlot( { placement, element, sizes, targeting } )` | Makes an element, or the first that fits a selector, a slot. Returns the element, or `null` when it or the placement isn't there |
| `flight.request( slots )` | Asks for a new ad, for one slot, a list, or all of them |
| `flight.destroySlots( slots )` | Empties slots and stops using them |
| `flight.reached( name )` | Says that [your own ad led to a result](#say-what-your-own-ads-led-to), such as a sign-up. Returns whether one of your ads opened this page |
| `flight.hidden()` | The names of the sponsors this reader asked not to see on your website, as they saw them |
| `flight.unhide()` | Shows them again, and forgets the list |
| `flight.on( step, listener )` | Calls the listener at each step. Returns a function that stops it |

`request()` counts a new request and a new showing each time. Call it when the page has really changed, not on a timer.

### Show members no ads

For someone who pays you, say on the page that it has no ads, with one line. In its `<head>`:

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

The ad's screen and **Reports**, **What came of it** then show sign-ups beside clicks. The link of the ad says which ad it was, as `flight-from` in the address, the same for every reader, and the script sends that with the result's name.

**It counts only on the page the link opened**, once for each time that page is loaded. Someone who first goes on to another page, or comes back tomorrow, isn't in it, so put the form on the page itself, or pass `flight-from` on in the address of the next one. The real number is at least what is shown. Anyone can call it, as with any count in a browser, so take it for a hint and not for a bill.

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

In an app that changes pages in place, do nothing: the script sees slots come and go, and asks again when a slot's address or targeting changes. A slot that is gone before its ad arrives gets none, and nothing is counted. An ad in a slot that was taken out of the page no longer keeps a competitor away from the next one.

## How an ad looks

An ad has styles of its own that yours can't reach by accident. Change them with CSS variables (`--flight-font`, `--flight-color`, `--flight-background`, `--flight-border`, `--flight-padding`, `--flight-label-color`, `--flight-link-color`, `--flight-image-width`, and `--flight-image-shape` in a native ad) or by part:

```css
flight-message::part(box) { border-radius: 8px; }
```

| Part | What it is |
| --- | --- |
| `box`, `label`, `ad`, `picture`, `words`, `icon`, `sponsor`, `title`, `desc`, `link` | What most ads are made of |
| `frame`, `preview`, `why` | An HTML ad's frame, a preview's mark, and the box a reader opens from the label |
| `notice` | Who is behind a [political ad](selling.md#sell-a-political-ad) |
| `names` | The names in a [thank-you to sponsors](selling.md#when-nobody-bought-a-place), each a `sponsor` |
| `cards`, `card`, `shape`, `moves`, `move` | In a cards ad: the row, each card, the box around its picture, the line with the two buttons, and each button |
| `coupon`, `code`, `copy`, `copied`, `ends` | In a coupon: the line with its code, the code, the button, the word it changes to, and the last day |
| `answers`, `answer`, `says`, `percent`, `result` | In a poll: the list, each answer, its words and percent once the reader chose, and what is said then |
| `film`, `spoken` | The player of a video or an audio ad, and the words of a recording |

An HTML ad looks as its own code says: from outside you can only style its `frame`.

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

Some sponsors send an ad that an agency built: a file of HTML, CSS and scripts, as Google Ad Manager and Revive take them. Tick **HTML ad** in the placement, then add a creative of that kind and paste its HTML, or save it and upload its files: a .zip with one HTML page (or an `index.html`) and its scripts, styles, pictures, fonts and videos. Files are found by the same relative addresses as in the zip. The page can have up to 500,000 characters, and the zip up to 10 MB and 200 files, or 20 MB unpacked.

### The link in it

An ad opens the creative's link in any of the ways ad tools write it, so it can be changed in the admin without touching the ad:

- `clickTag` in a script, as Google Web Designer and Adobe Animate do: `window.open(window.clickTag)`. Whatever address the ad gives `clickTag` itself is ignored.
- A macro as an address: `<a href="{{url}}">`. Ad Manager's `%%CLICK_URL_UNESC%%` and `%%DEST_URL%%` and Revive's `{clickurl}` work too.
- Nothing at all: an ad without any link becomes one as a whole.

A link with an address of its own opens that address, so an ad can have several. Every one of them counts as a click, and all open in a new tab. UTM tags are added to the creative's link only.

### Its size

Choose one, or let the ad say it: `<meta name="ad.size" content="width=300,height=250">` sets it when the ad is saved. Without a size, the ad is as wide as its slot and as tall as what is in it, up to 1,200 pixels. Use CSS media queries for phones: they see the frame's width.

### Tags of other companies

Paste a third-party tag as it is. Scripts, pictures, frames and trackers load from any `https://` address. Where the tag wants a click macro, such as `click=%%CLICK_URL_ESC%%`, it is left empty, so the tag's link goes straight to where it leads, and the click is still counted here. `%%CACHEBUSTER%%`, `={random}` and `=[timestamp]` become a new number each time. Whoever's tag it is learns your readers' IP addresses: [Privacy](privacy.md#your-readers) says what that means for you.

### Wait for the reader's consent

An ad with another company's code can wait until the reader let that company in, and `${GDPR}`, `${GDPR_CONSENT_755}`, `${GPP_STRING}` and `${GPP_SID}` in a tag become what the reader chose: [Consent](consent.md).

### Who counts its clicks

The ad's own page says that it was clicked, because yours can't see into it. A click on a page where the reader hasn't pressed anything yet isn't taken, in browsers that can tell. Past that you go by what the ad says, so take HTML ads only from companies you trust to count.

### What it can't do

An ad runs in a sandboxed frame. It can't read or change your page, or send readers anywhere without a click. It has no cookies or browser storage of its own, and a script that needs them stops with an error. So a tag that only works with cookies doesn't here. An ad that opens another page in its own frame by itself is taken down.

### A picture for when it can't load

Choose an image for the creative, and it shows, with the link, where the ad doesn't arrive within ten seconds. Without one, the slot closes.

### If your page has a content security policy

Allow the server's address in `frame-src`, and in `media-src` for videos and recordings, beside `script-src`, `connect-src` and `img-src`.

## Readers can ask why they see an ad

A reader may wonder why an ad is here, or not want to see its sponsor again. Turn on **Readers can ask why they see an ad** on the site's screen, and the label of each ad becomes a button. It is still the part `label`, with the same words, so your styles hold, and it gets a small "i" in a circle after it. Pressed, it opens a small box over the ad, the part `why`, in small print: who the message is from, and that it was chosen without a profile of the reader, of whom nothing is kept. **Report** offers four reasons: it is misleading, it is offensive, it doesn't work, it doesn't belong here.

### When a reader reports an ad

A report reaches you by email, once a day for a flight, and is on the Overview and on the flight's screen with how often each reason came. It changes nothing by itself. Each showing can be reported once, and only totals are kept.

### When a reader hides a sponsor

**Hide**, with the sponsor's name, hides that sponsor from this reader on your website. The ad goes when they close the box, and the place gets another sponsor's ad, or none. Their browser remembers it in its local storage, under `flight:hidden`, and the words they press say so. The server is told which sponsors to leave out, never who asked. **Undo** takes it back, and the box behind any other ad's label offers to show them again. So that a reader who hid every sponsor can still undo it, link to something that calls `flight.unhide()` from your privacy page, and use `flight.hidden()` to say which names are hidden. An ad made without `flight.js` can't be hidden this way unless your own code does what the reference below says.

### What it loads, and what your page has to allow

Nothing more is loaded until a label is pressed. Then the script loads `/v1/why.js` from the server, about 3 KB, and a report is one request to `/v1/report`. A preview's label stays as it was.

**If your page has a content security policy**, `why.js` has to be allowed as well, or pressing the label does nothing. A policy that has the server's address in `script-src` already does that, and so does one with `'strict-dynamic'`. One that allows scripts by a nonce alone doesn't: add the server's address.

<details>
<summary>If your page requires trusted types</summary>

**If that policy also has `require-trusted-types-for 'script'`**, the browser refuses every script `flight.js` loads later. Then choosing a spot by clicking and the label's box don't work, and neither do ads at the window's edge or in a list, nor any kind of ad but text, image, banner and HTML. The page needs a default policy that lets the server's scripts through:

```js
trustedTypes.createPolicy( 'default', {
	createScriptURL: ( url ) => ( url.startsWith( 'https://sponsors.example.com/v1/' ) ? url : null ),
} );
```

</details>

## Accessibility

An ad is a group with the site's label as its name. An image ad has one link for the keyboard and screen readers, and its picture keeps its description. An ad isn't replaced while the keyboard is on its link: that waits until it moves on. A film or a recording that is playing isn't replaced either. An HTML ad's frame has its description as its title. What is in it is up to whoever made it, so try it with a keyboard.

An ad that lacks what someone with a screen reader or a keyboard needs [doesn't show](ads.md#everyone-can-use-them). Every kind is also checked by a machine before each release, on a light page and on a dark one, with [axe](https://github.com/dequelabs/axe-core). That finds text that is too pale and a frame without a name. It can't tell whether a description is a good one.

## Why does this ad show, or not?

The server asks these six questions about every booking, in this order, and can tell you the answers.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/choosing-dark.png">
  <img src="graphics/choosing.png" alt="Six questions each booked ad is asked in this order: does it run today, is it for this visit, can it be beside the others, did the reader let its companies in, is today’s part of its goal open, did the reader hide its sponsor. Then one draw among those left: here 40%, 25% and 35%." width="720">
</picture>

**Testing**, **Ads** in the admin asks as a page would. Give it a placement, an address, targeting, a device and a width, and it lists every flight in that placement with the reason it wins or loses. It counts nothing.

### What is counted, and what isn't

**Reports** say for each placement what became of every request: sold, your own ads, or nothing. So a slot that asks and stays empty is easy to find. They say how many counts were left out and why: repeats, known bots, or views sooner than a reader could. Views from networks of hosting companies, from the list in `src/flight/networks.ts`, are left out too, until you [choose otherwise](traffic.md).

**Known bots** are told by their `User-Agent`, from a list in `src/flight/bots.ts` that comes with each version. They get an ad and aren't counted, so a test with a headless browser counts nothing unless you give it another name. A browser that says a program runs it (`navigator.webdriver`) isn't counted either, under any name, unless you [let such browsers count](traffic.md). The `User-Agent` isn't stored. A program that calls itself a browser is counted like a reader, until [it stands out](traffic.md#what-looks-odd-is-flagged).

### Tags on the links

UTM tags tell a sponsor's own statistics where a visitor came from. They come from the site's own setting. Each link gets them when the ad is sent, so the page has nothing to do. `{site}` and `{placement}` are their keys, and `{order}` is the order's campaign, or its number, such as `order-12`. A tag the link already has isn't added again, and a link with a UTM tag of its own gets none of the site's.

### When a slot stays empty

If **Testing**, **Ads** shows an ad and the page doesn't, check these:

- **The domain.** The page's address has to be one of the site's domains. `example.com` covers `www.example.com` too, but no other subdomain. A port counts, so a local page needs `localhost:3000` on the list. A page on another domain gets no ads, and the browser's console says that the server refused it.
- **The script's age.** Browsers keep it for up to five minutes, so a new placement can take that long to appear.
- **What the reader said.** A site that waits for a yes asks for nothing until its consent tool says so. Under **Testing**, **Ads**, choose what the reader said.
- **Who else is on the page.** Two sponsors who sell the same kind of thing are never on one page together, and nobody is beside an order that has the whole page. Under **Testing**, **Ads**, choose whose ad the page shows already.
- **The size.** A banner, or an HTML ad with a size, needs a slot at least as wide as it is, and a placement that takes that size.
- **An ad blocker.** Try a window without one.

## In an email

An email runs no script. A placement that is [in an email](email-ads.md) has two addresses of its own instead, which its screen in the admin writes as a tag: `GET /v1/e/<email>/<placement>/img` answers with the picture of the ad that is due, and `GET /v1/e/<email>/<placement>/go` opens its link. `<email>` is the email's key. The key of the website it is sold with works too, as in tags from before 0.107.0. Both take `e`, a code for the email, and `r`, one for the reader. They are public, like everything on this page, and only grow.

## What next

- [The kinds of ad](ads.md) says what each kind needs, and [the gallery](https://webmultipliers.github.io/emdash-flight-server/playground/gallery) shows them all, working.
- [Consent](consent.md) is for websites that have to ask readers first.
- [Ads without the script](client.md) is the same conversation with the server, for an app of your own.
