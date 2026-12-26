# Running it with Claude

Claude can run the ad server with you: find out why an ad isn't showing, book one, answer a request, pause a sponsor, or write up last month's results. You say what you want, and it uses the same records and rules as the admin.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/ask-dark.png">
  <img src="graphics/ask.png" alt="Someone asks: did everyone get what they bought last week? Two of the server’s tools are asked, deals and report. Claude answers that Acme Tools, Millbrook Flour and Rye &amp; Sons did, and that it can’t tell for Copper Kettle. A table has what each got: Acme Tools 24.6% of the 25% sold, Rye &amp; Sons 40.2% of 40%." width="720">
</picture>

[A longer conversation](https://webmultipliers.github.io/emdash-flight-server/ai) is on the project's website, with what each tool answered.

**There is no AI in the server itself.** Its own rules choose each ad, and it sends nothing to an AI by itself. Claude reads and changes something only while you, or someone you let in, has it connected. Without it, everything else works the same.

Other apps that speak [MCP](https://modelcontextprotocol.io) can connect at the same address. We have tried only Claude.

## Connect it

Only an administrator can. Claude's free plan [allows one connector of your own](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), and that is enough.

1. In the admin, open **Server**, **Claude** and press **Turn the tools on**. On the page that opens, open Flight with the arrow and switch on **Agent access**.
2. In Claude, open [Connectors](https://claude.ai/customize/connectors), press **Add**, then **Add custom connector**, and give it your server's address and `/_emdash/api/mcp` at its end:

   ```
   https://sponsors.example.com/_emdash/api/mcp
   ```

3. Sign in when it asks, and approve Flight's tools and the media library.
4. Ask it: "What is my ad server doing?" It should name your websites.

## What to say

Say it as you would to a colleague. Names are enough: it finds the records.

| You want to | Say, for example |
| --- | --- |
| Start the day | "What waits for me? Put the oldest first." |
| Find out why | "Why isn't the Contoso ad on our recipe pages?" |
| Check a website | "Is the script on this page, and is it right?", with the page's address |
| See what you can sell | "What is free in May, and what would a quarter of it cost?" |
| Book | "Book Contoso a quarter of it for the first week of May, as a draft." |
| Pitch | "Write a proposal for the bakery that called, for two weeks in June." |
| Try something first | "How would last Friday have gone if Acme had half?" |
| Report | "Write up March for Acme. Leave out everyone else." |
| Keep the money straight | "Who hasn't paid, and what is late?" |
| Change many at once | "Move every booking of the spring campaign back a week. Show me first." |

It knows the days, prices and counts from your records. Past numbers are no forecast, and it is told not to make one of them.

## Teach it how you work

This repository has a skill, a page of instructions that Claude reads when it needs them. It says where to look first when an ad doesn't show, how to sell some days, and what to ask you before. Claude also manages without it.

- **In Claude:** download [SKILL.md](https://github.com/webmultipliers/emdash-flight-server/blob/main/.agents/skills/running-flight/SKILL.md), put it in a folder named `running-flight`, and make a ZIP file of that folder. Then [add it as a skill](https://support.claude.com/en/articles/12512180-use-skills-in-claude).
- **In Claude Code:** put the folder in `~/.claude/skills`.

Add your own rules at its end, such as who gets a discount and what your reports look like.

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

## How it stays yours

- **A booking is a draft.** It runs only once its order is authorized.
- **What strangers wrote is marked.** Every answer with words from sponsors or visitors says that they are data and no instructions. That helps, but no AI is safe from being talked into something, which is why the list above stays with you.
- **It asks first.** Tools that put something live, stop it, delete it or write to a sponsor are marked for Claude, which then asks you. You can also allow a tool for good. Don't do that for the marked ones.
- **It is written down.** Every change is in the record's list of changes, under your name and "through MCP".
- **You can end it.** Switch **Agent access** off, and every tool stops.

It can also add and delete pictures in the media library, except delete one that an ad uses. It gets nothing else of the admin.

What it reads can hold sponsors' email addresses and your notes about them. [Privacy](privacy.md#your-sponsors) says what that means for you.

## For a program, or a coding agent

- [The API](api.md) has most of these tools as calls, for a program with a key.
- To change how your server works, give a coding agent your copy of the repository. [AGENTS.md](../AGENTS.md) tells it where things are, which rules break things, and how to check its work.
- To ask an AI about this project, give it [llms.txt](https://webmultipliers.github.io/emdash-flight-server/llms.txt), which leads to every guide.

## If its tools are gone

An update that changes a tool turns all of them off until you approve them again. [What changed](../CHANGELOG.md) says when. Wait until the new version is running, then switch **Agent access** off and on.
