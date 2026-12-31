## VK

OAuth 2.0 provider for VK.

Also see the [OAuth 2.0](/low-level-api#without-pkce) guide.

> This provider uses the classic VK flow at `oauth.vk.com`. Apps registered with VK ID (`id.vk.com`) use a different flow, which is not supported.

### Initialization

```ts
import * as antarctic from "antarctic";

const vk = new antarctic.VK(clientId, clientSecret, redirectURI);
```

### Create authorization URL

Optionally use the `offline` scope to get access tokens with no expiration.

```ts
import * as antarctic from "antarctic";

const state = antarctic.generateState();
const scopes = ["email", "messages", "offline"];
const url = vk.createAuthorizationURL(state, scopes);
```

### Validate authorization code

`validateAuthorizationCode()` will either return an [`OAuth2Tokens`](/reference#oauth2tokens), or throw one of [`OAuth2RequestError`](/reference#oauth2requesterror), [`AntarcticError`](/reference#antarcticerror), [`UnexpectedResponseError`](/reference#unexpectedresponseerror), or [`UnexpectedErrorResponseBodyError`](/reference#unexpectederrorresponsebodyerror). VK will return an access token.

```ts
import * as antarctic from "antarctic";

try {
	const tokens = await vk.validateAuthorizationCode(code);
	const accessToken = tokens.accessToken();
	// Only if `offline` scope is not used.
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

Use the [`users.get` endpoint](https://dev.vk.com/en/method/users.get).

```ts
const response = await fetch("https://api.vk.com/method/users.get", {
	headers: {
		Authorization: `Bearer ${accessToken}`
	}
});
const user = await response.json();
```

> `username` from `getUser()` is the short name in the profile URL. It is `id` followed by the user ID for users who have not chosen one.
