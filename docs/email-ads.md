# Ads in your emails

You can sell a place in your newsletter as you sell one on your website. You paste one tag into your email template once. Each time a reader opens an email, your server decides which sponsor's picture it shows, by the same bookings and days as on your website.

It is always a picture. An email can't run a script, so a picture that is asked for when the email is opened is the only ad a server can still choose by then.

**This is new, and nobody has tried it in a real inbox yet.** It was tried against a running server with made-up readers. Send yourself a test with your own service before you sell it. [Two services](#your-service), Kit and Substack, don't work yet.

## Set it up

1. In the admin, open **Placements** and add one: that is a place for an ad. Under where it goes, choose **In an email**, and give it the one size of picture it takes, such as 600 × 200.
2. Add the ad, called a creative, of the kind **Banner**, with a picture of that size or twice as large, and [book it](admin.md#book-an-ad-yourself) into this placement like into any other. Only banners show in an email: the kind called **Image ad** has words beside its picture, and doesn't.
3. Open the placement. Under **In your email** is the tag for your service. Paste it where the ad should be.

The tag is a link around a picture:

```html
<a href="https://sponsors.example.com/v1/e/my-site/letter/go?e=EMAIL&r=READER" rel="sponsored noopener">
  <img src="https://sponsors.example.com/v1/e/my-site/letter/img?e=EMAIL&r=READER" width="600" height="200"
    alt="Advertisement" style="display:block;border:0;width:100%;max-width:600px;height:auto">
</a>
```

`EMAIL` and `READER` are where your service writes a code for the email and one for the subscriber, each time it sends. With them, a reader who clicks arrives at the ad they saw, and readers are split between your sponsors by the share each was sold.

## Your service

Each service has its own way to write those two codes.

| Service | For the email | For the reader | Mind |
| --- | --- | --- | --- |
| Mailchimp | `*\|CAMPAIGN_UID\|*` | `*\|UNIQID\|*` | Paste it in a Code block. |
| Buttondown | `{{ email.secondary_id }}` | `{{ subscriber.id }}` | The web archive has no subscriber, so every visitor there gets the same ad. |
| beehiiv | `{{current_date_ymd_dashed}}` | `{{subscriber_id}}` | Paste it in an HTML Snippet, which needs a paid plan or a trial, and show the snippet in the email only. The code for the email is its day, so two emails sent on one day (UTC) count as one. |
| Ghost 6.17 or newer | A code you type for each post | `%%{uuid}%%` | Paste it in an HTML card, shown in the email only. Use `%%{uuid}%%` and never `%%{key}%%`, or Ghost stops counting its own clicks. |
| Another service | What it writes for an email | What it writes for a subscriber | An ID, never the email address. |

These names are from each service's own guides of December 2026. They were not tried by sending.

### The ones that don't work yet

**Kit** offers only the subscriber's email address, and **Substack** takes no HTML of your own. Neither works yet. An email address in the tag is refused: it counts as no code at all, and nothing of it is kept.

## What a reader gets

- **The ad that is due when they open it.** An email opened three weeks later shows what runs then. A booking that ended doesn't show any more.
- **The same ad each time, while it runs.** A reader's ad follows from the two codes, not from a cookie or anything kept about them. Opening the email again, on another device too, shows the same ad.
- **The link fits the picture.** The link and the picture are worked out the same way. When an ad stops while an email is still being opened, the readers who had it get another one, and the server remembers for 30 days which one each of them saw last, so that a click still fits.
- **A link that keeps working.** A click on an ad whose booking is merely over still opens that sponsor's page. A click on one you took away, or whose order you paused, opens the ad that shows now, or your own website when there is none.
- **Nothing, when nothing is sold.** The picture is then see-through and one pixel high, so the email closes up. Book a house ad to show your own instead.

When a share changes, only as many readers change ad as it takes. Half of the readers of an ad that ends at 50% move on, and nobody moves between the ads that go on.

## Without the codes

- **No code for the reader**, or one your service didn't fill in: everyone who opens that email gets the same ad, one of those that run. Their loads are counted apart.
- **No code for the email:** the ad follows from the shares of the moment, and nothing is remembered. A click after a share changed can open another ad than the one that was seen.
- A code is letters, digits, `.`, `_` and `-`, up to 64. Anything else counts as none. That is why a tag your service left as it was, such as `{{subscriber_id}}`, harms nothing.

## What is counted

Your sponsor will ask how many people saw it. Nobody can know that of an email, so tell them what is counted instead. A picture that is asked for is a **load**, counted as an impression of its flight on the day it loaded. It is not a person:

- **Apple Mail** loads the pictures of most emails ahead, whether they are read or not. Those loads are counted, and counted apart as loaded ahead.
- **Gmail and Yahoo** fetch pictures through their own servers, once or more for a reader.
- An email client that shows no pictures loads nothing, however carefully the email is read.

So loads say more than opens and less than readers, and no "seen" is ever counted for an email: nothing can tell whether a picture was looked at. Don't promise a sponsor readers. Clicks are firmer. Those of bots that say what they are, of link checkers that only ask whether a page is there, and of networks of hosting companies are counted beside them as automatic, never among them.

An order's screen, a flight's and the placement's say what emails did under **In emails**: loads, how many came from a program that loads pictures ahead, how many had no reader's code, and clicks. A sponsor's results page says the same in its own words, and never a part that was seen. In **Reports**, an email's loads are under Served, and its Seen is 0.

A goal counts loads, and can be passed by the few that come in the same moment. A mail service's server asks for the picture, not the reader, so nothing is known about the page, the device or the country. A flight that is limited to some of those doesn't show in an email. Its days and hours work.

## What it can't do

- Only banners: no text ad, image ad, native ad, HTML ad or film. A political ad doesn't show in an email, because its label and notice can't be shown there, and another company's tag doesn't either.
- The picture is your sponsor's file as it is. Keep it under about 200 KB, and twice as wide as it shows at most.
- Dark mode can't be answered: an email says nothing about it. Pictures with a see-through edge look right on both.
- A stranger who knows the tag can ask for pictures. So only ten new emails a day are remembered for a placement, and more than 20,000 requests a minute from one network for a placement aren't counted. They are still answered.

## What it costs

A load is one request, where an ad on a website is three. Counts are written together every second or two, so 2,000 loads wrote 206 database rows when it was measured, about a tenth of a row each. A load that comes alone writes up to 3. On the free plan that is close to 100,000 loads a day, the daily limit of requests, with nothing else running. See [Costs and limits](costs.md#what-an-ad-in-an-email-uses).

## Privacy

The codes are never stored. From them and a secret of this server, scrambled names are worked out: one for the email, kept for 400 days so that its readers stay split as they were, and one for a reader, kept only where their ad changed after their email was first opened, for 30 days. See [Privacy](privacy.md#readers-of-your-emails).

## What next

- [Banners](ads.md#banner) says what size and shape the picture needs.
- [Selling to sponsors](selling.md) has packages and prices, which work for an email's place too.
- [Running a booking](bookings.md) goes from the request to the results.
