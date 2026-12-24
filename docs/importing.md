# Coming from another ad server

You can bring your sponsors, ads, orders and flights from the FreeWP Flight plugin for WordPress, or from Revive Adserver. You choose a file, look at what it would become, and import it if you like what you see. Your old server isn't touched, so it can go on showing ads until you are ready.

An administrator does this, in the admin under **Server**, **Backup**, with **Choose a file**.

## 1. Get the file

**The FreeWP Flight plugin.** In WordPress, open **Tools**, **Export**. Choose **All content**, not only one kind, because the pictures and page addresses are needed too. Press **Download Export File**. It is an `.xml` file.

**Revive Adserver.** You need a copy of its database as SQL. In phpMyAdmin, which most hosts have, open Revive's database, press **Export** and choose **SQL**. Or run this where the database is:

```bash
mysqldump --no-tablespaces your_database rv_clients rv_campaigns rv_banners rv_zones rv_affiliates rv_ad_zone_assoc rv_acls > revive.sql
```

Your tables may start with something other than `rv_`. A copy of the whole database works too: only these seven tables are read, and nothing of the rest is kept. Leave out the big ones whose names start with `data_`, or the file may be over the limit of 20 MB.

If the file is compressed (`.gz` or `.zip`), unpack it first.

## 2. Look at what it becomes

After the file is read, the Backup screen starts with what would come. Nothing is imported yet.

- Check the time zone, because days in an ad server start and end in one. For Revive, also write the currency of your prices and where its pictures are. That is the address of its images folder, such as `https://ads.example.com/www/images`. Press **Show it with these**.
- **What doesn't come, or comes changed** lists everything that is different, and why.
- **What you have already** lists what is used as it is: a site with the same domain, a placement of it with the same key, and a sponsor with the same name. None of them is changed.

A file nobody imports is forgotten after a week.

## 3. Import it

Press **Import this**. All of it comes, or nothing does.

- **Nothing goes live.** Orders that were running or paused come as drafts. Open each one and choose Authorized when it should run here. Before that, end it on the old server, so readers don't see it twice.
- Completed and cancelled orders come as they are.
- Pictures are copied from your old server, 20 at a time. If there are more, press **Copy more pictures** until they are all here, before you turn the old server off.
- No sponsor is emailed about it.

Then put this server's script on your website, as in [From nothing to a sold ad](start.md#2-connect-your-website). A placement's key is what its slot on the page names.

## 4. Undo it

**Undo this import**, on the same screen, deletes every record it made, and the pictures it copied. It works until an ad of it was counted, a payment was recorded, or something you made uses one of its records. Then nothing is deleted, and the message says what is in the way.

## What becomes what

| FreeWP Flight | Revive | Here |
| --- | --- | --- |
| The website | Website | Site |
| Zone | Zone for banners or text | Placement |
| Sponsor | Advertiser | Sponsor |
| Creative | Banner that is a picture or text | Creative |
| Order | Campaign | Order |
| Flight | The banners of a campaign linked to one zone | Flight, whose ads take turns |

## What can't come

- **What was counted.** Impressions and clicks stay in the old server. Keep its last reports.
- **Ads made of HTML or a script**, and FreeWP Flight's custom creatives. An import brings only pictures and text. Add these yourself afterwards, as [HTML ads](implementation.md#html-ads).
- **Limits it doesn't have**: how often one reader sees an ad, which needs a cookie, a number of ads a day, and Revive's delivery rules. A flight that had one comes turned off, and the list says which limit it was. Set what fits, such as its countries or pages, and turn it on.
- **Prices for each click, sale or thousand views without a number.** There is no total to bring. Write what you agreed on the order.
- **Zones for pop-ups, emails and videos.**
- **Pictures inside Revive's database.** Upload those yourself.

Flights for a WordPress category or tag need the page to say which one it is, such as `category:news`. On WordPress, [the snippet](wordpress.md) does that. Elsewhere, [the guide for developers](implementation.md#targeting) shows how.
