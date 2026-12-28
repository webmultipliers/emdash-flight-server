/** The Apps screen, under AI: how an app that speaks MCP is let in. */

import type { Block } from "@emdash-cms/blocks/server";

import { go } from "./shared.ts";

/** How an AI app is let in: EmDash keeps a plugin's tools off until an administrator approves them. */
export function connecting(server: string): Block[] {
	return [
		{ type: "header", text: "AI apps" },
		{
			type: "section",
			text: "Your AI can run this ad server with you: find out why an ad isn’t showing, book one, pause a sponsor, or write up last month’s results. Any app that speaks MCP can connect, such as Claude, ChatGPT, Codex or Cursor.",
		},
		{
			type: "section",
			text: "1. Turn the tools on. On the next page, open Flight with the arrow and switch on Agent access. An update that changes a tool stops them until you switch them off and on again.",
		},
		{
			type: "actions",
			elements: [
				{ type: "link", label: "Turn the tools on", appearance: "primary", target: { kind: "external", url: `${server}/_emdash/admin/plugins-manager` } },
			],
		},
		{
			type: "section",
			text: "2. In your AI app, add an MCP server with this address. Some apps call it a connector or a plugin. Sign in when it asks, and approve Flight’s tools and the media library.",
		},
		{ type: "code", language: "jsonc", code: `${server}/_emdash/api/mcp` },
		{
			type: "actions",
			elements: [{ type: "link", label: "Where that is in each app", target: { kind: "external", url: `${server}/guide/docs/ai#connect-it` } }],
		},
		{
			type: "context",
			text: "A booking it makes is a draft. Tools that put something live, stop it or delete it are marked, so that the app can ask you first. Every change is in the record’s list of changes, under your name and “through MCP”.",
		},
		{ type: "actions", elements: [go("What AI apps asked for", { view: "asked" })] },
	];
}
