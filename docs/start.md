# From nothing to a sold ad

This is the short way to your own ad server, a first ad on your website and a first package for sponsors. You don't need to write code. It takes one script pasted into your website.

Want to see what it does first? [The playground](https://webmultipliers.github.io/emdash-flight-server/playground/) runs in your browser, with a made-up website and nothing to install.

You need:

- a [Cloudflare](https://dash.cloudflare.com/sign-up) account, where the server runs;
- a [GitHub](https://github.com/signup) account, where your copy of it is kept;
- a way to add a script to your website. On WordPress that is a plugin, below.

## 1. Make your server

1. Press this button and follow Cloudflare's steps.

   [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/webmultipliers/emdash-flight-server)

   As far as we know, nobody has tried this yet with brand-new accounts. If a step stops, [this list](../README.md#if-something-goes-wrong) has what helps.

2. Where it asks for `SETUP_CODE`, make up a password of 16 characters or more. Keep it: you need it once, in a minute.
3. When it is done, decide on the server's address. Cloudflare gives it one that ends in `workers.dev`, which works. To use your own, open the Worker in Cloudflare, then Settings, Domains & Routes, and add one such as `sponsors.example.com`. [Your own domain](own-domain.md) says what you need for that and what it gets you. It is easiest now, because your sign-in works only at the address where you make it, but you can also move later. Avoid addresses that start with `ads.`, because ad blockers stop those.
4. Open `/_emdash/admin` at that address. Enter the setup code and make your sign-in.

## 2. Connect your website

The Overview leads you from here. It asks for your website's name and domain, then for a placement: a place where ads go, such as "Under the headline". Then it shows three steps.

![The Overview with its three steps: connect your website, have an ad to show, see it on your page](start/guide.png)

Copy the script in step 1 and put it on your website.

**On WordPress**, a plugin does it:

1. Under Plugins, Add New, install and activate [WPCode](https://wordpress.org/plugins/insert-headers-and-footers/). It is free.
2. Open Code Snippets, Header & Footer.
3. Paste the script into the Header box and press Save Changes.
4. If you use a caching plugin, clear its cache.

Leave WPCode on: without it the script is gone. To sell ads by category, or to place them with a shortcode, use [this snippet](wordpress.md) instead.

**On Ghost**, paste the script under Settings, Advanced, **Code injection**. [This page](ghost-and-emdash.md) has the rest, and says where it goes on a website made with EmDash.

**On another website**, look for a setting called something like "custom code" or "header code", or paste the script into the page's code before `</head>`.

## 3. Choose the ad's spot

1. On the Overview, press **Choose the spot**.
2. Enter a page of the kind the ad goes on, such as one article, and press **Choose on this page**. Then press **Open my page**.
3. Your page opens. Click the part that the ad goes next to. A box shows where the ad will be. When it is right, press **Use this spot**. In an article, click a paragraph to put the ad after it in every article like this one.

![A website with a box that says "Your ad goes here" under a heading, and a bar with the choices](start/choose-spot.png)

4. Go back to the ad server and press **I have chosen**, then **Use this spot**. Nothing changes on your website before that.

## 4. See a first ad

1. On the Overview, press **Make a test ad**. Your readers see it too. It stops at midnight.
2. Open your page. It can take five minutes after you chose the spot.
3. On the Overview, press **Check this page**. If something is missing, it says what.

![An article with a small sponsored message under its headline](start/first-ad.png)

When the Overview says "Your ad is showing on" your website, everything works. If you don't see the ad yourself, turn off your ad blocker for your website and reload the page.

You can press **Hide these steps** at any point. **Show the first steps**, at the end of the Overview, brings them back.

## 5. Sell a first package

The Overview goes on with three more steps, until something is sold.

1. Press **Make a package**. Say what sponsors get, for how many days, and its price. The price is yours to choose: the server can suggest one only after 30 days of visits. Sponsors can send a picture with their ad, unless you turn off **Let sponsors send a picture**.
2. Press **Open the page**. From then on anyone can see your packages, their prices and which days are free. The server's own address becomes a media kit, where sponsors can try an ad first.
3. Copy the page's address and link to it from your website. **See it as a sponsor does** opens it. If you like, press **Show “Advertise here”**: an ad that leads readers to the page, [wherever nobody bought the place](selling.md#advertise-here).

![The Overview with a package, an open page for sponsors, its address to copy and a button that shows an ad saying "Advertise here"](start/first-sale.png)

To make the page look like yours, press **Your logo and color**, then choose a **Logo** and a **Color** for the buttons.

## 6. Take the first request

1. A sponsor picks a package, writes the ad and sends it. They need no account.

![The page for sponsors, with a package, its price and the form](start/sponsor-page.png)

2. It waits under **Sales**, **Requests**. Read it, then press **Make it a draft booking**.
3. To be paid, [connect your Stripe account](payments.md): the sponsor finds a **Pay** button on their private page, and the order says by itself that it is paid. This was tried in tests, and [not yet with real money](../README.md#what-hasnt-been-proven-yet), so look at your first payment in Stripe too. If you use another service, such as PayPal, paste its link into the order's **Payment link**, under **Settings**, **Payment**, instead. Then set the order's status to **Authorized** and save. The ad runs on its days, and the sponsor sees its results on their private page. For a sponsor you [book by hand](admin.md#book-an-ad-yourself), copy the **Results link** from the order's screen and send it to them.
4. To have sponsors emailed about all this, [set up emails](emails.md), then choose **Emails to sponsors** on your website's screen under **Sites**, in its **Settings**. You can read each one before it goes.

## What next

- [The admin](admin.md) says what each screen is for, and how to let others in.
- [Selling to sponsors](selling.md) is about the page where they ask, and its prices. [Running a booking](bookings.md) follows a request from there to the first results.
- [Privacy](privacy.md) has words for your privacy policy.

## If you get stuck

- **Ask a question or report a problem** in [the project's issues](https://github.com/webmultipliers/emdash-flight-server/issues). Don't put passwords, private links or sponsors' details there.
- **A security problem** goes [here, privately](https://github.com/webmultipliers/emdash-flight-server/security/advisories/new).
- **Only the newest version gets fixes.** Your copy offers you each one: [Updating](updating.md).

What it costs is in [costs and limits](costs.md). For slots, targeting and JavaScript, there is a [guide for developers](implementation.md).
