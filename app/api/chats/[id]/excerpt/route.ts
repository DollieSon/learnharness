import { chatExcerpt } from "@/src/server";
import type { ExcerptRequest } from "@/src/core";

export const dynamic = "force-dynamic";

/**
 * GET /api/chats/:id/excerpt — one WINDOW of the transcript, view-ready
 * (the graph's session panel, owner 2026-12-29). A long session's record is
 * megabytes, mostly tool output; the panel needs the few blocks around one
 * passage.
 *
 *   ?message=<id>   the window around that message (absent/unknown → the end)
 *   ?before=<from>  the window ending where a held one starts
 *   ?after=<to>     the window starting where a held one ends
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	const request = parseRequest(new URL(req.url).searchParams);
	if (!request) return Response.json({ error: "before/after must be a non-negative integer, one at a time" }, { status: 400 });
	const excerpt = chatExcerpt(id, request);
	return excerpt ? Response.json(excerpt) : Response.json({ error: "Not found" }, { status: 404 });
}

function parseRequest(query: URLSearchParams): ExcerptRequest | null {
	const before = query.get("before");
	const after = query.get("after");
	if (before === null && after === null) return { around: query.get("message") };
	const index = before ?? after!;
	if ((before !== null && after !== null) || !/^\d{1,9}$/.test(index)) return null;
	return before !== null ? { before: Number(index) } : { after: Number(index) };
}
