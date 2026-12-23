# Changelog

What each version changes for someone who runs a server, and anything to do after updating to it. The newest is first.

## 0.7.0

- **Sponsors are sold a share of voice.** A flight can have a part of the traffic, such as 25%, and gets that part of whatever views there are. Paid flights without one split what is left by weight, and house ads fill in when no one does. Exclusive is now simply 100%.
- **One draw decides.** Before, a higher tier or an ad aimed at a page knocked every other ad out. Now an ad aimed at one page shares it with those that run everywhere, unless it was sold all of it. "Test a request" shows each ad's chance.
- **Effective rates.** An order with a price and a last day shows what it came to per day, per 1,000 served, per 1,000 seen and per click so far.
- **A warning when more is sold than there is**, on the Overview and the order's and flight's own screens: voices that add up to more than 100%, or a sponsor left with nothing. It is only a warning. Any number of sponsors can split the same days.
- **Packages can sell a share of voice**, be for some pages only, or let the sponsor pick one page, such as one category for a month. The page for sponsors says when each package can start and refuses days that are sold, without saying to whom.
- An order, creative, placement or flight can no longer be saved through the tools with a made-up choice that kept Flight's screens from opening.
- After updating: if ads aimed at one page should have all of it, as before, give them a share of voice of 100. If Claude is connected, switch Agent access for Flight off and on again under Plugins, because its tools changed.

## 0.6.0

- **An email when a sponsor asks.** Every administrator gets one within a minute or so of a new request. It is off until the server can send email. The Requests screen says whether emails are on, and why one failed.
- After updating, only if you want these emails: follow [Emails about new requests](https://github.com/webmultipliers/freewp-flight-emdash/blob/main/README.md#emails-about-new-requests). It takes a sending domain in Cloudflare, or another mail service, and a build variable, `EMAIL_FROM`, for Cloudflare's. Check your domain's DMARC record first.

## 0.5.0

- **Sponsors can ask for a package by themselves.** Add a package under Packages, turn on "Page for sponsors" on the site's screen, and link to `/<site>/sponsor` from your website. What sponsors send waits under Requests, where you book it as a draft or decline it. The sponsor gets a private page with your answer and, later, the results. It is off for every site until you turn it on.
- After updating: if Claude is connected, switch Agent access for Flight off and on again under Plugins, because its tools changed.

## 0.4.0

- **Later versions come to your copy.** Once a day a workflow looks for a newer version and offers it as a pull request, merged with your own changes. The Overview says when there is one. [Updating](https://github.com/webmultipliers/freewp-flight-emdash/blob/main/docs/updating.md) explains it, and how to go back.
- This is the first numbered release. It includes the setup code that keeps a new server closed to strangers, and databases, storage and sessions that each installation makes for itself.
- **Fairer counts.** Everything about a showing counts on the day it was decided, and an ad counts as seen only with half of its area in view. A click in the first second no longer stops later ones from counting.
- Guesses at the setup code are limited to 10 a minute for each sender. A booking name can be used again after its order is deleted.
- The Overview says when counts were left out by the daily ceiling, or when there are more records of a kind than Flight reads.
