/** Plugins use the documented per-server initialization hook. A plugin failure
 * must not prevent access to existing learning data or teaching/practice. */
export async function register() {
	if (process.env.NEXT_RUNTIME === "nodejs") {
		// Node's 250 ms per-address default abandons slow IPv4 connects on DNS64 networks with no IPv6 route.
		(await import("node:net")).setDefaultAutoSelectFamilyAttemptTimeout(2000);
		const { initializeModelCatalog } = await import("./src/server/remote-model-catalog.ts");
		initializeModelCatalog();
		const { initializePlugins } = await import("./src/server/plugins.ts");
		try { await initializePlugins(); }
		catch (error) { console.error("[plugins] Initialization failed; plugin management will report the error:", error); }
		// The app-managed local servers (Whisper, SearXNG); not awaited there.
		try { await import("./instrumentation-node.ts"); }
		catch (error) { console.error("[local servers] Startup failed:", error); }
	}
}
