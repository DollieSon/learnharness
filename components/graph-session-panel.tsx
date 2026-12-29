"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ExternalLinkIcon, FileTextIcon, XIcon } from "lucide-react";
import { joinSlices, messageAnchorId, propositionMessageId, propositionSessionHref, type GraphNode } from "@/src/core";
import { BrailleSpinner } from "@/components/braille-spinner";
import { ChatActionsContext } from "@/components/chat-actions";
import { JobsContext } from "@/components/jobs-context";
import { fetchExcerpt, openingExcerpt, type SessionExcerpt } from "@/components/session-excerpt";
import { sessionFindHasForegroundLayer } from "@/components/session-find";
import { scrollSessionTarget } from "@/components/session-navigation";
import { TranscriptBlocks } from "@/components/transcript";
import { Button } from "@/components/ui/button";

/** The clicked node, with what the graph snapshot knows about its sources. */
export interface OpenGraphNode {
	node: GraphNode;
	/** Chat ids and notes-source ids ("src_…"). */
	sourceIds: string[];
	sessions: Record<string, string>;
	fileSources: Record<string, string>;
}

/**
 * THE NODE'S SESSION PANEL (owner, 2026-12-29): clicking a graph node opens
 * the conversation it came from beside the graph, at the passage, without
 * leaving the home page. READ-ONLY: nothing here answers, sends or saves.
 *
 * It holds one window of the transcript and grows it as you scroll — never
 * the whole session, which is what makes it quick.
 */
export function GraphSessionPanel({ open, onClose }: { open: OpenGraphNode; onClose: () => void }) {
	const { node, sourceIds, sessions, fileSources } = open;
	const [picked, setPicked] = useState<string | null>(null);
	const isFile = (id: string) => fileSources[id] !== undefined;
	// A conversation beats a file: that is what the panel is for.
	const sourceId = picked !== null && sourceIds.includes(picked) ? picked : sourceIds.find((id) => !isFile(id)) ?? sourceIds[0] ?? null;

	// WINDOW-level on purpose: every menu, popover and overlay claims Esc at
	// the document and stops it there, so this only sees an unclaimed one.
	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || e.defaultPrevented || sessionFindHasForegroundLayer(document)) return;
			onClose();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [onClose]);

	return (
		<aside
			aria-label={`Source of ${node.name}`}
			data-testid="graph-session-panel"
			className="absolute inset-0 z-50 flex min-w-0 flex-col border-l border-border bg-background @4xl:static @4xl:z-auto @4xl:w-[42%] @4xl:max-w-[46rem] @4xl:shrink-0"
		>
			<header className="lh-wco-gutter shrink-0 border-b border-border px-4 py-3">
				<div className="flex items-start gap-2">
					<h2 className="min-w-0 flex-1 text-sm font-medium leading-snug">{node.name}</h2>
					<button
						type="button"
						aria-label="Close panel"
						onClick={onClose}
						className="lh-no-drag -mr-1 -mt-1 flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
					>
						<XIcon className="size-4" aria-hidden />
					</button>
				</div>
				<p className="mt-1 max-h-32 overflow-y-auto text-xs leading-relaxed text-muted-foreground">{node.statement}</p>
				{sourceIds.length > 1 && (
					<div role="group" aria-label="Sources" className="mt-2 flex flex-wrap gap-1">
						{sourceIds.map((id) => (
							<button
								key={id}
								type="button"
								aria-pressed={id === sourceId}
								onClick={() => setPicked(id)}
								className={`lh-no-drag max-w-full truncate rounded-md border px-2 py-1 text-xs transition-colors ${
									id === sourceId ? "border-border bg-accent text-foreground" : "border-border/60 text-muted-foreground hover:text-foreground"
								}`}
							>
								{fileSources[id] ?? sessions[id] ?? id}
							</button>
						))}
					</div>
				)}
				{sourceId !== null && !isFile(sourceId) && (
					<div className="mt-2 flex items-center gap-2 text-xs">
						{sourceIds.length === 1 && <span className="min-w-0 flex-1 truncate text-muted-foreground">{sessions[sourceId] ?? sourceId}</span>}
						<Link
							href={propositionSessionHref(node, sourceId)}
							scroll={false}
							className="lh-no-drag flex shrink-0 items-center gap-1 text-foreground underline-offset-2 hover:underline"
						>
							Open full session
							<ExternalLinkIcon className="size-3" aria-hidden />
						</Link>
					</div>
				)}
			</header>
			{sourceId === null ? (
				<p className="p-4 text-sm text-muted-foreground">No sessions recorded.</p>
			) : isFile(sourceId) ? (
				<div className="flex flex-col gap-2 p-4 text-sm text-muted-foreground">
					<div className="flex items-center gap-1.5">
						<FileTextIcon className="size-3.5 shrink-0" aria-hidden />
						<span className="min-w-0 break-words text-foreground">{fileSources[sourceId]}</span>
					</div>
					<p>This came from an imported file, so there is no conversation to show.</p>
				</div>
			) : (
				<SessionExcerptView
					key={`${sourceId}\n${node.id}`}
					chatId={sourceId}
					messageId={propositionMessageId(node, sourceId)}
				/>
			)}
		</aside>
	);
}

function SessionExcerptView({ chatId, messageId }: { chatId: string; messageId: string | null }) {
	const [excerpt, setExcerpt] = useState<SessionExcerpt | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [attempt, setAttempt] = useState(0);
	const scrollerRef = useRef<HTMLDivElement | null>(null);
	const alive = useRef(true);
	useEffect(() => {
		alive.current = true;
		return () => { alive.current = false; };
	}, []);

	useEffect(() => {
		let cancelled = false;
		openingExcerpt(chatId, messageId).then(
			(opened) => { if (!cancelled) setExcerpt(opened); },
			(err: unknown) => { if (!cancelled) setError(err instanceof Error ? err.message : String(err)); },
		);
		return () => { cancelled = true; };
	}, [chatId, messageId, attempt]);

	// Arrival: the passage near the top, marked for as long as the panel shows
	// it. An unanchored source opens at the end, like the session page.
	const arrived = useRef(false);
	useLayoutEffect(() => {
		const scroller = scrollerRef.current;
		if (!excerpt || !scroller || arrived.current) return;
		arrived.current = true;
		const target = excerpt.anchorId === null ? null : document.getElementById(messageAnchorId(excerpt.anchorId));
		if (target && scroller.contains(target)) {
			target.classList.add("lh-source-marked");
			scrollSessionTarget(target, scroller, null);
		} else {
			scroller.scrollTop = scroller.scrollHeight;
		}
	}, [excerpt]);

	const loading = useRef(false);
	const [moreError, setMoreError] = useState(false);
	const load = useCallback(async (side: "before" | "after") => {
		if (!excerpt || loading.current) return;
		loading.current = true;
		try {
			const more = await fetchExcerpt(chatId, side === "before" ? { before: excerpt.from } : { after: excerpt.to });
			if (!alive.current) return;
			// Scroll anchoring holds the reading position as content lands
			// above — except at the very top, where browsers turn it off.
			const scroller = scrollerRef.current;
			if (side === "before" && scroller?.scrollTop === 0) scroller.scrollTop = 1;
			setMoreError(false);
			setExcerpt((held) => held && {
				...held,
				...(side === "before"
					? { from: more.from, slices: joinSlices(more.slices, held.slices) }
					: { to: more.to, slices: joinSlices(held.slices, more.slices) }),
				total: more.total,
				jobs: [...held.jobs, ...more.jobs],
			});
		} catch {
			if (alive.current) setMoreError(true);
		} finally {
			loading.current = false;
		}
	}, [chatId, excerpt]);

	const loadBefore = useCallback(() => void load("before"), [load]);
	const loadAfter = useCallback(() => void load("after"), [load]);
	const actions = useMemo(() => ({ chatId, readOnly: true }), [chatId]);

	if (error !== null) {
		return (
			<div role="alert" className="flex flex-col items-start gap-2 p-4 text-sm text-muted-foreground">
				{error}
				<Button variant="outline" size="xs" onClick={() => { setError(null); setAttempt((n) => n + 1); }}>Try again</Button>
			</div>
		);
	}
	if (!excerpt) {
		return (
			<div className="flex items-center gap-2 p-4 text-xs text-muted-foreground">
				<BrailleSpinner label="Loading conversation" />
				Loading conversation…
			</div>
		);
	}
	const edge = (side: "before" | "after") => moreError
		? <Button variant="outline" size="xs" className="self-center" onClick={side === "before" ? loadBefore : loadAfter}>Could not load more. Try again</Button>
		: <LoadMore onVisible={side === "before" ? loadBefore : loadAfter} label={side === "before" ? "Loading earlier messages…" : "Loading later messages…"} />;
	return (
		<ChatActionsContext.Provider value={actions}>
			<JobsContext.Provider value={excerpt.jobs}>
				<div ref={scrollerRef} data-testid="graph-session-scroller" className="relative min-h-0 flex-1 overflow-y-auto">
					<div className="lh-transcript-flow flex flex-col px-4 py-4">
						{excerpt.from > 0 && edge("before")}
						<TranscriptBlocks slices={excerpt.slices} chatId={chatId} />
						{excerpt.to < excerpt.total && edge("after")}
					</div>
				</div>
			</JobsContext.Provider>
		</ChatActionsContext.Provider>
	);
}

/** Asks for more whenever it is near the viewport. Re-armed when the
 * window changes: one too short to push it away must ask again. */
function LoadMore({ onVisible, label }: { onVisible: () => void; label: string }) {
	const ref = useRef<HTMLDivElement | null>(null);
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		const observer = new IntersectionObserver(
			(entries) => { if (entries.some((entry) => entry.isIntersecting)) onVisible(); },
			{ root: el.closest('[data-testid="graph-session-scroller"]'), rootMargin: "300px 0px" },
		);
		observer.observe(el);
		return () => observer.disconnect();
	}, [onVisible]);
	return <div ref={ref} className="py-1 text-center font-ui text-xs text-muted-foreground">{label}</div>;
}
