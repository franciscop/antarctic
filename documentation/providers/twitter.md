## Twitter

OAuth 2.0 provider for Twitter API v2.

Also see the [OAuth 2.0 with PKCE](/low-level-api#with-pkce) guide.

### Initialization

Pass the client secret for confidential clients.

```ts
import * as antarctic from "antarctic";

const twitter = new antarctic.Twitter(clientId, clientSecret, redirectURI);
const twitter = new antarctic.Twitter(clientId, null, redirectURI);
```

### Create authorization URL

```ts
import * as antarctic from "antarctic";

const state = antarctic.generateState();
const codeVerifier = antarctic.generateCodeVerifier();
const scopes = ["users.read", "tweet.read", "users.email"];
const url = await twitter.createAuthorizationURL(state, codeVerifier, scopes);
```

### Validate authorization code

`validateAuthorizationCode()` will either return an [`OAuth2Tokens`](/reference#oauth2tokens), or throw one of [`OAuth2RequestError`](/reference#oauth2requesterror), [`AntarcticError`](/reference#antarcticerror), [`UnexpectedResponseError`](/reference#unexpectedresponseerror), or [`UnexpectedErrorResponseBodyError`](/reference#unexpectederrorresponsebodyerror). Twitter returns an access token and its expiration.

```ts
import * as antarctic from "antarctic";

try {
	const tokens = await twitter.validateAuthorizationCode(code, codeVerifier);
	const accessToken = tokens.accessToken();
	const accessTokenExpiresAt = tokens.accessTokenExpiresAt();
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

### Get user profile

Add the `users.read` and `tweet.read` scopes and use the [`/users/me` endpoint](https://developer.twitter.com/en/docs/twitter-api/users/lookup/api-reference/get-users-me). To get the user's email, turn on email access in your app's settings, add the `users.email` scope, and request the `confirmed_email` field.

```ts
const scopes = ["users.read", "tweet.read", "users.email"];
const url = await twitter.createAuthorizationURL(state, codeVerifier, scopes);
```

```ts
const response = await fetch("https://api.twitter.com/2/users/me?user.fields=confirmed_email", {
	headers: {
		Authorization: `Bearer ${accessToken}`
	}
});
const user = await response.json();
```

> `email` from `getUser()` is `null` unless you add the `users.email` scope, which is not requested by default.

### Refresh access tokens

Add the `offline.access` scope to get refresh tokens.

```ts
const scopes = ["offline.access"];
const url = await twitter.createAuthorizationURL(state, codeVerifier, scopes);
```

```ts
const tokens = await twitter.validateAuthorizationCode(code, codeVerifier);
const accessToken = tokens.accessToken();
const accessTokenExpiresAt = tokens.accessTokenExpiresAt();
const refreshToken = tokens.refreshToken();
```

Use `refreshAccessToken()` to get a new access token using a refresh token. Twitter returns the same values as during the authorization code validation. This method also returns `OAuth2Tokens` and throws the same errors as `validateAuthorizationCode()`

```ts
import * as antarctic from "antarctic";

try {
	const tokens = await twitter.refreshAccessToken(refreshToken);
	const accessToken = tokens.accessToken();
	const accessTokenExpiresAt = tokens.accessTokenExpiresAt();
	const refreshToken = tokens.refreshToken();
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
	await twitter.revokeToken(refreshToken);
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
