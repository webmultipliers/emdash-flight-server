# Using your own domain

A sponsor who is about to pay you looks at the address. Your server comes with one that ends in `workers.dev`. It works, and you can keep it. With your own domain it is something like `sponsors.example.com`, which says who you are.

The easiest time is before you sign in to a new server for the first time. Later works too, and takes a few more steps.

**What was tried:** moving a running server and giving each website its own address were tried on a computer with two addresses, not yet on Cloudflare. The rule that slows down a flood follows Cloudflare's documentation, and wasn't tried on a server.

## What you get

- **Sponsors see your name** on your page about advertising, the booking pages, their results and the links in your emails.
- **The links are yours.** If you ever [move to a new server](backup.md#making-a-server-from-a-backup), the domain can move with you, and the scripts and links go on working.
- **It is meant for this.** Cloudflare recommends a domain for anything that matters to you, and [describes `workers.dev`](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) as one for personal projects.
- **Fewer readers without ads, perhaps.** Some blocking rules only stop what comes from another domain than the page. An address under your website's own domain isn't that. It is no way around ad blockers.

It changes nothing about what an ad costs you.

## What you need

A domain that uses Cloudflare's DNS, in the same Cloudflare account as your server. If yours is somewhere else, [add it to Cloudflare](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/) first. DNS is what tells browsers and mail where a domain lives. Adding it moves the DNS of the whole domain, its website and email too, so check that every record came along.

Choose a name that ad blockers leave alone. Common lists stop every address that starts with `ads.`, `adserver.`, `adsrv.`, `adv.`, `advert.`, `affiliate.`, `banner.` or `promo.`, and `adverts.`, `affiliates.` and `banners.` too. `sponsors.example.com` is a good one.

## Add it

1. In Cloudflare, open your Worker, then Settings, Domains & Routes, and choose **Add**, **Custom Domain**.
2. Type the whole name, such as `sponsors.example.com`. If it already has a CNAME record, Cloudflare refuses it until you delete that record. Check first that nothing uses it.
3. Cloudflare makes the DNS record and the certificate. Open `/_emdash/admin` at the new address: once you see your server, it is ready.

**On a new server, do this first**, then enter the setup code and make your sign-in at the new address. You are done.

## Move a server that already runs

Nothing stops when you add a domain: the server answers at both addresses. The **Site URL** says which one is the main one. Leave the old one on, and you can take your time with the rest.

The first two steps were tried on December 24, 2026, with EmDash 1.8.0 on a computer with two addresses, not yet on Cloudflare.

1. In the admin at the old address, open Settings, General. Beside **Site URL**, press **Change domain**, enter the new one and press **Check and switch**. The check can fail although the domain works, because a Worker can't always reach itself. If your server opens at the new address in your browser, press **Use … anyway**.
2. On the same page, press **Continue on** your new address. It signs you in there once, within 5 minutes. Add a passkey: the one you have works only at the old address.
3. Open the Overview once. From then on, emails and every script and link you copy from the admin have the new address, also when someone opens the admin at the old one. There the Overview says that the server has moved, with a link to the new address.
4. Go through the list below.

| What | What to do |
| --- | --- |
| The script on your websites | Nothing at once: it goes on working. Copy the new one when it suits you. If a page has a content security policy, add the new address to it first |
| Links you sent to sponsors, and tracked links in posts and episodes | Nothing. They work for as long as the old address does |
| Emails that already wait to be sent | They keep the old address, which works too |
| "Advertise here" ads | They lead to the old address. Change the link of each one |
| People who help you in the admin | Each needs a passkey at the new address. With [emails](emails.md) set up, they sign in there with a link by email and add one. An administrator can also do step 2. Anyone else goes on at the old address until emails work |
| [Sponsors who sign in](bookings.md#let-a-sponsor-or-an-agency-sign-in) | Make each account a new link, at the new address |
| [AI apps](ai.md) you connected | They go on at the old address. To move one, add it again with the new address |
| [Spreadsheets and other tools](connections.md) that read your numbers | The same: they go on, and you can change the address in them |

## Leave the old address on

Emails stay in people's mailboxes, and their links have the old address. Turned off, they lead nowhere, and a website that still has the old script shows no ads. It costs nothing to keep.

Turning it off in Cloudflare doesn't last either: the next update turns it on again.

**If you add the domain to `cloudflare.config.ts` instead** of in Cloudflare, write `workersDev: true` beside `domains`. Without it, the deploy turns the old address off. A domain you added in Cloudflare needs no line there, and stays through updates.

## Slow down a flood

A domain on Cloudflare's free plan gets [one rate limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/). With it, Cloudflare stops an address that asks too often before your server is asked, so what is stopped isn't one of the requests you have or pay for.

1. In Cloudflare, open your domain, then **Security rules**, and choose **Create rule**, **Rate limiting rules**.
2. Give it a name, and set the field **URI Path**, the operator **starts with** and the value `/v1/`.
3. Let it count by **IP**, and enter 500 requests in 10 seconds. An office or a school can have one address for everybody, and the server itself allows a network that many.
4. Choose **Block**, for 10 seconds, and press **Deploy**.

It slows a flood down and doesn't end one. Whoever is blocked can go on after 10 seconds, and [Cloudflare's data centers count by themselves](https://developers.cloudflare.com/waf/rate-limiting-rules/request-rate/). It also stops nothing at your old `workers.dev` address. These steps follow Cloudflare's documentation of December 2026 and weren't tried on a server.

## Several websites

One server can have several addresses, and each website can have its own: sponsors of one see `sponsors.one.com`, and sponsors of the other `sponsors.two.com`.

1. In Cloudflare, add each address to your Worker, as [above](#add-it). Each has to be under a domain in the same Cloudflare account.
2. In the admin, under **Inventory**, **Sites**, open a website. Under **Settings**, **Selling**, write its address under **Address of its own** and save. The admin says whether that address leads to this server. **Check that it leads here**, under **For sponsors**, asks again.

What it changes:

- **Emails to that website's sponsors, its script and every link the admin gives you for it** have its address.
- **The address itself is that website's media kit.** It has no link to your other websites or to your admin, and their pages for sponsors aren't found there.
- **What is out already goes on working.** Private links, tracked links and scripts open at every address your server has.
- **An order for several websites** uses the server's main address.
- **The admin stays at the main address**, and so do [sponsors who sign in](bookings.md#let-a-sponsor-or-an-agency-sign-in): a passkey works at one address only, and an agency can sponsor several of your websites. Whoever opens either at a website's address is sent to the main one. A passkey that a sponsor made at that address before it was the website's own doesn't work any more: make their account a new link.

"Advertise here" ads that you made before go on leading to the old address, which works. To change one, edit its link.

A website without an address of its own uses the main one, as before. Two websites can't share one, and neither the website's own domain nor the main address can be chosen. Tried in December 2026 on a computer, with two addresses, not yet on Cloudflare.

## What next

- [Emails](emails.md) can come from the same domain.
- [Backing up and moving a server](backup.md) is for moving to another server, not only another address.
