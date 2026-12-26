/** The Claude screen: how it is let in. */

import type { Block } from "@emdash-cms/blocks/server";

/** How Claude is let in: EmDash keeps a plugin's tools off until an administrator approves them. */
export function connecting(server: string): Block[] {
	return [
		{ type: "header", text: "Claude" },
		{
			type: "section",
			text: "Claude can run this ad server with you: find out why an ad isn’t showing, book one, pause a sponsor, or write up last month’s results.",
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
			text: "2. In Claude, open Customize, then Connectors, and add a custom connector with this address. Sign in when it asks, and approve Flight’s tools and the media library.",
		},
		{ type: "code", language: "jsonc", code: `${server}/_emdash/api/mcp` },
		{
			type: "context",
			text: "Claude books as a draft, and is told to ask you before anything goes live, stops or is deleted. Every change it makes is in the record’s list of changes, under your name and “through MCP”.",
		},
	];
}
