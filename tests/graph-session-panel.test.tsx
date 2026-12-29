/**
 * The graph node's session panel and the windowed transcript (owner,
 * 2026-12-29): the excerpt read, and what the shared renderer draws from a
 * window. Hover, click, scroll and resize behavior is browser-verified.
 */
import React from "react";
(globalThis as Record<string, unknown>).React = React;

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-excerpt-"));
process.env.LH_DATA_DIR = dir;
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const { chatExcerpt } = await import("../src/server/chat-excerpt.ts");
const { stores } = await import("../src/server/stores.ts");
const { Transcript, TranscriptBlocks } = await import("../components/transcript.tsx");
const { GraphSessionPanel } = await import("../components/graph-session-panel.tsx");
const { projectView } = await import("../src/core/view.ts");
type LhMessage = import("../src/core/native-messages.ts").LhMessage;

const record = [
	{ id: "u", role: "user", content: "teach me", timestamp: 0 },
	...Array.from({ length: 60 }, (_, i) => ({
		id: `m${i}`, role: "assistant", content: [{ type: "text", text: `Passage number ${i}.` }], stopReason: "stop", timestamp: 0, provider: "p", model: "m",
	})),
] as unknown as LhMessage[];

describe("GET excerpt", () => {
	const chat = stores.chatStore.createChat("Long one");
	stores.chatStore.saveMessages(chat.id, record);

	it("returns a small window holding the passage, not the session", () => {
		const excerpt = chatExcerpt(chat.id, { around: "m30" })!;
		assert.equal(excerpt.title, "Long one");
		assert.equal(excerpt.anchorId, "m30");
		const html = renderToStaticMarkup(<TranscriptBlocks slices={excerpt.slices} />);
		assert.match(html, /id="message-m30"/);
		assert.match(html, /Passage number 30\./);
		assert.doesNotMatch(html, /Passage number (0|59)\./);
	});

	it("unknown chats and unsafe ids read as absent", () => {
		assert.equal(chatExcerpt("chat_nope", { around: null }), null);
		assert.equal(chatExcerpt("../settings", { around: null }), null);
	});
});

describe("the session page's transcript", () => {
	it("first renders only the newest part and says more is coming", () => {
		const html = renderToStaticMarkup(<Transcript messages={projectView(record)} streaming={false} revealAllRef={{ current: null }} />);
		assert.match(html, /Passage number 59\./);
		assert.doesNotMatch(html, /Passage number 10\./);
		assert.match(html, /Loading earlier messages/);
	});

	it("a short session renders whole at once", () => {
		const html = renderToStaticMarkup(<Transcript messages={projectView(record.slice(0, 4))} streaming={false} revealAllRef={{ current: null }} />);
		assert.match(html, /teach me/);
		assert.doesNotMatch(html, /Loading earlier messages/);
	});
});

describe("GraphSessionPanel", () => {
	const node = { id: "n1", name: "Idempotency", statement: "Doing it twice equals once.", aliases: [], createdAt: "", provenance: [{ chatId: "c1", messageId: "m1" }] };
	const panel = (sourceIds: string[]) => renderToStaticMarkup(
		<GraphSessionPanel open={{ node, sourceIds, sessions: { c1: "First session", c2: "Second" }, fileSources: { src_a: "notes.md" } }} onClose={() => {}} />,
	);

	it("links to the full session at the same passage", () => {
		const html = panel(["c1"]);
		assert.match(html, /href="\/chat\/c1#message-m1"/);
		assert.match(html, /Loading conversation/);
		assert.doesNotMatch(html, /aria-pressed/, "one source needs no switcher");
	});

	it("offers a switcher for several sources and prefers a conversation", () => {
		const html = panel(["src_a", "c1"]);
		assert.equal(html.match(/aria-pressed/g)?.length, 2);
		assert.match(html, /href="\/chat\/c1#message-m1"/);
	});

	it("explains an imported file instead of loading a conversation", () => {
		const html = panel(["src_a"]);
		assert.match(html, /notes\.md/);
		assert.match(html, /no conversation to show/);
		assert.doesNotMatch(html, /Open full session/);
	});
});
