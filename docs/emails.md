# Emails

You shouldn't have to open the admin every day to find out that a sponsor wrote. The server can email you when something needs you, and your sponsors about their bookings. Both are off until you set up a mail service.

Sending through Cloudflare was built from its documentation and is [not yet tried for real](../README.md#what-hasnt-been-proven-yet). Send yourself the test in step 3 before you count on it.

Without emails, look at the Overview now and then. It always shows what needs you.

## Turn emails on

1. In Cloudflare, open Compute, Email Service, Email Sending, and choose **Onboard Domain**. The domain has to use Cloudflare's DNS. Look at the records before you agree: if the domain has no DMARC record, Cloudflare adds one that tells mail servers to reject any mail from it that isn't authenticated. Other services that send from that domain need to be authenticated first.
2. In the Worker, open Settings, Build, Variables and secrets, and add `EMAIL_FROM` with an address on that domain, such as `ads@example.com`. It is a build variable, not a runtime one.
3. Put it online again with a new deploy, then send yourself a test under Settings, Email in the admin.

Sending to people outside your Cloudflare account needs the Workers Paid plan. Any other mail service works too, through EmDash's SMTP settings or an EmDash email plugin. With emails on, EmDash can also send invitations and sign-in links.

## What administrators get

Every administrator gets an email when one of these happens.

### Requests and sponsors

- a new request, a sponsor's answer about their ad, and that they wrote something [under it](bookings.md#versions-of-an-ad-and-the-talk-about-it);
- a sponsor who accepted an [insertion order](selling.md#have-a-sponsor-accept-an-insertion-order), said yes or no to a [public page of their results](bookings.md#show-others-how-an-ad-did) or took it down, or stopped their results by email;
- days that somebody [waits for](selling.md#when-the-days-are-taken) and that are free now;
- a sponsor's [account](bookings.md#let-a-sponsor-or-an-agency-sign-in) that was opened with its link, or got another passkey;
- a sponsor who changed a running order, or asks to, or sent [another picture](bookings.md#changes-while-an-ad-runs);
- an ad that was needed by a day that is over, and still lacks something;
- an order that ends within two weeks, and a sponsor whose time to [renew first](bookings.md#let-a-sponsor-renew-first) is over.

### Ads and websites

- an ad that [a reader reported](implementation.md#readers-can-ask-why-they-see-an-ad), once a day for a flight;
- an ad that should run and doesn't, and when it is put right;
- an ad that runs and has lost [a picture or a file](bookings.md#what-the-server-looks-at-each-day), and when nothing is missing any more;
- an ad whose link leads to [a dead page](bookings.md#what-the-server-looks-at-each-day), and when that is over;
- a website or placement that stopped asking for ads;
- a placement that suddenly gets [far more traffic than usual](#when-traffic-jumps);
- a placement whose ads are served and [hardly seen any more](#when-ads-are-no-longer-seen), and when they are again.

### Money

- a payment through Stripe, one that didn't arrive, a refund that didn't go through, a dispute, or an order that can't be paid, such as when Stripe refuses your key;
- a payment that is late, after [the days you choose](payments.md#follow-up-on-late-payments).

### The server itself

- a [Cloudflare limit](costs.md#hear-about-it-before-a-limit) that is nearly used up, before the ads stop or cost more;
- a connected tool that couldn't be reached for two days;
- an email to a sponsor that waits for you to read it, couldn't be sent, or [came back](#hear-about-an-email-that-comes-back);
- something the server does by itself that hasn't worked for two hours, such as looking for payments or deleting what is old, and when it works again. The Overview says what went wrong;
- many answers that failed within an hour, such as when a limit of your Cloudflare plan was reached or Cloudflare has an outage, and once it is over. That counts ads, your sponsors’ pages, the admin and AI apps. The Overview says how many failed in the last 24 hours;
- an update that installed by itself;
- an update that turned [your AI app’s tools](ai.md#if-its-tools-are-gone) off, until you allow them again. The Overview says so too.

### Every Monday

You get a summary of what waits for you, if anything does. It names the prospects to follow up with that week.

### When traffic jumps

Once an hour the server compares how often each placement was asked for with the last seven days. When it was at least 500 times, and five times as much as an hour like that has had, you get one email with both numbers. It comes once, however long the rush lasts, and again only after a whole day without one.

The reason can be a popular article, or a program that calls itself a browser. The server can't tell, so it pauses nothing and counts everything. Look at **Reports**: where many ads are served and hardly any are seen or clicked, they were probably no readers. Then pause the orders there until it is over.

You get no email about a placement that is newer than a week, or that had fewer than 20 requests on one of those days: nothing says what is usual there.

### When ads are no longer seen

A new theme can push a slot far down the page, hide it or cover it. Its ads are still served, and nobody sees them. So once a day the server looks at what part of a placement's ads was seen, and compares it with the same placement's last four weeks. When it falls to under half of that, such as from 60% to 4%, you get one email with both numbers and the day it began. You get one more when it is right again.

Programs that call themselves browsers can look the same: they ask for many ads and see none. The email names both reasons, because the server can't tell them apart. Open a page with that slot first, on a phone too.

You get no email about a placement that served fewer than 200 ads in the last three days, or that hasn't been in use for a week: then a few readers more or less change the number by themselves. Nothing is paused.

## Emails to sponsors

A sponsor who hears from you at the right moment has fewer questions. A site emails its sponsors only once you turn on **Emails to sponsors** on the site's screen, under **Inventory**, **Sites**, in its **Settings**. There you also give the address their answers go to. Without it, nothing is sent.

- **What they get about their booking**: their request was accepted or declined, a [change to their booking](bookings.md#changes-while-an-ad-runs) was made or answered, and they can renew before anyone else gets the days after theirs.
- **About their ad**: it waits for a yes, you wrote something under it or answered a change they asked for, something is still missing three days before [the day it is needed](bookings.md#what-an-ad-still-needs), and it is live.
- **About money**: a payment is due within a week, or late, on [the days you choose](payments.md#follow-up-on-late-payments), and an [invoice](accounting.md#invoices) you wrote.
- **Who sends it**: you, after reading each one under **Sales**, **Emails**, or the server by itself, half an hour after writing it.
- **Who gets each one**: the first contact of the sponsor, until you say who looks after what. See [the right person](#send-each-email-to-the-right-person).
- **Their results** are chosen on each order: every week, every month or once at the end. They go by themselves, also when the rest is off, and the weekly and monthly ones have a link that stops them. The site still needs an address for answers.
- **Who they are from**: "EmDash Flight Server", unless you add a build variable `EMAIL_NAME` with a name of your own.

### Send each email to the right person

On the sponsor's screen, write what someone looks after behind their name, in square brackets:

```text
ada@example.com Ada, marketing [ads, results]
accounts@example.com Accounts [billing]
sam@example.com Sam, owner
```

- `billing`: payments that are due or late, and invoices.
- `ads`: their ad waits for a yes or still needs something, there is news about it, and it is live.
- `results`: how the ad did.

Someone without brackets, such as Sam, gets all of these. Once somebody has a word in brackets, an email that is for nobody goes to every contact, and time to renew goes to those without brackets, or to everyone. An answer to a request goes to whoever sent it. An email goes to five people at most, and they see each other's addresses. The contacts' table says who gets what.

An email that can't be sent is tried again, and then the administrators are told. One that was sent can still come back later: [let Cloudflare tell the server](#hear-about-an-email-that-comes-back).

## Hear about an email that comes back

This part is optional. A mail server can take minutes or days to say that an address doesn't exist. Cloudflare can pass that on to your server through a queue, a waiting line for messages. Then the **Emails** screen shows such an email as **Came back** with the reason, also when somebody marked it as spam, and the administrators get one email about it. You can send it again from there, to another address.

It is only for emails to sponsors that Cloudflare sends, so not for EmDash's SMTP settings or another mail service. Without it everything else works, but the server doesn't notice: the next email to that address is refused, and the Emails screen says why.

1. In Cloudflare, open **Queues** and create a queue. Name it, for example, `ad-server-emails`.
2. Open the queue, choose **Subscriptions**, **Subscribe to events**, and Email Sending as the source with the domain your emails come from. Choose the events `message.bounced` and `message.complained`.
3. In the Worker, open Settings, Build, Variables and secrets, and add `EMAIL_QUEUE` with the queue's name. It is a build variable, like `EMAIL_FROM`.
4. Deploy again. The queue has to be there before, or the deploy stops and says so.

To try it, send an email to an address on your own domain that doesn't exist. It costs next to nothing: three queue operations for each email that comes back, of [10,000 a day that are free](https://developers.cloudflare.com/queues/platform/pricing/).

## What next

- [Running a booking](bookings.md) has the steps these emails are about.
- [Ads in your emails](email-ads.md) is something else: selling ads in a newsletter you send yourself.
- [Privacy](privacy.md#your-sponsors) says how long an email is kept here.
