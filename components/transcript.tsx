"use client";

import { useMemo, type ReactNode } from "react";
import { ArrowRightIcon, FileTextIcon } from "lucide-react";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { Reasoning, ReasoningContent, ReasoningTrigger } from "@/components/ai-elements/reasoning";
import { AnsweredCard } from "@/components/answered-card";
import { describeSubagentSteer, SubagentSteerCard } from "@/components/artifacts/steer-card";
import { CompactionCutDivider, CompactionMomentDivider, type CompactionDividerData } from "@/components/compaction-divider";
import { PathText } from "@/components/file-path-chip";
import { GraphContextCard, type GraphContextData } from "@/components/graph-context-card";
import { PhaseDivider } from "@/components/phase-divider";
import { PlanBlock } from "@/components/plan-block";
import { PluginProblemSubmitted } from "@/components/plugin-problem-submitted";
import { PluginQuestionPart, pluginQuestionTranscript } from "@/components/plugin-question-part";
import { ToolPartRenderer, transcriptToolPresentation } from "@/components/plugin-renderers";
import { ProblemCard, ThinkingCard, type PracticeThinkingData } from "@/components/practice-cards";
import { SubmittedImages } from "@/components/submitted-images";
import { readingThinkingEntry } from "@/components/thinking-block";
import { TranscriptNote, transcriptLearnerSurfaceClass } from "@/components/transcript-entry";
import { renderTranscriptFlow, type TranscriptEntry, type TranscriptEntryKind, type TranscriptGroup } from "@/components/transcript-flow";
import { isSubagentSteer } from "@/components/transcript-rows";
import { cn } from "@/lib/utils";
import {
	firstSourceTextParts, messageAnchorId, textPartMessageId,
	type LhViewPart, type PlanBlockData, type QuestionAnswerData, type TranscriptSlice,
} from "@/src/core";

/**
 * A READ-ONLY window of a session transcript (the graph's session panel).
 * It draws the same entries with the same cards and seams as the session
 * page (chat.tsx, transcript-flow.tsx), minus everything that belongs to a
 * live session: streaming, retries, side questions and entry actions.
 */

/** A centered mono-caps line — chrome, the dismissal register. */
function MarkerLine({ testId, children }: { testId: string; children: ReactNode }) {
	return (
		<div
			data-testid={testId}
			className="flex items-center justify-center gap-1.5 font-ui text-xs font-medium uppercase tracking-wide text-muted-foreground"
		>
			{children}
		</div>
	);
}

/** One user-side marker part (scaffolding, not learner prose). */
function markerEntry(part: LhViewPart, key: number, chatId: string): TranscriptEntry[] {
	const entry = (node: ReactNode, kind: TranscriptEntryKind = "block"): TranscriptEntry[] => [{ key, kind, node }];
	switch (part.type) {
		case "data-graph-context": return entry(<GraphContextCard data={part.data as GraphContextData} />);
		case "data-compaction": return entry(<CompactionMomentDivider data={part.data as CompactionDividerData} />, "work");
		case "data-compaction-cut": return entry(<CompactionCutDivider data={part.data as CompactionDividerData} />, "cut");
		case "data-practice-thinking": return entry(<ThinkingCard data={part.data as PracticeThinkingData} />);
		case "data-plugin-problem-submission":
		case "data-selected-plugin-problem-submission":
			return entry(<PluginProblemSubmitted data={part.data} snapshot={null} chatId={chatId} />);
		case "data-blog-full-text":
			return entry(<MarkerLine testId="blog-text-shared-line"><FileTextIcon className="size-3" />Shared the article&apos;s full text</MarkerLine>);
		case "data-practice-next":
			return entry(<MarkerLine testId="practice-next-line"><ArrowRightIcon className="size-3" />Next problem</MarkerLine>);
		default: return [];
	}
}

function assistantPartEntries(part: LhViewPart, key: TranscriptEntry["key"], anchor: string | undefined, chatId: string): TranscriptEntry[] {
	const entry = (node: ReactNode, kind: TranscriptEntryKind): TranscriptEntry => ({ key, kind, node });
	if (part.pluginProblem || part.selectedProblem) {
		return [entry(<ProblemCard part={{ ...part, state: part.state ?? "input-available", toolCallId: part.toolCallId ?? "" }} />, "block")];
	}
	if (part.pluginQuestion) {
		const presentation = pluginQuestionTranscript(part, false);
		if (presentation.kind === "hidden") return [];
		const reading = presentation.kind === "answered"
			? readingThinkingEntry(key, presentation.answer.readingThinking, presentation.answer.images?.readingThinking) : null;
		const card = entry(<PluginQuestionPart part={part} chatId={chatId} />, "block");
		return reading ? [reading, card] : [card];
	}
	if (part.state === "output-error" && part.type.startsWith("tool-") && part.errorText !== "Operation aborted") {
		return [entry(<TranscriptNote align="center" testId="tool-retry">Retrying…</TranscriptNote>, "work")];
	}
	switch (part.type) {
		case "text": {
			const blank = !part.text?.trim();
			return [entry(
				<div id={anchor} data-source-message-id={textPartMessageId(part.id) ?? undefined} className="lh-source-passage" data-transcript-anchor={blank ? "" : undefined}>
					{!blank && <MessageResponse>{part.text}</MessageResponse>}
				</div>, blank ? "anchor" : "prose",
			)];
		}
		case "data-plan-block":
			// A frozen snapshot. The full-plan popup belongs to the session page.
			return [entry(<PlanBlock data={part.data as PlanBlockData} onOpen={noop} />, "block")];
		case "tool-quiz":
		case "tool-probe":
		case "tool-ask_user_question":
		case "tool-explain":
		case "tool-recall": {
			// Pending questions belong to the session's dock.
			if (part.state !== "output-available") return [];
			const answer = part.output as QuestionAnswerData;
			const reading = answer.dismissed ? null : readingThinkingEntry(key, answer.readingThinking || undefined, answer.images?.readingThinking);
			const card = entry(<AnsweredCard answer={answer} input={part.input} toolCallId={part.toolCallId} toolName={part.type.slice(5)} />, "block");
			return reading ? [reading, card] : [card];
		}
		default: {
			const tool = part.type.startsWith("tool-") ? transcriptToolPresentation(part) : undefined;
			return tool?.visibility ? [entry(<ToolPartRenderer part={part} />, tool.visibility)] : [];
		}
	}
}

const noop = () => {};

function assistantEntries(slice: TranscriptSlice, anchors: ReadonlyMap<string, string>, chatId: string): TranscriptEntry[] {
	const { message, partOffset, teachStep } = slice;
	const entries: TranscriptEntry[] = [];
	const teach = (): TranscriptEntry => ({ key: "teach", kind: "cut", node: <PhaseDivider phase="teach" /> });
	// Teaching first begins at the node-tagged quiz's provider step (-1 =
	// before the whole message), not above an earlier plan in the same group.
	if (teachStep === -1 && partOffset === 0) entries.push(teach());
	// Adjacent reasoning steps read as one collapsed thought.
	let thoughts: { key: number; text: string; streaming: boolean }[] = [];
	const flush = () => {
		const segments = thoughts.filter(({ text }) => text.trim());
		if (segments[0]) entries.push({
			key: `thought:${segments[0].key}`, kind: "work",
			node: <Reasoning isStreaming={false}><ReasoningTrigger /><ReasoningContent>{segments}</ReasoningContent></Reasoning>,
		});
		thoughts = [];
	};
	message.parts.forEach((part, i) => {
		const index = partOffset + i;
		if (part.type === "step-start") {
			if (teachStep === index) { flush(); entries.push(teach()); }
			// A source step without any text still needs its jump target.
			const id = part.sourceMessageId;
			if (id && !anchors.has(id)) entries.push({ key: `anchor:${index}`, kind: "anchor", node: <span id={messageAnchorId(id)} data-transcript-anchor="" /> });
			return;
		}
		if (part.type === "reasoning") {
			thoughts.push({ key: index, text: part.text ?? "", streaming: false });
			return;
		}
		const sourceId = part.type === "text" ? textPartMessageId(part.id) : null;
		const anchor = sourceId && anchors.get(sourceId) === part.id ? messageAnchorId(sourceId) : undefined;
		const next = assistantPartEntries(part, index, anchor, chatId);
		if (next.length) flush();
		entries.push(...next);
	});
	flush();
	return entries;
}

function sliceGroup(slice: TranscriptSlice, anchors: ReadonlyMap<string, string>, chatId: string): TranscriptGroup {
	const { message: m, messageIndex, partOffset } = slice;
	// Key fallback: legacy transcripts (pre id-hygiene) can hold empty ids.
	const key = m.id || `m-${messageIndex}`;
	if (m.role !== "user") {
		return {
			key, entries: assistantEntries(slice, anchors, chatId),
			wrap: (nodes, visible) => <Message from="assistant" className="lh-transcript-flow lh-transcript-assistant" data-transcript-anchor={visible ? undefined : ""}>
				<MessageContent className={`lh-transcript-flow w-full${visible ? "" : " overflow-visible"}`} data-transcript-anchor={visible ? undefined : ""}>{nodes}</MessageContent>
			</Message>,
		};
	}
	const single = (kind: TranscriptEntryKind, node: ReactNode): TranscriptGroup => ({ key, entries: [{ key, kind, node }] });
	if (isSubagentSteer(m)) {
		const presentation = describeSubagentSteer(m);
		return single(presentation.kind, <SubagentSteerCard message={m} presentation={presentation} />);
	}
	if (m.parts.some((part) => part.type === "data-probe-handoff")) return single("cut", <PhaseDivider phase="plan" />);
	if (m.parts.length > 0 && m.parts.every((part) => part.type.startsWith("data-"))) {
		return { key, entries: m.parts.flatMap((part, i) => markerEntry(part, partOffset + i, chatId)) };
	}
	return single("learner", <div data-testid="user-message" className={cn(transcriptLearnerSurfaceClass, "w-full py-1 pl-[14px] pr-4 font-ui text-xs")}>
		<div className="font-medium uppercase tracking-wide text-muted-foreground">You</div>
		<div className="lh-prose whitespace-pre-wrap text-foreground">
			<PathText text={m.parts.filter((part) => part.type === "text").map((part) => part.text).join("\n")} />
		</div>
		<SubmittedImages images={m.parts.filter((part) => part.type === "image").map((part) => ({ type: "image" as const, data: part.data as string, mimeType: part.mimeType as string }))} />
	</div>);
}

export function TranscriptBlocks({ slices, chatId }: { slices: readonly TranscriptSlice[]; chatId: string }) {
	const anchors = useMemo(() => firstSourceTextParts(slices.map((slice) => slice.message)), [slices]);
	return <>{renderTranscriptFlow(slices.map((slice) => sliceGroup(slice, anchors, chatId)))}</>;
}
