import {
	InvalidOAuthCallbackError,
	InvalidOAuthStateError,
	OAuthConfigurationError,
	OAuthProviderError
} from "./errors.js";
import { generateCodeVerifier, generateState } from "./oauth2.js";

import type { OAuth2Tokens } from "./oauth2.js";

export {
	InvalidOAuthCallbackError,
	InvalidOAuthStateError,
	OAuthConfigurationError,
	OAuthProviderError
};

export interface OAuthUser {
	id: string;
	name: string | null;
	// The provider's handle, as distinct from the display name.
	username: string | null;
	email: string | null;
	// null when the provider does not say.
	emailVerified: boolean | null;
	image: string | null;
	// The provider's own profile payload, untouched.
	raw: Record<string, unknown>;
	accessToken: string;
	accessTokenExpiresAt: Date | null;
	refreshToken: string | null;
	scopes: string[] | null;
}

export interface ProviderOptions {
	clientId?: string;
	clientSecret?: string;
	redirectURI?: string;
	scopes?: string[];
}

export interface AuthConfig {
	clientId: string;
	clientSecret: string | null;
	redirectURI: string | null;
	scopes: string[] | null;
}

function readEnvironment(name: string): string | null {
	const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
		?.env;
	const value = env?.[name];
	if (value === undefined || value === "") {
		return null;
	}
	return value;
}

export function resolveProviderOption(
	explicit: string | undefined,
	envPrefix: string,
	envSuffix: string
): string | null {
	return explicit ?? readEnvironment(`${envPrefix}_${envSuffix}`);
}

export function requireProviderOption(
	explicit: string | undefined,
	envPrefix: string,
	envSuffix: string,
	optionName: string
): string {
	const value = resolveProviderOption(explicit, envPrefix, envSuffix);
	if (value === null) {
		throw new OAuthConfigurationError(
			`Missing '${optionName}': pass it in the constructor options or set ${envPrefix}_${envSuffix}`
		);
	}
	return value;
}

export function resolveAuthConfig(
	envPrefix: string,
	options: ProviderOptions,
	requirements: { clientSecret?: boolean; redirectURI?: boolean }
): AuthConfig {
	const clientId = requireProviderOption(options.clientId, envPrefix, "CLIENT_ID", "clientId");
	let clientSecret: string | null;
	if (requirements.clientSecret === true) {
		clientSecret = requireProviderOption(
			options.clientSecret,
			envPrefix,
			"CLIENT_SECRET",
			"clientSecret"
		);
	} else {
		clientSecret = resolveProviderOption(options.clientSecret, envPrefix, "CLIENT_SECRET");
	}
	let redirectURI: string | null;
	if (requirements.redirectURI === true) {
		redirectURI = requireProviderOption(
			options.redirectURI,
			envPrefix,
			"REDIRECT_URI",
			"redirectURI"
		);
	} else {
		redirectURI = resolveProviderOption(options.redirectURI, envPrefix, "REDIRECT_URI");
	}
	let scopes: string[] | null = options.scopes ?? null;
	if (scopes === null) {
		const envScopes = readEnvironment(`${envPrefix}_SCOPES`);
		if (envScopes !== null) {
			scopes = envScopes.split(/[\s,]+/).filter((scope) => scope !== "");
		}
	}
	return { clientId, clientSecret, redirectURI, scopes };
}

export function requireAuthConfig(auth: AuthConfig | null): AuthConfig {
	if (auth === null) {
		throw new OAuthConfigurationError(
			"getAuthorizationURL() and getUser() require the options constructor"
		);
	}
	return auth;
}

export function resolveScopes(
	argument: string[] | undefined,
	auth: AuthConfig,
	defaultScopes: string[]
): string[] {
	return argument ?? auth.scopes ?? defaultScopes;
}

export interface StoredOAuthState {
	codeVerifier?: string;
	// Only for providers that also need the scopes when exchanging the code.
	scopes?: string[];
}

export interface AuthorizationRequest {
	url: URL;
	state: string;
	payload: StoredOAuthState;
}

export interface SavedOAuthState {
	state: string;
	payload?: StoredOAuthState;
}

// Comparing the saved state against the one the provider echoed back is the CSRF check.
export function resolveOAuthState(state: string, saved: SavedOAuthState): StoredOAuthState {
	if (saved?.state !== state) {
		throw new InvalidOAuthStateError();
	}
	return saved.payload ?? {};
}

// Naver sends the seconds as a string, and VK sends 0 for tokens that never expire.
function parseExpiration(data: object): Date | null {
	const seconds = "expires_in" in data ? Number(data.expires_in) : 0;
	return seconds > 0 ? new Date(Date.now() + seconds * 1000) : null;
}

// OAuth2Tokens throws on absent fields, and most providers omit the refresh
// token and scopes unless they were asked for.
export function extractOAuthTokens(tokens: OAuth2Tokens): {
	accessToken: string;
	accessTokenExpiresAt: Date | null;
	refreshToken: string | null;
	scopes: string[] | null;
} {
	return {
		accessToken: tokens.accessToken(),
		accessTokenExpiresAt: parseExpiration(tokens.data),
		refreshToken: tokens.hasRefreshToken() ? tokens.refreshToken() : null,
		scopes: tokens.hasScopes() ? tokens.scopes() : null
	};
}

export type OAuthCallbackQuery =
	string | URL | URLSearchParams | FormData | Record<string, string | string[] | undefined | null>;

export function parseCallbackQuery(query: OAuthCallbackQuery): { code: string; state: string } {
	let params: URLSearchParams;
	if (typeof query === "string") {
		if (query.startsWith("http://") || query.startsWith("https://")) {
			try {
				params = new URL(query).searchParams;
			} catch (cause) {
				throw new InvalidOAuthCallbackError("Invalid callback URL", { cause });
			}
		} else if (query.startsWith("/")) {
			// Node's request.url is only the path and query.
			params = new URLSearchParams(query.split("#")[0]!.split("?").slice(1).join("?"));
		} else {
			params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
		}
	} else if (query instanceof URL) {
		params = query.searchParams;
	} else if (query instanceof URLSearchParams) {
		params = query;
	} else if (typeof query === "object" && query !== null) {
		params = new URLSearchParams();
		const entries = query instanceof FormData ? query.entries() : Object.entries(query);
		for (const [key, value] of entries) {
			if (typeof value === "string") {
				params.set(key, value);
			} else if (Array.isArray(value) && typeof value[0] === "string") {
				params.set(key, value[0]);
			}
		}
	} else {
		throw new InvalidOAuthCallbackError("Invalid callback query");
	}
	const error = params.get("error");
	if (error !== null) {
		const description = params.get("error_description");
		throw new OAuthProviderError(
			`OAuth callback error: ${error}${description !== null ? `: ${description}` : ""}`,
			error
		);
	}
	const code = params.get("code");
	const state = params.get("state");
	if (code === null || code === "" || state === null || state === "") {
		throw new InvalidOAuthCallbackError("Missing 'code' or 'state' in callback query");
	}
	return { code, state };
}

export function generateOAuthState(): string {
	return generateState();
}

export function generateOAuthCodeVerifier(): string {
	return generateCodeVerifier();
}

export async function fetchUserProfile(
	url: string | URL,
	accessToken: string,
	headers?: Record<string, string>
): Promise<Record<string, unknown>> {
	const request = new Request(url, { method: "GET" });
	request.headers.set("Authorization", `Bearer ${accessToken}`);
	request.headers.set("Accept", "application/json");
	request.headers.set("User-Agent", "antarctic");
	if (headers !== undefined) {
		for (const [name, value] of Object.entries(headers)) {
			request.headers.set(name, value);
		}
	}
	let response: Response;
	try {
		response = await fetch(request);
	} catch (cause) {
		throw new OAuthProviderError("Failed to fetch user profile", null, { cause });
	}
	if (!response.ok) {
		if (response.body !== null) {
			await response.body.cancel();
		}
		throw new OAuthProviderError(
			`User profile request failed with status ${response.status}`,
			null,
			{ status: response.status }
		);
	}
	let data: unknown;
	try {
		data = await response.json();
	} catch (cause) {
		throw new OAuthProviderError("User profile response was not valid JSON", null, {
			status: response.status,
			cause
		});
	}
	if (typeof data !== "object" || data === null) {
		throw new OAuthProviderError("Unexpected user profile response body");
	}
	return data as Record<string, unknown>;
}

export function profileString(value: unknown): string | null {
	if (typeof value === "string" && value !== "") {
		return value;
	}
	return null;
}

// Apple and Cognito can send booleans as strings, and Zoom as 1 or 0.
export function profileBoolean(value: unknown): boolean | null {
	if (value === true || value === "true" || value === 1) {
		return true;
	}
	if (value === false || value === "false" || value === 0) {
		return false;
	}
	return null;
}

export interface UserEmail {
	email: string;
	primary: boolean;
	verified: boolean | null;
}

// The list needs its own scope on most providers, so a failure is not fatal.
export async function fetchUserEmails(url: string, accessToken: string): Promise<UserEmail[]> {
	let data: unknown;
	try {
		data = await fetchUserProfile(url, accessToken);
	} catch {
		return [];
	}
	if (!Array.isArray(data)) {
		return [];
	}
	const emails: UserEmail[] = [];
	for (const entry of data) {
		const email = profileString(entry?.email);
		if (email !== null) {
			emails.push({
				email,
				primary: entry.primary === true,
				verified: profileBoolean(entry.verified)
			});
		}
	}
	return emails;
}

export function profileId(value: unknown): string {
	if (typeof value === "string" && value !== "") {
		return value;
	}
	if (typeof value === "number") {
		return value.toString();
	}
	throw new OAuthProviderError("User profile is missing an id");
}
