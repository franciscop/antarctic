import { OAuth2Client, CodeChallengeMethod } from "../client.js";
import {
	extractOAuthTokens,
	fetchUserProfile,
	generateOAuthCodeVerifier,
	generateOAuthState,
	InvalidOAuthCallbackError,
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

const authorizationEndpoint = "https://twitter.com/i/oauth2/authorize";
const tokenEndpoint = "https://api.twitter.com/2/oauth2/token";
const tokenRevocationEndpoint = "https://api.twitter.com/2/oauth2/revoke";
const userEndpoint = "https://api.twitter.com/2/users/me";

const envPrefix = "TWITTER";
const defaultScopes = ["users.read", "tweet.read"];

export interface TwitterOptions extends ProviderOptions {}

export class Twitter {
	private client: OAuth2Client;
	private auth: AuthConfig | null = null;

	constructor(options?: TwitterOptions);
	constructor(clientId: string, clientSecret: string | null, redirectURI: string);
	constructor(
		clientIdOrOptions: string | TwitterOptions = {},
		clientSecret?: string | null,
		redirectURI?: string
	) {
		if (typeof clientIdOrOptions === "object") {
			this.auth = resolveAuthConfig(envPrefix, clientIdOrOptions, { redirectURI: true });
			this.client = new OAuth2Client(
				this.auth.clientId,
				this.auth.clientSecret,
				this.auth.redirectURI
			);
		} else {
			this.client = new OAuth2Client(clientIdOrOptions, clientSecret ?? null, redirectURI ?? null);
		}
	}

	public async createAuthorizationURL(
		state: string,
		codeVerifier: string,
		scopes: string[]
	): Promise<URL> {
		const url = await this.client.createAuthorizationURLWithPKCE(
			authorizationEndpoint,
			state,
			CodeChallengeMethod.S256,
			codeVerifier,
			scopes
		);
		return url;
	}

	public async validateAuthorizationCode(
		code: string,
		codeVerifier: string
	): Promise<OAuth2Tokens> {
		const tokens = await this.client.validateAuthorizationCode(tokenEndpoint, code, codeVerifier);
		return tokens;
	}

	public async refreshAccessToken(refreshToken: string): Promise<OAuth2Tokens> {
		const tokens = await this.client.refreshAccessToken(tokenEndpoint, refreshToken, []);
		return tokens;
	}

	public async revokeToken(token: string): Promise<void> {
		await this.client.revokeToken(tokenRevocationEndpoint, token);
	}

	public async getAuthorizationURL(scopes?: string[]): Promise<AuthorizationRequest> {
		const auth = requireAuthConfig(this.auth);
		const state = generateOAuthState();
		const codeVerifier = generateOAuthCodeVerifier();
		const url = await this.createAuthorizationURL(
			state,
			codeVerifier,
			resolveScopes(scopes, auth, defaultScopes)
		);
		const payload = { codeVerifier };
		return { url, state, payload };
	}

	public async getUser(query: OAuthCallbackQuery, saved: SavedOAuthState): Promise<OAuthUser> {
		requireAuthConfig(this.auth);
		const { code, state } = parseCallbackQuery(query);
		const stored = resolveOAuthState(state, saved);
		if (typeof stored.codeVerifier !== "string") {
			throw new InvalidOAuthCallbackError("Missing PKCE code verifier for OAuth state");
		}
		const tokens = await this.validateAuthorizationCode(code, stored.codeVerifier);
		const url = new URL(userEndpoint);
		const fields = ["profile_image_url"];
		if (tokens.hasScopes() && tokens.scopes().includes("users.email")) {
			fields.push("confirmed_email");
		}
		url.searchParams.set("user.fields", fields.join(","));
		const profile = await fetchUserProfile(url, tokens.accessToken());
		let user: Record<string, unknown> = {};
		if (typeof profile.data === "object" && profile.data !== null) {
			user = profile.data as Record<string, unknown>;
		}
		const email = profileString(user.confirmed_email);
		return {
			id: profileId(user.id),
			name: profileString(user.name) ?? profileString(user.username),
			username: profileString(user.username),
			email,
			// Twitter only returns an email the user has confirmed.
			emailVerified: email === null ? null : true,
			image: profileString(user.profile_image_url),
			raw: user,
			...extractOAuthTokens(tokens)
		};
	}
}
