import { encodeBase64urlNoPadding } from "./encoding.js";
import { OAuthProviderError } from "./errors.js";

export class OAuth2Tokens {
	public data: object;

	constructor(data: object) {
		this.data = data;
	}

	public tokenType(): string {
		if ("token_type" in this.data && typeof this.data.token_type === "string") {
			return this.data.token_type;
		}
		throw new OAuthProviderError("Missing or invalid 'token_type' field");
	}

	public accessToken(): string {
		if ("access_token" in this.data && typeof this.data.access_token === "string") {
			return this.data.access_token;
		}
		throw new OAuthProviderError("Missing or invalid 'access_token' field");
	}

	public accessTokenExpiresInSeconds(): number {
		if ("expires_in" in this.data && typeof this.data.expires_in === "number") {
			return this.data.expires_in;
		}
		throw new OAuthProviderError("Missing or invalid 'expires_in' field");
	}

	public accessTokenExpiresAt(): Date {
		return new Date(Date.now() + this.accessTokenExpiresInSeconds() * 1000);
	}

	public hasRefreshToken(): boolean {
		return "refresh_token" in this.data && typeof this.data.refresh_token === "string";
	}

	public refreshToken(): string {
		if ("refresh_token" in this.data && typeof this.data.refresh_token === "string") {
			return this.data.refresh_token;
		}
		throw new OAuthProviderError("Missing or invalid 'refresh_token' field");
	}

	public hasScopes(): boolean {
		return (
			"scope" in this.data &&
			(typeof this.data.scope === "string" || Array.isArray(this.data.scope))
		);
	}

	public scopes(): string[] {
		if ("scope" in this.data) {
			// The RFC uses spaces, but GitHub and TikTok send commas and Twitch an array.
			if (typeof this.data.scope === "string") {
				return this.data.scope.split(/[\s,]+/).filter((scope) => scope !== "");
			}
			if (Array.isArray(this.data.scope)) {
				return this.data.scope.filter((scope) => typeof scope === "string");
			}
		}
		throw new OAuthProviderError("Missing or invalid 'scope' field");
	}

	public idToken(): string {
		if ("id_token" in this.data && typeof this.data.id_token === "string") {
			return this.data.id_token;
		}
		throw new OAuthProviderError("Missing or invalid field 'id_token'");
	}
}

export async function createS256CodeChallenge(codeVerifier: string): Promise<string> {
	const data = new TextEncoder().encode(codeVerifier);
	const digest = await crypto.subtle.digest("SHA-256", data);
	return encodeBase64urlNoPadding(new Uint8Array(digest));
}

export function generateCodeVerifier(): string {
	const randomValues = new Uint8Array(32);
	crypto.getRandomValues(randomValues);
	return encodeBase64urlNoPadding(randomValues);
}

export function generateState(): string {
	const randomValues = new Uint8Array(32);
	crypto.getRandomValues(randomValues);
	return encodeBase64urlNoPadding(randomValues);
}
