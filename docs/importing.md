# Bringing your bookings here

You can bring your bookings from [a spreadsheet](#from-a-spreadsheet), or your sponsors, ads, orders and flights [from Revive Adserver](#from-revive-adserver). You choose a file, look at what it would become, and import it if you like what you see.

An administrator does this, in the admin under **Server**, **Backup**, with **Choose a file**.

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
- **Each booking gets the whole placement**, unless you write another share of voice. If four sponsors share a placement at a time, write 25.
- **Everything comes as a draft that holds its days**, also what ran already. Nothing goes live, and nobody is emailed. Open an order and choose Authorized when it should run.
- **An ad without words** comes too, and its screen says what it lacks. Bookings of a sponsor with the same words share one ad.
- **Paid** is taken from yes, no, a day or a mark. It becomes the order's payment state, and no payment is recorded.
- **Rows that don't come** are listed with their number in the file, and why. A row with a total is one of them.
- **A sponsor you have already**, by the same name, gets the bookings and isn't changed.
- **A file imported twice comes twice.** Undo one of them, as [below](#4-undo-it).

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
