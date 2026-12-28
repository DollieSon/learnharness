"use client";

import {
	Fragment, memo, startTransition, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState,
	type ReactNode, type Ref,
} from "react";
import { flushSync } from "react-dom";
import { ArrowRightIcon, FileTextIcon } from "lucide-react";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { Reasoning, ReasoningContent, ReasoningTrigger } from "@/components/ai-elements/reasoning";
import { AnsweredCard } from "@/components/answered-card";
import { artifactRenderers } from "@/components/artifacts";
import { LiveToolCard } from "@/components/artifacts/live-tool-card";
import { SubagentSteerCard } from "@/components/artifacts/steer-card";
import { CompactionCutDivider, CompactionMomentDivider, type CompactionDividerData } from "@/components/compaction-divider";
import { PathText } from "@/components/file-path-chip";
import { GraphContextCard, type GraphContextData } from "@/components/graph-context-card";
import { MalformedQuestion } from "@/components/malformed-question";
import { PhaseDivider } from "@/components/phase-divider";
import { PlanBlock } from "@/components/plan-block";
import { ThinkingCard, type PracticeThinkingData } from "@/components/practice-cards";
import { Separator } from "@/components/ui/separator";
import {
	firstSourceTextParts, messageAnchorId, messageIdFromHash, sliceTranscript, textPartMessageId,
	transcriptAfter, transcriptAround, transcriptBefore, transcriptIndexOf, transcriptLength,
	TRANSCRIPT_INITIAL_BLOCKS, TRANSCRIPT_STEP_BLOCKS,
	type ArtifactPartProps, type LhViewMessage, type LhViewPart, type PlanBlockData, type QuestionAnswerData, type TranscriptSlice,
} from "@/src/core";

/** The malformed question call a Retry button re-asks. */
export interface MalformedCall {
	messageId: string;
	contentIndex: number;
	toolCallId: string;
}

/** The quiet system line (custom-message scheme rendering): centered, muted,
 *  small — the transcript's voice for events that are not speech (wake
 *  scaffolding). */
function SystemLine({ children, testId }: { children: ReactNode; testId?: string }) {
	return (
		<div
			data-testid={testId}
			className="flex items-center justify-center gap-1.5 py-1 text-xs text-muted-foreground"
		>
			{children}
		</div>
	);
}

/** A wake-pipeline steer message: user-role delivery whose metadata marks it
 * as a sub-agent result — rendered as an artifact card, never a bubble. */
function isSubagentSteer(m: LhViewMessage): boolean {
	return (m.metadata as { subagentResult?: unknown } | undefined)?.subagentResult != null;
}

/** A centered mono-caps line — chrome, the dismissal register. */
function MarkerLine({ testId, children }: { testId: string; children: ReactNode }) {
	return (
		<div
			data-testid={testId}
			className="my-4 flex items-center justify-center gap-1.5 font-ui text-xs font-medium uppercase tracking-wide text-muted-foreground"
		>
			{children}
		</div>
	);
}

function MarkerPart({ part }: { part: LhViewPart }) {
	switch (part.type) {
		case "data-graph-context":
			return <GraphContextCard data={part.data as GraphContextData} />;
		case "data-compaction":
			return <CompactionMomentDivider data={part.data as CompactionDividerData} />;
		case "data-compaction-cut":
			return <CompactionCutDivider data={part.data as CompactionDividerData} />;
		case "data-practice-thinking":
			return <ThinkingCard data={part.data as PracticeThinkingData} />;
		case "data-blog-full-text":
			// The learner's one-way article share (blog review plan M3).
			return <MarkerLine testId="blog-text-shared-line"><FileTextIcon className="size-3" />Shared the article&apos;s full text</MarkerLine>;
		case "data-practice-next":
			// The learner's move-on signal (owner round 16).
			return <MarkerLine testId="practice-next-line"><ArrowRightIcon className="size-3" />Next problem</MarkerLine>;
		default:
			return null;
	}
}

interface AssistantPartProps {
	part: LhViewPart;
	/** The part opens its message (no hairline above the first step). */
	first: boolean;
	streaming: boolean;
	teachBoundary: boolean;
	anchor?: string;
	malformed?: MalformedCall;
	retryBlocked: "pending" | "compacting" | null;
	onRetryMalformed?: (call: MalformedCall) => void;
	onOpenPlan?: () => void;
}

/** MEMOIZED PER PART: a part object is stable until the record changes, so
 * growing the window (or re-rendering the page around it) never re-renders
 * markdown that is already on screen. */
const AssistantPart = memo(function AssistantPart({
	part, first, streaming, teachBoundary, anchor, malformed, retryBlocked, onRetryMalformed, onOpenPlan,
}: AssistantPartProps) {
	// A tool call that errored BACK TO THE AGENT (validation failure,
	// malformed args) is invisible work — the agent reads the error and
	// retries. Owner ruling 2026-09-26: surface the retry loop as one quiet
	// line, any tool, instead of silence (question tools used to render null,
	// so a flailing quiz loop read as a stall). Aborts are terminal — nothing
	// retries — so they stay silent.
	if (part.state === "output-error" && part.type.startsWith("tool-") && part.errorText !== "Operation aborted") {
		return <SystemLine testId="tool-retry">Retrying…</SystemLine>;
	}
	switch (part.type) {
		case "text":
			return (
				<div id={anchor} data-source-message-id={textPartMessageId(part.id) ?? undefined} className="lh-source-passage">
					<MessageResponse>{part.text}</MessageResponse>
				</div>
			);
		case "reasoning":
			return (
				<Reasoning isStreaming={streaming} className="mb-2">
					<ReasoningTrigger />
					<ReasoningContent>{part.text ?? ""}</ReasoningContent>
				</Reasoning>
			);
		case "step-start":
			if (teachBoundary) return <PhaseDivider phase="teach" />;
			return first ? null : <Separator className="my-3" />;
		case "data-plan-block":
			// The plan in the chat (wave 4): a frozen snapshot block —
			// rendered as carried, never re-derived.
			return <PlanBlock data={part.data as PlanBlockData} onOpen={onOpenPlan ?? noop} />;
		case "tool-quiz":
		case "tool-probe":
		case "tool-ask_user_question":
		case "tool-explain":
		case "tool-recall":
			if (malformed && onRetryMalformed) {
				return (
					<MalformedQuestion
						disabled={retryBlocked !== null}
						reason={retryBlocked === "pending" ? "Answer or discard the remaining question first." : undefined}
						onRetry={() => onRetryMalformed(malformed)}
					/>
				);
			}
			// Pending/streaming questions live in the dock, not the transcript;
			// answered ones render as graded records.
			return part.state === "output-available"
				? <AnsweredCard answer={part.output as QuestionAnswerData} input={part.input} />
				: null;
		default: {
			if (!part.type.startsWith("tool-")) return null;
			// A tool call being WRITTEN (owner, streaming round 2026-10-01):
			// input-streaming spans the whole execution, and the live card —
			// spinner + shimmered activity label, the input watchable on expand
			// — replaces the retired transcript bottom line. On settling, the
			// registry's card takes over below.
			if (part.state === "input-streaming") return <LiveToolCard part={part as ArtifactPartProps["part"]} />;
			// Artifact extension point (contracts.ts): job parts and future
			// artifacts render via the registry — add renderers there, not here.
			const Renderer = artifactRenderers[part.type.slice("tool-".length)];
			return Renderer ? <Renderer part={part as ArtifactPartProps["part"]} /> : null;
		}
	}
});

const noop = () => {};
const SteerCard = memo(SubagentSteerCard);

export interface TranscriptBlocksProps {
	slices: readonly TranscriptSlice[];
	/** The message still streaming its last part (view index), if any. */
	streamingIndex?: number;
	malformedQuestions?: readonly MalformedCall[];
	retryBlocked?: "pending" | "compacting" | null;
	onRetryMalformed?: (call: MalformedCall) => void;
	onOpenPlan?: () => void;
}

/** THE transcript renderer, shared by the session page and the graph's
 * read-only session panel: whatever window it is given, drawn one way. */
export function TranscriptBlocks({
	slices, streamingIndex = -1, malformedQuestions = [], retryBlocked = null, onRetryMalformed, onOpenPlan,
}: TranscriptBlocksProps) {
	const anchors = useMemo(() => firstSourceTextParts(slices.map((s) => s.message)), [slices]);
	return slices.map(({ message: m, messageIndex, partOffset, teachStep }) => {
		// Key fallback: legacy transcripts (pre id-hygiene) can still hold
		// empty ids — the index keeps keys unique for them.
		const key = m.id || `m-${messageIndex}`;
		if (m.role === "user") {
			// Sub-agent delivery (wake-pipeline steer): NO message bubble — the
			// artifact card sits in the transcript column directly, full width
			// and centered like the teacher's artifacts (contracts.ts "THE ASYNC
			// PROTOCOL" §4).
			if (isSubagentSteer(m)) return <SteerCard key={key} message={m} />;
			// The probe→teach handoff wake (custom-message scheme): the
			// PLANNING DIVIDER IS the seam (owner ruling 2026-09-26 — it
			// replaced the "Preparing your plan…" system line; the marker
			// renders in the right spot by record construction, so the old
			// fold-based divider — which floated to the transcript top once
			// Wave D grouping merged the whole probe into one giant assistant
			// group — is gone). Never a user bubble: the wake is scaffolding;
			// the model-facing instruction lives in the adapter.
			if (m.parts.some((p) => p.type === "data-probe-handoff")) return <PhaseDivider key={key} phase="plan" />;
			// Marker cards (custom messages, 2026-10-04): user-side scaffolding —
			// the graph-context pick, the practice thinking trace — render as
			// cards in the transcript column directly, NO chat bubble (the
			// subagent-steer precedent). The user branch below renders text only;
			// without this hoist a data-only message read as an EMPTY bubble
			// (owner report, 2026-10-04).
			if (m.parts.length > 0 && m.parts.every((p) => p.type.startsWith("data-"))) {
				return <Fragment key={key}>{m.parts.map((part, i) => <MarkerPart key={partOffset + i} part={part} />)}</Fragment>;
			}
			/* THE DOCUMENT ROW (owner round, 2026-10-05): no right-aligned bubble
			    — the transcript reads as a document. User text is a full-width
			    quote block: muted "You" label, muted rail, FULL-opacity text
			    (learner words are content, not whisper). Distinguished from user
			    thinking at a glance: thinking is collapsed + 50% italic; this is
			    upright and present. User text renders plain — the model's LaTeX
			    pipeline is not applied to learner-authored text ($ stays $, no
			    surprises). Rendered WITHOUT the Message wrapper — that is the
			    bubble.
			    ALL-IN (owner rounds two+three, 2026-10-07): a full-width card-color
			    BAND, the IDENTICAL geometry as the thinking rows: 5px band padding,
			    the left gap matches it, the rail fills the 3ch inset (the band is
			    the authorship mark against the agent's transparent prose). The rail
			    GROUPS (round 4, 2026-10-05): the YOU heading sits INSIDE the rail,
			    same mono-xs register as the thinking rows — one quote geometry. */
			return (
				<div
					key={key}
					data-testid="user-message"
					className="my-2 w-full border-l-[calc(3ch-14px)] border-muted-foreground/30 bg-card py-1 pl-[14px] pr-4 font-ui text-xs"
				>
					<div className="font-medium uppercase tracking-wide text-muted-foreground">You</div>
					<div className="lh-prose whitespace-pre-wrap text-foreground">
						<PathText text={m.parts.filter((p) => p.type === "text").map((p) => p.text).join("\n")} />
					</div>
				</div>
			);
		}
		return (
			<Fragment key={key}>
				{/* THE INFERRED TEACH SEAM (owner ruling 2026-09-26, the verdict
				    death): teaching begins where the FIRST nodeId-tagged quiz is
				    posed (core teachSeamOf — the derivation the phase chip reads).
				    STEP-LEVEL since owner round 8 (2026-10-05 — the stacked-dividers
				    bug): the plan presentation often lives in the SAME message, an
				    earlier provider step than the quiz call. -1 = the message's
				    first step → prepend before the whole block (here); a later index
				    → the divider replaces THAT step's hairline (AssistantPart). ONE
				    divider per session. PREPENDED, never a replacement branch: the
				    teach group is a real message with content — a replacement
				    ternary swallowed the entire first lesson block (the Lacan
				    session, 2026-09-27). */}
				{teachStep === -1 && partOffset === 0 && <PhaseDivider phase="teach" />}
				<Message from="assistant" className="max-w-full">
					<MessageContent className="w-full">
						{m.parts.map((part, i) => {
							const index = partOffset + i;
							const sourceId = part.type === "text" ? textPartMessageId(part.id) : null;
							return (
								<AssistantPart
									key={(part.type === "text" && part.id) || index}
									part={part}
									first={index === 0}
									streaming={messageIndex === streamingIndex && i === m.parts.length - 1}
									teachBoundary={teachStep === index}
									anchor={sourceId && anchors.get(sourceId) === part.id ? messageAnchorId(sourceId) : undefined}
									malformed={malformedQuestions.find((call) =>
										call.messageId === part.sourceMessageId && call.contentIndex === part.sourceContentIndex && call.toolCallId === part.toolCallId)}
									retryBlocked={retryBlocked}
									onRetryMalformed={onRetryMalformed}
									onOpenPlan={onOpenPlan}
								/>
							);
						})}
					</MessageContent>
				</Message>
			</Fragment>
		);
	});
}

/** Pause between growth steps: long enough for input and paint to go first. */
const GROW_DELAY_MS = 30;

/** useLayoutEffect that is silent during SSR. */
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The session page's transcript, NEWEST FIRST (owner, 2026-12-29 — the slow
 * session diagnosis: a long session mounted 11k elements in one go, on the
 * server and again in the browser). The first paint mounts only the tail —
 * or, for a graph link, the passage it points at — and the rest follows in
 * small interruptible steps until the whole transcript is mounted. The
 * browser's scroll anchoring holds the reading position while older content
 * lands above.
 *
 * Anything that searches or jumps through the DOM calls revealAll() first.
 */
export function Transcript({ messages, streaming, revealAllRef, ...shared }: Omit<TranscriptBlocksProps, "slices" | "streamingIndex"> & {
	messages: readonly LhViewMessage[];
	streaming: boolean;
	revealAllRef: Ref<() => void>;
}) {
	const total = useMemo(() => transcriptLength(messages), [messages]);
	/** `to` null = open-ended: new content always shows. */
	const [range, setRange] = useState<{ from: number; to: number | null }>(() => ({
		from: transcriptBefore(messages, transcriptLength(messages), TRANSCRIPT_INITIAL_BLOCKS), to: null,
	}));
	const messagesRef = useRef(messages);
	messagesRef.current = messages;

	// Hash arrival (graph links): swap the tail for the passage's own window
	// before the first paint. The server never sees the hash.
	useIsoLayoutEffect(() => {
		const id = messageIdFromHash(window.location.hash);
		const index = id === null ? null : transcriptIndexOf(messagesRef.current, id);
		if (index === null) return;
		setRange((r) => (index >= r.from ? r : transcriptAround(messagesRef.current, index, TRANSCRIPT_INITIAL_BLOCKS / 2)));
	}, []);

	const from = Math.min(range.from, total);
	const to = range.to === null || range.to >= total ? null : range.to;
	const complete = from === 0 && to === null;
	useEffect(() => {
		if (complete) return;
		const timer = setTimeout(() => startTransition(() => setRange((r) => {
			const all = messagesRef.current;
			// Downward first: the dock and the newest message sit at the end.
			if (r.to !== null) {
				const next = transcriptAfter(all, r.to, TRANSCRIPT_STEP_BLOCKS);
				return { from: r.from, to: next >= transcriptLength(all) ? null : next };
			}
			return { from: transcriptBefore(all, r.from, TRANSCRIPT_STEP_BLOCKS), to: null };
		})), GROW_DELAY_MS);
		return () => clearTimeout(timer);
	}, [range, complete]);

	const revealAll = useCallback(() => flushSync(() => setRange((r) => (r.from === 0 && r.to === null ? r : { from: 0, to: null }))), []);
	useImperativeHandle(revealAllRef, () => revealAll, [revealAll]);

	const slices = useMemo(() => sliceTranscript(messages, { from, to: to ?? total }), [messages, from, to, total]);
	return (
		<>
			{from > 0 && (
				<div data-session-find-exclude="" data-testid="transcript-loading-earlier" className="py-1 text-center font-ui text-xs text-muted-foreground">
					Loading earlier messages…
				</div>
			)}
			<TranscriptBlocks {...shared} slices={slices} streamingIndex={streaming ? messages.length - 1 : -1} />
		</>
	);
}
