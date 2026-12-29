/**
 * Blog reviews as a native session kind, and the fork's settings, beside
 * upstream's plugin kinds and dictation engines.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { kindCatalog, kindsForRecord, matchesSessionFilter, recordOfKind, sessionFilters } from "../components/session-kind-catalog.ts";
import {
	blogShareAppend,
	isNativeSessionKind,
	resolveSettings,
	sanitizeUserSettings,
	selectedDictationEngine,
	type LhMessage,
} from "../src/core/index.ts";
import { parseDictationSettingsBody } from "../src/server/settings-body.ts";

const catalog = kindCatalog({ plugins: [], recordViews: [] });

test("blog is a native kind that records to the graph, offered only while its tool is on", () => {
	assert.equal(isNativeSessionKind("blog"), true);
	assert.equal(isNativeSessionKind("lang:lesson"), false);
	assert.deepEqual(recordOfKind(catalog, "blog"), { status: "graph" });
	assert.deepEqual(kindsForRecord(catalog, "graph").map((kind) => kind.id), ["teach", "practice"]);
	assert.deepEqual(kindsForRecord(catalog, "graph", true).map((kind) => kind.id), ["teach", "practice", "blog"]);
	assert.deepEqual(sessionFilters(catalog), ["teach", "practice", "all"]);
	assert.deepEqual(sessionFilters(catalog, true), ["teach", "practice", "blog", "all"]);
	assert.equal(matchesSessionFilter("blog", "blog"), true);
	assert.equal(matchesSessionFilter("blog", "teach"), false);
	assert.equal(matchesSessionFilter(undefined, "blog"), false);
});

test("sharing an article needs a finished blog in the session", () => {
	assert.throws(() => blogShareAppend([] as LhMessage[], "job_x"), /no finished blog/);
});

test("Windows defaults to local Whisper; elsewhere only a Deepgram key selects an engine", () => {
	assert.equal(selectedDictationEngine(undefined, false, "win32"), "whisper-local");
	assert.equal(selectedDictationEngine(undefined, true, "win32"), "whisper-local");
	assert.equal(selectedDictationEngine(undefined, true, "darwin"), "deepgram");
	assert.equal(selectedDictationEngine(undefined, false, "linux"), null);
	assert.equal(selectedDictationEngine("parakeet", true, "win32"), "parakeet");
});

test("both sides' dictation fields survive one save and load", () => {
	const dictation = { engine: "whisper-local", language: "fr", whisperModel: "base", groqModel: "whisper-large-v3", customModel: "speech" } as const;
	const parsed = parseDictationSettingsBody(dictation);
	assert.ok(parsed.ok);
	const loaded = sanitizeUserSettings({ version: 1, dictation: parsed.settings });
	assert.deepEqual(loaded?.dictation, dictation);
	assert.deepEqual(resolveSettings(loaded).dictation, { ...dictation, customBaseUrl: "" });
});
