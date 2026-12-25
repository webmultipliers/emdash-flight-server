# The kinds of ad

What each kind of ad is good for, what it needs, and what you see of it afterwards. You choose the kind when you add a creative. A placement shows only the kinds that are ticked under **Kinds of ad** in its settings, and a new one starts with text ads and image ads, so tick a new kind there first.

The [playground](https://webmultipliers.github.io/emdash-flight-server/playground/#ads) shows every kind, on a light page and on a dark one.

| Kind | What a reader sees | In a newsletter |
| --- | --- | --- |
| **Text ad** | The sponsor's name, a message and a link | The same |
| **Image ad** | A picture beside a headline, a message and a link | The same, with the picture on top |
| **Cards** | Two to six pictures to go through, each with its own link | The first card |
| **Banner** | A picture in a fixed size | The picture |
| **HTML ad** | A small page of its own, in a frame | The picture you chose for it |

None of them sets a cookie. What each one costs in requests and database rows is in [Costs and limits](costs.md#what-each-kind-of-ad-uses).

**What everyone can use.** Each kind has a list of what it needs so that someone who can't see it, or uses no mouse, gets as much of it as anyone. A picture needs a description, for example. An ad that lacks something can be saved, but doesn't run, and its screen says what is missing.

**Dark pages.** An image ad, a banner and each card can have a second picture for pages that are dark. [How it is chosen](implementation.md#dark-pages).

**Newsletters.** Nothing moves in an email, and nothing can be counted there but clicks. So every kind has something that stands for it, and [the block to paste](selling.md) has it already.

## Cards

For several products, or one thing from several sides. Each card has a picture, a few words and its own link.

1. Add a creative and choose **Cards** as its kind. The headline, link and image at the top are the first card.
2. Open **Card 2** and fill in its words, link, image and description. Go on up to **Card 6**. A card you leave empty isn't there.
3. Use pictures of the same shape, 1200 by 628 pixels. All cards are cut to it, so the row keeps one height.

The reader moves the row: by touch, with the keyboard, or with the two small buttons under it. It never moves by itself. A picture loads once its card comes into view.

A press on any card counts as one click of the ad. **What each card did**, on the creative's screen and on the sponsor's results page, says how often each was pressed. Someone who opens two cards counts once for each of them, and once for the ad, so the cards can add up to more than the ad's clicks.
