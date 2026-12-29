"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { PenToolIcon, PlayIcon } from "lucide-react";
import { listSessionArtifacts, messageAnchorId, type LhViewMessage, type SessionArtifactEntry } from "@/src/core";
import { MenuShell } from "@/components/menu-shell";
import { Hint } from "@/components/ui/hint";
import { blurAfterPointerClick } from "@/components/focus-hygiene";
import { useOptionalInteractionLayers } from "@/components/interaction-layers";
import { jumpToSessionTarget, type SessionScrollContext } from "@/components/session-navigation";

const MENU_TESTID = "demos-menu";

/**
 * THE DEMOS CHIP (owner, 2026-11-11): the session's delivered demos and
 * figures, one dropdown away. Lives in the top bar just before the Plan
 * chip, in its pill grammar; renders nothing until the first finished demo
 * or figure lands. Picking a row closes the menu, scrolls the transcript so
 * that card sits near the top, and flashes it — the same arrival as a graph
 * link (jumpToSessionTarget), without touching the URL hash.
 */
export function DemosMenu({
	messages,
	scopeRef,
	scrollContextRef,
}: {
	messages: readonly LhViewMessage[];
	scopeRef: RefObject<HTMLElement | null>;
	scrollContextRef: RefObject<SessionScrollContext | null>;
}) {
	const entries = useMemo(() => listSessionArtifacts(messages), [messages]);
	const [open, setOpen] = useState(false);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const interactions = useOptionalInteractionLayers();

	// Outside press: only while this menu is the top layer (the shared
	// popup rule); Esc is claimed by MenuShell's own layer.
	useEffect(() => {
		if (!open) return;
		const onPointerDown = (event: PointerEvent) => {
			const popup = interactions?.getTopLayer();
			if (popup && popup.anchorRef?.current !== triggerRef.current) return;
			const target = event.target;
			if (target instanceof Element && target.closest(`[data-testid="${MENU_TESTID}"]`)) return;
			if (!triggerRef.current?.contains(target as Node)) setOpen(false);
		};
		document.addEventListener("pointerdown", onPointerDown);
		return () => document.removeEventListener("pointerdown", onPointerDown);
	}, [open, interactions]);

	const jumpTo = (entry: SessionArtifactEntry) => {
		setOpen(false);
		const scope = scopeRef.current;
		const target = document.getElementById(messageAnchorId(entry.messageId));
		if (scope && target) jumpToSessionTarget(target, scope, scrollContextRef.current);
	};

	if (entries.length === 0) return null;
	return (
		<>
			<Hint label="Jump to a demo or figure" side="bottom">
				<button
					ref={triggerRef}
					type="button"
					data-testid="demos-chip"
					aria-haspopup="menu"
					aria-expanded={open}
					onClick={(e) => {
						blurAfterPointerClick(e);
						setOpen((value) => !value);
					}}
					className="lh-no-drag flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border/80 px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-muted-foreground transition-colors hover:border-border hover:text-foreground"
				>
					<PlayIcon className="size-3.5 text-primary" aria-hidden />
					Demos
				</button>
			</Hint>
			{open && (
				<MenuShell
					anchorRef={triggerRef}
					testid={MENU_TESTID}
					preferredSide="down"
					align="right"
					onClose={(reason) => { setOpen(false); if (reason === "escape") triggerRef.current?.focus(); return "closed"; }}
					menuClass="flex w-80 max-w-[calc(100vw-1rem)] flex-col rounded-xl border border-border bg-card p-1 text-sm shadow-xl"
				>
					<div role="menu" aria-label="Demos and figures in this session" className="flex flex-col">
						{entries.map((entry) => {
							const Icon = entry.kind === "demo" ? PlayIcon : PenToolIcon;
							return (
								<button
									key={entry.messageId}
									type="button"
									role="menuitem"
									data-testid={`demos-menu-item-${entry.messageId}`}
									onClick={() => jumpTo(entry)}
									title={entry.label}
									className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-foreground outline-none hover:bg-accent focus-visible:bg-accent"
								>
									<Icon className="size-3.5 shrink-0 text-muted-foreground" aria-label={entry.kind === "demo" ? "Demo" : "Figure"} />
									<span className="min-w-0 flex-1 truncate">{entry.label}</span>
								</button>
							);
						})}
					</div>
				</MenuShell>
			)}
		</>
	);
}
