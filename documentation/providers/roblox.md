## Roblox

OAuth 2.0 provider for Roblox.

Also see the [OAuth 2.0 with PKCE](/low-level-api#with-pkce) guide.

### Initialization

Pass the client secret for confidential clients.

```ts
import * as antarctic from "antarctic";

const roblox = new antarctic.Roblox(clientId, clientSecret, redirectURI);
const roblox = new antarctic.Roblox(clientId, null, redirectURI);
```

### Create authorization URL

```ts
import * as antarctic from "antarctic";

const state = antarctic.generateState();
const codeVerifier = antarctic.generateCodeVerifier();
const scopes = ["openid", "profile"];
const url = await roblox.createAuthorizationURL(state, codeVerifier, scopes);
```

### Validate authorization code

`validateAuthorizationCode()` will either return an [`OAuth2Tokens`](/reference#oauth2tokens), or throw one of [`OAuth2RequestError`](/reference#oauth2requesterror), [`AntarcticError`](/reference#antarcticerror), [`UnexpectedResponseError`](/reference#unexpectedresponseerror), or [`UnexpectedErrorResponseBodyError`](/reference#unexpectederrorresponsebodyerror). Roblox returns an access token, the access token expiration, and a refresh token.

```ts
import * as antarctic from "antarctic";

try {
	const tokens = await roblox.validateAuthorizationCode(code, codeVerifier);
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

### Refresh access tokens

Use `refreshAccessToken()` to get a new access token using a refresh token. Roblox returns the same values as during the authorization code validation. This method also returns `OAuth2Tokens` and throws the same errors as `validateAuthorizationCode()`

```ts
import * as antarctic from "antarctic";

try {
	const tokens = await roblox.refreshAccessToken(refreshToken);
	const accessToken = tokens.accessToken();
	const accessTokenExpiresAt = tokens.accessTokenExpiresAt();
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

### OpenID Connect

Use OpenID Connect with the `openid` scope to get the user's profile with an ID token or the [`userinfo` endpoint](https://create.roblox.com/docs/cloud/reference/oauth2#get-v1userinfo). Antarctic provides [`decodeIdToken()`](/reference#decodeidtoken) for decoding the token's payload.

```ts
const scopes = ["openid"];
const url = await roblox.createAuthorizationURL(state, codeVerifier, scopes);
```

```ts
import * as antarctic from "antarctic";

const tokens = await roblox.validateAuthorizationCode(code, codeVerifier);
const idToken = tokens.idToken();
const claims = antarctic.decodeIdToken(idToken);
```

```ts
const response = await fetch("https://apis.roblox.com/oauth/v1/userinfo", {
	headers: {
		Authorization: `Bearer ${accessToken}`
	}
});
const user = await response.json();
```

#### Get user profile

Make sure to add the `profile` scope to get the user profile. The Roblox API does
not provide an email address.

```ts
const scopes = ["openid", "profile"];
const url = await roblox.createAuthorizationURL(state, codeVerifier, scopes);
```

### Revoke tokens

Pass a token to `revokeToken()` to revoke all tokens associated with the authorization. This can throw the same errors as `validateAuthorizationCode()`.

```ts
try {
	await roblox.revokeToken(refreshToken);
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
