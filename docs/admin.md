# The admin

The admin of Flight is where you read what sponsors ask for, book their ads and see how those do. Most days you need only the Overview, which says what waits for you.

Sign in at `/_emdash/admin` behind your server's address. Without that ending, the same address is a guide made from your own records: what runs and what waits for you, the code for each website, who gets each place now, and a section for each sponsor.

## The words it uses

- A **site** is one of your websites, and you can have [several](network.md). It has **placements**: places for an ad, such as a sidebar.
- A **sponsor** has **creatives**, the ads readers see, and **orders**, what was agreed.
- A **flight** puts a creative of an order in one placement, for some days. It can hold a few that take turns.
- A **package** is what a site offers sponsors. A **request** is a sponsor asking for one.

And these are about how ads share a place:

- An order is a **draft** until you approve it, by setting it to **Authorized**. A draft can hold its days, and shows nothing.
- A **share of voice** is the part of the views an ad was sold, such as 25% of the times that place is seen.
- A **tier** is a flight's turn. Sold ads go first, and your own ads and whatever else fills a place come after them.
- An ad is **served** when a page drew it, and **seen** when half of it was in view for a second.
- A **slot** is the spot in your page where a placement's ad appears.

An ad shows when its order is **Authorized**, today is one of its flight's days, and the page fits the flight.

## The screens

Each screen and record has an address of its own, to keep or to send to a colleague. If you leave a form you changed and didn't save, you are asked first.

### Overview

Where your day starts: what is live, what needs attention, what ends within 14 days, and one form that books everything at once.

### Sales

Everything between a first word and a paid booking.

- **Requests**: what sponsors asked for on a site's own page, to book as a draft or decline.
- **Prospects**: who you want to pitch, what, how far you got, and when to follow up.
- **Deals**: where each one stands, from a prospect or a request to its last payment, and what waits for you, on [a board](selling.md#move-deals-along-on-a-board) where you move each one to its next stage. What waits also has a tab of its own. The other tabs hold your proposals and what ended lately.
- **Sponsors**: who they are for, who to write to, and what they sell. Two sponsors who sell the same kind of thing are never on one page or in one email together.
- **Accounts**: one [sign-in](bookings.md#let-a-sponsor-or-an-agency-sign-in) for a sponsor, or an agency with several of them. Only administrators see this.
- **Outbox**: what is written to your sponsors, to send, change or leave, once a site has [emails](emails.md) on.
- **Templates**: what the next package, ad, terms or email can [start from](#templates).

### Delivery

What was agreed, and what readers see because of it.

- **Orders**: what was agreed with a sponsor, what is owed and what it still needs. Only one you set to **Authorized** runs, and pausing it stops it on every site. A draft can hold its days until a date.
  - Its money: [Stripe](payments.md) or a payment link of your own, [parts](payments.md#paid-in-parts), [credit](payments.md#credit-for-a-sponsor) and [invoices](accounting.md#invoices).
  - It is renewed in one step, and can have the whole page or email, so that no other sponsor shows beside it.
  - It has [two private links](bookings.md#two-private-links) for its sponsor: the booking, and only its results.
- **Flights**: what runs where. A flight has a share of the views, or splits what others leave. It can be [for some pages, readers and hours only](implementation.md#who-a-flight-can-be-for).
- **Creatives**: the ads themselves. The media library, with the pictures they use, opens from here.

### Testing

Try something without a reader seeing it. Nothing here is counted or changed.

- **Ads**: ask as a page would, and see why each flight wins or loses, and which step fills a place nobody bought.
- **Bookings**: see how a day that is over would have been split [with another booking or share](selling.md#try-a-change-before-you-sell-it).

### Inventory

What you have to sell: your websites, your emails, the places in both, and what they cost.

- **Web**: your websites. A site's screen has the script and slots to put on it, its pages and targeting, its page for sponsors, and the UTM tags its ads' links get.
- **Email**: [the emails you send](email-ads.md), each sold with one of your websites or on its own. An email's screen has its placements, the code for each, and what they did.
- **Placements**: where ads can go, on a website or in an email, which kinds each takes, [what shows when nobody bought it](selling.md#when-nobody-bought-a-place), how often it was asked for an ad in the last 30 days, and how that compares with your usual placement.
- **Availability**: a calendar of what is sold, on hold and free in each placement, by month or quarter, and what ends before then. [How to read it](selling.md#what-is-free).
- **Packages**: some placements for some days, a sponsored post or a podcast episode, alone or together, at a price or on request. A package can be for every page, for some, or for one the sponsor picks. It can also be the whole page, in every placement at once, and be [on several websites or the entire network](network.md#sell-a-package-for-several-websites).
- **Discounts**: [words that take something off a price](selling.md#give-someone-a-discount-code), for a partner or a season.

### Reports

How it went, for you and your sponsors: what became of every request in each placement, with [sold ads and your own side by side](selling.md#when-nobody-bought-a-place), whether each booking [got what it was sold](bookings.md#did-they-get-what-they-bought), and a file for each sponsor. **Flagged views** lists those that [don't look like your readers](traffic.md#what-looks-odd-is-flagged), with buttons to take them out of the counts or keep them.

### Finances

Your money, for the days and the sponsor you choose, for you and your bookkeeper. Each part has a tab:

- **Orders**: what the orders on those days are worth, with [trades and what you gave free](selling.md#give-an-ad-away-or-trade-it) apart from money.
- **Earned by month**: [what each month earned](payments.md#what-you-earned-in-each-month), beside the money that came in.
- **Invoices**: [those you wrote](accounting.md#invoices) on these days.
- **Shares**: [what other people are due](accounting.md#shares-for-other-people). Only administrators see this.
- **Accounting**: [files for QuickBooks Online or Xero](accounting.md#files-for-quickbooks-online-and-xero), for each month that is over. Only administrators see this, and only while **Every sponsor** is chosen.

### A record's screen

A website, an email, a placement, a package, a sponsor, an order, a flight and a creative open in tabs. The first has what you most often come for: an order's flights and what its ad still needs, a flight's results, or how an ad reads and a change its sponsor asked for. A placement without a spot opens where you choose one, and an ad that can't run yet opens on its form.

- **Settings** has the form. The parts few people need are closed, and each says what is set in it. What you type stays while you look at another tab, and is saved when you press **Save**.
- **Notes and changes** has [notes to colleagues](#who-did-what-and-notes-to-a-colleague), who changed what, and the buttons that archive or delete it.

### AI

Work with your own AI app. Only administrators see this.

- **Apps**: how to let [an AI app](ai.md) run the ad server with you.
- **Activity**: [everything an AI app asked for](ai.md#how-it-stays-yours), also what it only read, and what came of it.

### Admin

Who works here and how the server is set up. Only administrators see this, except for **History**, which is for everyone with a job.

- **Team**: who else can sign in, and what each can do.
- **History**: what everyone changed, the newest first. [What it shows, and notes to colleagues](#who-did-what-and-notes-to-a-colleague).
- **Traffic**: [whose views count](traffic.md), whom to block, the limits you set, and what becomes of flagged views.
- **Integrations**: [Stripe](payments.md), and [other tools](connections.md) such as a CRM or a spreadsheet, and the keys of [your own programs](api.md).
- **Backup**: [everything in one file](backup.md), [bookings from a spreadsheet or another ad server](importing.md), and a file for leaving to Revive.
- **Updates**: [which version your server runs](updating.md), with buttons to update, go back or stay.

**Settings**, at the end, are EmDash's own, such as the email test and how you sign in. The pencil below the menu hides pages you don't use and changes their order.

## Book an ad yourself

For a sponsor who called or wrote to you, or for an ad of your own.

### A text ad, in one go

On the Overview, open **Book it all in one form**. Write the ad, tick its placements or choose **The entire network**, choose its days and press **Book**. This makes the sponsor, the ad, the order and a flight in each placement. The order is **Authorized** right away, so the ad runs from its first day, today if you leave that as it is. The form lists only placements that take text ads.

### Any other kind of ad, step by step

1. Under **Sales**, **Sponsors**, add the sponsor, or open the one you have.
2. On the sponsor's screen, press **Add a creative**, choose its [kind](ads.md) and fill it in. Its screen says what it still lacks.
3. Back on the sponsor, press **Add an order**. Say what was agreed: its kind, its days and its price. It starts as a **Draft**, which runs nothing.
4. On the order, press **Add a flight**. Choose the creative and the placement, and what part of the views it gets. Add one for each placement.
5. When everything is right, set the order's status to **Authorized** and save.

### What to choose on the way

- **The order's kind.** **Paid** is for money. **Comp or barter** is for an ad you [give away or trade](selling.md#give-an-ad-away-or-trade-it). **House** is for your own ads and whatever else fills [what nobody bought](selling.md#when-nobody-bought-a-place): under it a flight's tier is **House**, **Affiliate** or **Another company's tag**, and under the other two it is **Paid**.
- **Share of voice** is the part of the views the ad gets, such as 25. With 0 it splits what the others leave, by its **Weight**: one with 2 gets twice as much as one with 1.
- **Goal** is for an ad that should stop after a number of times served. It is spread over the flight's days. With 0 the ad runs to its last day.
- **Whom it is for.** A flight can be for some pages, countries, regions, cities, languages, devices, kinds of visit, weekdays and hours. On a flight you already have, open **Pages, readers and hours**, under its **Settings**. Left empty, it is for everyone.
- **Several ads that take turns.** On the flight, under **Its ads**, press **Add another ad, to take turns with this one**. A flight holds up to six of the same sponsor. They share what the flight gets, so more ads never get the sponsor more.

### If it doesn't show

Open the flight: it says what it does and what is in its way. **Testing**, **Ads** says for one page, or one email, why each flight wins or loses. [When a slot stays empty](implementation.md#when-a-slot-stays-empty) has the reasons that are on the website.

## Lists

Click a column's head to sort by it. **Columns** adds and hides columns, and your browser remembers your choice. Long lists have a search and come in pages of 25, and **History** in pages of 50. A link you send to someone has a button beside it that copies it. What is over can be archived: it leaves the lists, and still counts in reports.

**Views** keeps a long list the way you use it. Search, choose a tab and a site, sort it and pick its columns, then press **Views**, **Save this view** and name it, such as "Ends this month". It is yours alone unless you turn on **For everyone here**. Only an administrator deletes one that is for everyone. A view keeps no records: it shows what fits when you open it.

## Change many at once

Tick orders, flights, creatives or sponsors in their list, and press **Change them**. The ticks stay while you turn pages. **Change all** takes everything that a search or a tab shows, up to 100 records.

| What | What you can change |
| --- | --- |
| Orders | Move by some days, last day, pause, resume, tags, your own fields, archive |
| Flights | Move by some days, last day, turn on, turn off |
| Creatives and sponsors | Tags, your own fields |

Press **See what changes** first. It lists what each record is now and what it would be, which bookings would then clash, and which records stay as they are and why. Nothing is saved until you press the button under that list.

An order takes its flights along when it moves, and its posts and episodes stay on their days. A flight shows only on its order's days, so its order moves with it. Where the order has other flights that aren't ticked, the flight stays, and the list says so.

If a colleague changes one of them while you look, that one is left as they left it. Each record gets its own line under **Notes and changes**.

## Tags and fields of your own

On a sponsor, an order or a creative, open **Tags and fields of your own** in its form. Tags have commas between them: "spring, q2". Fields go one on a line, with a colon: "Account manager: Ada". They are for whoever works here: no sponsor or reader sees them.

A list then has a choice of tags beside its sites, and **Columns** offers **Tags** and each of your fields. Search finds both. A flight has the tags of its order. In a spreadsheet, [the file of orders](connections.md#a-spreadsheet) has a column for each of the two.

## Who did what, and notes to a colleague

**Admin**, **History** lists every change to a record: who made it, when, and what it was before and after. Choose a person or a kind of record to see only those, and open a record from its line. What an AI app changed says **through MCP**, and **AI**, **Activity** has what it asked for. Someone who works on some of your sites sees the changes on those. Only administrators see who was given which job.

Every record has **Notes** under **Notes and changes**. Write what a colleague should know, such as "Ada promised them the second week". Notes stay until someone deletes them, and no sponsor sees them.

A note can be for one person. They get an email that a note waits, with a link and without its words, and the note is on their **Overview** until they press **Done**. You can only choose people who can open that record. The email needs a [mail service](emails.md).

## Templates

Keep what worked, and start the next one from it. Press **Save as a template**:

- **A package or an ad**: on its screen, under **Settings**. A new one then offers it under **Start from**, above the form.
- **A site's terms**: under its **Settings**, once they are saved. Another site's Settings offer them.
- **An email's words**: on the email, under **Outbox**. The next email of that kind offers them. The sponsor's name, your website, the days and the link are kept as `{sponsor}`, `{website}`, `{days}`, `{last day}` and `{link}`, and become the ones of the new email. An email that still has one of these in it isn't sent. Emails about payments and results have no templates, because their numbers are never the same twice.

A template only fills in a form. Read it, change it, and nothing exists until you save. It never holds the sponsor, the days an offer ends, your tags or your own fields. A package's placements are ticked where a site has ones with the same keys. An ad made from a zip file can't be a template, because its files belong to it.

While you have no package template, a new package offers three common ones: a share of one placement for 30 days, the whole page for a week, and a sponsored post with a share of the sidebar. They leave the price empty, because only you know what your site is worth.

**Take them to another server.** Under **Templates**, download one or all of them, and choose **Bring some from a file** on the other server. Each waits there until an administrator has read it, with its links and, for an HTML ad, its code and the websites it loads from. It is then kept or deleted, and what nobody answers goes after a week. Pictures don't come along.

Templates have no site, so only people who work on every site see them.

## Find anything, without the mouse

**Find** is at the top of every screen, and the key `/` opens it. Type a part of a name, or a number such as `#36`, choose with the arrow keys and press Enter. It finds sponsors, orders, flights, creatives, requests, prospects, packages, placements, sites and discount codes, the newest first, and only on the sites you work on. Before you type, it lists what you can add and every page.

| Key | What it does |
| --- | --- |
| `/` | Find a record or a page |
| `N` | Add a record to the list you are on |
| `U` | Go back to the list |

The keys do nothing while you type in a field. If they get in the way of a screen reader or a voice program, turn off **Keys** at the bottom of the window that **Find** opens. Your browser remembers it.

## On your phone or as an app

You can put the admin on your phone or computer like an app, with an icon and a window of its own. It opens on the Overview.

- **Android:** open the admin in Chrome, then the menu with three dots, **Add to Home screen**, **Install**.
- **iPhone and iPad:** open it in Safari, then the share button, **Add to Home Screen**. The app doesn't know that you are signed in to Safari, so sign in once more, with the same passkey.
- **Computer:** in Chrome or Edge, press the install button at the end of the address bar. In Safari on a Mac, choose **File**, **Add to Dock**.

You stay signed in for 30 days, in the app and in a browser. On a computer that others use, sign out when you are done.

It needs a connection. If your server has [a domain of its own](own-domain.md), move to it first: the app stays with the address it was installed from.

## Letting others in

An administrator does everything. Anyone else gets one of three jobs, for every site or for some:

| Job | What they can do |
| --- | --- |
| Read only | See every screen about their sites, prices included, and change nothing |
| Sell and book | Also requests, prospects, sponsors, creatives, orders, flights, payments and emails |
| Sell, book and manage placements | Also placements, packages and discount codes |

1. Open **Admin**, **Team** and press **Open Users**. Invite them there as a Contributor.
2. Back under **Team**, choose their job and their sites.

Until you choose a job, they see nothing. They never see anything of a site they don't work on. An order that is on other sites too can only be changed by someone who works on all of them. One thing they can find out: a sponsor's name is there only once, so whoever tries to add a sponsor under a name that is taken on another site is told that it is. Sites, the script, backups, the version, connections, AI apps' access and the team stay with administrators.

## What next

- [Selling to sponsors](selling.md) sets up the page where sponsors book by themselves.
- [Running a booking](bookings.md) goes from a request to the results.
- [Running it with AI](ai.md) is for asking instead of looking.
