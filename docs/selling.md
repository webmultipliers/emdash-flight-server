# Selling to sponsors

A website can have a page where sponsors pick a package, write their ad and send it to you. They need no account, and nothing runs until you say so. It is off until you turn it on.

## Open the page

1. Under **Sales**, **Packages**, add what you offer: which placements or newsletter issues, for how many days, at what price.
2. Under **Inventory**, **Sites**, open your website, turn on **Page for sponsors** and save.
3. Link to the page from your website. Its address is `/<site>/sponsor`, and it is on the same screen.

There you can also choose a **Logo**, a **Color** for the buttons, and the terms a sponsor accepts before sending. What they agreed to is kept word for word, for you and on their private page.

## The media kit

Turning the page on also opens a media kit at the server's own address. It has your packages and when they are free, what an ad needs, and an ad to try in place on a computer and a phone. What a sponsor writes there goes along to the form. It says what your placements did lately only for packages where you turned that on.

With several sites, `/?site=<site>` is the address of each. While you are signed in, `/media-kit` shows what visitors see, and sites that aren't open yet.

## What happens to a request

1. **A sponsor sends it**, with a package, a first day and an ad. A package can take a picture too, up to 2 MB, for an image ad or a banner. They can't ask for days when the package's share of voice is already sold.
2. **It waits under Requests.** Its picture stays private until you book it. A request holds no days.
3. **You answer.** Press **Make it a draft booking**, and the sponsor, the ad, the order and its flights are made as a draft. It holds its days for 14 days, unless you choose otherwise. Or decline it. Then it is deleted after 90 days.
4. **They approve their ad** on their private page, or ask for a change. A change waits for you on the ad's screen and never goes live by itself. A missing yes stops nothing.
5. **They pay**, once you [connected Stripe](payments.md) or gave the order a **Payment link** to where you take payment, such as PayPal.
6. **You set the order to Authorized**, and the ad runs on its days. A package can also go live by itself [once it is paid](payments.md#goes-live-once-it-is-paid).

[Emails](emails.md) can tell you about new requests, and sponsors about each step.

## What a sponsor sees

Each order has two private links, also one you booked yourself. Whoever has a link can open it.

- **The booking page** shows where it stands, the ad, what is owed and the results. The link a sponsor got with their request becomes this one.
- **The results page** has only the numbers and the ad, so they can pass it on.

Neither shows a problem or another sponsor, and neither shows a share unless you turn that on for the order, [as below](#did-they-get-what-they-bought). On the order's screen you can copy either link, replace it or turn it off.

## Did they get what they bought?

The screen of an order and of a flight says so under **Did it get what it was sold?**, and **Sold and served** on the Reports screen says it for every booking on the days you choose. It compares two numbers:

- **Its part**: the share of the views it was sold, as it was on each day. If you changed the share, the days before keep the old one.
- **It got**: how much of what its placement was asked for it really had.

| Result | What it means |
| --- | --- |
| As sold | The two are as close as chance allows. Every view is drawn, so they are never exactly the same. |
| More than sold | Nobody else took the rest, so it had that too. |
| Less than sold | **Why** says what happened: a pause, a goal that was reached, more than 100% sold, a competitor on the page. |
| Can't be told | It is only for some pages, devices or countries, and requests are counted by placement, not by page. |
| Too few views yet | Under 50 requests, chance says more than any share. |

Only days that are over count, up to a year back. For a flight with hours of its own, its part is an estimate, because no two hours are as busy. Days when nobody asked for an ad are named, and don't count against the share. It never says how many views to expect.

**To show it to the sponsor**, turn on **Its results page shows the part of the views it was sold and got** on the order. Both of their pages then have the same numbers, with the reasons in words that name nobody else. It is off until you do.
