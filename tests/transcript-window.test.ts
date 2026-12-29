import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	joinSlices, sliceTranscript, teachSeamOf, transcriptAfter, transcriptBefore, transcriptExcerpt, transcriptIndexOf, transcriptLength,
	type TranscriptSlice,
} from "../src/core/transcript-window.ts";
import type { LhViewMessage, LhViewPart } from "../src/core/view.ts";

const text = (id: string): LhViewPart => ({ type: "text", id: `${id}-t0`, text: `Passage ${id}`, state: "done" });
const step: LhViewPart = { type: "step-start" };
const run = (prefix: string, n: number): LhViewPart[] => Array.from({ length: n }, (_, i) => [step, text(`${prefix}${i}`)]).flat();

// user, a 40-passage run, user, a 20-passage run → 1 + 80 + 1 + 40 parts.
const messages: LhViewMessage[] = [
	{ id: "u1", role: "user", parts: [{ type: "text", text: "hi" }] },
	{ id: "a0", role: "assistant", parts: run("a", 40) },
	{ id: "steer", role: "user", parts: [{ type: "data-subagent-artifact", data: {} }] },
	{ id: "b0", role: "assistant", parts: run("b", 20) },
];
const ids = (slices: readonly TranscriptSlice[]) => slices.flatMap((s) => s.message.parts).filter((p) => p.id).map((p) => p.id);

describe("transcript windows", () => {
	it("addresses a native message inside a grouped run, and a card by its own id", () => {
		assert.equal(transcriptLength(messages), 122);
		assert.equal(transcriptIndexOf(messages, "a0"), 2, "the passage, not the group's leading step");
		assert.equal(transcriptIndexOf(messages, "a7"), 16);
		assert.equal(transcriptIndexOf(messages, "steer"), 81);
		assert.equal(transcriptIndexOf(messages, "gone"), null);
	});

	it("bounds a window inside ONE giant message and keeps the passage in it", () => {
		const excerpt = transcriptExcerpt(messages, { around: "a20" });
		assert.equal(excerpt.anchorId, "a20");
		assert.equal(excerpt.slices.length, 1);
		assert.ok(ids(excerpt.slices).includes("a20-t0"));
		assert.ok(ids(excerpt.slices).length < 15, "a window, not the whole run");
		assert.equal(excerpt.slices[0]!.partOffset, excerpt.from - 1);
	});

	it("an unknown or absent message opens at the session's end", () => {
		for (const around of ["gone", null]) {
			const excerpt = transcriptExcerpt(messages, { around });
			assert.equal(excerpt.anchorId, null);
			assert.equal(excerpt.to, 122);
			assert.ok(excerpt.from > 81);
		}
	});

	it("paging both ways from any window rebuilds the exact transcript", () => {
		let { from, to, slices } = transcriptExcerpt(messages, { around: "a20" });
		while (from > 0) {
			const page = transcriptExcerpt(messages, { before: from });
			assert.ok(page.from < from, "progress");
			slices = joinSlices(page.slices, slices);
			from = page.from;
		}
		while (to < 122) {
			const page = transcriptExcerpt(messages, { after: to });
			assert.ok(page.to > to, "progress");
			slices = joinSlices(slices, page.slices);
			to = page.to;
		}
		assert.deepEqual(slices.map((s) => s.message), messages);
		assert.ok(slices.every((s) => s.partOffset === 0));
	});

	it("walks stop at the ends, and an empty transcript is safe", () => {
		assert.equal(transcriptBefore(messages, 3, 1000), 0);
		assert.equal(transcriptAfter(messages, 120, 1000), 122);
		assert.equal(transcriptAfter(messages, 9999, 1), 122);
		assert.deepEqual(transcriptExcerpt([], { around: "x" }), { from: 0, to: 0, total: 0, anchorId: null, slices: [] });
	});

	it("a run of invisible tool steps still ends a window", () => {
		const tools: LhViewMessage[] = [{ id: "t", role: "assistant", parts: Array.from({ length: 500 }, () => ({ type: "tool-grep", state: "output-available", output: "x" })) }];
		assert.ok(500 - transcriptBefore(tools, 500, 8) <= 81);
	});

	it("carries the teach seam in full-message coordinates", () => {
		const taught: LhViewMessage[] = [
			{ id: "u", role: "user", parts: [{ type: "text", text: "go" }] },
			{ id: "p", role: "assistant", parts: [
				step, { type: "tool-probe_done", state: "output-available", output: { ok: true } },
				step, text("x"), step, { type: "tool-quiz", state: "output-available", input: { nodeId: "n1" }, output: {} },
			] },
		];
		const seam = teachSeamOf(taught);
		assert.deepEqual(seam, { messageIndex: 1, step: 4 });
		for (const slice of sliceTranscript(taught, { from: 3, to: 7 })) assert.equal(slice.teachStep, 4);
		assert.equal(teachSeamOf(messages), null);
	});
});
