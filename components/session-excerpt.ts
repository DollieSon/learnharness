import type { ExcerptRequest, JobRecord, TranscriptExcerpt } from "@/src/core";

/** GET /api/chats/:id/excerpt (src/server/chat-excerpt.ts ChatExcerpt). */
export interface SessionExcerpt extends TranscriptExcerpt {
	title: string;
	jobs: JobRecord[];
}

export async function fetchExcerpt(chatId: string, request: ExcerptRequest): Promise<SessionExcerpt> {
	const query = new URLSearchParams();
	if ("before" in request) query.set("before", String(request.before));
	else if ("after" in request) query.set("after", String(request.after));
	else if (request.around !== null) query.set("message", request.around);
	const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}/excerpt?${query}`);
	if (!res.ok) throw new Error(res.status === 404 ? "This session no longer exists." : "Could not load the conversation.");
	return (await res.json()) as SessionExcerpt;
}

/** Hover starts the request, the click consumes it. Short-lived: a session
 *  that is still being taught keeps growing. */
const OPENING_TTL_MS = 30_000;
const OPENING_MAX = 20;
const openings = new Map<string, { at: number; excerpt: Promise<SessionExcerpt> }>();

export function openingExcerpt(chatId: string, messageId: string | null, now = Date.now()): Promise<SessionExcerpt> {
	const key = `${chatId}\n${messageId ?? ""}`;
	const held = openings.get(key);
	if (held && now - held.at < OPENING_TTL_MS) return held.excerpt;
	const excerpt = fetchExcerpt(chatId, { around: messageId });
	openings.delete(key);
	openings.set(key, { at: now, excerpt });
	// A failure is never remembered: the next click retries.
	excerpt.catch(() => { if (openings.get(key)?.excerpt === excerpt) openings.delete(key); });
	if (openings.size > OPENING_MAX) openings.delete(openings.keys().next().value!);
	return excerpt;
}
