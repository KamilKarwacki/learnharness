import type { OAuthCredential } from "@earendil-works/pi-ai";

/** Unsigned, offline-only JWT with the account claim required by Pi's transport. */
export function codexCredential(expires = Date.now() + 3600000): OAuthCredential {
	const payload = Buffer.from(JSON.stringify({ "https://api.openai.com/auth": { chatgpt_account_id: "fixture-codex-account" } })).toString("base64url");
	return { type: "oauth", access: `fixture.${payload}.unsigned`, refresh: "fixture-codex-refresh", expires, accountId: "fixture-codex-account" };
}
