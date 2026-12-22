# Changelog

What each version changes for someone who runs a server, and anything to do after updating to it. The newest is first.

## 0.5.0

- **Sponsors can ask for a package by themselves.** Add a package under Packages, turn on "Page for sponsors" on the site's screen, and link to `/<site>/sponsor` from your website. What sponsors send waits under Requests, where you book it as a draft or decline it. The sponsor gets a private page with your answer and, later, the results. It is off for every site until you turn it on.
- After updating: if Claude is connected, switch Agent access for Flight off and on again under Plugins, because its tools changed.

## 0.4.0

- **Later versions come to your copy.** Once a day a workflow looks for a newer version and offers it as a pull request, merged with your own changes. The Overview says when there is one. [Updating](https://github.com/webmultipliers/freewp-flight-emdash/blob/main/docs/updating.md) explains it, and how to go back.
- This is the first numbered release. It includes the setup code that keeps a new server closed to strangers, and databases, storage and sessions that each installation makes for itself.
- **Fairer counts.** Everything about a showing counts on the day it was decided, and an ad counts as seen only with half of its area in view. A click in the first second no longer stops later ones from counting.
- Guesses at the setup code are limited to 10 a minute for each sender. A booking name can be used again after its order is deleted.
- The Overview says when counts were left out by the daily ceiling, or when there are more records of a kind than Flight reads.
