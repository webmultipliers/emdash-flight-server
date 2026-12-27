# Bringing your bookings here

You don't have to start over, or type in what you already sold. Bring your bookings from [a spreadsheet](#from-a-spreadsheet), or your sponsors, ads, orders and flights [from Google Ad Manager](#from-google-ad-manager) or [Revive Adserver](#from-revive-adserver). From [Paved](#from-paved) come your sponsors. You choose a file, look at what it would become, and import it if you like what you see. Nothing goes live by itself.

**What was tried:** the parts for Google Ad Manager and Paved were made from what those companies document, and not tried with a real account. The file for leaving to Revive wasn't tried in a running Revive. So read closely what a file would become before you import it.

An administrator does this, in the admin under **Server**, **Backup**, with **Choose a file**. The same screen has a file for [leaving for Revive](#leaving-for-revive-adserver).

## From a spreadsheet

It takes any spreadsheet with a row for each booking, up to 2,000 of them.

1. **Add your website first**, as in [From nothing to a sold ad](start.md). Placements that are only in the file can be made along the way.
2. **Save the sheet as CSV.** In Google Sheets, choose **File**, **Download**, **Comma Separated Values**. In Excel, choose **Save As** and **CSV UTF-8**. A file holds one sheet, so save each on its own.
3. **Choose the file.** Nothing is imported yet.
4. **Check which column is which.** The names people use most, such as Client, Slot, Start and Fee, are found by themselves. Only the sponsor and the first day are needed. A title above the names is fine.
5. **Answer what the file doesn't say**, if it asks. A day such as 03/04 is April 3 or March 4, so you say once for the whole file how its days are written. The same goes for days without a year.
6. **Look at what comes**, and press **Import this**.

To start from nothing, **Example spreadsheet** on the same screen is a file to fill in, with your own placements in it. It needs no choosing.

What to know:

- **Days** can be written in most ways: 2027-01-05, Jan 5, 1/5/27 or 5. Januar 2027. One cell can hold both, such as Jan 5 – 11, 2027, or a month. The last day can also say how long it runs, such as 2 weeks.
- **A placement you don't have** is named, and its bookings stay out until you choose one of yours for it or have it made. One that is made takes text and image ads, and still has to be put on your website.
- **Each booking gets the whole placement**, unless you write another share of the views, called the share of voice. If four sponsors share a placement at a time, write 25.
- **Everything comes as a draft that holds its days**, also what ran already. Nothing goes live, and nobody is emailed. Open an order and choose **Authorized**, which is your approval, when it should run.
- **An ad without words** comes too, and its screen says what it lacks. Bookings of a sponsor with the same words share one ad.
- **Paid** is taken from yes, no, a day or a mark. It becomes the order's payment state, and no payment is recorded.
- **Rows that don't come** are listed with their number in the file, and why. A row with a total is one of them.
- **A sponsor you have already**, by the same name, gets the bookings and isn't changed.
- **A file imported twice comes twice.** Undo one of them, as [below](#4-undo-it).

## From Google Ad Manager

Ad Manager has no file of your bookings, but a report has most of what is in them. This reads the report's columns by the names that Google documents. No export of a real account was tried, so read closely what it would become.

1. **Add your website first**, as in [From nothing to a sold ad](start.md).
2. **Make a report.** In Ad Manager, open **Reports** and create an interactive one, for a time that has every booking you want. A line item is in it only if it had an impression or whatever else the report counts.
3. **Add these dimensions**: Advertiser, Order, Order ID, Line item, Line item ID, Line item type, Line item start date, Line item end date, Line item computed status, Line item cost type, Line item rate, Line item contracted quantity, Line item currency code, Ad unit (all levels), Creative, Creative ID, Creative type, Creative click-through URL and Rendered creative size. Four are needed: Advertiser, Order, Line item and Line item start date. What another lacks is said, or asked. Order PO number, Line item frequency cap and Advertiser primary contact are read too.
4. **Export it as CSV**, and choose the file here. Set Ad Manager to English first, because the columns are found by their English names. A CSV from its API is read as well.
5. **Say where its ad units go.** Each is one of your placements, a new one, or left out. One with the same name or key as yours is found by itself.
6. **Look at what comes**, and press **Import this**.

| Google Ad Manager | Here |
| --- | --- |
| Advertiser | Sponsor |
| Order | Order, with the sum of its line items as its price |
| Line item in an ad unit | Flight |
| Sponsorship | The whole placement, unless the report has its goal in percent |
| Standard and bulk, by impressions | Flight with that goal |
| House | Flight in a house order of its own |
| Creative | Creative, without its picture |
| Ad unit | Placement |

What a report doesn't hold:

- **Pictures.** Upload each ad's picture here. Creatives of code come as an ad without one, so make them again as [HTML ads](implementation.md#html-ads).
- **Whom a line item is for**, such as countries, devices or key-values. Set it on the flight before you authorize its order.
- **What Google sells itself**: Ad Exchange, AdSense and programmatic deals have no sponsor of yours, and stay out.

A flight comes turned off when it had a limit that can't be kept: how often one reader sees an ad, a number of clicks, or one goal for several ad units.

## From Paved

Paved has no file of your sponsorships. Its help shows the list on its screen, with the columns Advertiser, Format, Status, Due By and Run Date. Copy that table into a spreadsheet with those names on top, save it as CSV, and choose it.

Your sponsors come. Their bookings don't, and the screen names each one: they are written into a newsletter, and this server puts no ad there but [a banner it serves itself](email-ads.md). No list of a real account was tried.

The report of Paved's Ad Network, with its earnings for each send, names no sponsor, so nothing comes from it.

## From Revive Adserver

Your old server isn't touched, so it can go on showing ads until you are ready.

### 1. Get the file

You need a copy of Revive's database as SQL. In phpMyAdmin, which most hosts have, open that database, press **Export** and choose **SQL**. Or run this where the database is:

```bash
mysqldump --no-tablespaces your_database rv_clients rv_campaigns rv_banners rv_zones rv_affiliates rv_ad_zone_assoc rv_acls > revive.sql
```

Your tables may start with something other than `rv_`. A copy of the whole database works too: only these seven tables are read, and nothing of the rest is kept. Leave out the big ones whose names start with `data_`, or the file may be over the limit of 20 MB.

If the file is compressed (`.gz` or `.zip`), unpack it first.

### 2. Look at what it becomes

After the file is read, the Backup screen starts with what would come. Nothing is imported yet.

- Check the time zone, because days in an ad server start and end in one. Also write the currency of your prices and where Revive's pictures are. That is the address of its images folder, such as `https://ads.example.com/www/images`. Press **Show it with these**.
- **What doesn't come, or comes changed** lists everything that is different, and why.
- **What you have already** lists what is used as it is: a site with the same domain, a placement of it with the same key, and a sponsor with the same name. None of them is changed.

A file nobody imports is forgotten after a week.

### 3. Import it

Press **Import this**. All of it comes, or nothing does.

- **Nothing goes live.** Orders that were running or paused come as drafts. Open each one and choose Authorized when it should run here. Before that, end it on the old server, so readers don't see it twice.
- Completed and cancelled orders come as they are.
- Pictures are copied from your old server, 20 at a time. If there are more, press **Copy more pictures** until they are all here, before you turn the old server off.
- No sponsor is emailed about it.

Then put this server's script on your website, as in [From nothing to a sold ad](start.md#2-connect-your-website). A placement's key is what its slot on the page names.

### 4. Undo it

**Undo this import**, on the same screen, deletes every record it made, and the pictures it copied. It works until an ad of it was counted, a payment was recorded, or something you made uses one of its records. Then nothing is deleted, and the message says what is in the way.

### What becomes what

| Revive | Here |
| --- | --- |
| Website | Site |
| Zone for banners or text | Placement |
| Advertiser | Sponsor |
| Banner that is a picture or text | Creative |
| Campaign | Order |
| The banners of a campaign linked to one zone | Flight, whose ads take turns |

### What can't come

- **What was counted.** Impressions and clicks stay in the old server. Keep its last reports.
- **Ads made of HTML or a script.** An import brings only pictures and text. Add these yourself afterwards, as [HTML ads](implementation.md#html-ads).
- **Limits it doesn't have**: how often one reader sees an ad, which needs a cookie, a number of ads a day, and Revive's delivery rules. A flight that had one comes turned off, and the list says which limit it was. Set what fits, such as its countries or pages, and turn it on.
- **Prices for each click, sale or thousand views without a number.** There is no total to bring. Write what you agreed on the order.
- **Zones for pop-ups, emails and videos.**
- **Pictures inside Revive's database.** Upload those yourself.

## Leaving for Revive Adserver

If you want to stop using this server, your sites, placements, sponsors, ads and orders can go to Revive. Under **Server**, **Backup**, press **See what would go**. The page lists what Revive can't hold or holds in another way. Nothing changes here.

1. **Install Revive**, a new one with nothing in it. In one that has records already, the file stops at the first number that is taken.
2. **Press Download the file.** It is SQL, and has your sponsors' contact details in it.
3. **Load it into Revive's database.** In phpMyAdmin, open that database, press **Import** and choose the file. Or run `mysql your_database < revive-2027-01-05.sql`. If your tables start with something other than `rv_`, change that in the file first.
4. **Rebuild the banner cache** in Revive, under **Maintenance**.
5. **Look at each campaign, and start it.** All of them are paused or over.
6. **Put Revive's tags on your website** in place of this server's script.
7. **Upload the pictures to Revive.** Until then its banners load them from here, so do it before you turn this server off.

| Here | Revive |
| --- | --- |
| Site | Website |
| Placement | Zone, or two where it takes text and pictures |
| Sponsor | Advertiser |
| Order | Campaign, or several where its flights differ in days, share or ads |
| Creative that is text, an image or a banner | Banner |
| Exclusive, or a share of voice | Override campaign, with the percent as its weight |
| Flight with a goal and a last day | Contract campaign |

What stays behind:

- **Every other kind of ad**, such as HTML ads, cards and films.
- **Whom a flight is for.** The list says what each one had, for you to add as delivery rules.
- **What was counted, invoices, payments, packages, requests, posts, notes and tags.** Download a [backup](backup.md) and your reports.

The file was loaded into a MariaDB database with Revive's own tables, and read back here the same. It wasn't tried in a running Revive.

## What next

- [From nothing to a sold ad](start.md#2-connect-your-website) puts the script on your website, if it isn't there yet.
- [Running a booking](bookings.md) goes on with the orders you brought.
