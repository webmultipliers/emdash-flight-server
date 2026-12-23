# Changelog

What each version changes for someone who runs a server, and anything to do after updating to it. The newest is first.

## 0.7.0

- **Room for more ads on the same Cloudflare plan.** An ad that is seen now takes two requests after the script instead of three, and writes four database rows instead of eight. By Cloudflare's published limits, that is about 25,000 ads a day on the free plan, twice as many as before, and about 3.3 million a month on the $5 plan. [What it costs](https://github.com/webmultipliers/freewp-flight-emdash/blob/main/README.md#what-it-costs) has the numbers, and how to set a spending limit.
- An ad counts as served together with being seen, when it leaves the page, or after 30 seconds, whichever comes first. So served can show up in the reports up to half a minute later than before. A browser that crashes in that time isn't counted.
- Flights that have ended no longer slow down a request for an ad.
- Cloudflare no longer keeps a log of every request, which it bills by size. Errors are still logged.
- No more than 10,000 refused counts of one kind are tallied for a flight in a day, instead of 100,000, so a flood can't use up a free plan's day by itself.
- For ads on a reader's screen during the update, a view or click after it may not be counted.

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
