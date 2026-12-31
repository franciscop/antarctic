import * as vitest from "bun:test";

import * as antarctic from "./index.js";
import { OAuthConfigurationError } from "./auth.js";

const providerNames = Object.keys(antarctic).filter((name) => {
	const value = (antarctic as Record<string, unknown>)[name];
	return typeof value === "function" && /^[A-Z]/.test(name) && !name.endsWith("Error");
});

const nonProviders = new Set(["OAuth2Client", "OAuth2Tokens"]);

// Synology publishes no verifiable user profile endpoint, so it stays low-level only.
const withoutHighLevelAPI = new Set(["Synology"]);

vitest.test("every provider exposes the high-level API", () => {
	const providers = providerNames.filter(
		(name) => !nonProviders.has(name) && !withoutHighLevelAPI.has(name)
	);
	vitest.expect(providers.length).toBeGreaterThan(60);
	for (const name of providers) {
		const Provider = (antarctic as Record<string, unknown>)[name] as {
			prototype: Record<string, unknown>;
		};
		vitest
			.expect(typeof Provider.prototype.getAuthorizationURL, `${name}.getAuthorizationURL`)
			.toBe("function");
		vitest.expect(typeof Provider.prototype.getUser, `${name}.getUser`).toBe("function");
	}
});

vitest.test("providers preserve the low-level API", async () => {
	const github = new antarctic.GitHub("id", "secret", null);
	vitest.expect(typeof github.createAuthorizationURL).toBe("function");
	vitest.expect(typeof github.validateAuthorizationCode).toBe("function");
	vitest.expect(typeof github.refreshAccessToken).toBe("function");

	const url = github.createAuthorizationURL("state", ["user:email"]);
	vitest.expect(url.searchParams.get("state")).toBe("state");
	vitest.expect(url.searchParams.get("scope")).toBe("user:email");

	const google = new antarctic.Google("id", "secret", "https://example.com/callback");
	vitest.expect(typeof google.revokeToken).toBe("function");
	// PKCE providers build the URL asynchronously, since SHA-256 is async in the platform.
	const googleURL = await google.createAuthorizationURL("state", "verifier", ["openid"]);
	vitest.expect(googleURL.searchParams.get("code_challenge_method")).toBe("S256");
});

vitest.test("missing configuration throws OAuthConfigurationError", () => {
	vitest.expect(() => new antarctic.GitHub()).toThrow(OAuthConfigurationError);
	vitest.expect(() => new antarctic.GitHub({})).toThrow(OAuthConfigurationError);
	vitest.expect(() => new antarctic.Google({ clientId: "id" })).toThrow(OAuthConfigurationError);
});

vitest.test(
	"the options object can be omitted when the environment has the credentials",
	async () => {
		process.env.GITHUB_CLIENT_ID = "env-id";
		process.env.GITHUB_CLIENT_SECRET = "env-secret";
		try {
			const { url } = await new antarctic.GitHub().getAuthorizationURL();
			vitest.expect(url.searchParams.get("client_id")).toBe("env-id");
		} finally {
			delete process.env.GITHUB_CLIENT_ID;
			delete process.env.GITHUB_CLIENT_SECRET;
		}
	}
);

vitest.test("Google.getUser() uses PKCE and the ID token", async () => {
	const google = new antarctic.Google({
		clientId: "id",
		clientSecret: "secret",
		redirectURI: "https://example.com/callback"
	});

	const { url, state, payload } = await google.getAuthorizationURL();
	vitest.expect(url.searchParams.get("code_challenge_method")).toBe("S256");
	vitest.expect(url.searchParams.get("scope")).toBe("openid profile email");

	// PKCE providers hand the verifier back so the caller can persist it.
	vitest.expect(typeof payload.codeVerifier).toBe("string");

	// A JWT with the claims Google returns; the signature is never verified here.
	const claims = {
		sub: "12345",
		name: "Ada Lovelace",
		email: "ada@example.com",
		email_verified: true,
		picture: "https://example.com/ada.jpg",
		hd: "example.com"
	};
	const encode = (value: object): string =>
		Buffer.from(JSON.stringify(value)).toString("base64url");
	const idToken = `${encode({ alg: "RS256" })}.${encode(claims)}.signature`;

	let sentBody = "";
	const fetchMock = vitest.vi.fn(async (input: Request) => {
		sentBody = await input.text();
		return Response.json({
			access_token: "token",
			token_type: "Bearer",
			id_token: idToken,
			scope: "openid profile email"
		});
	});
	const fetchSpy = vitest.spyOn(globalThis, "fetch").mockImplementation(fetchMock);
	try {
		const user = await google.getUser({ code: "abc", state }, { state, payload });
		vitest.expect(user).toStrictEqual({
			id: "12345",
			name: "Ada Lovelace",
			// Google has no handle.
			username: null,
			email: "ada@example.com",
			emailVerified: true,
			image: "https://example.com/ada.jpg",
			// For OIDC providers raw is the decoded ID token claims.
			raw: claims,
			accessToken: "token",
			accessTokenExpiresAt: null,
			refreshToken: null,
			scopes: ["openid", "profile", "email"]
		});
		vitest.expect(user.raw?.hd).toBe("example.com");
		vitest.expect(sentBody).toContain(`code_verifier=${payload.codeVerifier}`);
	} finally {
		fetchSpy.mockRestore();
	}
});

vitest.test("Coinbase separates scopes with commas and authenticates revocation", async () => {
	const coinbase = new antarctic.Coinbase("id", "secret", "https://example.com/callback");
	const url = coinbase.createAuthorizationURL("state", ["wallet:user:read", "wallet:user:email"]);
	vitest.expect(url.searchParams.get("scope")).toBe("wallet:user:read,wallet:user:email");

	let authorization: string | null = null;
	const fetchSpy = vitest
		.spyOn(globalThis, "fetch")
		.mockImplementation(async (input: Request | string | URL) => {
			authorization = new Request(input).headers.get("Authorization");
			return new Response(null, { status: 200 });
		});
	try {
		await coinbase.revokeToken("token");
		vitest.expect(authorization).toBe("Bearer token");
	} finally {
		fetchSpy.mockRestore();
	}
});

// A runtime loop would need every provider's endpoints mocked, so this reads the
// source instead: it is the check that a newly added provider cannot skip.
vitest.test("every provider's getUser() returns raw and the tokens", async () => {
	const fs = await import("node:fs");
	const dir = new URL("./providers/", import.meta.url);
	const files = fs.readdirSync(dir).filter((name) => name.endsWith(".ts"));
	vitest.expect(files.length).toBe(64);

	const withGetUser = [];
	for (const file of files) {
		const source = fs.readFileSync(new URL(file, dir), "utf8");
		const start = source.indexOf("public async getUser(");
		if (start === -1) {
			// Synology has no user profile endpoint, so it stays low-level only.
			vitest.expect(file, `${file} unexpectedly has no getUser()`).toBe("synology.ts");
			continue;
		}
		withGetUser.push(file);
		const open = source.indexOf("return {", start);
		const block = source.slice(open, source.indexOf("\n\t\t};", open));
		vitest.expect(block, `${file} is missing username`).toMatch(/\busername[:,]/);
		vitest.expect(block, `${file} is missing emailVerified`).toMatch(/\bemailVerified[:,]/);
		vitest.expect(block, `${file} is missing raw`).toMatch(/\braw:/);
		vitest
			.expect(block, `${file} is missing the tokens`)
			.toContain("...extractOAuthTokens(tokens)");
		vitest
			.expect(source, `${file} does not accept saved state`)
			.toContain("saved: SavedOAuthState");
		vitest
			.expect(source, `${file} does not return the state and payload`)
			.toContain("return { url, state, payload };");
	}
	vitest.expect(withGetUser.length).toBe(63);
});

const app = { clientId: "id", clientSecret: "secret", redirectURI: "https://example.com/callback" };

// `requested` is the part of the profile request that asks for the handle.
vitest.test.each([
	{
		name: "Discord",
		provider: () => new antarctic.Discord(app),
		profile: { id: "1", global_name: "Nelly", username: "nelly" },
		username: "nelly"
	},
	{
		name: "Bungie",
		provider: () => new antarctic.Bungie({ ...app, apiKey: "key" }),
		profile: {
			Response: {
				membershipId: "1",
				cachedBungieGlobalDisplayName: "Guardian",
				cachedBungieGlobalDisplayNameCode: 123
			}
		},
		username: "Guardian#0123"
	},
	{
		name: "Bungie without a Bungie Name",
		provider: () => new antarctic.Bungie({ ...app, apiKey: "key" }),
		profile: { Response: { membershipId: "1", displayName: "Guardian" } },
		username: null
	},
	{
		name: "Linear",
		provider: () => new antarctic.Linear(app),
		profile: { data: { viewer: { id: "1", name: "Ada Lovelace", displayName: "ada" } } },
		username: "ada",
		requested: "displayName"
	},
	{
		name: "Patreon",
		provider: () => new antarctic.Patreon(app),
		profile: { data: { id: "1", attributes: { full_name: "Ada Lovelace", vanity: "ada" } } },
		username: "ada",
		requested: "vanity"
	},
	{
		name: "start.gg",
		provider: () => new antarctic.StartGG(app),
		profile: { data: { currentUser: { id: 1, name: "Ada", player: { gamerTag: "ada" } } } },
		username: "ada",
		requested: "player { gamerTag }"
	},
	{
		name: "VK",
		provider: () => new antarctic.VK(app),
		profile: { response: [{ id: 1, first_name: "Ada", domain: "ada" }] },
		username: "ada",
		requested: "domain"
	},
	{
		name: "TikTok with user.info.profile",
		provider: () => new antarctic.TikTok(app),
		scope: "user.info.basic,user.info.profile",
		profile: { data: { user: { open_id: "1", display_name: "Ada", username: "ada" } } },
		username: "ada",
		requested: "username"
	},
	{
		name: "TikTok without user.info.profile",
		provider: () => new antarctic.TikTok(app),
		scope: "user.info.basic",
		profile: { data: { user: { open_id: "1", display_name: "Ada" } } },
		username: null,
		notRequested: "username"
	}
])("$name username", async ({ provider, scope, profile, username, requested, notRequested }) => {
	const client = provider();
	const { state, payload } = await client.getAuthorizationURL();
	const requests: string[] = [];
	const fetchSpy = vitest
		.spyOn(globalThis, "fetch")
		.mockImplementation(async (input: Request | string | URL, init?: RequestInit) => {
			const request = new Request(input, init);
			requests.push(decodeURIComponent(request.url) + (await request.text()));
			if (requests.length === 1) {
				return Response.json({ access_token: "token", token_type: "bearer", scope });
			}
			return Response.json(profile);
		});
	try {
		const user = await client.getUser({ code: "abc", state }, { state, payload });
		vitest.expect(user.username).toBe(username);
		vitest.expect(requests.length).toBe(2);
		if (requested !== undefined) {
			vitest.expect(requests[1]).toContain(requested);
		}
		if (notRequested !== undefined) {
			vitest.expect(requests[1]).not.toContain(notRequested);
		}
	} finally {
		fetchSpy.mockRestore();
	}
});

vitest.test("Tumblr identifies users by their primary blog's uuid", async () => {
	const tumblr = new antarctic.Tumblr(app);
	let blogs: object[] = [
		{ name: "side", uuid: "t:side", primary: false },
		{ name: "ada", uuid: "t:ada", primary: true }
	];
	const fetchSpy = vitest
		.spyOn(globalThis, "fetch")
		.mockImplementation(async (input: Request | string | URL) => {
			if (new Request(input).url.endsWith("/token")) {
				return Response.json({ access_token: "token", token_type: "bearer" });
			}
			return Response.json({ response: { user: { name: "ada", blogs } } });
		});
	try {
		const first = await tumblr.getAuthorizationURL();
		const user = await tumblr.getUser({ code: "abc", state: first.state }, first);
		vitest.expect(user.id).toBe("t:ada");
		vitest.expect(user.username).toBe("ada");

		// Falling back to the username would give the same user two different ids.
		blogs = [{ name: "ada", primary: true }];
		const second = await tumblr.getAuthorizationURL();
		await vitest
			.expect(tumblr.getUser({ code: "abc", state: second.state }, second))
			.rejects.toThrow("missing an id");
	} finally {
		fetchSpy.mockRestore();
	}
});

const email = "ada@example.com";
const oidc = (verified: unknown) => ({ sub: "1", email, email_verified: verified });
const listed = (...emails: object[]) => ({ "/user/emails": emails });

// Extra routes are matched by the end of the path, and everything else returns the profile.
vitest.test.each([
	["Google", () => new antarctic.Google(app), oidc(true), true],
	["Google unverified", () => new antarctic.Google(app), oidc(false), false],
	["Google without the claim", () => new antarctic.Google(app), { sub: "1", email }, null],
	["Cognito", () => new antarctic.AmazonCognito({ ...app, domain: "a.b" }), oidc("true"), true],
	[
		"Cognito unverified",
		() => new antarctic.AmazonCognito({ ...app, domain: "a.b" }),
		oidc("false"),
		false
	],
	[
		"Discord unverified",
		() => new antarctic.Discord(app),
		{ id: "1", email, verified: false },
		false
	],
	["Zoom", () => new antarctic.Zoom(app), { id: "1", email, verified: 1 }, true],
	["Zoom unverified", () => new antarctic.Zoom(app), { id: "1", email, verified: 0 }, false],
	["Intuit", () => new antarctic.Intuit(app), { sub: "1", email, emailVerified: true }, true],
	["Spotify", () => new antarctic.Spotify(app), { id: "1", email }, false],
	["Twitch", () => new antarctic.Twitch(app), { data: [{ id: "1", email }] }, null],
	[
		"Kakao",
		() => new antarctic.Kakao(app),
		{ id: 1, kakao_account: { email, is_email_valid: true, is_email_verified: true } },
		true
	],
	[
		"Kakao with an email that moved to another account",
		() => new antarctic.Kakao(app),
		{ id: 1, kakao_account: { email, is_email_valid: false, is_email_verified: true } },
		false
	],
	[
		"Patreon",
		() => new antarctic.Patreon(app),
		{ data: { id: "1", attributes: { email, is_email_verified: true } } },
		true
	],
	[
		"Mercado Libre",
		() => new antarctic.MercadoLibre(app),
		{ id: 1, email, status: { confirmed_email: true } },
		true
	],
	[
		"Notion",
		() => new antarctic.Notion(app),
		{},
		true,
		{ "/oauth/token": { owner: { user: { id: "1", person: { email, email_verified: true } } } } }
	],
	[
		"Bitbucket",
		() => new antarctic.Bitbucket(app),
		{ uuid: "1" },
		true,
		{ "/user/emails": { values: [{ email, is_primary: true, is_confirmed: true }] } }
	],
	[
		"Gitea",
		() => new antarctic.Gitea({ ...app, baseURL: "https://gitea.example.com" }),
		{ id: 1, email },
		true,
		listed({ email: "other@example.com", verified: false }, { email, verified: true })
	],
	[
		"GitHub",
		() => new antarctic.GitHub(app),
		{ id: 1, email },
		false,
		listed(
			{ email: "other@example.com", primary: true, verified: true },
			{ email, verified: false }
		)
	],
	["GitHub without the emails scope", () => new antarctic.GitHub(app), { id: 1, email }, null],
	[
		"GitHub preferring a verified address",
		() => new antarctic.GitHub(app),
		{ id: 1, email: null },
		true,
		listed(
			{ email: "other@example.com", primary: true, verified: false },
			{ email, verified: true }
		)
	]
] as [string, () => antarctic.Google, object, boolean | null, Record<string, object>?][])(
	"%s emailVerified",
	async (_name, provider, profile, emailVerified, routes = {}) => {
		const client = provider();
		const { state, payload } = await client.getAuthorizationURL();
		let exchanged = false;
		const fetchSpy = vitest
			.spyOn(globalThis, "fetch")
			.mockImplementation(async (input: Request | string | URL) => {
				const { pathname } = new URL(new Request(input).url);
				const route = Object.keys(routes).find((path) => pathname.endsWith(path));
				const body = route === undefined ? {} : routes[route]!;
				if (!exchanged) {
					exchanged = true;
					return Response.json({ access_token: "token", token_type: "bearer", ...body });
				}
				return Response.json(route === undefined ? profile : body);
			});
		try {
			const user = await client.getUser({ code: "abc", state }, { state, payload });
			vitest.expect(user.email).toBe(email);
			vitest.expect(user.emailVerified).toBe(emailVerified);
		} finally {
			fetchSpy.mockRestore();
		}
	}
);
