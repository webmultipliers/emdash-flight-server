# The kinds of ad

A bakery with one good sentence needs another ad than a shop with six products. There are ten kinds here, from a line of words to a film. This page says what each is good for, what it needs, and what you see of it afterwards.

**[See all of them live, side by side](https://webmultipliers.github.io/emdash-flight-server/playground/gallery)**, on a light website and on a dark one, with the places they can go.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/kinds-dark.png">
  <img src="graphics/kinds.png" alt="Eleven ads as a website shows them: a text ad, an image ad, a native ad, cards, a coupon, a poll, a video, a recording, a banner, an HTML ad and one with a countdown." width="720">
</picture>

| Kind | What a reader sees on a website |
| --- | --- |
| **Text ad** | The sponsor's name, a message and a link |
| **Image ad** | A picture beside a headline, a message and a link |
| **Native ad** | A picture, a headline and one line that look like the rest of your page |
| **Cards** | Two to six pictures to go through, each with its own link |
| **Coupon** | An offer, its code with a button to copy it, and the day it ends |
| **Poll** | A question with two to five answers, and then how others answered |
| **Video** | A short film with its captions, and a link |
| **Audio** | A recording with a player, and the words that are said |
| **Banner** | A picture in a fixed size |
| **HTML ad** | A small page of its own, in a frame |

You choose the kind when you write the ad. Each place for an ad on your website, which the admin calls a **placement**, shows only the kinds that are ticked under **Kinds of ad** in its settings. A new one starts with text ads and image ads, so tick any other kind there first. To show an ad you made, [book it](admin.md#book-an-ad-yourself).

A countdown isn't a kind of its own. It is [something four of the kinds can have](#words-for-set-days-and-a-countdown).

None of them sets a cookie for your readers. What each one costs in requests and database rows is in [Costs and limits](costs.md#what-each-kind-of-ad-uses).

## What they have in common

### Everyone can use them

Each kind has a list of what it needs so that someone who can't see it, or uses no mouse, gets as much of it as anyone. A picture needs a description, for example. An ad that lacks something can be saved, but doesn't run, and its screen says what is missing.

### Dark pages

An image ad, a banner and each card can have a second picture for pages that are dark. [How it is chosen](implementation.md#dark-pages).

### Videos, recordings and pictures

They come from the media library. **Upload a file** on a creative's screen opens it. A picture can be a PNG, JPEG, GIF, WebP or AVIF.

### How long the words can be

A sponsor's name and a link's text have up to 25 characters, a headline 90 and a message 140. The form says so beside each field.

## Text ad

For a sponsor with one good sentence. It is a line of words in the type of your page, and the cheapest ad there is. It needs the sponsor's name, a message, the link and its text. It has no picture, so it is there at once and reads well on any page.

## Image ad

For a sponsor with something to show: a picture beside words. It needs the sponsor's name, a headline, the link and its text, a picture and a description of it. A message and a small square icon are optional.

The picture is shown 1.91 to 1, so make it 1200 by 628 pixels. One of another shape still runs, but is cut at its edges, and its screen says so.

## Native ad

For a sponsor who wants to be read, not looked at: a sponsored item in a list of articles. It brings no box, no type and no colors, so it takes on those of the page around it. A few lines of CSS make it match the items beside it: [an example to copy](implementation.md#an-ad-in-a-list-of-articles).

It always says that it is sponsored. The label is the one part that a page's styles can't hide, and a screen reader says it before the ad. The more an ad looks like an article, the more readers depend on that. So do rules on advertising in many countries.

## Cards

For several products, or one thing from several sides. Each card has a picture, a few words and its own link.

1. Add a creative and choose **Cards** as its kind. The headline, link and image at the top are the first card.
2. Open **Card 2** and fill in its words, link, image and description. Go on up to **Card 6**. A card you leave empty isn't there.
3. Use pictures of the same shape, 1200 by 628 pixels. All cards are cut to it, so the row keeps one height.

The reader moves the row: by touch, with the keyboard, or with the two small buttons under it. It never moves by itself. A picture loads once its card comes into view.

A press on any card counts as one click of the ad. **What each card did**, on the creative's screen and on the sponsor's results page, says how often each was pressed. Someone who opens two cards counts once for each of them, and once for the ad, so the cards can add up to more than the ad's clicks.

## Coupon

For a shop with an offer: a code that readers can take along. Readers press **Copy code**, or mark the code themselves.

- **Last day of the code** is optional. The ad says it, and stops by itself once it is over.
- **Copied** is counted here, once for each time the ad was shown.
- **Redeemed** is something only the shop knows. The sponsor types it on the page of their booking, or you type it on the creative's screen. The results say who typed it and when, and never add it to what was counted.

## Poll

For a sponsor who wants readers to do something: one question. A reader presses an answer and sees how many in a hundred chose each.

- The headline is the question. Write the **answers** one on each line, two to five of them, with up to 40 characters each.
- The message is shown with the result, such as what the sponsor has to say about it.
- For a quiz, begin the right answer with a star: `* A bread knife`. Readers are told which one it is once they answered, not before.

Readers can only choose. Nobody can write anything. Only totals are kept, and nothing says who answered what, so whoever sees the ad again can answer again. The results say so: a poll is no survey, and its numbers are no proof of what people think.

The answers are counted by their place in the list. For another question, add a new creative, or the old numbers would stand beside new words.

## Video

For something that has to be seen moving. It is a short film in the browser's own player.

1. Make the film small: an MP4 or WebM of up to 5 MB. Ten seconds at 1280 by 720 fit in about 2 MB. MP4 with H.264 plays everywhere.
2. Upload it and its first picture under **Upload a file**.
3. Add a creative of the kind **Video** and choose both. Describe what the picture shows.
4. Paste the **captions**, up to 2,000 characters. Video tools export them as a WebVTT or SubRip file. If nothing is said in the film, turn on **Nothing is said in it** instead.

### Who starts it

The reader, unless you turn on **Videos begin by themselves** in the placement. Then a film starts without sound once half of it is in view, and stops when it leaves. Readers who asked their device for less motion or less data still get the first picture and start it themselves. What a reader stopped stays stopped.

### What it weighs

The placement's screen says how large the largest film booked there is. Where videos begin by themselves, nearly every showing loads the film, and readers pay for that with their data plan. A film of 5 MB that a thousand readers get in a day comes to 150 GB in a month. Cloudflare doesn't charge you for sending those bytes, but it counts each request, and a browser fetches a film in one to three.

### How often it was played

The number, on the creative's screen and on the sponsor's results page, counts readers who pressed play or turned on the sound, and those of them who got to the end. A film that began by itself isn't counted as played.

## Audio

For a voice or a sound, such as a podcast's trailer. It never starts by itself, and nothing of it is loaded before a reader presses play.

- Upload an MP3 or M4A of up to 5 MB. Thirty seconds come to about half a megabyte. Its length is read from the file.
- Write down **every word that is said**, up to 1,000 characters. Readers can open it under the player. Without it the ad doesn't run.

Plays are counted as they are for a video.

## Banner

For a sponsor who already has a banner. The picture is the whole ad, in a size that ad tools and sponsors know. It needs the picture, a description of it that says what its words say, and the link.

1. In the placement, under **Kinds of ad**, tick **Banner** and the sizes it takes. The common ones are 300 × 250, 336 × 280, 728 × 90, 970 × 90, 970 × 250, 300 × 600, 160 × 600, 320 × 50 and 320 × 100. Write any other under **Other sizes**.
2. Give the picture exactly that size, or twice as much both ways so that it is sharp on every screen. A picture of any other size doesn't show.

For a wide place on computers and a narrow one on phones, tick two sizes and book a banner of each. A page shows only those it has room for. [In an email](email-ads.md) a banner is the only kind there is.

## HTML ad

For a sponsor whose agency sends you a finished ad, or for another company's tag. It is a small page of its own, in a frame. It needs its HTML or a zip, a link, and a description of what it shows. [How links, sizes and tags work](implementation.md#html-ads) is in the guide for developers. One with another company's code [can wait for consent](consent.md).

## Words for set days, and a countdown

A text ad, an image ad, a native ad and a coupon can say something else from a day on, without anyone awake at midnight.

- **Change 1** to **Change 5** in the creative's form each have a day, and the words and image from that day on. What you leave empty stays as it was. The days are days in the website's time zone.
- **Countdown** needs three things. Write `{countdown}` in the headline or the message, such as "The sale ends {countdown}". Choose the last day. Then write what that text says once the day is over. Readers see "in 12 days", "tomorrow" and "today", in the language of the page.

Every change is checked before the ad runs, as the ad itself is, and the sponsor sees all of them on their page when they approve it. The preview link has one for each day something changes, and any other day works too: write it behind the link, such as `.2027-03-01`.

A page that stays open past midnight counts on by itself. The report says what the ad said on each day.

For a banner, make a creative for each stretch of days, and a flight for each with those days.

## What next

- [See every kind live](https://webmultipliers.github.io/emdash-flight-server/playground/gallery) before you decide.
- [Book the ad](admin.md#book-an-ad-yourself) you made.
- [For developers](implementation.md#how-an-ad-looks) says how to make ads look like the rest of your website.
