# Putting ads on a website

Flight works in five steps. You configure the first in the admin and implement the second on the website. Flight does the rest.

1. **Configuration.** In the admin: a site, its placements (which kinds of ad and banner sizes each takes), and the orders and flights booked in them.
2. **Implementation.** On the website: one script, and a slot for each placement.
3. **Request.** The page asks what its slots show. It sends each slot's placement, the banner sizes it has room for, and the page's targeting.
4. **Reconciliation.** The server matches the request against what is booked and picks one flight for each slot, or none.
5. **Render.** The page draws the ad, and reports when it was served, seen and clicked.

It works on any website: plain HTML, a CMS or an app.

## The script and the slots

A site's page in the admin has both, ready to copy. The script goes on every page that shows ads:

```html
<script async src="https://ads.example.com/example-magazine/flight.js"></script>
```

A slot goes where its ad does. `data-flight` is the placement's key:

```html
<div data-flight="article-sidebar"></div>
```

A placement that names an element in the admin (a CSS selector) needs no slot: the script puts it next to that element.

| Attribute | What it does |
| --- | --- |
| `data-flight` | The placement's key |
| `data-flight-sizes` | Allows only these banner sizes here, such as `300x250 320x50` |
| `data-flight-targeting` | This slot's own targeting, such as `topic:travel` |

A banner is asked for only where its width fits, so one placement can hold a wide banner for desktops and a narrow one for phones. Of one order's banners, the widest that fits is shown.

The script is public, and so is what it holds: the site's label, its placements' keys, elements and sizes, and the page addresses its flights can be for. It holds nothing about sponsors. Browsers keep it for up to five minutes, so a changed placement takes that long to reach everyone. Pausing an order, or turning a flight, a placement or a site off, works at the next request.

A preview link shows its creative on any of your sites, not only where it is booked.

## Targeting

A flight can be for some pages only. List them on the site's page in the admin, one on a line, then tick them on the flight.

- **By address.** `/blog/*` is the blog and everything in it, `/pricing` is one page, and `/search?type=jobs` needs that part of the query. The page needs nothing added. The browser does the matching, and the address is never sent.
- **By key and value.** `topic:cooking` is for what an address doesn't say. The page sets it:

```html
<meta name="flight-targeting" content="topic:cooking level:beginner">
```

A flight with several addresses is for any of them. A flight with several keys needs each key to fit, with any of the values ticked for it. A slot's own value for a key replaces the page's. Never put anything about a reader in targeting.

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

| Call | What it does |
| --- | --- |
| `flight.setConfig( { targeting, load } )` | Sets the page's targeting, and when slots ask: `lazy` (the default) when a slot is within a screen of being seen, `now` at once, `manual` only when the page calls `request()` |
| `flight.defineSlot( { placement, element, sizes, targeting } )` | Makes an element, or the first that fits a selector, a slot. Returns the element, or `null` when it or the placement isn't there |
| `flight.request( slots )` | Asks for a new ad, for one slot, a list, or all of them |
| `flight.destroySlots( slots )` | Empties slots and stops using them |
| `flight.on( step, listener )` | Calls the listener at each step. Returns a function that stops it |

`request()` counts a new request and a new showing each time. Call it when the page has really changed, not on a timer.

### Steps

Each is also a DOM event on the slot, `flight:render` and so on, that bubbles. Every one has `placement` and `element`.

| Step | When | Also has |
| --- | --- | --- |
| `request` | A slot asks | `targeting`, `sizes` |
| `render` | An ad is drawn: a banner once its picture has loaded | `format`, `sponsor`, and a banner's `size` |
| `empty` | Nothing is booked for it, or its banner couldn't be loaded, so the slot is hidden | |
| `seen` | Half of the ad's area was in view for one second | as `render` |
| `click` | The ad's link was used | as `render` |

In an app that changes pages in place, do nothing: the script sees slots come and go, and asks again when a slot's address or targeting changes.

## Looks

An ad has styles of its own that the page can't break. Change them with CSS variables (`--flight-font`, `--flight-color`, `--flight-background`, `--flight-border`, `--flight-padding`, `--flight-label-color`, `--flight-link-color`, `--flight-image-width`) or by part:

```css
flight-message::part(box) { border-radius: 8px; }
```

The parts are `box`, `label`, `ad`, `picture`, `words`, `icon`, `sponsor`, `title`, `desc`, `link` and `preview`.

A slot that takes only banners keeps its tallest banner's height until the answer comes, so the page doesn't move.

## Why does this ad show, or not?

**Test a request** in the admin asks as a page would. Give it a placement, an address, targeting, a device and a width, and it lists every flight in that placement with the reason it wins or loses. It runs the rules a real request runs, and counts nothing.

**Reports** follow each placement from request to click, so a slot that asks and stays empty is easy to find.

## Without the script

The script uses two addresses, and another client on one of the site's domains can too. Both take JSON as `text/plain`, and need the site's `Origin`.

```json
POST /v1/decide
{ "v": 1, "site": "example-magazine", "device": "phone", "placements": [ { "id": "article-sidebar", "keys": [ "/blog/*", "topic:cooking" ], "sizes": [ "300x250" ] } ] }
```

The answer lists the placements in the order asked. One with `fields` has an ad and a `token`. Send the token back as things happen:

```json
POST /v1/count
{ "v": 1, "token": "...", "events": [ "served", "seen", "click" ] }
```

Send `served` once the ad is really drawn, within five minutes of the answer. A `seen` or `click` less than a second after it isn't counted; send it again later if it still holds. Everything counts on the day of the answer, in the site's time zone, so an ad served before midnight and clicked after it is one day's.
