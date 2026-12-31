# High-level API

Every provider exposes two methods for the authorization flow: `getAuthorizationURL()` and `getUser()`. They generate and validate `state` (a `String`), handle PKCE where the provider supports it, exchange the code, and return a normalized user.

A full login takes two routes:

```ts
import * as auth from "antarctic";

const github = new auth.GitHub();

// GET /login: send the user to GitHub
async function login() {
	const { url, state, payload } = await github.getAuthorizationURL();
	setCookie("oauth", JSON.stringify({ state, payload }), { httpOnly: true, maxAge: 600 });
	return Response.redirect(url);
}

// GET /callback: GitHub sends the user back here
async function callback(request) {
	const saved = JSON.parse(getCookie("oauth") ?? "null");
	deleteCookie("oauth");
	const user = await github.getUser(request.url, saved);
	// Log the user in with your own session, using user.id
	return Response.redirect(new URL("/", request.url));
}
```

`setCookie()`, `getCookie()`, and `deleteCookie()` stand for whatever your framework provides. Antarctic keeps nothing between the two steps. You hold on to the `state` and `payload` from the first call and hand them back to the second, usually in a signed, `httpOnly` cookie.

Both methods require the options form of the constructor. Every option can come from the environment, so the object itself is optional:

```ts
import * as auth from "antarctic";

const github = new auth.GitHub(); // reads GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET
const custom = new auth.GitHub({ scopes: ["read:user", "user:email"] });
```

Apple is the exception: its `pkcs8PrivateKey` has no environment variable, so it always takes an options object.

## Authorization

`getAuthorizationURL()` generates a fresh `state` and, when the provider uses PKCE, a code verifier. It returns the URL to redirect the user to, along with both values:

```ts
const { url, state, payload } = await github.getAuthorizationURL();
setCookie("oauth", JSON.stringify({ state, payload }), {
	secure: true, // set to false in localhost
	path: "/",
	httpOnly: true,
	maxAge: 60 * 10 // 10 min
});
return Response.redirect(url);
```

`state` is the CSRF token and `payload` carries whatever the callback needs, such as the PKCE verifier. Keep both as they are until the callback. The cookie's `maxAge` is how long the user has to finish signing in.

It takes an optional scope list, covered in [Scopes](#scopes).

## Callback

`getUser()` takes the callback query and the `{ state, payload }` you kept, and returns the authenticated user. It compares your `state` against the one the provider echoed back, which is the CSRF check, then exchanges the code with the PKCE verifier, and fetches the provider's profile.

```ts
const saved = JSON.parse(getCookie("oauth") ?? "null");
deleteCookie("oauth");
const user = await github.getUser(request.url, saved);
```

Delete the cookie once it is read, so the same state cannot be used twice. If it has already expired, `saved` is `null` and `getUser()` throws `InvalidOAuthStateError`.

The query can be a full URL, a path with its query, a query string, a `URLSearchParams`, a `FormData`, or a plain object, so it fits whatever your framework hands you:

```ts
await github.getUser(ctx.url.query, saved);
await github.getUser("/callback?code=abc&state=xyz", saved);
await github.getUser(new URL(request.url).searchParams, saved);
```

Apple is the exception: it sends the callback as a cross-site `POST`, which needs a different cookie and the form body. See [its page](/providers#apple).

The result is the same shape for every provider:

```ts
{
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

Fields a provider does not expose are `null`. Reddit and Strava, for example, never return an email.

`username` is the provider's handle, such as a GitHub `login`, while `name` is the display name. Users can change their handle, so identify accounts by `id`. On some providers it comes with a caveat, noted on the [provider's page](/providers).

`emailVerified` is `true` only when the provider says it checked that the user owns the email, `false` when it says it did not, and `null` when it does not say. Only link an account to an existing one by email when `emailVerified` is `true`. Otherwise, anyone who signs up at the provider with someone else's address can take over their account.

`raw` carries the provider's own payload for the fields the normalized shape does not model, such as a GitHub `company`, a Google `hd` domain, or a Keycloak `groups` claim:

```ts
const user = await github.getUser(request.url, saved);
user.raw.company;
```

For providers with a user endpoint it is that response. For OIDC providers it is the decoded ID token claims.

`accessToken` is what makes the granted scopes usable, so you can call the provider's API as the user without running the flow again. `accessTokenExpiresAt` is when it stops working, or `null` when the provider does not say. `refreshToken` and `scopes` are also `null` when the provider did not return them, and many providers only send a refresh token when you ask for offline access:

```ts
const user = await github.getUser(request.url, saved);
await fetch("https://api.github.com/user/repos", {
	headers: { Authorization: `Bearer ${user.accessToken}` }
});
```

Sessions, cookies, and your own user table are out of scope: take the returned user and store it however your application needs.

## Configuration

Provider options:

```ts
{
	clientId?: string;
	clientSecret?: string;
	redirectURI?: string;
	scopes?: string[];
}
```

Every option resolves as `explicit > environment > provider default`. Environment variables are named after the provider:

```
GITHUB_CLIENT_ID
GITHUB_CLIENT_SECRET
GITHUB_REDIRECT_URI
GITHUB_SCOPES
```

Providers that need extra values read them the same way: `AUTH0_DOMAIN`, `MICROSOFT_ENTRA_ID_TENANT`, `KEYCLOAK_REALM_URL`.

A variable set to an empty string counts as unset. The environment is read once, when the provider is constructed, so load your `.env` file before creating providers. On Cloudflare Workers, where `env` is a per-request binding rather than `process.env`, pass every option to the constructor.

## Scopes

Scopes are set per provider and can be overridden per login. From highest to lowest priority:

1. The argument to `getAuthorizationURL(scopes)`, for that login only.
2. The `scopes` option, for every login with that provider.
3. The `GITHUB_SCOPES` variable and its equivalents.
4. The provider default, the minimal set that yields a full profile.

```ts
const github = new auth.GitHub({ scopes: ["read:user", "user:email"] });

await github.getAuthorizationURL(); // read:user user:email
await github.getAuthorizationURL(["read:user", "user:email", "repo"]); // this login only
```

Most applications leave scopes unset, and pass an argument only for the logins that need more access, such as connecting a user's repositories. An argument replaces the list instead of adding to it, so repeat the scopes you still need. An empty array requests no scopes at all, and beats the environment like any other explicit value.

The variable takes a list separated by commas, whitespace, or both:

```
GITHUB_SCOPES=read:user,user:email
GITHUB_SCOPES="read:user user:email"
```

The scopes the provider actually granted come back in `user.scopes`, or `null` when the provider does not report them.

AniList, Bitbucket, MercadoLibre, MercadoPago, MyAnimeList, Naver, Notion, Shikimori, and WorkOS take their scopes from the app settings rather than the authorization URL, and ignore all of the above.

## Errors

Every error extends `OAuthError`, so one check catches them all. `error.name` says which one it is, and `error.code` is the provider's own error code, or `null` when it did not send one. When the user cancels the login, most providers send `access_denied`:

```ts
try {
	const user = await github.getUser(request.url, saved);
	// ...
} catch (error) {
	if (!(error instanceof auth.OAuthError)) throw error;
	if (error.code === "access_denied") return Response.redirect(new URL("/login", request.url));
	console.error(error.name, error.message);
	return Response.redirect(new URL("/login?error=oauth", request.url));
}
```

- `OAuthConfigurationError`: a required option is missing or invalid, or a high-level method was called on a provider built with the positional constructor.
- `InvalidOAuthCallbackError`: the callback query has no `code` or `state`, or the saved `payload` has no PKCE verifier for a provider that needs one.
- `InvalidOAuthStateError`: the saved `state` does not match the one in the callback query.
- `OAuthProviderError`: the provider returned an error in the callback, or a token or profile that cannot be used. `status` holds the HTTP status of a failed profile request.
- `OAuth2RequestError`: the provider rejected the code or the credentials, usually because the code expired or was already used.
- `AntarcticError`: the token request could not be sent. `cause` holds the original error.
- `UnexpectedResponseError` and `UnexpectedErrorResponseBodyError`: the provider answered the token request with something that is not OAuth 2.0.

Secrets, tokens, and PKCE verifiers are never included in error messages.

## Low-level API

Both constructors build the same class, so the [low-level API](/low-level-api) is always available alongside these methods. `getAuthorizationURL()` and `getUser()` throw `OAuthConfigurationError` unless the instance was created with the options form.
