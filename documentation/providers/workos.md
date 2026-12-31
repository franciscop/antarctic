## WorkOS

OAuth 2.0 provider for WorkOS.

Also see the [OAuth 2.0](/low-level-api#without-pkce) guide.

### Initialization

Pass the client secret for confidential clients.

```ts
import * as antarctic from "antarctic";

const workos = new antarctic.WorkOS(clientId, clientSecret, redirectURI);
const workos = new antarctic.WorkOS(clientId, null, redirectURI);
```

### Choose the identity provider

WorkOS needs to know where to send the user, so set one of `connection`, `organization`, or `provider`. With the high-level API, pass it as an option or as `WORKOS_CONNECTION`, `WORKOS_ORGANIZATION`, or `WORKOS_PROVIDER`:

```ts
import * as auth from "antarctic";

const workos = new auth.WorkOS({ provider: "GoogleOAuth" });
```

When it depends on who is signing in, set it on the URL instead:

```ts
const { url, state, payload } = await workos.getAuthorizationURL();
url.searchParams.set("organization", organizationId);
```

The low-level `createAuthorizationURL()` does not read these options, so always set it on the URL there.

### Create authorization URL

```ts
import * as antarctic from "antarctic";

const state = antarctic.generateState();
// Confidential clients
const url = await workos.createAuthorizationURL(state, null);

// Public clients
const codeVerifier = antarctic.generateCodeVerifier();
const url = await workos.createAuthorizationURL(state, codeVerifier);
```

### Validate authorization code

For confidential clients, pass the authorization code.

`validateAuthorizationCode()` will either return an [`OAuth2Tokens`](/reference#oauth2tokens), or throw one of [`OAuth2RequestError`](/reference#oauth2requesterror), [`AntarcticError`](/reference#antarcticerror), [`UnexpectedResponseError`](/reference#unexpectedresponseerror), or [`UnexpectedErrorResponseBodyError`](/reference#unexpectederrorresponsebodyerror). WorkOS will only return an access token (no expiration).

```ts
import * as antarctic from "antarctic";

try {
	const tokens = await workos.validateAuthorizationCode(code, null);
	const accessToken = tokens.accessToken();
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

For public clients, pass the authorization code and code verifier.

```ts
const tokens = await workos.validateAuthorizationCode(code, codeVerifier);
```

### Get user profile

The [profile](https://workos.com/docs/reference/sso/profile) is included in the token response.

```ts
const tokens = await workos.validateAuthorizationCode(code, null);
if (
	"profile" in tokens.data &&
	typeof tokens.data.profile === "object" &&
	tokens.data.profile !== null
) {
	const profile = tokens.data.profile;
}
```
