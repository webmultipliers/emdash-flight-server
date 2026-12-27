# Ads without the script

An app's own screens can't load a website's script. They can still show your sponsors' ads: the app asks your server for one, draws it, and says whether it was seen. This page is for whoever writes that app, or any other program that shows ads by itself.

A website doesn't need any of this, because [the script](implementation.md) does it all. To book ads or read results from a program, see [The API](api.md) instead.

## The whole of it, once

There are three steps. This shows a text ad in one place, for a website with the key `example-magazine`:

```js
const server = "https://sponsors.example.com";
const send = (path, body) => fetch(server + path, { method: "POST", body: JSON.stringify(body) });

// 1. Ask which ad this place gets now.
const answer = await (await send("/v1/decide", {
	v: 1,
	site: "example-magazine",
	device: "phone",
	placements: [{ id: "article-sidebar" }],
	shown: [],
})).json();
const ad = answer.ok ? answer.placements[0] : {};

if (ad.format === "text") {
	// 2. Draw it, with your label over it. drawAd is yours to write.
	drawAd("Sponsored", ad.fields.sponsored, ad.fields.desc, ad.fields.ctatext, ad.fields.url);

	// 3. Say what happened. Send "click" too when the reader opens it.
	await send("/v1/count", { v: 1, token: ad.token, events: ["served"] });
	// At least a second later, once half of the ad was in view for a second:
	await send("/v1/count", { v: 1, token: ad.token, events: ["served", "seen"] });
}
```

In a browser that is nearly enough. Elsewhere, add the `Origin` header named below. The rest of this page is what each step takes and answers.

- **Decide** is the question which ad shows. The server chooses, by what is booked at that moment.
- **Count** says what became of the ad: it was served, seen or clicked.
- **Report** is a reader who says that something is wrong with an ad.

## What every request needs

The script uses these addresses itself. They are public, so they only grow. Send JSON as `text/plain`, in a `POST` of at most 20,000 bytes, with an `Origin` header that names one of the site's domains. A client that asks for a reader passes on the reader's `User-Agent`: a program's own name can be a known bot's, and a bot's requests aren't counted.

## Ask for ads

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

## Hide a sponsor

Where a site turned on **Readers can ask why they see an ad**, each placement that got an ad also has `"sponsor"`: a code of 16 characters for the ad's sponsor, the same for every reader and every ad of theirs. Send the ones a reader chose not to see with the next questions, as `"hidden": ["..."]` beside `placements`, at most 30. Their ads are left out, also one that would have stayed. Keep the list only for a reader who asked for it, and say where it is kept.

## Report an ad

```json
POST /v1/report
{ "v": 1, "token": "...", "reason": "misleading" }
```

Only for a site that turned on **Readers can ask why they see an ad**. The reasons are `misleading`, `offensive`, `broken` and `unsuitable`. A token is taken once, within a day of its answer, and the answer is always `{ "ok": true }`.

## Count what happened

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

## Say that a result was reached

```json
POST /v1/reached
{ "v": 1, "site": "my-site", "from": "12-34", "goal": "signup" }
```

`from` is what the page's address has as `flight-from`. The answer is always `{ "ok": true }`, whether it counted or not.

## Answers to a poll

```json
POST /v1/answer
{ "v": 1, "token": "...", "events": [ "served", "seen" ], "act": "answer:2" }
```

The same message as for a count, so it counts what is in it too. The answer says how others answered: `{ "ok": true, "percents": [ 62, 27, 11 ], "of": 1204 }`, one number for each answer in its order, and `of` how many answers that is. A quiz also says which one was `right`, counted from 1. `{ "ok": false }` means that it wasn't taken, and can be sent again.

## What next

- [For developers](implementation.md) says what the script does with each kind of ad, which is worth copying.
- [Costs and limits](costs.md) says what each request comes to.
- [The API](api.md) is for programs that book ads and read results.
