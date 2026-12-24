# Taking payments with Stripe

Sponsors can pay an order from their private page, straight into your own Stripe account. The order then says by itself that it is paid. This software takes no part of the money and never sees a card number.

You need a Stripe account that can take payments. Stripe charges its usual fees.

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

There is no webhook to set up.

### Try it first

Make the key in a [Stripe sandbox](https://docs.stripe.com/sandboxes) instead. It starts with `rk_test_`. Everything works the same, with [Stripe's test cards](https://docs.stripe.com/testing), and no money moves. **Such a payment still marks its order as paid**, so use an order you made for it. You can remove a test payment from an order. Then connect the live key in its place.

## What a sponsor sees

Once you made a booking of their request, their private page has a **Pay** button with what the order still owes. It opens Stripe's page, with the ways to pay that you turned on in Stripe. Afterwards they are back on their private page, which says that it is paid.

The button isn't there when the order is cancelled, has no price or is paid, when the hold on its days ended, or when the order has a **Payment link** of its own. The link is shown then.

A payment from a bank account can take some days. The page says that it is on its way, and a draft keeps its days in the meantime.

## Goes live once it is paid

A package and an order have this choice. A draft booking with it is set to **Authorized** by itself once all of it is paid, through Stripe or recorded by you, and its ad runs on its days. Read the ad before you make the booking, because nothing waits for you after that.

If the hold on its days ended before the payment came, the order stays a draft and you get an email. Look whether the days are still free.

Without this choice, you authorize every order yourself, as before.

## Refunds and disputes

- **Give money back in Stripe.** It shows on the order within the hour. The ad goes on until you pause the order.
- **A dispute** emails you, and shows on the order. Answer it in Stripe before its deadline. If it is lost, the money that went back shows on the order.

A payment that came through Stripe can't be removed from its order. One you recorded by hand can.

## When something is wrong

- **Sponsors can't pay right now** on the Connections screen means that Stripe refused the key or couldn't be reached. You get one email about it. Give the server another key, and it catches up on what it missed. Stripe keeps that for 30 days.
- **Stripe can't take this amount** on an order: it has a least amount for each currency, and takes whole tens of the smallest unit in a few, such as Kuwaiti dinars.

## What it doesn't do

It sends no invoices, works out no tax, and keeps no cards to charge again. Each renewal is paid like a first order.
