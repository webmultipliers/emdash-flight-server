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

- a new request, and a sponsor's answer about their ad;
- an ad that should run and doesn't, and when it is put right;
- a website or placement that stopped asking for ads;
- an order that ends within two weeks, and a sponsor whose time to [renew first](selling.md#let-a-sponsor-renew-first) is over;
- a payment through Stripe, a dispute, or Stripe refusing your key;
- a connected tool that couldn't be reached for two days;
- an email to a sponsor that couldn't be sent;
- an update that installed by itself.

On Mondays comes a summary of what waits for you, if anything does. It names the prospects to follow up with that week.

## Emails to sponsors

A site emails its sponsors only once you turn on **Emails to sponsors** on the site's screen, under **Inventory**, **Sites**. There you also give the address their answers go to. Without it, nothing is sent.

- **What they get**: their request was accepted or declined, their ad waits for a yes, a payment is due within a week or late, on [the days you choose](payments.md#follow-up-on-late-payments), an [invoice](accounting.md#invoices) you wrote, their ad is live, and they can renew before anyone else gets the days after theirs.
- **Who sends it**: you, after reading each one under **Sales**, **Emails**, or the server by itself, half an hour after writing it.
- **Results** are chosen on each order: every week, every month or once at the end. They go by themselves, also when the rest is off, and the weekly and monthly ones have a link that stops them. The site still needs an address for answers.
- **Who they are from**: "EmDash Flight Server", unless you add a build variable `EMAIL_NAME` with a name of your own.

An email that can't be sent is tried again, and then the administrators are told. One that comes back later isn't noticed: the next one to that address is refused, and the Emails screen says why.
