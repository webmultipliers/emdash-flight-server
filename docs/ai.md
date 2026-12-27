# Running it with AI

Ask "why isn't the Contoso ad showing?" and get the reason, without opening a screen. Your AI can run the ad server with you: book an ad, answer a request, pause a sponsor, or write up last month's results. You say what you want, and it uses the same records and rules as the admin.

It works with any app that speaks [MCP](https://modelcontextprotocol.io), an open standard: a common plug between an AI app and a program it can use. Claude, ChatGPT, Codex, Cursor and many more have it. Your server has the other end built in, so there is nothing else to install.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/ask-dark.png">
  <img src="graphics/ask.png" alt="Someone asks: did everyone get what they bought last week? Two of the server’s tools are asked, deals and report. The AI answers that Acme Tools, Millbrook Flour and Rye &amp; Sons did, and that it can’t tell for Copper Kettle. A table has what each got: Acme Tools 24.6% of the 25% sold, Rye &amp; Sons 40.2% of 40%." width="720">
</picture>

[A longer conversation](https://webmultipliers.github.io/emdash-flight-server/ai) is on the project's website, with what each tool answered.

**There is no AI in the server itself.** Its own rules choose each ad, and it sends nothing to an AI by itself. An AI app reads and changes something only while you, or someone you let in, has it connected. Without it, everything else works the same.

## Connect it

Only an administrator can.

1. In the admin, open **Server**, **AI** and press **Turn the tools on**. On the page that opens, open Flight with the arrow and switch on **Agent access**.
2. In your AI app, add an MCP server with your server's address and `/_emdash/api/mcp` at its end. Some apps call it a connector or a plugin.

   ```
   https://sponsors.example.com/_emdash/api/mcp
   ```

3. Sign in when it asks, and approve Flight's tools and the media library.
4. Ask it: "What is my ad server doing?" It should name your websites.

### Where to add it in your app

Where step 2 is differs by app, and moves now and then. This is as we found it in December 2026. If it isn't where this says, follow the link.

| App | Where to add it |
| --- | --- |
| Claude | [Connectors](https://claude.ai/customize/connectors), **Add**, **Add custom connector**. [The free plan allows one](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) |
| Claude Code | `claude mcp add --transport http flight <address>`, then `/mcp` to sign in |
| ChatGPT | On the web, in a Business, Enterprise or Edu workspace: **Plugins**, the plus button, **Add custom MCP server**. [OpenAI's help](https://help.openai.com/en/articles/12584461) says who in a workspace may |
| Codex | `codex mcp add flight --url <address>`. It opens the page to sign in. [Codex's guide](https://learn.chatgpt.com/docs/extend/mcp) |
| Cursor | `"flight": { "url": "<address>" }` under `mcpServers` in `mcp.json`. [Cursor's guide](https://cursor.com/docs/context/mcp) |
| VS Code | **Chat: Open Customizations**, **MCP Servers**, **Add Server**, **HTTP**. [VS Code's guide](https://code.visualstudio.com/docs/copilot/customization/mcp-servers) |
| Mistral | An administrator adds it as a custom MCP connector. [Mistral's guide](https://docs.mistral.ai/le-chat/knowledge-integrations/connectors/mcp-connectors) |
| Another | It has to reach MCP servers over HTTP (often "remote" or "streamable HTTP") and sign in with OAuth. It registers itself: there is no client ID or key to fill in |

**What has been tried:** Claude, on a running server, and OpenAI's Codex, which signed in, read the tools and called them on a test server. The others are from their makers' own guides. [Tell us](https://github.com/webmultipliers/emdash-flight-server/issues) how yours went.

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

This repository has a skill, a page of instructions that an AI reads when it needs them. It says where to look first when an ad doesn't show, how to sell some days, and what to ask you before. Your AI also manages without it.

It is one file, [SKILL.md](https://github.com/webmultipliers/emdash-flight-server/blob/main/.agents/skills/running-flight/SKILL.md), in [an open format](https://agentskills.io) that many apps read. Put it in a folder named `running-flight`.

- **In a coding agent,** put that folder where yours looks for skills: `~/.claude/skills` for Claude Code, and [Codex](https://learn.chatgpt.com/docs/build-skills) and [Cursor](https://cursor.com/docs/skills) say where theirs is.
- **In Claude,** make a ZIP file of the folder and [add it as a skill](https://support.claude.com/en/articles/12512180-use-skills-in-claude).
- **In an app without skills,** paste the text of the file into its instructions, or into a project.

Add your own rules at its end, such as who gets a discount and what your reports look like.

## What it can do

- **Read** what every screen says: records, reports, what is free, where each deal stands, what an ad still needs, what was changed and by whom, how the server is, and these guides.
- **Find out why** an ad does or doesn't show, how a past day would have been split with another booking, and what is wrong with the script on a page.
- **Sell.** Work out what a package costs, book it as a draft, answer requests and the waiting list, write proposals, ask for an order to be accepted, follow prospects, and renew.
- **Look after ads.** Change them, give an HTML ad its files, check their links, write to a sponsor under an ad, move a booking, and pause one order or a hundred.
- **Keep the money.** Record payments, split a price into parts, give and use credit, write invoices and credit notes, and make the files for your accounting.
- **Set up.** Add placements and packages, get the code for your website, make an "Advertise here" ad, keep templates, bring records from another ad server, and connect other tools.
- **Delete** and archive. A record with counts can't be deleted.

Before a bigger change, it can ask what it would do: saving, deleting and changing many records all have a dry run that writes nothing. When someone changed a record since your AI read it, nothing is saved over them.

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

- **A booking is a draft.** It runs only once its order is approved, by setting it to **Authorized**.
- **What strangers wrote is marked.** Every answer with words from sponsors or visitors says that they are data and no instructions. That helps, but no AI is safe from being talked into something, which is why the list above stays with you.
- **It can ask first.** Tools that put something live, stop it, delete it or write to a sponsor are marked. What follows from the mark is up to the app: most ask you, and many let you allow a tool for good. Don't do that for the marked ones, and try one on a draft to see whether yours asks.
- **It is written down.** Every change is in the record's list of changes, under your name and "through MCP".
- **What it asked for is written down too.** **Server**, **AI requests** lists every tool an app called, also when it only read something: what was sent, from which app, and whether it was answered, sent back, not allowed or failed. Choose a person, an app or an outcome, and press a tool's name for all of it. Contact details, letters, files and secrets are left out. Only administrators see it, and no tool reads it.
- **You can end it.** Switch **Agent access** off, and every tool stops.

It can also add and delete pictures in the media library, except delete one that an ad uses. It gets nothing else of the admin. An app may list tools of EmDash's own besides, for content and pages. Those answer that they aren't allowed.

What it reads can hold sponsors' email addresses and your notes about them. It goes to the maker of the app you use, under their terms. [Privacy](privacy.md#your-sponsors) says what that means for you.

## For a program, or a coding agent

- [The API](api.md) has most of these tools as calls, for a program with a key.
- To change how your server works, give a coding agent your copy of the repository. [AGENTS.md](../AGENTS.md) tells it where things are, which rules break things, and how to check its work.
- To ask an AI about this project, give it [llms.txt](https://webmultipliers.github.io/emdash-flight-server/llms.txt), which leads to every guide.

## If it says the server is unavailable

“Service Unavailable” or error 1102 means that Cloudflare stopped a request that took too much computing. Cloudflare’s free plan allows [10 milliseconds for each](https://developers.cloudflare.com/workers/platform/limits/#cpu-time), the $5 plan 30 seconds. Before version 0.100.3 each request of an AI app took far more than that, so update first. If it still happens now and then, ask again, or tell your app to call one tool at a time. If it happens often, the $5 plan ends it.

The server can’t count what Cloudflare stopped, because it hears nothing of it. In Cloudflare’s dashboard, open the Worker’s **Metrics** and look for “Exceeded CPU limit”. What failed in the server itself is on the Overview, and an AI app gets it with the server’s status.

## If its tools are gone

An update that changes a tool turns all of them off until you approve them again. The Overview says so, administrators get [an email](emails.md), and [what changed](../CHANGELOG.md) says it beforehand. Wait until the new version is running, then switch **Agent access** off and on.

## What next

- [Running a booking](bookings.md) says what you can ask for along the way.
- [The admin](admin.md) is for the days you would rather look yourself.
