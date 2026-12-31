## Linear

OAuth 2.0 provider for Linear.

Also see the [OAuth 2.0](/low-level-api#without-pkce) guide.

### Initialization

```ts
import * as antarctic from "antarctic";

const linear = new antarctic.Linear(clientId, clientSecret, redirectURI);
```

### Create authorization URL

**The `read` scope must always be included.**

```ts
import * as antarctic from "antarctic";

const state = antarctic.generateState();
const scopes = ["read", "write"];
const url = linear.createAuthorizationURL(state, scopes);
```

### Validate authorization code

`validateAuthorizationCode()` will either return an [`OAuth2Tokens`](/reference#oauth2tokens), or throw one of [`OAuth2RequestError`](/reference#oauth2requesterror), [`AntarcticError`](/reference#antarcticerror), [`UnexpectedResponseError`](/reference#unexpectedresponseerror), or [`UnexpectedErrorResponseBodyError`](/reference#unexpectederrorresponsebodyerror). Linear will return an access token, its expiration, and a refresh token.

```ts
import * as antarctic from "antarctic";

try {
	const tokens = await linear.validateAuthorizationCode(code);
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

Access tokens last 24 hours. Use `refreshAccessToken()` to get a new one using a refresh token. Linear also returns a new refresh token, so store it in place of the old one. This method also returns `OAuth2Tokens` and throws the same errors as `validateAuthorizationCode()`

```ts
import * as antarctic from "antarctic";

try {
	const tokens = await linear.refreshAccessToken(refreshToken);
	const accessToken = tokens.accessToken();
	const accessTokenExpiresAt = tokens.accessTokenExpiresAt();
	const newRefreshToken = tokens.refreshToken();
} catch (e) {
	if (e instanceof antarctic.OAuth2RequestError) {
		// Invalid refresh token or credentials
	}
	if (e instanceof antarctic.AntarcticError) {
		// Failed to call `fetch()`
	}
	// Parse error
}
```

### Get user profile

Use Linear's [GraphQL API](https://developers.linear.app/docs/graphql/working-with-the-graphql-api).

```ts
const response = await fetch("https://api.linear.app/graphql", {
	method: "POST",
	body: `{ "query": "{ viewer { id name } }" }`,
	headers: {
		"Content-Type": "application/json",
		Authorization: `Bearer ${accessToken}`
	}
});
const user = await response.json();
```

> `username` from `getUser()` is the Linear display name, which is only unique within the workspace.
