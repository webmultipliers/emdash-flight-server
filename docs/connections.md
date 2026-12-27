# Connecting other tools

You may already have a place where your work comes together: a spreadsheet, a list of customers, your team's chat. Your server can send its news there, or let that tool read its numbers, so you don't copy anything by hand.

This page has both, and [a way for a sponsor's shop to report what it sold](#hear-from-a-sponsor-what-was-sold). To let sponsors pay through your Stripe account, see [Taking payments](payments.md). For files made for QuickBooks Online or Xero, see [Invoices, shares and your books](accounting.md#files-for-quickbooks-online-and-xero).

## The two ways

An administrator sets them up under **Server**, **Connections**. There are two, and neither can change anything here:

- **Tell a tool when something changes.** The server sends a message to an address your tool gives you, when a request arrives or an order changes. That is often called a webhook. Use it for a CRM, which is a list of your customers, for bookkeeping, or for a message in your team's chat through Zapier, Make or n8n.
- **Let a tool read your numbers.** The server gives you an address for each file (CSV, which every spreadsheet opens, or JSON, which programs prefer), and the tool opens it whenever it likes. Use it for a spreadsheet or a dashboard.

To let a program of your own book ads or change records, give it a key: see [the API](api.md).

Contact details stay out of both until you turn on **Contact details too**. Someone's email address then also lives in the other tool: say so in your privacy policy, and remove it there too when they ask.

## A spreadsheet

1. Under Connections, open **Let a tool read your numbers**, tick what it can read and add it.
2. Copy an address. In Google Sheets, write this in an empty cell, with your address in it:

   ```
   =IMPORTDATA("https://sponsors.example.com/data/…/results.csv")
   ```

   Sheets reads it again about once an hour. In Excel, use Data, From Web.

Without more, results, links and outcomes cover the last 30 days, payments, credits, earned, invoices, figures and requests the last year, and orders everything from the last year on. To choose, add to the address:

- `?days=90` for the last 90 days, today included;
- `?from=2027-01-01&to=2027-03-31` for some days.

A file holds up to 5,000 rows, and an address that asks for more says so instead of leaving some out. Write `.json` in place of `.csv` for a program.

**Whoever has an address can read what is there.** Don't put it on a page others see: in a shared spreadsheet, anyone who can look at the cells can read it. If it got out, press **New addresses**.

| File | One row for each | Columns |
| --- | --- | --- |
| `results` | ad, placement and day | day, site, placement, sponsor, ad, served, seen, clicks, seconds, timed, in_email. Where that is yes, served is how often the picture was loaded, and seen is always 0 |
| `links` | post or episode | day, sponsor, kind, name, address, reached, clicks, automatic |
| `outcomes` | thing that came of the clicks, and day | day, order_id, creative_id, sponsor, about, what, times, said_by, clicks |
| `figures` | [number of your own](bookings.md#add-numbers-of-your-own) on an order, by its first day | id, order_id, sponsor, name, number, starts, ends, source |
| `orders` | order | id, name, sponsor_id, sponsor, website, contact\*, site, kind, status, starts, ends, amount, currency, paid, owed, payment, due, reference, renews, archived, trade, trade_value, credited, next_due, next_owed, invoiced, traded, given_free, tags, fields\* |
| `payments` | payment recorded | id, day, order_id, order, sponsor, amount, currency, reference, service, service_id, apart |
| `credits` | line of a sponsor's credit | id, day, what, credit_id, sponsor_id, sponsor, order_id, amount, currency, why, until |
| `earned` | order in a month, or correction to one | month, order_id, order, sponsor, amount, currency, of_month, why, closed |
| `invoices` | invoice or credit note | id, number, kind, corrects, day, due, order_id, order, sponsor_id, sponsor, amount, tax, tax_name, currency |
| `requests` | request | id, received, status, answered, order_id, sponsor, website, email\*, note\*, site, package, starts, ends, amount, currency, post, brief\* |

\* Only with **Contact details too**. Later versions can add columns, so read them by name and not by position.

### What some columns mean

- **Time in view.** `seconds` is how long an ad's showings stayed in view once they were seen, each up to 10, and `timed` how many showings that is of: both are 0 unless the website counts time in view.
- **Money** is in whole units, such as 250.5 for $250.50, and a payment given back is below zero.
- **Outcomes.** `said_by` is `sponsor` for what [a sponsor’s system reported](#hear-from-a-sponsor-what-was-sold) and `page` for what [your own ads led to](implementation.md#say-what-your-own-ads-led-to), and `clicks` is all of that order’s or ad’s clicks on the website that day, so don’t add it up over the rows of one day.
- **Parts and trades.** `next_due` and `next_owed` are what an order [paid in parts](payments.md#paid-in-parts) asks for now. `traded` and `given_free` are what the lines of a paid order that [aren't paid](payments.md#pay-for-one-part-and-trade-for-another) would have cost, as you stated it. They are no part of `amount`, and empty while one of them has no value.
- **Money for a change.** `apart` is yes for what was paid, or given back, for [a change of an order](payments.md#what-a-sponsor-sees) that isn't made: the order's `paid` and `owed` leave it out.
- **Credits.** `what` is given, used, back or ended, `credit_id` is the line that gave it, and the amounts of a sponsor add up to their balance.
- **Earned.** `of_month` differs from `month` for a [correction](payments.md#what-you-earned-in-each-month), a month that isn't closed can still change, and whole months are told.
- **Invoices.** A credit note is below zero, `corrects` is the number of its invoice, and `tax` is a part of the amount. `invoiced` is what an order's invoices bill, less its credit notes.

## Zapier, Make, n8n and others

These programs pass a message on to almost any other tool.

1. In your tool, start with a webhook, an address that waits for messages: "Catch Hook" in Zapier, "Custom webhook" in Make, "Webhook" in n8n. It gives you an address.
2. Under Connections, open **Tell a tool when something changes**, paste the address, choose what to tell it and add it.
3. Press **Send a test**. Your tool should show it.
4. Change something small on an order, such as its reference, so that your tool sees what a real message holds. Then choose there what to do with it.

A message comes within a minute or two:

```json
{
  "type": "order.changed",
  "timestamp": "2027-01-10T17:00:00.000Z",
  "data": {
    "what": "Status from Draft to Authorized",
    "order": { "id": 12, "sponsor": "Northwind", "status": "Authorized", "starts": "2027-02-01", "ends": "2027-02-28", "amount": 250, "currency": "USD", "paid": 0, "owed": 250 }
  }
}
```

| Type | When |
| --- | --- |
| `request.received` | a sponsor sent the form |
| `request.changed` | you booked or declined it |
| `order.changed` | an order was added or changed, or a payment was recorded |
| `request.deleted`, `order.deleted` | it is gone. Only its `id` comes |
| `test` | you pressed Send a test |

The order or request has the same names as in the files above. It is as it was when the message was sent, so look at its `id` and keep the latest. `what` says in words what changed, and the words can differ between versions. A day that passes isn't a change: an order that ends today sends nothing.

## Hear from a sponsor what was sold

A sponsor sees clicks here, and sales in their own shop. Their system can say when something was sold, so that both stand side by side in the results.

1. Open the order, and under **For the sponsor** open **Sales the sponsor reports**. Press **Turn it on**.
2. The sponsor finds the address, the secret and an example on the page of their order, under **Report your sales**. The page with only the results, which can be passed on, doesn’t have them.
3. Their system sends a message when something was sold:

   ```
   curl https://sponsors.example.com/sold/… \
     -H "Authorization: Bearer …" \
     -H "Content-Type: application/json" \
     -d '{"what":"sale","times":1}'
   ```

`what` is `sale`, `signup`, `trial`, `lead`, `download` or `other`, and a sale when it is left out. `times` is a whole number from 1 to 1,000, and 1 when it is left out, so a shop can also send one message a day with that day’s number. It counts on the day it arrives, in your website’s time zone. To be safe against counting one twice, add an `id` of your own, such as the number of the shop’s order: `"id":"1047"`. A message with the same `id` and `what` that comes again within a week counts once. A tool that can’t send a header can put the secret in the message, as `"secret":"…"`.

| Answer | What it means |
| --- | --- |
| 200 | It is counted. Without an `id`, don’t send it again: each message counts |
| 400 | It can’t be read. The answer says how to write it |
| 403 | The address or the secret is wrong, or was turned off or replaced |
| 429 | Too many messages in a minute: try again in a minute. Or more than 10,000 of a kind in a day: the rest of that day isn’t counted |
| 503 | Something went wrong. With an `id`, try again in a few minutes. Without one, it may have been counted already |

### Whose numbers these are

They are the sponsor’s. Your server can’t check them, and every table says who reported them. It keeps a total for each day and kind, and nothing else from the message: no name or amount, and of an `id` only a scrambled form, for a week. A sale is never matched to a click or a reader, so nobody can say which sale came from the ad. Set beside each other for some weeks, they still show whether more clicks came with more sales.

### Where the message should come from

From the sponsor’s server, such as from the shop’s own “order paid” event, or through Zapier, Make or n8n. Another way, such as a line of code on the page that says thank you, works only by putting the secret in that page. Whoever opens the page can then read it and report what they like, and a page that is loaded again reports a second sale. Take such numbers as unproven.

If the secret got out, press **Replace both**. The old address stops at once. A backup leaves the secret out, so on a server made from one, turn it on again and send the sponsor to their page.

## What happens when a tool can't be reached

Any answer but a success counts as not taken. The server tries again after a few minutes, then less and less often, for about two days. The rest waits its turn, so messages about changes stay in order. After two days the connection turns itself off, and the administrators get an email. Turned on again, it is told everything it missed.

A message can come twice, when your tool took it and its answer got lost. Both have the same `webhook-id`.

## Checking that a message is from your server

Whoever knows your tool's address can send to it. If that matters, check the signature. Messages follow [Standard Webhooks](https://www.standardwebhooks.com/), which has code for most languages. The key is on the Connections screen. In short: `webhook-signature` is `v1,` and the base64 of an HMAC-SHA256 over `webhook-id`, `webhook-timestamp` and the body, joined by dots. The key is what follows `whsec_`, from base64.

A script in Google Sheets can take messages too, as a web app with `doPost`. It can't see headers, so it can't check them.

## What next

- [The API](api.md) is for a program that should change something here, not only listen.
- [Privacy](privacy.md#your-sponsors) says what to write in your policy when a tool gets contact details.
