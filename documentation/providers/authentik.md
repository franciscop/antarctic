## Authentik

OAuth 2.0 provider for Authentik.

Also see the [OAuth 2.0 with PKCE](/low-level-api#with-pkce) guide.

### Initialization

The `baseURL` parameter is the full URL where the Authentik instance is hosted. Pass the client secret for confidential clients.

```ts
import * as antarctic from "antarctic";

const baseURL = "https://my-app.com/authentik";
const authentik = new antarctic.Authentik(baseURL, clientId, clientSecret, redirectURI);
const authentik = new antarctic.Authentik(baseURL, clientId, null, redirectURI);
```

### Create authorization URL

```ts
import * as antarctic from "antarctic";

const state = antarctic.generateState();
const codeVerifier = antarctic.generateCodeVerifier();
const scopes = ["openid", "profile"];
const url = await authentik.createAuthorizationURL(state, codeVerifier, scopes);
```

### Validate authorization code

`validateAuthorizationCode()` will either return an [`OAuth2Tokens`](/reference#oauth2tokens), or throw one of [`OAuth2RequestError`](/reference#oauth2requesterror), [`AntarcticError`](/reference#antarcticerror), [`UnexpectedResponseError`](/reference#unexpectedresponseerror), or [`UnexpectedErrorResponseBodyError`](/reference#unexpectederrorresponsebodyerror). Actual values returned by Authentik depends on your configuration and version.

```ts
import * as antarctic from "antarctic";

try {
	const tokens = await authentik.validateAuthorizationCode(code, codeVerifier);
	const accessToken = tokens.accessToken();
	const accessTokenExpiresAt = tokens.accessTokenExpiresAt();
	const refreshToken = tokens.refreshToken();
} catch (e) {
	if (e instanceof antarctic.OAuth2RequestError) {
		// Invalid authorization code, credentials, or redirect URI
		const code = e.code;
		// ...
	}
	if (e instanceof antarctic.AntarcticError) {
		// Failed to call `fetch()`
		const cause = e.cause;
		// ...
	}
	// Parse error
}
```

### OpenID Connect

Use OpenID Connect with the `openid` scope to get the user's profile with an ID token or the `userinfo` endpoint. Antarctic provides [`decodeIdToken()`](/reference#decodeidtoken) for decoding the token's payload.

```ts
const scopes = ["openid"];
const url = await authentik.createAuthorizationURL(state, codeVerifier, scopes);
```

```ts
import * as antarctic from "antarctic";

const tokens = await authentik.validateAuthorizationCode(code, codeVerifier);
const idToken = tokens.idToken();
const claims = antarctic.decodeIdToken(idToken);
```

> `emailVerified` from `getUser()` is `false` by default since Authentik 2025.10. Return `email_verified` from a custom email scope mapping to change it.

### Refresh access tokens

Use `refreshAccessToken()` to get a new access token using a refresh token. This method also returns `OAuth2Tokens` and throws the same errors as `validateAuthorizationCode()`.

```ts
import * as antarctic from "antarctic";

try {
	const tokens = await authentik.refreshAccessToken(refreshToken);
} catch (e) {
	if (e instanceof antarctic.OAuth2RequestError) {
		// Invalid authorization code, credentials, or redirect URI
	}
	if (e instanceof antarctic.AntarcticError) {
		// Failed to call `fetch()`
	}
	// Parse error
}
```

### Revoke tokens

Use `revokeToken()` to revoke a token. This can throw the same errors as `validateAuthorizationCode()`.

```ts
try {
	await authentik.revokeToken(token);
} catch (e) {
	if (e instanceof antarctic.OAuth2RequestError) {
		// Invalid authorization code, credentials, or redirect URI
	}
	if (e instanceof antarctic.AntarcticError) {
		// Failed to call `fetch()`
	}
	// Parse error
}
```
