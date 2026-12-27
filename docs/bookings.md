# Running a booking

Somebody wants an ad with you. From here you agree on it, get the ad ready, keep an eye on it while it runs, and show the sponsor what they got for their money. Then you ask them to stay.

This is one booking from start to end, whether it came through your page or you [made it yourself](admin.md#book-an-ad-yourself). How you get sponsors to ask in the first place, and at what price, is in [Selling to sponsors](selling.md). To see it before you do it, [the tour](https://webmultipliers.github.io/emdash-flight-server/tour) follows a made-up booking on the sponsor's own pages.

A few of the admin's words come back all through this page. The **order** is what you and the sponsor agreed. A **flight** is one ad in one place on your website, for some days. An order is a **draft** until you set it to **Authorized**, which is your approval: only then do its ads run. [The other words](admin.md#the-words-it-uses) are explained there.

## What happens to a request

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/booking-dark.png">
  <img src="graphics/booking.png" alt="Nine steps by who does them. Your sponsor asks, you answer with a draft, the server holds the days, the sponsor approves and pays, you authorize, the server shows the ad and compares what was sold with what they got, the sponsor reads the results, and you renew." width="720">
</picture>

1. **A sponsor sends it**, with a package, a first day and an ad. A package can take a picture too, for an image ad or a banner, and [one is enough for every size](selling.md#one-picture-in-every-size). They can't ask for days on which the part of the views that the package has is already sold.
2. **It waits under Requests.** Its picture stays private until you book it. A request holds no days.
3. **You answer.** Press **Make it a draft booking**, and the sponsor, the ad, the order and its flights are made as a draft. It holds its days for 14 days, unless you choose otherwise. Or decline it. Then it is deleted after 90 days.
4. **They approve their ad** on their private page, or ask for a change, in up to three versions. A change waits for you on the ad's screen and never goes live by itself. A missing yes stops nothing. See [versions of an ad, and the talk about it](#versions-of-an-ad-and-the-talk-about-it). Both of you see [what the ad still needs](#what-an-ad-still-needs).
5. **They pay**, if you you [connected Stripe](payments.md) or gave the order a **Payment link** to where you take payment, such as PayPal.
6. **You approve it.** Set the order to **Authorized**, and the ad runs on its days. A package can also go live by itself [once it is paid](payments.md#goes-live-once-it-is-paid).

[Emails](emails.md) can tell you about new requests, and sponsors about each step.

## Get the ad ready

### What an ad still needs

A booking mostly waits for something small: a picture, a yes, a payment. So until an ad shows, the order's screen and the sponsor's page have the same short list: the words, the picture, the sponsor's yes and the payment. Each is done or missing, and says what is missing in plain words.

Give the order a last day for its ad under **Ad needed by**. The sponsor sees how many days are left. If your site [emails its sponsors](emails.md#emails-to-sponsors), they are reminded once, three days before, of what is still missing. When the day is over and something is missing, you get an email, and it waits for you under **Sales**, **Deals**. **Nothing is cancelled**, and a missing yes never stops an ad.

### Weak spots, and whether the link works

An ad's screen and a new request have a part called **Worth a look**. It is advice, and stops nothing:

- words so long that a phone can cut them off, several words in capitals, repeated punctuation, and a link that only says "Click here";
- a picture with the wrong shape or too few pixels, and one without a description, or with one that says nothing;
- in an HTML ad, text whose color is too close to its background. Colors are compared only with the backgrounds in the ad's own code, or with white where it has none;
- the ad's link. The server opens it once when you look at a new or changed ad, and says when it is broken or leads to another website. Many websites turn robots away. Then it says that it couldn't tell, and you open the link yourself. **Open the link again** looks once more.

What wasn't looked at is said too, such as the words inside a picture. The sponsor sees the weak spots above the button that approves the ad.

### Versions of an ad, and the talk about it

A sponsor who can't choose sends up to three versions of their ad at once. On the ad's screen, under **Delivery**, **Creatives**, they stand beside the ad as it is.

1. **See them side by side on the website** opens each one on a page of your website, as on a phone or on a computer. Nothing there is counted. Some websites don't let themselves be shown inside another page. Then open each version in a tab.
2. Tick what runs: one version, or several that take turns. The ad as it is can go on beside them. With nothing ticked, it stays as it is.
3. Write a note if you like, and press **Use what is ticked**.

The first version you use goes in the ad itself. Every other one becomes a creative of its own, and takes turns with it wherever that order shows the ad, as often as the ad does. How often each shows is on the [flight's screen](admin.md). The sponsor gets no more views than before, and their page says which versions you used.

#### Talk about it under the ad

You and the sponsor can write to each other under each ad, so that nobody has to look for it in their email. On the ad's screen it is the tab **Talk with the sponsor**, and on their page it is under the ad. What was asked, approved, used and changed is in the same place, in the order it happened. They never see who of you wrote something. You get an email when they write. They get one if your website [emails its sponsors](emails.md#emails-to-sponsors). Neither says what was written, only that there is something new.

## While it runs

You don't have to watch an ad. The server looks after it, and tells you when something needs you.

### What the server looks at each day

An ad can break while it runs. So once a day the server looks at each ad that runs, or begins tomorrow:

- **Are its pictures, films and files still there?** One that is gone is named on the flight, on the ad's own screen and on the Overview under **Needs attention**. Upload it again, or choose another.
- **Do its links still open?** A page that is gone, a website that nothing answers at, and one that shows an error count as a failed try. After the first one the server tries again every half day. After three in a row, so after a day, the link is called dead. A website that turns robots away or is slow never is, because nobody can tell from here. Then the flight says nothing, and you still have to [look yourself](#weak-spots-and-whether-the-link-works).

If the page is there after all, press **The link works** on the ad's screen. The server then leaves that link alone for 30 days.

**An ad with a dead link goes on**, because the server could be wrong about what a sponsor paid for. To have it paused instead, turn on **Pause an ad while its link is dead** in the site's settings, under **Ads on the site**. Then only that ad stops: its order goes on, and so do the other ads of its flight, which take its turns. It comes back by itself when the page answers or the link is changed, and at once when you press **The link works**. A card that leads nowhere pauses nothing.

Every administrator gets [one email](emails.md#what-administrators-get) when something is found, and one more when it is put right.

### When readers stop clicking an ad

An ad that ran for weeks is often seen past. Its screen says so when readers click it far less than in its own first two weeks: it names both numbers, and has a button to add another ad. Several ads of one flight take turns, so the sponsor gets as much as before.

The server compares the last two weeks with the first two, from the day the ad's words or picture were last changed, and only in places that had the ad both times. It says nothing about an ad that was clicked fewer than 40 times in its first two weeks, or where the difference could be chance. Most ads are clicked too seldom to tell. Nothing is changed, and nobody is emailed.

### Changes while an ad runs

A sponsor who wants more of the views, or a week off, doesn't have to write to you. On a package, under **Changes while it runs**, turn on **Let sponsors ask for changes**. The private page of an order booked from it, also one from before, then has **Change this booking** while the order is authorized. It is off until you turn it on.

| They ask for | What it costs | Made without you |
| --- | --- | --- |
| **More of the views** | The same rate, for the days after today | Up to the **most share** you set, once it is paid through Stripe |
| **Less of the views** | The same rate for the days after today, back as [credit](payments.md#credit-for-a-sponsor) | Down to the **least share** you set, at once |
| **A break** of some days | Nothing. The booking ends as many days later | Up to the **days of break** you set, in all |
| **Another picture** for an image ad or a banner | Nothing | Never. It waits for you |

The page shows the price or the new days before anything happens. Someone with 40% of the views for 31 days at $1,250.50 who wants 60% with 21 days left pays $423.56: the price of half as much again, for 21 of 31 days.

**Nobody loses a part of what they were sold.** The server asks the same rules that choose each ad whether there is room, and asks again at the moment it makes the change. If there isn't, the change waits for you, and the sponsor only reads that you will answer. When the room goes while they pay, nothing is made. You get an email that says so. Make it anyway, or leave it and refund that payment in Stripe. Until you make it, that money doesn't count toward the order.

Everything else waits for you: more or less than you allow, an order without a price or a last day, one that is also for a post or an episode unless you said [what each line costs](payments.md#what-each-line-costs), or one with a payment link of its own. You get an email, and it is on the Overview and under **Deals**. On the order's screen you see what it adds to the price, can type another amount, and are told if another booking is in the way. Your answer and your note are on their page.

Good to know about changes:

- A share can only be changed here where all of the order's flights have the same one. An order that runs until a number of views can't take a break.
- Less of the views never lowers the price of the order. The credit pays what is still open on it first, and the rest is theirs for another booking.
- What you add without a payment is due with the next part, or two weeks later.
- A break makes two flights out of one: before it and after it. Renewing the order copies the break too, and the price as it is then, so look at both on the draft.
- An [insertion order](selling.md#have-a-sponsor-accept-an-insertion-order) that was accepted asks for a yes again when the price, what each line costs, the days or the share changed.
- One change waits at a time, a new one takes its place, and a sponsor can ask ten times a day.

## What the sponsor sees

Sponsors shouldn't have to ask you how their ad is doing. They have pages of their own, and need no account for them.

### Two private links

Each order has two private links, also one you booked yourself. Whoever has a link can open it.

- **The booking page** shows where it stands, the ad, what is owed and the results. The link a sponsor got with their request becomes this one.
- **The results page** has only the numbers and the ad, so they can pass it on. Each day is a bar in a chart, with the same numbers in a table under it.

Neither shows a problem or another sponsor, and neither shows a share unless you turn that on for the order, [as below](#did-they-get-what-they-bought). On the order's screen, under **For the sponsor**, you can copy either link, replace it or turn it off.

### Let a sponsor or an agency sign in

The two private links are enough for most sponsors. Someone who comes back often, or an agency that looks after several sponsors, can have an **account** instead: one sign-in that shows every booking, ad and result of the sponsors you link to it. You decide who gets one. Nobody can make an account by themselves, and it never opens the admin.

1. Under **Sales**, **Accounts**, press **Add an account**. Give it a name, choose the first sponsor and what they can do for them:
   - **Everything on the booking’s page**: approve ads, pay, ask for changes and all else that the booking page has.
   - **Results only**: the numbers and the ad.
2. Link more sponsors on the account's screen, each with its own choice.
3. Press **Make a link** and send it to them. It works once and for three days, and is shown to you only now. With it, they make a **passkey**: their device keeps it and asks for their face, their finger or their code. There is no password.
4. Later they sign in at `/account` on your server's address. You get an email when a link is used.

**Send a link only to an address or a number you know is theirs.** Whoever opens it gets into the account. When you get that email and it wasn't them, turn the account off.

What to do later:

- **A draft you still work on** isn't in the account until its sponsor has something to do: it came from their request, runs once it is paid, or has an insertion order to accept. Someone who only sees results never sees a draft.
- **When someone loses their passkey**, make a new link on the account's screen. Be sure that it is them who asks: call them, or write to an address you already had. Once the link is used, their earlier passkeys stop working and they are signed out everywhere else. If the device was stolen, turn the account off and on first: that ends its passkeys at once. There is no other way back in, by email or otherwise. They can prevent it by adding a second passkey on another device.
- **When your server moves to another address**, passkeys made at the old one don't work there. Each account's screen says so. Make everyone a new link. [Your own domain](own-domain.md#move-a-server-that-already-runs) has the rest of a move.
- **To take access away**, unlink one sponsor, or turn the account off. Both work from their next click. Turning it off also ends its passkeys for good, so do that at once when you think someone else got in. To let its owner back in, turn it on and make a new link. Private links, such as those for results and invoices or of a request they sent, are separate and go on working: replace those on the order.
- **An account nobody signed in to for a year** is deleted. The sponsors and their orders stay.

## When it is over

Now you both want to know whether it was worth it. The server has the numbers, and says where they fall short.

### Did they get what they bought?

Sponsors ask this first, and you should know before they do. The screen of an order and of a flight says it under **Did it get what it was sold?**, and **Sold and served** on the Reports screen says it for every booking on the days you choose. It compares two numbers:

- **Its part**: the share of the views it was sold, as it was on each day. If you changed the share, the days before keep the old one.
- **It got**: how much of what its placement was asked for it really had.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/week-dark.png">
  <img src="graphics/week.png" alt="Seven bars, one for each day of a made-up week: a sponsor who bought 25% of the views got between 23.2% and 26.1% each day, and 24.6% in all. A dashed line marks the 25%." width="720">
</picture>

| Result | What it means |
| --- | --- |
| As sold | The two are as close as chance allows. Every view is drawn, so they are never exactly the same. |
| More than sold | Nobody else took the rest, so it had that too. |
| Less than sold | **Why** says what happened: a pause, a goal that was reached, more than 100% sold, a competitor on the page. |
| Can't be told | It is only for some pages, devices, places or readers, and requests are counted by placement, not by page. |
| Too few views yet | Under 50 requests, chance says more than any share. |

Only days that are over count, up to a year back. For a flight with hours of its own, its part is an estimate, because no two hours are as busy. **As sold (estimate)** then means that it got anything from half to one and a half times its part. Days when nobody asked for an ad are named, and don't count against the share. It never says how many views to expect.

**To show it to the sponsor**, turn on **Its results page shows the part of the views it was sold and got** on the order. Both of their pages then begin with whether they got what they bought, with the reasons in words that name nobody else, and the numbers under it. It is off until you do.

### What came of the clicks

Clicks say who was interested, not who bought. Two things can stand beside them, on the order, the ad, **Reports** under **What came of it**, and the sponsor's pages:

- **Sales the sponsor reports.** Turn it on under **For the sponsor** on their order, and their shop can tell your server when something was sold. [How it works](connections.md#hear-from-a-sponsor-what-was-sold).
- **What your own ads led to**, such as sign-ups on the page behind them. [How to say so](implementation.md#say-what-your-own-ads-led-to).

Each says who reported it. Neither is matched to a reader or a click, and neither changes what is counted, priced or owed.

### Add numbers of your own

You know things the server can't count, such as how many people read the article an ad was in. On the order, under **For the sponsor**, open **Numbers of your own** and say what the number is, for which days, and where it is from, such as "Page views of the article, from our analytics".

The sponsor's results show it under **What (your website) says**, apart from what the server counted. It is in no total, share, price or credit, and not in **Did it get what it was sold?** either. It says what has been, so days to come aren't taken. The order's **Changes** say when one was added, changed or removed.

### Show others how an ad did

An order that is over can have a public page: what was sold, on how many of its days the ad ran, and whether it got its share. It has no price and no other sponsor. Show it to someone who wonders what an ad with you is worth.

1. On the order, under **For the sponsor**, open **Public page of its results**, read what it would say and press **Ask the sponsor**.
2. Send them the order link. Their page asks them, shows the whole page as anyone would read it, and takes their yes with their name typed. Only they can agree.
3. You get an email when they do. The same place on the order has the link then.

The page names the sponsor only while **Name them to readers** is on in the sponsor's settings. Otherwise it says "A sponsor". What it says is kept as they read it and doesn't change later. Either of you takes it down with one press, and another one needs another yes. An order that began more than a year ago can't have one, because what each day was like is known for a year.

## Let a sponsor renew first

A sponsor who did well with you should hear about the next weeks before anyone else does. Give a package, or an order, a number of **days to renew first**. It is 0, which is none, until you do.

1. **While the ad runs**, the days after it are kept: as many as the order has, in the same placements and with the same share. The page for sponsors shows them as on hold, and never says for whom or why.
2. **Two weeks before the last day**, or halfway if the order is short, the sponsor's days to answer begin. You get an email that says until when. The sponsor sees it on their booking page, and gets an email too where [emails to sponsors](emails.md#emails-to-sponsors) are on.
3. **If they go on**, renew the order on its screen. The renewal has those days then, and holds them like any draft.
4. **If they don't answer**, the days are offered to everyone the day after, and you get one more email. The last day to answer is never later than the order's own, so a week's package leaves three days, whatever you set. The page for sponsors says the real number.

The days are on hold on the Availability screen as well, where you can still book them for someone else: it warns you and stops nothing. It never changes which ad shows. An order without a last day keeps nothing.

A package's days go into each order booked from it, and into the summary of what the sponsor agreed to. Changing the package later doesn't change them. On an order you can change them at any time.

## What next

- [Taking payments](payments.md) has deposits, late payments, and credit for a booking that fell short.
- [Invoices, shares and your books](accounting.md) is for sponsors who need an invoice, and for your bookkeeper.
- [Emails](emails.md) lets the server tell you, and your sponsors, about each step.
