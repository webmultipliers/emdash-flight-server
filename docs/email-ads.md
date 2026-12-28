# Ads in your emails

You can sell a place in an email you send, such as a newsletter, a weekly digest or an announcement, as you sell one on your website. You don't need a website for it. You paste one tag into your email template once. Each time a reader opens an email, Flight decides which sponsor's picture it shows, by what you booked and for which days.

It is always a picture with a link, because that is the only thing an email still asks for when it is opened. It works with Mailchimp, Buttondown, beehiiv and Ghost, and [not yet with Kit or Substack](#the-ones-that-dont-work-yet).

## Set it up

1. In the admin, open **Inventory**, **Emails** and add your email. Choose the website it is [sold with](#with-your-website-or-on-its-own), or nothing.
2. On its screen, add a placement: that is a place for an ad in it. Give it the one size of picture it takes, such as 600 × 200. An email can have several.
3. Add the ad, called a creative, of the kind **Banner**, with a picture of that size or twice as large, and [book it](admin.md#book-an-ad-yourself) into this placement like into any other. Only banners show in an email. The kind called **Image ad** has words beside its picture, and doesn't. Keep the file under about 200 KB.
4. On the email's screen, open **Setup** and choose the service you send with. Paste the tag of each placement where its ad should be.
5. Send yourself a test, open it with its pictures on, and press **Check again** under **Setup**. It says when each picture was first loaded, and whether your service filled in the codes.

The tag is a link around a picture:

```html
<a href="https://sponsors.example.com/v1/e/weekly-digest/first-story/go?e=EMAIL&r=READER" rel="sponsored noopener">
  <img src="https://sponsors.example.com/v1/e/weekly-digest/first-story/img?e=EMAIL&r=READER" width="600" height="200"
    alt="Advertisement" style="display:block;border:0;width:100%;max-width:600px;height:auto">
</a>
```

`EMAIL` and `READER` are where your service writes a code for the email and one for the subscriber, each time it sends. With them, a reader who clicks arrives at the ad they saw, and readers are split between your sponsors by the share each was sold.

## Look before you send

**Testing**, **Ads** has a tab **Email**. Choose a placement, and it shows what an email opened now would: each picture, the part of your readers who get it, and where a click on it goes. Below that is every booking there, with the reason it shows or stays out. Nothing is counted, and no email has to be sent for it.

If **Setup** says **Check its code**, the ad shows, but the code for the email or the reader came as your service's blank or not at all. [Without the codes](#without-the-codes) has what that does. Some services fill them in only when they really send, so send the test to a list with only you on it.

## With your website or on its own

An email that is **sold with** a website shares what that website has for its sponsors: its page for them, its terms, invoices, discount codes, language and time zone. One package and one order [can have both](#sell-both-in-one-package). Whoever works on the website works on its emails too.

One that is **sold on its own** has all of that itself, under **For sponsors** and **Settings**, and its own media kit. You can change which it is at any time.

A placement never moves between a website and an email. In the links of its ads, `utm_source` is the email's own key, so your sponsor can tell its clicks from the website's.

## Sell both in one package

Under **Inventory**, **Packages**, tick places on your website and in the emails that are sold with it. **Every email** ticks all you have now. A package for [the entire network](network.md#sell-a-package-for-several-websites) is on websites, and you tick the emails it is in beside it.

- **It is one thing to a sponsor**: one request, one price, one booking and one invoice. They can choose the days that are free in all of its places.
- **It takes two ads**, because an email shows only a picture. On the page for sponsors they write the ad for the website, and choose a picture for the emails, which they can cut to size there. Leave **Let sponsors send a picture** on for that.
- **Its part in emails can have a price**, under **Price**: what the emails cost of the whole. The booking then starts with a price for each part, so you and your sponsor read what a thousand cost on the website and in emails. A month that costs more, or a discount, changes both parts alike.
- **What it did is counted apart**, as always. Nothing adds a load in an email to a view on a page.
- Pages the package is for are about the website. An email has none, so its ad runs in every one you send on those days.

## Your service

Each service has its own way to write those two codes.

| Service | For the email | For the reader | Mind |
| --- | --- | --- | --- |
| Mailchimp | `*\|CAMPAIGN_UID\|*` | `*\|UNIQID\|*` | Paste it in a Code block. |
| Buttondown | `{{ email.secondary_id }}` | `{{ subscriber.id }}` | The web archive has no subscriber, so every visitor there gets the same ad. |
| beehiiv | `{{current_date_ymd_dashed}}` | `{{subscriber_id}}` | Paste it in an HTML Snippet, which needs a paid plan or a trial, and show the snippet in the email only. The code for the email is its day, so two emails sent on one day (UTC) count as one. |
| Ghost 6.17 or newer | A code you type for each post | `%%{uuid}%%` | Paste it in an HTML card, shown in the email only. Use `%%{uuid}%%` and never `%%{key}%%`, or Ghost stops counting its own clicks. |
| Another service | What it writes for an email | What it writes for a subscriber | An ID, never the email address. |

### The ones that don't work yet

**Kit** offers only the subscriber's email address, and **Substack** takes no HTML of your own. An email address in the tag is refused: it counts as no code at all, and nothing of it is kept.

## What a reader gets

- **The ad that is due when they open it.** An email opened three weeks later shows what runs then. A booking that ended doesn't show any more.
- **The same ad each time, while it runs.** A reader's ad follows from the two codes, not from a cookie or anything kept about them. Opening the email again, on another device too, shows the same ad.
- **Never two competitors.** Two sponsors who [sell the same kind of thing](admin.md#sales) aren't both shown to one reader of an email, and nobody is shown beside an order that has the whole email. In another placement of it that reader gets somebody else, or your own ad, or nothing. The placement where someone has the largest share of voice chooses first.
- **The link fits the picture.** The link and the picture are worked out the same way. When an ad stops while an email is still being opened, the readers who had it get another one, and the server remembers for 30 days which one each of them saw last, so that a click still fits.
- **A link that keeps working.** A click on an ad whose booking is merely over still opens that sponsor's page. A click on one you took away, or whose order you paused, opens the ad that shows now, or when there is none the website the email is sold with. The email's own **Settings** can name another.
- **The picture as it is.** An email says nothing about dark mode. Pictures with a see-through edge look right on both.
- **Nothing, when nothing is sold.** The picture is then see-through and one pixel high, so the email closes up. Book a house ad to show your own instead.

## Without the codes

- **No code for the reader**, or one your service didn't fill in: everyone who opens that email gets the same ad, one of those that run. Their loads are counted apart.
- **No code for the email:** the ad follows from the shares of the moment, and nothing is remembered. A click after a share changed can open another ad than the one that was seen.
- A code is letters, digits, `.`, `_` and `-`, up to 64. Anything else counts as none. That is why a tag your service left as it was, such as `{{subscriber_id}}`, harms nothing.

## What is counted

Your sponsor will ask how many people saw it. Nobody can know that of an email. A picture that is asked for is a **load**, counted for its flight on the day it loaded. It is not a person:

- **Apple Mail** loads the pictures of most emails ahead, whether they are read or not. Those loads are counted, and counted apart as loaded ahead.
- **Gmail and Yahoo** fetch pictures through their own servers, once or more for a reader.
- An email client that shows no pictures loads nothing, however carefully the email is read.

So no "seen" is ever counted for an email. Don't promise a sponsor readers. Clicks are firmer. Those of bots that say what they are, of link checkers that only ask whether a page is there, and of networks of hosting companies are counted beside them as automatic, never among them.

An order's screen, a flight's and the placement's say what emails did under **In emails**: loads, how many came from a program that loads pictures ahead, how many had no reader's code, and clicks. A sponsor's results page says the same in its own words. In **Reports**, emails have a tab of their own beside the web, and nothing ever adds the two together: a load is no view. Lists that hold both have a column **Loads** beside Served, and the media kit has a part for each.

**What a thousand cost** is said for each channel by itself: per 1,000 served on websites, per 1,000 loads in emails. An order that is on both for one price has neither, because nobody can say which part of the price is for which. Give the package [a price for its part in emails](#sell-both-in-one-package), or the order's flights [prices of their own](payments.md#what-each-line-costs), and it has both.

A stranger who knows the tag can ask for pictures. So only ten new emails a day are remembered for a placement, and more than 20,000 requests a minute from one network for a placement aren't counted. They are still answered.

A goal counts loads, and can be passed by the few that come in the same moment. A mail service's server asks for the picture, not the reader, so nothing is known about the page, the device or the country. A flight that is limited to some of those doesn't show in an email. Its days and hours work. A political ad doesn't show in an email either, because its label and notice can't be shown there.

## When an email goes quiet

An email isn't a website: days without a load are normal. So you get no email from your server for a quiet night or week. It learns from the last half year how long it takes from one email to the next, and tells you when nothing was loaded for twice as long as ever. It also tells you when a sponsor's ad has a day left at most and no email showed it yet. Then the email wasn't sent, or the tag isn't in it.

## Privacy

The codes are never stored, only scrambled names made from them: one for each email, for 400 days, and one for a reader whose ad changed, for 30. [Privacy](privacy.md#readers-of-your-emails) has the details.

## What next

- [Costs and limits](costs.md#what-an-ad-in-an-email-uses) has how many emails the free plan holds.
- [Banners](ads.md#banner) says what size and shape the picture needs.
- [Selling to sponsors](selling.md) has packages and prices, which work for an email's place too.
- [Running a booking](bookings.md) goes from the request to the results.
