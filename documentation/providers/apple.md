## Apple

OAuth 2.0 provider for Apple.

Also see the [OAuth 2.0](/low-level-api#without-pkce) guide.

### Initialization

The PKCS#8 private key is an instance of `Uint8Array`.

```ts
import * as antarctic from "antarctic";

const apple = new antarctic.Apple(clientId, teamId, keyId, pkcs8PrivateKey, redirectURI);
```

Here is an example to extract the PKCS#8 key from the PEM certificate.

```ts
const certificate = `-----BEGIN PRIVATE KEY-----
TmV2ZXIgZ29ubmEgZ2l2ZSB5b3UgdXANCk5ldmVyIGdvbm5hIGxldCB5b3UgZG93bg0KTmV2ZXIgZ29ubmEgcnVuIGFyb3VuZCBhbmQgZGVzZXJ0IHlvdQ0KTmV2ZXIgZ29ubmEgbWFrZSB5b3UgY3J5DQpOZXZlciBnb25uYSBzYXkgZ29vZGJ5ZQ0KTmV2ZXIgZ29ubmEgdGVsbCBhIGxpZSBhbmQgaHVydCB5b3U
-----END PRIVATE KEY-----`;
const base64 = certificate
	.replace("-----BEGIN PRIVATE KEY-----", "")
	.replace("-----END PRIVATE KEY-----", "")
	.replaceAll("\r", "")
	.replaceAll("\n", "")
	.trim();
const binary = atob(base64);
const privateKey = new Uint8Array(binary.length);
for (let i = 0; i < binary.length; i++) {
	privateKey[i] = binary.charCodeAt(i);
}
```

### Sign in with the high-level API

Apple sends the callback as a cross-site `POST` with the values in the form body. Accept `POST` in your callback route, pass the form to `getUser()`, and set the cookie with `SameSite=None` and `Secure` so the browser includes it:

```ts
import * as auth from "antarctic";

const apple = new auth.Apple({ clientId, teamId, keyId, pkcs8PrivateKey, redirectURI });

// GET /login
const { url, state, payload } = await apple.getAuthorizationURL();
setCookie("oauth", JSON.stringify({ state, payload }), {
	secure: true,
	sameSite: "none",
	path: "/",
	httpOnly: true,
	maxAge: 60 * 10
});
return Response.redirect(url);

// POST /callback
const user = await apple.getUser(
	await request.formData(),
	JSON.parse(getCookie("oauth") ?? "null")
);
```

If your framework already parses the body, such as `req.body` in Express, pass that object instead. If it checks the origin of form submissions, exempt this route.

### Create authorization URL

```ts
import * as antarctic from "antarctic";

const state = antarctic.generateState();
const scopes = ["name", "email"];
const url = apple.createAuthorizationURL(state, scopes);
```

#### Requesting scopes

When requesting scopes, the `response_mode` query parameter must be set to `form_post`.

```ts
const url = apple.createAuthorizationURL(state, scopes);
url.searchParams.set("response_mode", "form_post");
```

Unlike the default `"query"` response mode, **Apple will send an application/x-www-form-urlencoded POST request as the callback,** and the user JSON object will be sent in the request body. This is only available the first time the user signs in.

Since this is a cross-origin form request, make sure to relax your CSRF protections, including setting `SameSite` attribute of the state cookie to `None`.

```
/callback?user=%7B%22name%22%3A%7B%22firstName%22%3A%22John%22%2C%22lastName%22%3A%22Doe%22%7D%2C%22email%22%3A%22john%40example.com%22%7D&state=STATE
```

```json
{ "name": { "firstName": "John", "lastName": "Doe" }, "email": "john@example.com" }
```

### Validate authorization code

`validateAuthorizationCode()` will either return an [`OAuth2Tokens`](/reference#oauth2tokens), or throw one of [`OAuth2RequestError`](/reference#oauth2requesterror), [`AntarcticError`](/reference#antarcticerror), [`UnexpectedResponseError`](/reference#unexpectedresponseerror), or [`UnexpectedErrorResponseBodyError`](/reference#unexpectederrorresponsebodyerror). The ID token will always be returned regardless of the scope. The access token and refresh token have no uses.

Antarctic provides [`decodeIdToken()`](/reference#decodeidtoken) for decoding the ID token's payload.

```ts
import * as antarctic from "antarctic";

try {
	const tokens = await apple.validateAuthorizationCode(code);
	const idToken = tokens.idToken();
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
