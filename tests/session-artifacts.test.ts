import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FIGURE_FALLBACK_LABEL, listSessionArtifacts } from "../src/core/session-artifacts.ts";
import type { LhViewMessage } from "../src/core/view.ts";

function dispatch(id: string, tool: "demo" | "visual", toolCallId: string, input: unknown): LhViewMessage {
	return {
		id,
		role: "assistant",
		parts: [
			{ type: "text", text: "Building it…" },
			{ type: `tool-${tool}`, toolCallId, state: "output-available", input },
		],
	};
}

function steer(id: string, kind: string, toolCallId: string, result: unknown): LhViewMessage {
	return {
		id,
		role: "user",
		metadata: { subagentResult: { jobId: `job_${id}`, kind, toolCallId } },
		parts: [
			{ type: "text", text: "(steer)" },
			{ type: "data-subagent-artifact", id: `sa_${id}`, data: { kind, result } },
		],
	};
}

const demoOk = (title: string) => ({ title, notes: "ok", html: "<p>demo</p>" });
const figureOk = { svg: "<svg/>", notes: "drew it" };

describe("listSessionArtifacts (top-bar Demos menu, owner 2026-11-11)", () => {
	it("lists finished demos and figures in transcript order", () => {
		const messages = [
			dispatch("a1", "demo", "call_d1", { title: "Damped oscillator", brief: "…" }),
			dispatch("a2", "visual", "call_v1", { brief: "ONE figure: a unit circle\nwith θ marked" }),
			steer("steer_v1", "visual", "call_v1", figureOk),
			steer("steer_d1", "demo", "call_d1", demoOk("Damped oscillator")),
		];
		assert.deepEqual(listSessionArtifacts(messages), [
			{ messageId: "steer_v1", kind: "visual", label: "ONE figure: a unit circle" },
			{ messageId: "steer_d1", kind: "demo", label: "Damped oscillator" },
		]);
	});

	it("leaves out failed builds, aborts, other job kinds, and undelivered dispatches", () => {
		const aborted: LhViewMessage = {
			id: "steer_ab",
			role: "user",
			metadata: { subagentResult: { jobId: "j", kind: "demo", toolCallId: "call_ab", aborted: true } },
			parts: [{ type: "data-subagent-aborted", data: { kind: "demo" } }],
		};
		const messages = [
			dispatch("a1", "demo", "call_pending", { title: "Still building", brief: "…" }),
			steer("steer_fail_d", "demo", "call_x", { title: "Broken", notes: "FAILED", html: "" }),
			steer("steer_fail_v", "visual", "call_y", { svg: "", notes: "FAILED" }),
			steer("steer_research", "research", "call_r", { brief: "findings", sources: [{ title: "t", url: "u" }] }),
			aborted,
		];
		assert.deepEqual(listSessionArtifacts(messages), []);
	});

	it("labels a figure 'Figure' when its requesting call is missing or has no brief", () => {
		const messages = [
			dispatch("a1", "visual", "call_v1", {}),
			steer("steer_v1", "visual", "call_v1", figureOk),
			steer("steer_v2", "visual", "call_unknown", figureOk),
		];
		assert.deepEqual(
			listSessionArtifacts(messages).map((e) => e.label),
			[FIGURE_FALLBACK_LABEL, FIGURE_FALLBACK_LABEL],
		);
	});

	it("skips leading blank lines in a figure brief", () => {
		const messages = [
			dispatch("a1", "visual", "call_v1", { brief: "\n  \r\n  Number line from -3 to 3  \nmore" }),
			steer("steer_v1", "visual", "call_v1", figureOk),
		];
		assert.equal(listSessionArtifacts(messages)[0]?.label, "Number line from -3 to 3");
	});

	it("keeps every version of a re-built demo as its own entry", () => {
		const messages = [
			steer("steer_d1", "demo", "call_d1", demoOk("Random walk")),
			steer("steer_d2", "demo", "call_d2", demoOk("Random walk")),
		];
		assert.deepEqual(
			listSessionArtifacts(messages).map((e) => e.messageId),
			["steer_d1", "steer_d2"],
		);
	});
});
