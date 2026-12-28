import type { JobRecord } from "../core/contracts.ts";
import { transcriptExcerpt, type ExcerptRequest, type TranscriptExcerpt } from "../core/transcript-window.ts";
import { projectView } from "../core/view.ts";
import { stores } from "./stores.ts";

export interface ChatExcerpt extends TranscriptExcerpt {
	title: string;
	/** The background jobs this window's cards name — status only; a result
	 *  is its own card in the transcript. */
	jobs: JobRecord[];
}

/** One window of a session, in view shape. Null when the chat is unknown. */
export function chatExcerpt(chatId: string, request: ExcerptRequest): ChatExcerpt | null {
	if (!/^[A-Za-z0-9_-]+$/.test(chatId)) return null;
	const record = stores.chatStore.getChat(chatId);
	if (!record) return null;
	const excerpt = transcriptExcerpt(projectView(record.messages), request);
	const calls = new Set(excerpt.slices.flatMap((s) => s.message.parts.map((p) => p.toolCallId)));
	const jobs = stores.jobStore.listJobs(chatId)
		.filter((job) => calls.has(job.toolCallId))
		.map(({ result: _result, ...job }) => job as JobRecord);
	return { title: record.title, jobs, ...excerpt };
}
