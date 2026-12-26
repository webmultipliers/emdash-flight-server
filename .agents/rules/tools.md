# AI apps and other tools

The tools are for any app that speaks MCP. Nothing in a tool, a screen or a document may need one maker's app, and what only one app does is said as that app's.

Rules that break things when they aren't kept. Where one names a test, that test fails first. The others are held only by whoever reads this.

- The MCP tools are named `flight__<name>` at `/_emdash/api/mcp`, and an administrator turns them on under Plugins. EmDash keeps that consent by each tool's name, words, route, input and danger: a change to any of them, even a word of a description, turns every tool off until it is switched off and on again. Say so in the pull request.
- A tool that can put something live, stop it or delete it is `destructive`, so clients ask first. `book` makes only drafts, so it isn't, and its `booking` name makes it safe to call twice.
- Whatever someone can press in the admin has a tool, or a reason not to: `tests/actions.test.ts` reads the actions of `plugin.ts` and fails for a new one that is in neither of its lists. A reason is that it lets someone in, holds a secret, is about what others are due, or can't be undone.
- The tools are in `tools.ts` and, by what they are for, in `tools/`. What they share, the `load()` among it, is in `tools/shared.ts`. All answer in the one shape of `ANSWER`, which only names what every answer can have.
- A tool that changes or deletes several things, or something hard to put right, takes a dry run that writes nothing and says what would happen.
- A new field needs its line in `FIELDS` (`tools/shared.ts`) too. A tool's answer that holds words someone typed carries `UNTRUSTED`.
- What an AI app asks for is kept (`asked.ts`), before it is answered. A new field of a tool goes in `KEPT` or in `PRIVATE` there, and `tests/asked.test.ts` fails until it does: whatever is about a person, a letter, a contract, a file or a secret is private. A field in neither has its words left out. The API isn't in that log.
- The API (`api.ts`) is the same tools at `/api/v1/<name>`, for a program with a key. A new tool needs its line in `CALLS_OF`, with the least a key must be for and the records it changes, an example in `sending()` (`tests/api.test.ts`), which tries every call with keys that shouldn't, and its row in `docs/api.md`. One that no key may call goes in `NO_CALL` with the reason, and a tool that only a key for every site may call has `every`. The names of calls and fields are public and only grow.
- A tool reads records only through the `load()` of `tools/shared.ts`, and gives `actor.sites` to whatever reads another way: a key can be for some sites. What is about people in an answer goes in `PERSONAL` or `impersonal()` (`api.ts`), because a key has no contact details unless someone chose that.
- Only a key's hash is kept. It is read with every call, never kept by a started Worker, so that one that is taken back stops at once. No header lets a web page call the API.
- What connections get is public to the tools that read it: the names of files, columns and message types, and what `webhook-id` means, only grow (`docs/connections.md`). A column with something about a person goes in `PERSONAL` (`feeds.ts`).
- Messages to other tools are read from the change log and the requests, by how far each connection was told. So a change to a request or an order that writes no line in `changes` is one no tool hears of.
- A request reads its tokens with one `prover()` (`key.ts`), which looks for newer keys once at most, and a started Worker does so `MOST_LOOKS` times in a while. `tests/key.test.ts` holds it.
- Sign with `keyOf()` and check with `prove()` or `ours()` (`key.ts`), never with a key kept somewhere else: each started Worker holds a copy, and the key can be replaced at any time.
