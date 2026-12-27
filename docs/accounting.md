# Invoices, shares and your books

A sponsorship leaves some paperwork behind. The server writes it for you: invoices for sponsors, what a partner is due of what you earned, and files for your accounting program.

It isn't an accounting program itself, so your books stay in yours. It knows no tax law either: [you type the tax](#tax).

To be paid, see [Taking payments](payments.md). What you earned in each month is [there too](payments.md#what-you-earned-in-each-month).

## Invoices

Some sponsors can't pay without an invoice, because their own bookkeeper asks for it.

1. On your site's screen, under **Settings**, **Invoices**, write your business as it should be named, with its address and any tax number, and how to pay you. Numbers start with your site's key, such as `BLOG-`, or what you choose. If you sent invoices before, set the next number, so that they go on from there.
2. On the sponsor's form, write their business under **Invoices to**. Without it, an invoice has only their name.
3. On the order, under **Money**, open **Write an invoice**. It is for the whole price, or for the next part of an order [paid in parts](payments.md#paid-in-parts).
4. Send them the link, or open it and print it or save it as a PDF. The sponsor's private page has it too, and a site with [emails to sponsors](emails.md) on emails it. Later, **Reports**, **Invoices** lists those of the days you choose.

### What to know about them

- **An invoice never changes and can't be deleted**, so your numbers have no gaps. What is on it stays as it was, whatever you change on the order later.
- **To correct one, write a credit note** for all of it or a part, with the reason. It gets the next number of the same series. Then write a new invoice if there should be one.
- An order can't be billed for more than its price. If you lower the price afterwards, or cancel the order, its screen says what is billed too much.
- Where the order has [a price for each line](payments.md#what-each-line-costs), the invoice lists them. One for a part of the price lists all of them too, because a payment isn't for one line. With tax on the invoice, each of those prices has its tax in it, and says so.
- Invoices say what you asked for. They don't change what an order owes, and aren't what marks it as paid.
- Whoever has the link can open an invoice. If it got out, replace it or turn it off on the order.

### Tax

You type how much of the price is tax, and its name. It is a part of the price, never added to it, and nothing here works it out or knows your law. Some countries, such as Italy and Poland, ask for invoices in an official electronic format. These aren't that. Ask someone who knows what an invoice has to say where you are.

## Shares for other people

If someone else gets a part of what you earn, such as a writer or whoever sold the package, the server works out how much. You pay them yourself. Only administrators see this.

Under **Reports**, **Shares**, open **Give or change a share**: who, of which placement or package, how many percent, and from which day on.

### How a share is worked out

- The table says what each person is due of what [each month earned](payments.md#what-you-earned-in-each-month), and what stays with you. It goes by what was earned, not by what was paid.
- An order that was booked from a package's request goes by the shares of that package, on the days it has any. On other days, and for any other order, it goes by the placements: by [what each flight costs](payments.md#what-each-line-costs) where you said so, or else its price counts alike for each of its flights and each post or episode. Those last have no shares of their own, so their part stays with you.
- All shares of one placement or package come to 100% at most, on every day.
- **To change one**, save another percent from a later day. 0 ends it. What was due before stays.
- A share can't start in a month that is closed, and what was due in a closed month never changes. When an order of such a month changes later, the difference is in the month that is open then. So it is when you change what its lines cost.
- Cents that don't divide stay with you.
- **Remove a name** takes the name out for good. The amounts stay, under a number.

A request from before version 0.54.0 doesn't know its package, so its order goes by its placements.

## Files for QuickBooks Online and Xero

Nobody wants to type a month of payments twice. Each month that is over has a file for your accounting program, under **Reports**, **Earned by month**, at the end. Only administrators can download it.

**These files follow the columns each program asks for, but haven't been tried with a real account yet.** Import one small month first, and look at it before you go on. If something doesn't fit, [tell us](https://github.com/webmultipliers/emdash-flight-server/issues).

### Name your accounts

First open **Name your accounts**. Write each account as your program has it: QuickBooks finds it by its name, and Xero by its code.

| Account | What it is | Kind |
| --- | --- | --- |
| Money received | What sponsors paid. Not the bank account itself: Xero refuses that in a journal, and it would count twice with your bank feed. Match it with what reaches the bank | Current asset |
| Sponsor balances | What was paid and isn't earned yet. Below zero, it is what sponsors still owe | Current liability |
| Advertising income | What the month earned | Income |
| Credits given | What it cost you to make up for ads that fell short | Expense, or income below zero |

### Choose how payments get there

There are two ways:

- **In the journal.** One file a month has everything: money that came in and went back, what was earned, and credit that was used. It is the simplest.
- **I import invoices, and record payments on them.** You get a second file with the month's invoices, and the journal leaves payments out. The invoices go to your account for sponsor balances, and the journal moves what was earned from there to your income. In QuickBooks, the product or service on them has to sell into that account.

Never do both for the same payment.

### What goes where

| Here | In the journal |
| --- | --- |
| Money that came in | Debit money received, credit sponsor balances |
| Given back | Debit sponsor balances, credit money received |
| Either one for a change of an order that isn't made | The same accounts, on a line of its own that says so |
| Earned, and corrections to earlier months | Debit sponsor balances, credit advertising income |
| Credit used | Debit credits given, credit sponsor balances |

| On an invoice | QuickBooks Online | Xero |
| --- | --- | --- |
| Number | Invoice No | InvoiceNumber |
| Sponsor | Customer | ContactName |
| Date, and when it is due | Invoice Date, Due Date | InvoiceDate, DueDate |
| What it is for | Item Description | Description |
| Amount, with any tax in it | Item Rate, Item Amount | UnitAmount |
| The account | through Item(Product/Service) | AccountCode |
| Tax rate | not in the file | TaxType |

### Before you import

- With more than one website, the files are for all of them together, and **Files for one website** has them apart, for books of its own. Import one or the other, never both. An order counts for the website of its first flight, and one that was deleted is only in the files of all websites.
- Each currency has files of its own. A journal is dated on the last day of its month.
- A journal has a line for each order. If that is more than the program takes, 1,000 for QuickBooks and 300 for Xero, it has one for each sponsor, or else only sums.
- QuickBooks takes up to 100 invoices at a time. If a month has more, split that file, with the first line in each part.
- **When Xero asks whether amounts include tax, say that they do.** In QuickBooks, choose the way days are written that you chose here, and turn on custom transaction numbers first so that it keeps yours.
- **Credit notes aren't in the file**, because neither program takes them from it. The screen says which months have some: enter those yourself.
- **Tax isn't taken out of what was earned.** If your prices hold tax, move it to your tax account yourself, or ask your accountant how.
- With invoices, credit that a sponsor used leaves the same amount open on their invoice as on their balance. Clear one against the other.
- A payment you write down late changes the file of the month it came in, so download that one again. What was earned in it stays.
- Trades, free ads and [shares](#shares-for-other-people) aren't in the files.

For other programs, [Connections](connections.md) has the same records as plain files.

## What next

- [Taking payments](payments.md#what-you-earned-in-each-month) says how a month's earnings are worked out.
- [Connecting other tools](connections.md) puts the same numbers in a spreadsheet.
