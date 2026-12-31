## Synology

OAuth 2.0 provider for Synology SSO and OAuth Apps.

Also see the [OAuth 2.0 with PKCE](/low-level-api#with-pkce) guide.

### Prerequisites

To use this provider, you have to install [SSO Server](https://www.synology.com/en-us/dsm/packages/SSOServer) package on your Synology NAS.

There you have to:

1. Configure the base URL under which the SSO Server will be reachable
2. Enable the OIDC service
3. Create a new OAuth App

> Note: Both the _base URL_ and the _redirect URI_ have to use `https`.

### Initialization

The `baseURL` parameter is the full URL of your Synology NAS that you have configured in the SSO Server.

```ts
import * as antarctic from "antarctic";

const baseURL = "https://my_synology_nas.local:5001";
const baseURL = "https://sso.nas.example.com";
const synology = new antarctic.Synology(baseURL, applicationId, applicationSecret, redirectURI);
```

### Create authorization URL

```ts
import * as antarctic from "antarctic";

const state = antarctic.generateState();
const codeVerifier = antarctic.generateCodeVerifier();
const scopes = ["email", "groups", "openid"];
const url = await synology.createAuthorizationURL(state, codeVerifier, scopes);
```

> Note: You can find all available scopes in `/webman/sso/.well-known/openid-configuration`

### Validate authorization code

`validateAuthorizationCode()` will either return an [`OAuth2Tokens`](/reference#oauth2tokens), or throw one of [`OAuth2RequestError`](/reference#oauth2requesterror), [`AntarcticError`](/reference#antarcticerror), [`UnexpectedResponseError`](/reference#unexpectedresponseerror), or [`UnexpectedErrorResponseBodyError`](/reference#unexpectederrorresponsebodyerror).

Synology returns an access token and the access token expiration.

```ts
import * as antarctic from "antarctic";

try {
	const tokens = await synology.validateAuthorizationCode(code, codeVerifier);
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

### Get user info

Use the `/webman/sso/SSOUserInfo.cgi` endpoint.

```ts
const response = await fetch("https://example.com/webman/sso/SSOUserInfo.cgi", {
	headers: {
		Authorization: `Bearer ${accessToken}`
	}
});
const user = await response.json();
```
