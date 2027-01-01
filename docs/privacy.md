# What the server keeps, and for how long

A reader or a sponsor may ask what you know about them. About a reader there is little to tell: Flight counts ads, not people. About a sponsor there is more, because you do business with them.

For your privacy policy there are [words you can use](#words-you-can-use), and for someone who wants to be removed, [the steps](#when-someone-asks-to-be-removed).

## Your readers

The script sets no cookie, and stores something on a reader's device only when they [hide a sponsor or close an ad](#what-a-reader-can-ask-for). The server keeps totals: how often an ad was asked for, served, seen and clicked, for each day, placement and flight.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/kept-dark.png">
  <img src="graphics/kept.png" alt="A table of the three requests of one ad. The script says which website it is, and nothing is kept. The question says the place, the room and which listed pages and topics fit, and adds one to the day’s total. The count sends a random code with served, seen or click, adds to the total and keeps the code for about two days. Never kept: a cookie, the page’s address, the reader’s IP address, a profile." width="720">
</picture>

Your page for sponsors and your media kit are counted the same way: how often each was opened on a day, and how often somebody began the form. Nothing says who, and nothing is stored on their device. The totals go after 400 days.

### Ads with another company's code

An HTML ad is someone else's code. It runs in a frame that can't read your page or set cookies for your website or this server, and this server gives it nothing about the reader. But it can load files, tags and trackers from other companies, as on any ad server, and those then learn the reader's IP address and browser. The creative's screen names the ones its HTML mentions, though a script can add more. If you run such ads, say so in your privacy policy, and ask readers for consent where the law wants it: the server [can hold them back](consent.md) until they say yes. Every other kind of ad loads nothing from anyone but your server.

Where ads wait for consent, the script reads what your website's consent tool says and sends one word with its question for an ad: that the reader allows everyone, nobody or some companies by their number, or that there is no tool. The server also looks whether the browser sends Global Privacy Control. Both are used to choose the ad and are kept nowhere. The choice itself, as the tools write it, never reaches the server. A tag that asks for it gets it in the reader's browser.

### What is counted, and how

To count each ad once, the server keeps a random code for it, with the time and what was counted, and deletes it within about two days. The code isn't linked to the reader.

Where you count how long ads stay in view, the script adds a whole number of seconds, up to 10, to the message that says an ad was seen. The server adds it to the day's total for that ad, and keeps nothing else of it.

Where you listed [results of your own ads](implementation.md#say-what-your-own-ads-led-to), the link of such an ad says which ad it was, such as `flight-from=12-34`: the same for every reader. When the page it opens says that a result was reached, the script sends those two numbers and the result's name, and the server adds one to the day's total. No page after that one knows of it.

An answer to a poll, a copied coupon code, a press on one of several cards and a film that was played are totals too.

A reader's IP address and browser name come with every request, as on any website. The server uses them for a moment, to limit floods, leave out known bots and whom you [block](traffic.md), and doesn't store them. An address you type there yourself is kept until you take it off the list. It says which network the request comes from too, such as a phone company's. The server looks whether that is one of a list of hosting companies, and leaves such showings out or adds them to the day's total of them, as you chose. A browser that a program runs says so, and the script passes that on. It keeps the network's number with the showing for a day, and after that only how many views each network brought in an hour and how they went, for two weeks, to [tell readers from programs](traffic.md#what-looks-odd-is-flagged). Most networks have thousands of people, and one of a company or a school has fewer. Nothing says which of them it was. Cloudflare, which runs the server for you, handles them as [its own policy](https://www.cloudflare.com/privacypolicy/) says.

### What an ad is chosen by

To choose an ad, the server also uses what is in this table, each only where one of your ads is for some of them. All of it is used while the question is answered, and **none of it is kept with a reader**, logged, sent back or told to a sponsor.

| What | Where from | What the server is told |
| --- | --- | --- |
| The country, region and city, and the time there | Cloudflare, from the reader's IP address | Their names and the time zone, with the request. A city is often wrong |
| Which of your listed pages, topics and words fit the page | Your page, read in the browser | Those of your own list that fit. Never the page's address or what it says |
| The page's language | Your page | Its letters, such as `nl` |
| How the reader came | The browser | One of five words: a search engine, a social network, another website, another page of yours, or not known. Never the address they came from, or what they searched for |
| Whether the browser asks for less data | The browser's setting | Yes or no |
| The kind of device | The width of the window | Phone, tablet or desktop |

A page can say that it has no ads, such as for a paying member. The script then asks for none, and the server isn't told: not who the member is, and not that there was such a page.

One of these leaves a number behind: how often each page, topic and word of your list was asked for an ad on a day, as a total for each placement. Nothing in it says who was there, or which pages one reader saw.

If your own privacy policy lists what is used to choose ads, you could write: *"Which ad you see depends on the page, and can depend on your country, region or city as your internet address suggests it, the time, the kind of device, how you came to this page (such as from a search engine) and whether your browser asks for less data. We don't keep any of this, and build no profile of you."* Leave out what your ads don't use. Some laws treat what a page reads from the browser as they treat cookies: have someone who knows yours confirm it.

### What a reader can ask for

Where you let readers ask why they see an ad, one who presses **Report** sends the ad's random code and one of four fixed reasons, and nothing they typed. The server keeps how often each ad was reported for each reason on a day, and the scrambled code for a little over a day, so the same showing isn't reported twice. Nothing says who reported.

There, a reader can also press **Hide** with a sponsor's name. Their browser then keeps a short list for your website, in its local storage: a code for each sponsor they hid and the name they saw. It is kept until they press **Undo** or **Show again**, or clear your website's data in their browser. With each question for an ad, the script sends the codes, so the server leaves those sponsors out. The server doesn't keep them: only how often each ad was left out that way on a day, as a total. A code is the same for every reader. Laws on cookies cover local storage too, and mostly allow what a reader has asked for themselves. Have someone who knows your law confirm it.

An ad at the edge of the window, or one that shows as a reader leaves, has a button that closes it. The browser then keeps the name of that place in its session storage, so that the ad stays closed on your next pages too, and forgets it when the tab is closed. The server is never told.

### Links in posts and podcasts

A link in a sponsored post or a podcast passes through the server, which counts the click and opens the sponsor's page. To tell people from programs, it keeps the time, and a scrambled form of the reader's shortened IP address and of their browser's name. It deletes them once the click is counted, mostly within half an hour and at the latest after a little over two hours.

### Readers of your emails

Where you put [an ad in your emails](email-ads.md), a reader's email service asks this server for its picture. The address holds a code for the email and one for the subscriber, which your service writes. The server works out the ad from them and doesn't store them. An email address there is refused and not used.

For each email, the server keeps how its readers were split between the ads, under a scrambled name made from the email's code and a secret of the server, for 400 days. For a reader whose ad changed after their email was first opened, the server keeps which ad they saw last, under a scrambled name made from the two codes and a secret of the server, for 30 days from the email's first opening. The name is in no backup. What is counted are totals of a day: pictures loaded, how many of them were loaded ahead or without a reader's code, and clicks.

## Your sponsors

### What is kept, and until when

Most of it stays until you delete it, or press **Remove personal details** on the sponsor's screen. Some goes by itself: a request you turned down and an email to a sponsor after 90 days, a prospect a year after your last touch, and an account a year after it was last used. Orders that counted anything stay, for your books.

<details>
<summary>Everything that is kept, where it comes from and until when</summary>

| What | Where from | Kept until |
| --- | --- | --- |
| Name, website, ads and orders | The form or you | You delete them. An order that counted anything stays, for your books |
| Their name and website on a site's page for readers | You, by turning on **Name them to readers** | You turn it off, or press **Remove personal details** |
| Someone you want to pitch: name, website, who to write to, where you know them from, and your notes | You | A year after your last touch, or after the follow-up you planned, or until you delete them. As a sponsor, they are kept like one |
| Who to write to, which emails each person gets, and your notes about them | The form or you | You press **Remove personal details** on the sponsor's screen |
| Email address and message in a request or an offer | The form | Declined: 90 days after your answer. Booked or waiting: until you delete the request or remove the sponsor's details |
| Email address on the waiting list, with the package and the days they wanted | The form | 90 days after you offered them the days, or after the first day they wanted, or until you remove them |
| The name on a proposal, with your note, what you offered and when they said yes | You | A year after the day it held until, or until you delete it |
| The name someone typed to accept an insertion order, when, and how you named their business in it | Their private page, and you | As long as the order. **Remove personal details** takes out both, and keeps what was agreed and when |
| The name someone typed to agree to a public page of their results, and when. The page doesn't show it | Their private page | Until either of you takes the page down. **Remove personal details** does that too |
| An ad they look at on your website while they still type it | Nothing is sent: it goes from one window of their browser to another | Nothing is kept. It is gone when they close the window |
| What they want a post or an episode to be about | The form | Declined: 90 days after your answer. Booked or waiting: until you delete the request or remove the sponsor's details |
| A picture they sent with a request | The form | Booked: it is in your media library, until you delete it there. Declined: 90 days after your answer. Deleted: within two hours. Until you book it, only you and they can open it. What a camera writes in the file, such as where and when a photo was taken, is taken out as it arrives |
| The public notice of a political ad: the sponsor's name, address and email, who controls and pays them, and where the money is from | You | Seven years after the order's last day, because EU law asks for that, or until you press **Remove personal details**. Anyone with its link can read it, and every one of the ads has the link |
| What they asked to change in a running order, and your answer | Their private page | As long as the order. Your answer goes when you remove their personal details. A picture they sent for it is deleted within two hours of your answer; one you use is in your media library then. |
| The pictures and logos they keep to use again | Their request, or their private page | Until they remove one there, you remove their personal details, or you delete the sponsor. Then it is gone within two hours. Whoever has the private page of one of their orders can see them, and so can you. What a camera wrote in them is taken out |
| What they said about their ad: a yes, or a change in one or more versions | Their private page | As long as the order or ad |
| What you and they wrote to each other under an ad | Their private page, and you | As long as the order or ad. **Remove personal details** deletes all of it, both sides |
| Whether an ad's link opened, and the name of the website where it ended | The server, which opens it when you look at the ad | A month. Nothing of the page is read or kept |
| Emails to them: the address, the words, and whether one came back and why | The server | 90 days after they were written or sent, also when nobody sent them. The date and what it was about stay as long as the order |
| What they agreed to: the package, the days, the price, the terms and when | The form | As long as the request. Removing personal details takes out the email address, the message and what a post should be about, and keeps the rest |
| The start of the IP address that sent a request or joined the waiting list, not the whole of it | The form | The end of the next day, UTC. It is there to limit floods |
| An account to sign in with: the name you gave it, its sponsors, when it was last used, and its passkeys, each with the server's address it is for and when it was made and used. A passkey's secret stays on their device | You, and their device | You delete it, or **Remove personal details** of the only sponsor it is for, or a year after it was last used |
| Being signed in to it: a scrambled code, and since when | Their browser | They sign out, or 30 days |
| Sales their own system reports: how many of a kind on a day | Their system | As long as the order. Whatever else is in the message, such as a name or an amount, is dropped, and no sale is matched to a reader. An `id` that comes with it is kept scrambled, for a week |
| Payments: amount, day and a reference. For one through Stripe, Stripe's number for it and whether it was disputed | You, or your Stripe account | You remove the payment. One through Stripe stays as long as the order |
| Credit: how much, when, and why in words the sponsor reads | You | As long as the sponsor. Write nothing personal in the reason |
| Their business and address for invoices | You | You press **Remove personal details** |
| Invoices and credit notes: the number, both businesses, what was billed and your note | You | As long as the order. **Remove personal details** leaves only the sponsor's name of who it was for, and clears the notes. If your law asks you to keep invoices as they were sent, save them first |
| The name of someone who gets a share of what you earn, and how much | You | You press **Remove a name** under Finances, Shares. The amounts stay under a number |

</details>

### Signing in, and tools you connect

Someone who signs in to an account gets one cookie, `__Host-flight_account`, which keeps them signed in for up to 30 days. It is used for nothing else, and is never set for your readers.

A tool you connect under **Integrations** can get orders, payments, credit, invoices and requests. It gets email addresses and messages only if you turn on **Contact details too** for it. What it has then is under its own policy, and stays there when you remove it here.

A [program with a key](api.md) reads and changes what you chose for it. It gets contact details, what sponsors wrote and their private links only if you turned that on for its key. The server keeps when each key was last used and how often that day, and nothing about who sent the call.

If you connect [an AI app](ai.md) to run the server with you, it can read what you can, sponsors' contact details and your notes included. What it does with them is under its own policy.

### Files, links and payments

A file you choose to import is read, and what it says about sponsors is kept until you import it, put it away or a week has passed. Of a spreadsheet that is every cell, and of another ad server's file only its records.

When you look at a new or changed ad, the server opens its link, so the sponsor's website sees one visit. It comes from Cloudflare's network and calls itself `LinkCheck`, with no name of yours or of your server in it.

The server never sees a card or bank detail. If you connect Stripe, a sponsor who pays does so on Stripe's own page. The server tells Stripe the amount, the order's number, what is paid for and the address of the sponsor's private page, so that they can come back to it. What they type there, such as their email address, is between them, you and Stripe, and isn't kept here. Name Stripe in your privacy policy. Another payment link opens the service you chose, under its own policy.

## The people who run it

The change log says who changed what, by name, for as long as the server exists. Accounts are EmDash's: an administrator removes one under **Admin**, **Team**, **Open Users**. What someone can do in Flight is kept under **Team**, until you set it to Nothing or the server is gone. So are the views they saved for themselves, which hold the words they searched for.

What an [AI app](ai.md) asks for is kept for 180 days, for administrators to check: the tool and what was sent to it, who had the app connected, the name the app gave itself, the IP address it came from, when, and what came of it. Contact details, letters, contracts, notes, files and secrets are left out, and so is any email address in what is kept. The names of sponsors aren't. **Remove personal details** takes out what was sent wherever it names that sponsor, unless the name has only one or two letters. None of it is in a backup. EmDash also has its own log of calls to Flight's tools, with the person and the IP address, and never deletes from it.

A note one of you leaves on a record has its words, who wrote it, who it is for and when it was done. It stays until one of you deletes it, or its record is gone. **Remove personal details** deletes the notes on that sponsor, their orders and their ads.

A template has who kept it and what it fills in, until you delete it. Write nothing personal in one: **Remove personal details** doesn’t look there.

## Copies

- Cloudflare keeps every change to your databases for 30 days on the Workers Paid plan and 7 days on the free plan, so something you removed can still be brought back in that time.
- A backup you downloaded still has everything it had that day. Delete old ones.
- Emails to you are in your own mailbox. Emails to sponsors go through your mail service, which can keep a log of its own, and their answers are in the mailbox you chose.

## When someone asks to be removed

1. Under **Sponsors**, open them and press **Remove personal details**. It does what [the table](#what-is-kept-and-until-when) says of it, and stops their results by email. It also takes out what you wrote in fields of your own on them, their orders and their creatives, your notes to each other on these, their place on the waiting list, a prospect of the same name or email address, the proposals from their orders or with their name on them, and the emails to them. Their name, ads, orders and totals stay.
   - **If the name is a person's**, change it under **Settings** after that. The old one then goes from their invoices, insertion orders and the change log too.
   - **An account that is only for this sponsor** is deleted. One that also has other sponsors loses this one: delete it under **Accounts** if the person asks.
2. If they never became a sponsor, delete them under **Prospects** if they are there. Then open their request under **Requests** and delete it. If they are on the waiting list on that screen, remove them there. If you made a proposal for them, **Deals** lists it: open what it was made from, and press **Delete it**.
3. If you turned on contact details for a connection or the key of a program, remove them in that tool too.
4. Delete backups and emails that still hold it.

## Words you can use

Change what doesn't fit, and have someone who knows your law read it.

> **Sponsored messages.** Our site shows messages from sponsors. We count how often each is shown, seen and clicked. The counts are totals and say nothing about you. We set no cookies for this. [If readers can hide a sponsor: If you ask not to see a sponsor, your browser remembers that for this site, and nothing else is stored on your device.] [If not: We store nothing on your device.] [If you run ads with other companies' code: Some messages load content from another company, [name of the company]. It then receives your IP address and details of your browser, and handles them under its own privacy policy: [link]. We load it only if you agreed to this in our privacy choices, and you can change your answer there at any time.] Your IP address and browser name are used for a moment to stop abuse, and so is the country you are in, to choose a message. None of them is kept. The messages come from a server we run at Cloudflare. Sponsors' links in our newsletter and podcast pass through it too: it keeps a scrambled form of your address and browser name for about two hours at most, to tell people from programs, and then only the total.
>
> **If you ask to sponsor us.** We keep what you send in the form, such as your business, email address and message, to answer you, run your sponsorship, email you about it and keep our books. You can stop regular emails with your results from any of them. If we turn a request down, it is deleted within 90 days. [If you connected a tool with contact details: We also keep them in the tools we use for customers and books.] [If sponsors pay through Stripe: Payments go through Stripe, under its own privacy policy.] [If you give sponsors an account: If you sign in to an account, we keep its name and your passkeys’ public part until it is deleted, and a cookie keeps you signed in for up to 30 days.] If you join the waiting list, we keep your email address to tell you when the days come free, and delete it within 90 days after we did or after the day you wanted. Write to us to see, correct or remove your details.
