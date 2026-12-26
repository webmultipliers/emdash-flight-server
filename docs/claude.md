# Running it with Claude

Claude can run the ad server with you: find out why an ad isn't showing, book one, answer a request, pause a sponsor, or write up last month's results. Other apps that speak MCP can too.

Only an administrator can connect one.

## Connect it

1. In the admin, open **Server**, **Claude** and press **Turn the tools on**. On the page that opens, open Flight with the arrow and switch on **Agent access**.
2. In Claude, open Settings, Connectors, and add a custom connector with your server's address and `/_emdash/api/mcp` at its end:

   ```
   https://sponsors.example.com/_emdash/api/mcp
   ```

3. Sign in when it asks, and approve Flight's tools and the media library.

## What it can do

- **Read** what every screen says: records, reports, what is free, where each deal stands, what an ad still needs, what was changed and by whom, how the server is, and these guides.
- **Find out why** an ad does or doesn't show, how a past day would have been split with another booking, and what is wrong with the script on a page.
- **Sell.** Work out what a package costs, book it as a draft, answer requests and the waiting list, write proposals, ask for an order to be accepted, follow prospects, and renew.
- **Look after ads.** Change them, give an HTML ad its files, check their links, write to a sponsor under an ad, move a booking, and pause one order or a hundred.
- **Keep the money.** Record payments, split a price into parts, give and use credit, write invoices and credit notes, and make the files for your accounting.
- **Set up.** Add placements and packages, get the code for your website, make an "Advertise here" ad, keep templates, bring records from another ad server, and connect other tools.
- **Delete** and archive. A record with counts can't be deleted.

Before a bigger change, Claude can ask what it would do: saving, deleting and changing many records all have a dry run that writes nothing. When someone changed a record since Claude read it, nothing is saved over them.

## What it leaves to you

Some things stay in the admin on purpose, because a tool reads words that strangers wrote, and could be talked into something:

- who can sign in: people, their jobs, and sponsors' accounts;
- anything secret: API keys, Stripe, and the keys of connections;
- what other people are due of what you earn;
- removing someone's personal details, because that can't be undone;
- approving the spot of an ad that was picked by clicking, because a person has to see it;
- backups, and installing a version.

Ask it for one of these and it can only tell you where in the admin it is.

It can also add and delete pictures in the media library, except delete one that an ad uses. It gets nothing else of the admin. Tools that put something live, stop it, delete it or write to a sponsor are marked, so that Claude asks you first. Every change is in the record's list of changes, under your name and "through MCP".

What it reads can hold sponsors' email addresses and your notes about them. [Privacy](privacy.md#your-sponsors) says what that means for you.

## If its tools are gone

An update that changes a tool turns all of them off until you approve them again. [What changed](../CHANGELOG.md) says when. Wait until the new version is running, then switch **Agent access** off and on.
