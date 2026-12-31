## ProviderOptions

The object form of every provider constructor.

```ts
interface ProviderOptions {
	clientId?: string;
	clientSecret?: string;
	redirectURI?: string;
	scopes?: string[];
}
```

Every option falls back to the environment and then to the provider default. Providers that need extra values, such as Auth0's `domain`, add them to their own options interface.

## OAuthUser

The normalized profile returned by `getUser()`.

```ts
interface OAuthUser {
	id: string;
	name: string | null;
	username: string | null;
	email: string | null;
	emailVerified: boolean | null;
	image: string | null;
	raw: Record<string, unknown>;
	accessToken: string;
	accessTokenExpiresAt: Date | null;
	refreshToken: string | null;
	scopes: string[] | null;
}
```

Fields the provider does not expose are `null`.

`username` is the provider's handle, such as a GitHub `login`, while `name` is the display name. Users can change their handle, so identify accounts by `id`.

`emailVerified` is `true` only when the provider says it checked that the user owns the email, `false` when it says it did not, and `null` when it does not say. Only link an account to an existing one by email when `emailVerified` is `true`. Otherwise, anyone who signs up at the provider with someone else's address can take over their account.

`raw` is the provider's own payload, so you can read fields the normalized shape does not model. It is the profile response for providers with a user endpoint, and the decoded ID token claims for OIDC providers.

`accessToken` lets you call the provider's API as the user. `accessTokenExpiresAt`, `refreshToken`, and `scopes` are `null` when the provider did not return them.

## AuthorizationRequest

What `getAuthorizationURL()` returns.

```ts
interface AuthorizationRequest {
	url: URL;
	state: string;
	payload: StoredOAuthState;
}
```

`payload` holds whatever `getUser()` needs later, such as the PKCE verifier, and is often empty. Treat it as opaque. Keep both until the callback and pass them to `getUser()` as `{ state, payload }`.

## OAuthError

The parent of every error Antarctic throws. Extends `Error`.

```ts
const error: OAuthError;
error.name; // string, such as "InvalidOAuthStateError"
error.code; // string | null, the provider's error code when it sent one
```

## OAuthConfigurationError

Extends [`OAuthError`](/reference#oautherror).

Thrown when a required option is missing or invalid, or when `getAuthorizationURL()` or `getUser()` is called on a provider built with the positional constructor.

## InvalidOAuthCallbackError

Extends [`OAuthError`](/reference#oautherror).

Thrown when the callback query has no `code` or `state`, or when the saved `payload` has no PKCE verifier for a provider that needs one.

## InvalidOAuthStateError

Extends [`OAuthError`](/reference#oautherror).

Thrown when the saved `state` does not match the one in the callback query.

## OAuthProviderError

Extends [`OAuthError`](/reference#oautherror).

Thrown when the provider returns an error in the callback query, or when its tokens or profile cannot be used.

```ts
const error: OAuthProviderError;
error.code; // string | null, the provider's error code when it sent one
error.status; // number | null, the HTTP status of a failed profile request
```

Secrets, tokens, and PKCE verifiers are never included in any of these messages.
