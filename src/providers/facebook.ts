import {
	createOAuth2Request,
	OAuth2RequestError,
	sendTokenRequest,
	UnexpectedErrorResponseBodyError
} from "../request.js";
import {
	extractOAuthTokens,
	fetchUserProfile,
	generateOAuthState,
	parseCallbackQuery,
	profileId,
	profileString,
	requireAuthConfig,
	resolveAuthConfig,
	resolveOAuthState,
	resolveScopes
} from "../auth.js";

import type { OAuth2Tokens } from "../oauth2.js";
import type {
	AuthorizationRequest,
	AuthConfig,
	OAuthCallbackQuery,
	OAuthUser,
	ProviderOptions,
	SavedOAuthState
} from "../auth.js";

const authorizationEndpoint = "https://www.facebook.com/v27.0/dialog/oauth";
const tokenEndpoint = "https://graph.facebook.com/v27.0/oauth/access_token";
const userEndpoint = "https://graph.facebook.com/v27.0/me";

const envPrefix = "FACEBOOK";
const defaultScopes = ["public_profile", "email"];

export interface FacebookOptions extends ProviderOptions {}

export class Facebook {
	private clientId: string;
	private clientSecret: string;
	private redirectURI: string;
	private auth: AuthConfig | null = null;

	constructor(options?: FacebookOptions);
	constructor(clientId: string, clientSecret: string, redirectURI: string);
	constructor(
		clientIdOrOptions: string | FacebookOptions = {},
		clientSecret?: string,
		redirectURI?: string
	) {
		if (typeof clientIdOrOptions === "object") {
			this.auth = resolveAuthConfig(envPrefix, clientIdOrOptions, {
				clientSecret: true,
				redirectURI: true
			});
			this.clientId = this.auth.clientId;
			this.clientSecret = this.auth.clientSecret ?? "";
			this.redirectURI = this.auth.redirectURI ?? "";
		} else {
			this.clientId = clientIdOrOptions;
			this.clientSecret = clientSecret ?? "";
			this.redirectURI = redirectURI ?? "";
		}
	}

	public createAuthorizationURL(state: string, scopes: string[]): URL {
		const url = new URL(authorizationEndpoint);
		url.searchParams.set("response_type", "code");
		url.searchParams.set("client_id", this.clientId);
		url.searchParams.set("state", state);
		if (scopes.length > 0) {
			url.searchParams.set("scope", scopes.join(" "));
		}
		url.searchParams.set("redirect_uri", this.redirectURI);
		return url;
	}

	public async validateAuthorizationCode(code: string): Promise<OAuth2Tokens> {
		const body = new URLSearchParams();
		body.set("grant_type", "authorization_code");
		body.set("code", code);
		body.set("redirect_uri", this.redirectURI);
		body.set("client_id", this.clientId);
		body.set("client_secret", this.clientSecret);
		const request = createOAuth2Request(tokenEndpoint, body);
		try {
			return await sendTokenRequest(request);
		} catch (e) {
			throw parseFacebookError(e) ?? e;
		}
	}

	public async getAuthorizationURL(scopes?: string[]): Promise<AuthorizationRequest> {
		const auth = requireAuthConfig(this.auth);
		const state = generateOAuthState();
		const url = this.createAuthorizationURL(state, resolveScopes(scopes, auth, defaultScopes));
		const payload = {};
		return { url, state, payload };
	}

	public async getUser(query: OAuthCallbackQuery, saved: SavedOAuthState): Promise<OAuthUser> {
		requireAuthConfig(this.auth);
		const { code, state } = parseCallbackQuery(query);
		resolveOAuthState(state, saved);
		const tokens = await this.validateAuthorizationCode(code);
		const url = new URL(userEndpoint);
		url.searchParams.set("fields", "id,name,email,picture.width(256)");
		const profile = await fetchUserProfile(url, tokens.accessToken());
		let image: string | null = null;
		if (typeof profile.picture === "object" && profile.picture !== null) {
			const data = (profile.picture as Record<string, unknown>).data;
			if (typeof data === "object" && data !== null) {
				image = profileString((data as Record<string, unknown>).url);
			}
		}
		return {
			id: profileId(profile.id),
			name: profileString(profile.name),
			username: null,
			email: profileString(profile.email),
			emailVerified: null,
			image,
			raw: profile,
			...extractOAuthTokens(tokens)
		};
	}
}

// Facebook sends `{"error": {"message", "type", "code"}}` instead of the RFC's error response.
function parseFacebookError(e: unknown): OAuth2RequestError | null {
	if (!(e instanceof UnexpectedErrorResponseBodyError)) {
		return null;
	}
	const error = (e.data as { error?: Record<string, unknown> } | null)?.error;
	if (typeof error !== "object" || error === null || typeof error.code !== "number") {
		return null;
	}
	return new OAuth2RequestError(error.code.toString(), profileString(error.message), null, null);
}
