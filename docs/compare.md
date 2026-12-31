# Compared with Sponsy, Broadstreet and Revive Adserver

If you sell sponsorships today, you may do it in one program and show the ads with another, with a spreadsheet between them. Flight does both, in your own account. That isn't the best choice for everyone, and this page says when one of three others is.

We looked at their own pages on **December 24, 2026**, for AI assistants on December 26, and at Sponsy's again on December 31. Each claim about them links to where it says so. We haven't used their paid plans. Products change, so read theirs before you decide, and [tell us](https://github.com/webmultipliers/emdash-flight-server/issues) if something here is wrong.

## In short

| What to compare | Flight | Sponsy | Broadstreet | Revive Adserver |
| --- | --- | --- | --- | --- |
| Made for | Websites that sell to their own sponsors, one or [a whole network](network.md) | [Newsletters and media companies](https://www.getsponsy.com/) that sell and organize sponsorships | [Local and B2B publishers](https://broadstreetads.com/) who sell to their own clients | [Anyone who runs an ad server](https://github.com/revive-adserver/revive-adserver), also with ad networks |
| Puts ads on your website | Yes | Not by itself. It [reads numbers from Google Ad Manager, and makes draft orders there](https://getsponsy.com/docs/placement-metrics-sources), which is in beta | Yes | Yes |
| Takes a sponsor from asking to paying | Yes | [Yes](https://www.getsponsy.com/features/storefront) | We found nothing that says so | We found nothing that says so |
| Lets an AI assistant work in it | [Yes](ai.md), any that speaks MCP, with tools of its own for nearly everything in the admin | [Yes](https://getsponsy.com/docs/sponsy-mcp), any that speaks MCP. On the free plan it only reads | We found nothing that says so | We found nothing that says so |
| Who runs it | You, on Cloudflare | They do | They do | You, or [they do](https://www.revive-adserver.net/faq/) |
| Costs | The software is free. [Cloudflare](costs.md) is free to try, or from $5 a month | [Free with $5 for each booked slot after 5, or from $49 a month](https://www.getsponsy.com/pricing) | [From $299 a month](https://broadstreetads.com/pricing/) | The software is free, and you pay for a server. Hosted by them, [from $10 a month](https://www.revive-adserver.net/faq/) |
| Its code | Open, MIT | Not open | Not open | [Open, GPL](https://github.com/revive-adserver/revive-adserver) |

## Sponsy

[Sponsy](https://www.getsponsy.com/) is a calendar, a list of customers and a workflow for sponsorships, above all in newsletters.

- **Better at:** newsletters and teams. It [connects to more than twenty email services](https://www.getsponsy.com/integrations), such as beehiiv, Kit and Mailchimp, and brings in their numbers by itself. Flight shows [picture ads in an email](email-ads.md), but connects to no email service. Sponsy also connects to HubSpot and Pipedrive, and has reminders and tasks for a sales team.
- **What you would miss there:** the ads on your website. You would need an ad server next to it.
- **Choose it when** newsletters are most of what you sell, or several people sell and prepare them together.

## Broadstreet

[Broadstreet](https://broadstreetads.com/) is an ad server for publishers with local or trade advertisers, with people who help you.

- **Better at:** ads that look like something, and help. It has [many ready-made ad formats](https://information.broadstreetads.com/), and its people [plan your move, train you and stay for questions](https://broadstreetads.com/). Its ads can also go [in a newsletter through a fixed code](https://information.broadstreetads.com/zones-in-email-newsletters/) that you paste once. Flight does that too, [with pictures only](email-ads.md).
- **What you would miss there:** running it yourself, and its code. We also found nothing on its pages about sponsors who book and pay by themselves. Ask them, because most of it is behind a demo.
- **Choose it when** you want a company to call, you have a sales team, and $299 a month or more is worth that.

## Revive Adserver

[Revive Adserver](https://www.revive-adserver.com/) is an open source ad server with a long history. Version 6 [came out in October 2025](https://www.aquaplatform.com/?p=48081).

- **Better at:** what an ad server for every purpose does. It can [limit how often one visitor sees an ad](https://www.revive-adserver.com/?p=126), which needs a cookie, and [shows ads in apps and video players](https://limswiki.org/index.php/Revive_Adserver). It runs on any server with [PHP and MySQL or PostgreSQL](https://www.revive-adserver.com/?p=126), so not only on Cloudflare. Many people know it.
- **What you would miss there:** the sale. We found nothing about packages, sponsors' requests, prices or payments. You would sell somewhere else, and type in what you sold.
- **Choose it when** you show ads from networks, need those limits, or don't want to depend on Cloudflare. If you have one and want to change, Flight [reads its records](importing.md), and can [write yours for it](importing.md#leaving-for-revive-adserver).

## Flight

**What is different:** nobody types a sale in twice. A sponsor picks a package on your page, you accept it, they pay into your own Stripe account, and Flight shows their ad on its days. If you sold a quarter of the views, the report says whether the ad got them. The software and the records are yours, and there is no fee for each sale. With several websites, one package can be [on some or on all of them](network.md#sell-a-package-for-several-websites), as one booking with one invoice.

**What you give up:**

- Nobody runs it for you. You need a Cloudflare and a GitHub account, and you install updates or let them install themselves. Help is [on GitHub](https://github.com/webmultipliers/emdash-flight-server/issues).
- It connects to no ad network or exchange. You can paste a network's tag for the places nobody bought, and its earnings stay in the network's own reports.
- Your readers aren't followed, so the same reader may see the same ad more than once, and you can't set a limit.
- Its admin is in English only. What your sponsors read can be in [English, Spanish or Arabic](selling.md#speak-your-sponsors-language).

**About privacy:** the server sets no cookies for your readers, and counts totals, not people. Only an HTML ad can hold another company's code, and that company then learns that somebody is there. [Privacy](privacy.md) has the details.

**Choose it when** you sell to your own sponsors, your website is what you sell, and you would rather own the program than rent it.

## What next

- [The tour](https://webmultipliers.github.io/emdash-flight-server/tour) follows one booking from the offer to the invoice.
- [The playground](https://webmultipliers.github.io/emdash-flight-server/playground/) lets you book an ad and watch a day of readers.
- [From nothing to a sold ad](start.md) has the steps to install it.
