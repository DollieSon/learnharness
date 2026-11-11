import { isSubagentFailure, type DemoResult, type SubagentArtifactData, type SubagentResultMeta, type VisualResult } from "./contracts/jobs.ts";
import type { LhViewMessage } from "./view.ts";

/** One delivered demo or figure in a session, for the top-bar Demos menu
 *  (owner, 2026-11-11). `messageId` is the steer message the card renders
 *  from — the card's scroll anchor is messageAnchorId(messageId). */
export interface SessionArtifactEntry {
	messageId: string;
	kind: "demo" | "visual";
	/** Demo: its title. Figure: the first line of the brief that requested
	 *  it (figures carry no title), or "Figure" when that call is missing. */
	label: string;
}

export const FIGURE_FALLBACK_LABEL = "Figure";

/** Every FINISHED demo and figure card in transcript order. Failed builds,
 *  aborts, and in-flight dispatches are left out (they render no artifact);
 *  a re-built demo is a separate card, so it is a separate entry. */
export function listSessionArtifacts(messages: readonly LhViewMessage[]): SessionArtifactEntry[] {
	const briefs = new Map<string, string>();
	const entries: SessionArtifactEntry[] = [];
	for (const message of messages) {
		for (const part of message.parts) {
			if (part.type === "tool-visual" && part.toolCallId) {
				const brief = (part.input as { brief?: unknown } | undefined)?.brief;
				if (typeof brief === "string") briefs.set(part.toolCallId, brief);
			}
		}
		if (message.role !== "user" || !message.id) continue;
		const data = message.parts.find((p) => p.type === "data-subagent-artifact")?.data as SubagentArtifactData | undefined;
		if (!data || (data.kind !== "demo" && data.kind !== "visual") || !data.result) continue;
		if (isSubagentFailure(data.kind, data.result)) continue;
		if (data.kind === "demo") {
			const title = (data.result as DemoResult).title;
			if (typeof title !== "string") continue; // the card can't display it either
			entries.push({ messageId: message.id, kind: "demo", label: title.trim() || "Interactive demo" });
			continue;
		}
		if (typeof (data.result as VisualResult).svg !== "string") continue;
		const toolCallId = (message.metadata as { subagentResult?: Partial<SubagentResultMeta> } | undefined)?.subagentResult?.toolCallId;
		const brief = toolCallId ? briefs.get(toolCallId) : undefined;
		entries.push({ messageId: message.id, kind: "visual", label: firstLine(brief) ?? FIGURE_FALLBACK_LABEL });
	}
	return entries;
}

function firstLine(text: string | undefined): string | null {
	const line = text?.split(/\r?\n/).map((l) => l.trim()).find(Boolean);
	return line || null;
}
