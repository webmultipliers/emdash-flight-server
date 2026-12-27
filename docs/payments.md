# Taking payments with Stripe

Sponsors pay you, not this software. They press **Pay** on their private page, the money goes straight into your own Stripe account, and the booking then says by itself that it is paid.

Nobody takes a part of it but Stripe, which charges its usual fees. The server never sees a card number. If you would rather be paid by bank transfer or another way, you can leave Stripe out: record each payment on the order by hand, or give the order a **Payment link** of your own.

It was tried in tests, against a stand-in for Stripe, and [not yet with real money](../README.md#what-hasnt-been-proven-yet). Look at your first payment in Stripe too.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/money-dark.png">
  <img src="graphics/money.png" alt="The sponsor presses Pay, Stripe’s own page takes the payment, and the money lands in your Stripe account, less Stripe’s fee. Your server is beside it: it opens the page, asks whether the money arrived, and marks the order as paid." width="720">
</picture>

You need a Stripe account that can take payments. An **order**, below, is what you and a sponsor agreed: [the admin's words](admin.md#the-words-it-uses).

## Connect your account

1. In the admin, open **Server**, **Connections**, and open **Connect your Stripe account**.
2. Press **Make the key in Stripe**. It opens your API keys there. Press **Create secret key** and choose **custom permissions**, not full access. Set these, and leave the others at **None**:

   | Permission | What it is for |
   | --- | --- |
   | Checkout Sessions: Write | Opening the page where a sponsor pays |
   | Charges and Refunds: Read | Seeing refunds you make |
   | Disputes: Read | Telling you about a dispute |
   | Events: Read | Finding payments when a sponsor doesn't come back |

3. Press **Create key** and copy it, because Stripe shows it only once.
4. Back in the admin, paste the key, which starts with `rk_live_`, and press **Connect Stripe**. The server tries it first, and says which permission is missing if one is.

The key can't send your money anywhere or read your customers' cards. It is kept on your server only, and never shown again. A key that starts with `sk_` can do everything in your account, so the server refuses it.

That is all. If you have set up Stripe elsewhere before, you may look for a webhook, a message from Stripe to your server. There is none here.

### Try it first

Make the key in a [Stripe sandbox](https://docs.stripe.com/sandboxes) instead. It starts with `rk_test_`. Everything works the same, with [Stripe's test cards](https://docs.stripe.com/testing), and no money moves. **Such a payment still marks its order as paid**, so use an order you made for it. You can remove a test payment from an order. Then connect the live key in its place.

## What a sponsor sees

Once you made a booking of their request, their private page has a **Pay** button with what the order still owes. It opens Stripe's page, with the ways to pay that you turned on in Stripe. Afterwards they are back on their private page, which says that it is paid.

The button isn't there when the order is cancelled, has no price or is paid, when the hold on its days ended, or when the order has a **Payment link** of its own. The link is shown then.

A sponsor can also pay here for [more of the views](bookings.md#changes-while-an-ad-runs) while their ad runs, where the package allows it. That is a payment of its own, and the change is made once it arrived. Until then it is kept apart: it covers nothing of what the order owes, and refunding it changes nothing there. The order's payments say which one it is.

A payment from a bank account can take some days. The page says that it is on its way, and a draft keeps its days in the meantime.

## Goes live once it is paid

If you don't want to be the one a paid ad waits for, let the payment start it. A package and an order have this choice. A draft booking with it is set to **Authorized** by itself once all of it is paid, through Stripe or recorded by you, and its ad runs on its days. Read the ad before you make the booking, because nothing waits for you after that.

If the hold on its days ended before the sponsor paid, or before a bank payment was sent, the order stays a draft and you get an email. Look whether the days are still free.

Without this choice, you approve every order yourself, by setting it to **Authorized**.

## Refunds and disputes

- **Give money back in Stripe.** It shows on the order within the hour. The ad goes on until you pause the order.
- **A dispute** emails you, and shows on the order. Answer it in Stripe before its deadline. If it is lost, the money that went back shows on the order, and it goes again if you win after all.

A payment that came through Stripe can't be removed from its order. One you recorded by hand can.

If you lower the price of an order that is paid already, its payments say how much more came in than its price. Give that back, or give the sponsor credit for it.

## When it isn't one price, paid once

Most bookings are one amount, paid once. These are for the others.

### Paid in parts

A large booking can be paid in parts, each due on its own day.

1. On the order, open **Payments**, then **Take it in parts**. Say when the first part is due, how many there are, a month apart, and whether the first is a deposit of some percent.
2. To change a day or an amount, use the order's form, under **Payment**. The parts always add up to the price, so change both together.

- The sponsor's page lists the parts, and the button pays the next one. When some are late, it pays all of those at once.
- What comes in covers the parts from the first on, however it was paid. So do [credits](#credit-for-a-sponsor).
- Each part gets its own [emails](emails.md) before and after its day, and is overdue by itself.
- An order that goes live once it is paid waits for the whole price. Turn on **The first part is enough to go live** if the deposit is enough.
- A renewal starts without parts, as it starts without a due date.

Late parts never stop an ad.

### What each line costs

One order can be for things that aren't worth the same, such as a sponsored post for $400 and ad space for $100. Say so, and credit, months and shares go by it.

1. Open the order. Under **Money**, **What each line costs**, write a price for each flight and for each post or episode. Leave one empty if it comes with the others.
2. Press **Save the prices**. They count once they add up to the order's price. Until then the screen says how much is missing or too much, and the order has one price as before.

- These are what the lines cost, not when the order is paid. For that, see [paid in parts](#paid-in-parts).
- When a sponsor [changes a running order](bookings.md#changes-while-an-ad-runs), what they add goes to the flights. A break divides a flight's price by the days before and after it. A renewal copies the prices.
- The sponsor reads them too, with the total under them: on the page of their booking, and on a proposal, an insertion order or an invoice you make from then on. While they don't add up, or when a flight that is turned off has a part of the price, they read the total alone. What a view cost is never said.
- If you change the order's price yourself, change its lines too.
- You can change them at any time. For a month that is closed, the difference is a correction in the month that is open.

### Pay for one part and trade for another

A sponsor can pay for the ad and give you something else for the post, in one order.

1. Give the order the price of what is paid, such as $100.
2. Under **Money**, open **What each line costs**. For the post, choose **Traded** under how it is paid, or **Given free** if you get nothing for it. If only one line is left that is paid, it needs no price of its own.
3. Next to a traded line you can write what it would have cost. That is the value you state, for your reports. It is never a part of the order's price.
4. Write **What you got for what is traded**, such as "Two mentions in their newsletter", and what that is worth to you. Press **Save the prices**.

- The order owes only its price. Invoices list only what is paid, and credit, months, effective rates and [shares for other people](accounting.md#shares-for-other-people) go by it too.
- The page of the booking says which part is for a trade or free. A proposal and an insertion order also say what you get in return. The sponsor never reads the values.
- **Reports**, **Money** has the order under cash and under trades, with the part of each. They are never added together. Without a value for each traded line, it says that none was stated.
- When a sponsor asks for [more of the views](bookings.md#changes-while-an-ad-runs) of an ad that is traded, it always waits for you.
- For an order where nothing is paid, choose the kind **Comp or barter** instead. [Give an ad away or trade it](selling.md#give-an-ad-away-or-trade-it) has the steps.

## Follow up on late payments

Asking for money is nobody's favorite job, so the server can do it. On a site's screen, under **Settings**, **Emails to sponsors**:

- **Late payments** is the days after a payment was due on which its sponsor is emailed, such as `1, 7, 14`. Left empty, they get one, on the next day. It needs [emails to sponsors](emails.md) on, and you can still read each one first.
- **Tell me after so many days** emails the administrators that a payment is late. It works without emails to sponsors too.

Each goes once, for each part of an order [paid in parts](#paid-in-parts), and they stop when it is paid. While money is on its way through Stripe, or the page to pay on was open a moment ago, nobody is asked for it.

A late payment never stops an ad. To stop one, pause its order.

## Credit for a sponsor

Sometimes a booking gets fewer views than you sold. You could give money back, or a free week. Or you give credit: a part of the price that the sponsor can use on their next booking with you.

1. On the order, under **Money**, open **Give credit for a problem**. Where the order fell short, it suggests an amount: the part of the price for the views it didn't get, on the days that are over. Change it as you like. Where the order has [a price for each line](#what-each-line-costs), only the ad's own price counts. An order that is also for a post or an episode gets no suggestion without them. You can also give credit on the sponsor's own screen, for no order.
2. Say why, and the last day to use it if there is one. The sponsor reads both on the page of each of their bookings.
3. On a renewal or any other paid order of theirs, open **Payments** and use it. The order then owes that much less, and one that [goes live once it is paid](#goes-live-once-it-is-paid) does so when credit and money cover all of it.

The sponsor's screen has the balance, and a line for each part that was given, used, put back or ended. No line is ever changed. Credit can't be used twice, and what ends first is used first.

### What credit is, and isn't

Credit is never money. It isn't paid out, reports don't count it as cash, and two currencies are two balances. If you cancel an order that uses some, put it back on that order. Credit whose last day passed in the meantime is given again, without a last day. An order's price can't go below the credit it uses: put the credit back first, and use it again once the new price is saved.

Credit is also given by itself, when a sponsor [gives up a part of the views](bookings.md#changes-while-an-ad-runs) and the package allows it. The line says so.

## What you earned in each month

A sponsor who pays $300 in March for ads until May hasn't earned you $300 in March. Under **Reports**, **Earned by month** shows twelve months, up to the last day you chose.

- **Earned** spreads the price of each paid order evenly over its days, whatever day it was paid. With [a price for each line](#what-each-line-costs), each flight's is spread over its own days, and a post or an episode is earned on its day. The parts of an order add up to its price.
- **Money that came in**, **Given back** and **Credit used** are by the day they were recorded for. Credit is no money. What was paid for [a change that isn't made](#what-a-sponsor-sees) is in the first two, and a line under the table says how much that is.
- A month closes when it is over in every time zone, and what was earned in it never changes after that. When one of its orders changes later, the difference goes into the month that is open then, as a correction that says which order and what changed.
- An order that was cancelled earned the days before that, but never more than what came in for it, credit included. It asks its sponsor for nothing more. When you agreed that they still pay for some days, record that payment on the order, and it is earned. What you give back isn't. An order you marked as paid by hand counts as paid in full.
- An order that never ends, or has no price, isn't in it. Trades and free ads are under **Money**. An order from an [import](importing.md) counts from the month you imported it.

[Shares for other people](accounting.md#shares-for-other-people) and the [files for your accounting program](accounting.md#files-for-quickbooks-online-and-xero) are made of these numbers.

The months before you updated to 0.53.0 were closed that day, as the orders were then. A payment you record later for an earlier day changes the money of that month, not what was earned.

## When something is wrong

- **Sponsors can't pay right now** on the Connections screen means that Stripe refused the key or couldn't be reached. You get one email about it. Give the server another key, and it catches up on what it missed. Stripe keeps that for 30 days. If it was longer, you get an email with the days to compare yourself.
- **Stripe can't take this amount** on an order: it has a least amount for each currency, and takes whole tens of the smallest unit in a few, such as Kuwaiti dinars.
- **Write down a payment from Stripe yourself** in an email means that one payment, refund or dispute couldn't be put on its order for a day. It says what Stripe calls it. Every other one goes on as always.

## What it doesn't do

It works out no tax, and keeps no cards to charge again. Each renewal is paid like a first order.

## What next

- [Invoices, shares and your books](accounting.md) has invoices, what partners are due, and files for your accounting program.
- [Running a booking](bookings.md) is everything around the payment: the ad, the results and the renewal.
- [Emails](emails.md) can remind sponsors of what is due.
