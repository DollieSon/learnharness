import { phaseTimeline, teachStepIndex } from "./phases.ts";
import { textPartMessageId } from "./session-navigation.ts";
import type { LhViewMessage, LhViewPart } from "./view.ts";

/**
 * TRANSCRIPT WINDOWS (owner, 2026-12-29): the transcript addressed by FLAT
 * PART INDEX — every message's parts laid end to end. Whole assistant runs
 * group into one view message with 100+ parts, so message-level windowing
 * would not bound anything; parts do.
 *
 * Two consumers: the graph's session panel (the server returns one window
 * around a passage) and the session page (mounts a window first, then grows
 * it). Flat indexes count from the front, so appends never move them.
 *
 * Budgets count BLOCKS — parts that render real content. Step boundaries and
 * tool one-liners cost a fraction, so a long tool run still ends a window.
 */

/** The session page's first paint, and what each later growth step adds. */
export const TRANSCRIPT_INITIAL_BLOCKS = 10;
export const TRANSCRIPT_STEP_BLOCKS = 8;
/** The panel's window: blocks either side of the passage, and per scroll load. */
export const EXCERPT_SIDE_BLOCKS = 5;
export const EXCERPT_STEP_BLOCKS = 8;

const LIGHT_PART_COST = 0.1;

function partCost(part: LhViewPart): number {
	if (part.type === "text") return part.text?.trim() ? 1 : 0;
	if (part.type.startsWith("data-")) return 1;
	const output = part.output as { question?: unknown } | null | undefined;
	return part.state === "output-available" && typeof output === "object" && output?.question !== undefined ? 1 : LIGHT_PART_COST;
}

/** A half-open flat range [from, to). */
export interface TranscriptRange {
	from: number;
	to: number;
}

export function transcriptLength(messages: readonly LhViewMessage[]): number {
	return messages.reduce((n, m) => n + m.parts.length, 0);
}

/** Walk up to `blocks` worth of parts away from `index`; always moves at
 *  least one part unless already at that end. */
function walk(messages: readonly LhViewMessage[], index: number, blocks: number, direction: -1 | 1): number {
	const parts = messages.flatMap((m) => m.parts);
	let at = Math.max(0, Math.min(index, parts.length));
	let spent = 0;
	while (spent < blocks && (direction < 0 ? at > 0 : at < parts.length)) {
		spent += partCost(parts[direction < 0 ? at - 1 : at]!);
		at += direction;
	}
	return at;
}

export function transcriptBefore(messages: readonly LhViewMessage[], from: number, blocks: number): number {
	return walk(messages, from, blocks, -1);
}

export function transcriptAfter(messages: readonly LhViewMessage[], to: number, blocks: number): number {
	return walk(messages, to, blocks, 1);
}

/** The flat index where a native message's passage renders: its first
 *  non-empty text part, or the view message carrying that id (artifact
 *  cards). Null when the message is not in the transcript. */
export function transcriptIndexOf(messages: readonly LhViewMessage[], messageId: string): number | null {
	let offset = 0;
	let own: number | null = null;
	for (const message of messages) {
		if (own === null && message.id === messageId && message.parts.length > 0) own = offset;
		for (let i = 0; i < message.parts.length; i++) {
			const part = message.parts[i]!;
			if (message.role === "assistant" && part.type === "text" && part.text?.trim() && textPartMessageId(part.id) === messageId) return offset + i;
		}
		offset += message.parts.length;
	}
	return own;
}

/** Blocks either side of `index`. */
export function transcriptAround(messages: readonly LhViewMessage[], index: number, blocks: number): TranscriptRange {
	return { from: transcriptBefore(messages, index, blocks), to: transcriptAfter(messages, index, blocks + 1) };
}

/** Where teaching begins: the message, and the part index of the governing
 *  step boundary (-1 = before the whole message; see teachStepIndex). */
export interface TeachSeam {
	messageIndex: number;
	step: number;
}

export function teachSeamOf(messages: readonly LhViewMessage[], phases = phaseTimeline(messages)): TeachSeam | null {
	for (let i = 1; i < messages.length; i++) {
		if (messages[i]!.role === "assistant" && phases[i] === "teach" && phases[i - 1] !== "teach") {
			return { messageIndex: i, step: teachStepIndex(messages[i]!.parts) };
		}
	}
	return null;
}

/** One message's share of a window: `message.parts` holds only the parts in
 *  range, the first of which was part `partOffset` of the full message. */
export interface TranscriptSlice {
	messageIndex: number;
	partOffset: number;
	message: LhViewMessage;
	/** The teach seam's step within the FULL message; null = not here. */
	teachStep: number | null;
}

export function sliceTranscript(messages: readonly LhViewMessage[], { from, to }: TranscriptRange): TranscriptSlice[] {
	const seam = teachSeamOf(messages);
	const slices: TranscriptSlice[] = [];
	let offset = 0;
	messages.forEach((message, messageIndex) => {
		const start = Math.max(from - offset, 0);
		const end = Math.min(to - offset, message.parts.length);
		offset += message.parts.length;
		if (start >= end) return;
		slices.push({
			messageIndex,
			partOffset: start,
			// A whole message keeps its identity — the renderer memoizes on it.
			message: start === 0 && end === message.parts.length ? message : { ...message, parts: message.parts.slice(start, end) },
			teachStep: seam?.messageIndex === messageIndex ? seam.step : null,
		});
	});
	return slices;
}

/** Join two ADJACENT windows; a message cut by the seam becomes whole again. */
export function joinSlices(before: readonly TranscriptSlice[], after: readonly TranscriptSlice[]): TranscriptSlice[] {
	const last = before.at(-1);
	const first = after[0];
	if (!last || !first || last.messageIndex !== first.messageIndex) return [...before, ...after];
	return [
		...before.slice(0, -1),
		{ ...last, message: { ...last.message, parts: [...last.message.parts, ...first.message.parts] } },
		...after.slice(1),
	];
}

/** What to read: around a message, or the window next to one already held. */
export type ExcerptRequest = { around: string | null } | { before: number } | { after: number };

export interface TranscriptExcerpt extends TranscriptRange {
	total: number;
	/** The requested message, when the transcript has it. */
	anchorId: string | null;
	slices: TranscriptSlice[];
}

/** An unknown or missing message opens at the session's end, exactly where
 *  the session page itself would open. */
export function transcriptExcerpt(messages: readonly LhViewMessage[], request: ExcerptRequest): TranscriptExcerpt {
	const total = transcriptLength(messages);
	const clamp = (n: number) => Math.max(0, Math.min(n, total));
	let range: TranscriptRange;
	let anchorId: string | null = null;
	if ("before" in request) {
		const to = clamp(request.before);
		range = { from: transcriptBefore(messages, to, EXCERPT_STEP_BLOCKS), to };
	} else if ("after" in request) {
		const from = clamp(request.after);
		range = { from, to: transcriptAfter(messages, from, EXCERPT_STEP_BLOCKS) };
	} else {
		const index = request.around === null ? null : transcriptIndexOf(messages, request.around);
		if (index !== null) anchorId = request.around;
		range = index === null
			? { from: transcriptBefore(messages, total, EXCERPT_SIDE_BLOCKS * 2), to: total }
			: transcriptAround(messages, index, EXCERPT_SIDE_BLOCKS);
	}
	return { ...range, total, anchorId, slices: sliceTranscript(messages, range) };
}
