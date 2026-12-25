---
name: flight-screens
description: Design, change or review a screen of Flight's admin, a page sponsors see, or anything a reader sees on a website. Use before adding a field, a form, a list, a button, a tab or a page, and before a pull request that changes how any of them looks.
---

# Flight's screens

How to make a screen of this server that is easy to read, built from the parts the admin already has, and checked the way its owner checks it. `AGENTS.md` says what the code must do ("The admin's screens"). This says how the result should look and read, and how to prove it.

## Before you change anything

1. **Look first.** Start the dev server and take pictures of the screen as it is (`look.mjs`, below). You can't judge a screen from its code.
2. **Find the established pattern.** For a table, a calendar, a form or a flow, look up how products people already know solve it (Google Ad Manager, Stripe's dashboard, Cloudflare's dashboard, Linear) and how usability research describes it (nngroup.com). Build that, once. Don't invent a layout, and don't adjust one by trial and error.
3. **Read what Kumo has.** `node_modules/@cloudflare/kumo/ai/USAGE.md` lists every part, and `component-registry.md` beside it has each one's props. EmDash's docs are at `https://docs.emdashcms.com/mcp`. Check a prop there, not from memory.
4. **Don't ask the owner what every ad platform already answered.** Do what they do, and say so in the pull request.

## How a screen is made

The server decides and the browser draws. A screen is Block Kit blocks from `src/flight/screens/`, pure and tested, and `src/admin/` draws them with Kumo. So a rule about what is shown, sorted or allowed is never written in React, and a look is never written in a screen's file.

| What the screen needs | Use | Never |
| --- | --- | --- |
| A list of records | `table()` in `screens/shared.ts`, drawn by `Table.tsx` | a table of your own |
| A field | a `FormField`, drawn by `Form.tsx` with Kumo's `Input`, `InputArea`, `Select`, `Checkbox.Group`, `Switch` | a bare `<input>` |
| A title of a part | `heading()`, with its one button beside it | a `header` block in the middle of a screen |
| Numbers at a glance | `stats()` | numbers in a sentence |
| What something is, part by part | a table whose columns have no labels (drawn as a list of terms) | a paragraph |
| Several long parts | a `tab` block (Kumo `Tabs`) | one page that scrolls for ever |
| Something rarely needed | an `accordion` block (Kumo `Collapsible`), closed | a part that is always open |
| A link, a key or a line to copy | a `code` block of one line (Kumo `ClipboardText`) | text to select by hand |
| A state | a `badge` column, with its color in `toneOf()` | color without its word |
| Nothing there yet | the table's `empty` words, which say what to do next | a title with nothing under it |

A part that Kumo has is used as Kumo made it. If a block can't say what a screen needs, add to the block and draw it in `src/admin/`, as the calendar does. Colors are Kumo's tokens (`var(--color-kumo-*)`, `var(--text-color-kumo-*)`), never a hex value and never a `dark:` rule: the tokens turn dark by themselves.

## Rules for each kind of screen

**Forms**

- A label is a name of one to four words. What explains it comes after a period, a colon, a comma or a bracket, and `said()` puts it under the field in small print: `"Last day (leave empty for no end)"`. Check how a new label splits.
- A placeholder is an example (`750.00`), never an instruction: it is gone once someone types.
- More than a dozen fields get named parts in `PARTS` (`screens/forms.ts`). What most people fill in is on top and open (`OPEN`), and the other parts are closed and say what is set in them.
- A field that only matters for one choice has a `condition`, so it isn't there otherwise.
- One main button, at the end, named for what it does ("Make the draft", never "Submit"). What deletes or stops something is `danger` and asks first.
- A form that can't be saved stays filled in, and says what is wrong in words that name the field.

**Lists**

- The first column is the record's name, as its button. A column says one fact. About six show; the rest are `extra()`, under Columns.
- Numbers and money are right-aligned and sorted by their value (`by`), dates by their day.
- A list that can grow is searched, sorted and paged by the database (`LISTS` in `load.ts`).

**A record's screen**

- Its title names the record. The way back and the one or two things done most are in the top bar; everything else is beside the part it belongs to.
- More than two phone screens long, it is in tabs (`tabbed()` in `screens/records.ts`): first what someone came to see or has to do, then what belongs together, its form under **Settings**, and **Changes** with deleting last. Five tabs at most, of one to four words.
- No tab is longer than about two phone screens. The owner called longer ones "incredibly complex and long".
- A sentence between parts is a `context` block and says one thing. If it needs three, the screen is missing a part.

**Words**

- Plain words, for someone who runs a website and doesn't write code. Say what happens, in the order it happens. No jargon of ad tech without its meaning beside it.
- Buttons and titles are in sentence case. The same thing has the same name on every screen, in the guide and in `docs/`.
- Never promise what isn't known: no forecast, and a missing number is said, never shown as 0.

**Pages sponsors see** (`sponsor.ts`, `proposals.ts`, `named.ts`, `kit.ts`)

- They carry the site's name, logo and color, never this product's. They work without JavaScript, on a phone first, and print cleanly where a sponsor may keep them.
- What someone has to do or came to read is open, and the rest is one line to press (`<details>`). A page that isn't a document stays within about two phone screens.
- They never show another sponsor, a tier, a share or anything from the operator's own lists.

**What a reader sees on a website** (`client/`)

- As small as the AdChoices mark: a word or an icon by the label, and a few lines of small print over the ad. Never a panel, never large buttons, never anything that moves the page. The owner rejected exactly that once.
- Nothing a reader can type into.

## Check it

A screen isn't done until you have looked at it.

1. `pnpm dev`, then `node .agents/skills/flight-screens/look.mjs` with the pages you changed. It takes each one at 1280 pixels in light and at 390 pixels in the dark, whole, and says where a page scrolls sideways. Nothing may.
2. Open every picture. Look for: labels that wrap differently in one row, a part with nothing in it, two main buttons, two buttons too close together to press on a phone, text below 12 pixels, and anything cut off.
3. Use it: fill in the form, save with Enter, and make it fail once. Use the keyboard alone, and check that focus can be seen.
4. With many records too. A screen that is fine with 3 orders can break with 300 (`tests/scale.test.ts` opens them with 10,000).
5. Put a before and an after picture in the pull request, phone and computer, and say what was not tried, such as Safari.
6. Change `docs/start.md` and the guide where a name or a button changed.

`look.mjs` needs Playwright, which isn't one of this repository's packages: run it where one is installed, or with `npx playwright`.
