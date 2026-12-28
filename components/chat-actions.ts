"use client";

import { createContext } from "react";

/** One blog job's share button state. */
export type BlogShareState = "shared" | "blocked" | "ready";

/**
 * Server-sync channel for artifact renderers: the CENTRAL jobs poll in Chat
 * calls syncFromServer() when a background job settles — the wake turn's
 * steer + response are already persisted by then, so fresh messages replace
 * local state in one pull. sendText feeds the demo error-fix loop.
 * (contracts.ts "THE ASYNC PROTOCOL" §4.)
 *
 * READ-ONLY surfaces (the graph's session panel) provide chatId alone, so
 * images resolve: every write affordance is optional, and `readOnly` keeps
 * a card's own switches local.
 */
export const ChatActionsContext = createContext<{
	chatId: string;
	readOnly?: boolean;
	syncFromServer?: () => Promise<void>;
	/** Send a user message into the session (demo error-fix loop, W6). */
	sendText?: (text: string) => void;
	/** The blog card's one-way "Share full text with the agent" (M3). */
	shareBlogText?: (jobId: string) => void;
	/** The share button's state for one blog job: already shared (auto or
	 *  earlier click), blocked for now (a turn running or a question
	 *  open), or ready. */
	blogShareState?: (jobId: string) => BlogShareState;
	/** Opens the model setup dialog (BYOK, 2026-09-22): refused job cards
	 *  deep-link into the same SetupDialog the send interception uses. */
	openSetup?: () => void;
} | null>(null);
