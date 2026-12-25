# Emails

The server can email two groups: you and the other administrators, when something needs you, and your sponsors, about their orders. Both are off until you set up a mail service.

Without emails, look at the Overview now and then. It always shows what needs you.

## Turn emails on

1. In Cloudflare, open Compute, Email Service, Email Sending, and choose **Onboard Domain**. The domain has to use Cloudflare's DNS. Look at the records before you agree: if the domain has no DMARC record, Cloudflare adds one that tells mail servers to reject any mail from it that isn't authenticated. Other services that send from that domain need to be authenticated first.
2. In the Worker, open Settings, Build, Variables and secrets, and add `EMAIL_FROM` with an address on that domain, such as `ads@example.com`. It is a build variable, not a runtime one.
3. Deploy again, then send yourself a test under Settings, Email in the admin.

Sending to people outside your Cloudflare account needs the Workers Paid plan. Any other mail service works too, through EmDash's SMTP settings or an EmDash email plugin. With emails on, EmDash can also send invitations and sign-in links.

## What administrators get

Every administrator gets an email about:

- a new request, a sponsor's answer about their ad, and that they wrote something [under it](selling.md#versions-of-an-ad-and-the-talk-about-it);
- a sponsor who changed a running order, or asks to, or sent [another picture](selling.md#changes-while-an-ad-runs);
- an ad that should run and doesn't, and when it is put right;
- a website or placement that stopped asking for ads;
- a [Cloudflare limit](costs.md#hear-about-it-before-a-limit) that is nearly used up, before the ads stop or cost more;
- a placement that suddenly gets [far more traffic than usual](#when-traffic-jumps);
- an ad that was needed by a day that is over, and still lacks something;
- an order that ends within two weeks, and a sponsor whose time to [renew first](selling.md#let-a-sponsor-renew-first) is over;
- a payment through Stripe, a dispute, or Stripe refusing your key;
- a connected tool that couldn't be reached for two days;
- an email to a sponsor that couldn't be sent;
- something the server does by itself that hasn't worked for two hours, such as looking for payments or deleting what is old, and when it works again. The Overview says what went wrong;
- an update that installed by itself.

On Mondays comes a summary of what waits for you, if anything does. It names the prospects to follow up with that week.

### When traffic jumps

Once an hour the server compares how often each placement was asked for with the last seven days. When it was at least 500 times, and five times as much as an hour like that has had, you get one email with both numbers. It comes once, however long the rush lasts, and again only after a whole day without one.

The reason can be a popular article, or a program that calls itself a browser. The server can't tell, so it pauses nothing and counts everything. Look at **Reports**: where many ads are served and hardly any are seen or clicked, they were probably no readers. Then pause the orders there until it is over.

You get no email about a placement that is newer than a week, or that had fewer than 20 requests on one of those days: nothing says what is usual there.

## Emails to sponsors

A site emails its sponsors only once you turn on **Emails to sponsors** on the site's screen, under **Inventory**, **Sites**, in its **Settings**. There you also give the address their answers go to. Without it, nothing is sent.

- **What they get**: their request was accepted or declined, their ad waits for a yes, you wrote something under their ad or answered a change they asked for, a [change to their booking](selling.md#changes-while-an-ad-runs) was made or answered, something is still missing three days before [the day their ad is needed](selling.md#what-an-ad-still-needs), a payment is due within a week or late, on [the days you choose](payments.md#follow-up-on-late-payments), an [invoice](accounting.md#invoices) you wrote, their ad is live, and they can renew before anyone else gets the days after theirs.
- **Who sends it**: you, after reading each one under **Sales**, **Emails**, or the server by itself, half an hour after writing it.
- **Who gets each one**: the first contact of the sponsor, until you say who looks after what. See [the right person](#send-each-email-to-the-right-person).
- **Results** are chosen on each order: every week, every month or once at the end. They go by themselves, also when the rest is off, and the weekly and monthly ones have a link that stops them. The site still needs an address for answers.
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

An email that can't be sent is tried again, and then the administrators are told. One that comes back later isn't noticed: the next one to that address is refused, and the Emails screen says why.
