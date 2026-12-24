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

- **Read** every record and report, what sponsors asked for and the emails to them, and see what is free.
- **Test a request**, to say why an ad does or doesn't show.
- **Book** and renew. Both make a draft that doesn't run until its order is authorized.
- **Change** records, pause orders, record payments, give and use credit, write invoices and credit notes, answer requests, and send, change or skip emails.
- **Delete** and archive. A record with counts can't be deleted.
- **Share** preview links and an order's private links.

It can also add and delete pictures in the media library, except delete one that an ad uses. It gets nothing else of the admin. Tools that put something live, stop it, delete it or write to a sponsor are marked, so that Claude asks you first. Every change is in the record's list of changes, under your name and "through MCP".

What it reads can hold sponsors' email addresses and your notes about them. [Privacy](privacy.md#your-sponsors) says what that means for you.

## If its tools are gone

An update that changes a tool turns all of them off until you approve them again. [What changed](../CHANGELOG.md) says when. Wait until the new version is running, then switch **Agent access** off and on.
