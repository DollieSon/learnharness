import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isPublicAddress } from "./safe-fetch.ts";
export { isPublicAddress };

/**
 * The URL guard for the local browser's page renders (blog review plan, M1,
 * owner 2026-11-06): a rendered page chooses its own sub-requests, so none
 * may reach this machine, the home network, or a cloud metadata endpoint.
 * Direct downloads go through safe-fetch.ts, which checks the connected
 * address; the browser opens its own connections, so it is checked here.
 *
 *  - http(s) only.
 *  - The host is resolved and EVERY address must be public; IP literals are
 *    checked directly.
 *
 * Known limit (accepted): resolution and connection are separate steps, so
 * a DNS answer that changes between them (rebinding) is not caught here.
 *
 * Test seam: `urlGuardDeps.lookup` replaces DNS (tests never resolve real
 * names).
 */

export class UrlBlockedError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "UrlBlockedError";
	}
}

export interface ResolvedAddress {
	address: string;
	family: number;
}

export const urlGuardDeps: { lookup: (host: string) => Promise<ResolvedAddress[]> } = {
	lookup: (host) => dnsLookup(host, { all: true, verbatim: true }),
};

/** Parse + scheme-check + literal hosts, without DNS: a URL that names this
 *  machine or a private address is refused before anything connects. */
export function assertNotLocalUrl(raw: string | URL): URL {
	let url: URL;
	try {
		url = new URL(String(raw));
	} catch {
		throw new UrlBlockedError(`invalid URL "${String(raw)}"`);
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") {
		throw new UrlBlockedError(`only http(s) URLs are allowed (got ${url.protocol})`);
	}
	const host = url.hostname.replace(/^\[|\]$/g, "");
	if (host === "" || /^localhost$/i.test(host) || /\.localhost$/i.test(host)) {
		throw new UrlBlockedError(`refusing to connect to a private or local address (${url.hostname})`);
	}
	if (isIP(host) !== 0 && !isPublicAddress(host)) {
		throw new UrlBlockedError(`refusing to connect to a private or local address (${url.hostname})`);
	}
	return url;
}

/** Parse + scheme-check + resolve: throws UrlBlockedError unless the URL is
 *  http(s) and every address its host resolves to is public. */
export async function assertPublicUrl(raw: string | URL): Promise<URL> {
	const url = assertNotLocalUrl(raw);
	const host = url.hostname.replace(/^\[|\]$/g, "");
	if (isIP(host) !== 0) return url;
	let addresses: ResolvedAddress[];
	try {
		addresses = await urlGuardDeps.lookup(host);
	} catch (err) {
		throw new UrlBlockedError(`could not resolve ${host}: ${err instanceof Error ? err.message : String(err)}`);
	}
	if (addresses.length === 0) throw new UrlBlockedError(`could not resolve ${host}`);
	const bad = addresses.find((a) => !isPublicAddress(a.address));
	if (bad) {
		throw new UrlBlockedError(`${host} resolves to a private or local address (${bad.address}) — not fetched`);
	}
	return url;
}
