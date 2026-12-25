# Connecting other tools

Another tool can hear what happens on your server, or read its numbers: a CRM, a spreadsheet, or your team's chat. To let sponsors pay through your Stripe account, see [payments.md](payments.md). For files made for QuickBooks Online or Xero, see [accounting.md](accounting.md#files-for-quickbooks-online-and-xero).

Under **Server**, **Connections**, an administrator lets another tool know what happens on the server. It works in two ways, and neither can change anything here:

- **Tell a tool when something changes.** The server sends a message to an address your tool gives you, when a request arrives or an order changes. Use it for a CRM, for bookkeeping, or for a message in your team's chat through Zapier, Make or n8n.
- **Let a tool read your numbers.** The server gives you an address for each file, and the tool opens it whenever it likes. Use it for a spreadsheet or a dashboard.

Contact details stay out of both until you turn on **Contact details too**. Someone's email address then also lives in the other tool: say so in your privacy policy, and remove it there too when they ask.

## A spreadsheet

1. Under Connections, open **Let a tool read your numbers**, tick what it can read and add it.
2. Copy an address. In Google Sheets, write this in an empty cell, with your address in it:

   ```
   =IMPORTDATA("https://sponsors.example.com/data/…/results.csv")
   ```

   Sheets reads it again about once an hour. In Excel, use Data, From Web.

Without more, results and newsletters cover the last 30 days, payments, credits, earned, invoices and requests the last year, and orders everything from the last year on. To choose, add to the address:

- `?days=90` for the last 90 days, today included;
- `?from=2027-01-01&to=2027-03-31` for some days.

A file holds up to 5,000 rows, and an address that asks for more says so instead of leaving some out. Write `.json` in place of `.csv` for a program.

**Whoever has an address can read what is there.** Don't put it on a page others see: in a shared spreadsheet, anyone who can look at the cells can read it. If it got out, press **New addresses**.

| File | One row for each | Columns |
| --- | --- | --- |
| `results` | ad, placement and day | day, site, placement, sponsor, ad, served, seen, clicks, seconds, timed |
| `links` | spot in a newsletter, post or episode | day, sponsor, kind, name, address, sent, opened, clicks, automatic |
| `orders` | order | id, name, sponsor_id, sponsor, website, contact\*, site, kind, status, starts, ends, amount, currency, paid, owed, payment, due, reference, renews, archived, trade, trade_value, credited, next_due, next_owed, invoiced, traded, given_free |
| `payments` | payment recorded | id, day, order_id, order, sponsor, amount, currency, reference, service, service_id, apart |
| `credits` | line of a sponsor's credit | id, day, what, credit_id, sponsor_id, sponsor, order_id, amount, currency, why, until |
| `earned` | order in a month, or correction to one | month, order_id, order, sponsor, amount, currency, of_month, why, closed |
| `invoices` | invoice or credit note | id, number, kind, corrects, day, due, order_id, order, sponsor_id, sponsor, amount, tax, tax_name, currency |
| `requests` | request | id, received, status, answered, order_id, sponsor, website, email\*, note\*, site, package, starts, ends, amount, currency, post, brief\* |

\* Only with **Contact details too**. `seconds` is how long an ad's showings stayed in view once they were seen, each up to 10, and `timed` how many showings that is of: both are 0 unless the website counts time in view. Money is in whole units, such as 250.5 for $250.50, and a payment given back is below zero. `next_due` and `next_owed` are what an order [paid in parts](payments.md#paid-in-parts) asks for now. `traded` and `given_free` are what the lines of a paid order that [aren't paid](payments.md#pay-for-one-part-and-trade-for-another) would have cost, as you stated it. They are no part of `amount`, and empty while one of them has no value. `apart` is yes for what was paid, or given back, for [a change of an order](payments.md#what-a-sponsor-sees) that isn't made: the order's `paid` and `owed` leave it out. In `credits`, `what` is given, used, back or ended, `credit_id` is the line that gave it, and the amounts of a sponsor add up to their balance. In `earned`, `of_month` differs from `month` for a [correction](payments.md#what-you-earned-in-each-month), a month that isn't closed can still change, and whole months are told. In `invoices`, a credit note is below zero, `corrects` is the number of its invoice, and `tax` is a part of the amount. `invoiced` is what an order's invoices bill, less its credit notes. Later versions can add columns, so read them by name and not by position.

## Zapier, Make, n8n and others

1. In your tool, start with a webhook: "Catch Hook" in Zapier, "Custom webhook" in Make, "Webhook" in n8n. It gives you an address.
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

## What happens when a tool can't be reached

Any answer but a success counts as not taken. The server tries again after a few minutes, then less and less often, for about two days. The rest waits its turn, so messages about changes stay in order. After two days the connection turns itself off, and the administrators get an email. Turned on again, it is told everything it missed.

A message can come twice, when your tool took it and its answer got lost. Both have the same `webhook-id`.

## Checking that a message is from your server

Whoever knows your tool's address can send to it. If that matters, check the signature. Messages follow [Standard Webhooks](https://www.standardwebhooks.com/), which has code for most languages. The key is on the Connections screen. In short: `webhook-signature` is `v1,` and the base64 of an HMAC-SHA256 over `webhook-id`, `webhook-timestamp` and the body, joined by dots. The key is what follows `whsec_`, from base64.

A script in Google Sheets can take messages too, as a web app with `doPost`. It can't see headers, so it can't check them.
