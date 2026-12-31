import * as vitest from "bun:test";

import * as antarctic from "./index.js";

import type { OAuthCallbackQuery, OAuthUser, SavedOAuthState } from "./index.js";

const app = { clientId: "id", clientSecret: "secret", redirectURI: "https://example.com/callback" };
const email = "ada@example.com";
const image = "https://example.com/ada.jpg";
const unknown = { name: null, username: null, email: null, emailVerified: null, image: null };

const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString("base64url");
const idToken = (claims: object): object => ({
	id_token: `${encode({ alg: "RS256" })}.${encode(claims)}.signature`
});

interface Client {
	getAuthorizationURL(): Promise<SavedOAuthState>;
	getUser(query: OAuthCallbackQuery, saved: SavedOAuthState): Promise<OAuthUser>;
}

interface Case {
	name: string;
	client: () => Client;
	// Extra fields in the token response.
	token?: object;
	// The requests expected after the token exchange, in order.
	routes?: Record<string, object>;
	authorization?: string;
	user: object;
	raw: object;
}

async function login(client: Client, test: Pick<Case, "token" | "routes">) {
	const saved = await client.getAuthorizationURL();
	const requests: Request[] = [];
	const fetchSpy = vitest
		.spyOn(globalThis, "fetch")
		.mockImplementation(async (input: Request | string | URL, init?: RequestInit) => {
			const request = new Request(input, init);
			requests.push(request);
			if (requests.length === 1) {
				return Response.json({ access_token: "token", token_type: "bearer", ...test.token });
			}
			const body = test.routes?.[decodeURIComponent(request.url)];
			if (body === undefined) {
				throw new Error(`Unexpected request: ${request.url}`);
			}
			return Response.json(body);
		});
	try {
		const user = await client.getUser({ code: "abc", state: saved.state }, saved);
		return { user, requests };
	} finally {
		fetchSpy.mockRestore();
	}
}

// Claims shared by the OIDC providers, whose differences are in the username and the source.
const claims = {
	sub: "1",
	name: "Ada Lovelace",
	preferred_username: "ada",
	nickname: "ada",
	email,
	email_verified: true,
	picture: image
};
const oidcUser = { id: "1", name: "Ada Lovelace", email, emailVerified: true, image };

function fromIdToken(name: string, client: () => Client, user: object): Case {
	return { name, client, token: idToken(claims), user: { ...oidcUser, ...user }, raw: claims };
}

function fromUserinfo(name: string, client: () => Client, url: string, user: object): Case {
	return {
		name: `${name} userinfo`,
		client,
		routes: { [url]: claims },
		user: { ...oidcUser, ...user },
		raw: claims
	};
}

function fromProfile(
	name: string,
	client: () => Client,
	url: string,
	raw: object,
	user: object,
	wrap: (raw: object) => object = (value) => value
): Case {
	return { name, client, routes: { [url]: wrap(raw) }, user: { ...unknown, ...user }, raw };
}

const data = (value: object): object => ({ data: value });
const domain = "ada.example.com";
const baseURL = "https://ada.example.com";

const auth0 = () => new antarctic.Auth0({ ...app, domain });
const authentik = () => new antarctic.Authentik({ ...app, baseURL });
const keycloak = () => new antarctic.KeyCloak({ ...app, realmURL: `${baseURL}/realms/a` });
const okta = () => new antarctic.Okta({ ...app, domain });
const salesforce = () => new antarctic.Salesforce({ ...app, domain });
const entraId = () => new antarctic.MicrosoftEntraId({ ...app, tenant: "common" });
const line = () => new antarctic.Line(app);
const linkedin = () => new antarctic.LinkedIn(app);
const roblox = () => new antarctic.Roblox(app);
const slack = () => new antarctic.Slack(app);
const yahoo = () => new antarctic.Yahoo(app);

const cases: Case[] = [
	fromIdToken("Auth0", auth0, { username: "ada" }),
	fromUserinfo("Auth0", auth0, `${baseURL}/userinfo`, { username: "ada" }),
	fromIdToken("Authentik", authentik, { username: "ada" }),
	fromUserinfo("Authentik", authentik, `${baseURL}/application/o/userinfo/`, { username: "ada" }),
	fromIdToken("Keycloak", keycloak, { username: "ada" }),
	fromUserinfo("Keycloak", keycloak, `${baseURL}/realms/a/protocol/openid-connect/userinfo`, {
		username: "ada"
	}),
	fromUserinfo("Okta", okta, `${baseURL}/oauth2/v1/userinfo`, { username: "ada" }),
	fromUserinfo("Salesforce", salesforce, `${baseURL}/services/oauth2/userinfo`, {
		username: "ada"
	}),
	fromIdToken("Entra ID", entraId, { username: "ada", emailVerified: null }),
	fromUserinfo("Entra ID", entraId, "https://graph.microsoft.com/oidc/userinfo", {
		username: "ada",
		emailVerified: null
	}),
	fromIdToken("Line", line, { username: null, emailVerified: null }),
	fromUserinfo("Line", line, "https://api.line.me/oauth2/v2.1/userinfo", {
		username: null,
		emailVerified: null
	}),
	fromIdToken("LinkedIn", linkedin, { username: null }),
	fromUserinfo("LinkedIn", linkedin, "https://api.linkedin.com/v2/userinfo", { username: null }),
	fromIdToken("Roblox", roblox, { username: "ada", email: null, emailVerified: null }),
	fromUserinfo("Roblox", roblox, "https://apis.roblox.com/oauth/v1/userinfo", {
		username: "ada",
		email: null,
		emailVerified: null
	}),
	fromIdToken("Slack", slack, { username: null }),
	fromUserinfo("Slack", slack, "https://slack.com/api/openid.connect.userInfo", {
		username: null
	}),
	fromIdToken("Yahoo", yahoo, { username: null }),
	fromUserinfo("Yahoo", yahoo, "https://api.login.yahoo.com/openid/v1/userinfo", {
		username: null
	}),
	fromUserinfo(
		"Autodesk",
		() => new antarctic.Autodesk(app),
		"https://api.userprofile.autodesk.com/userinfo",
		{ username: "ada" }
	),
	fromUserinfo(
		"GitLab",
		() => new antarctic.GitLab({ ...app, baseURL }),
		`${baseURL}/oauth/userinfo`,
		{ username: "ada" }
	),
	fromUserinfo("Polar", () => new antarctic.Polar(app), "https://api.polar.sh/v1/oauth2/userinfo", {
		username: null,
		image: null
	}),
	fromProfile(
		"42",
		() => new antarctic.FortyTwo(app),
		"https://api.intra.42.fr/v2/me",
		{ id: 1, login: "ada", displayname: "Ada Lovelace", email, image: { link: image } },
		{ id: "1", name: "Ada Lovelace", username: "ada", email, image }
	),
	fromProfile(
		"AniList",
		() => new antarctic.AniList(app),
		"https://graphql.anilist.co/",
		{ id: 1, name: "ada", avatar: { large: image } },
		{ id: "1", name: "ada", username: "ada", image },
		(viewer) => ({ data: { Viewer: viewer } })
	),
	fromProfile(
		"Atlassian",
		() => new antarctic.Atlassian(app),
		"https://api.atlassian.com/me",
		{ account_id: "1", name: "Ada Lovelace", email, picture: image },
		{ id: "1", name: "Ada Lovelace", email, image }
	),
	fromProfile(
		"Battle.net",
		() => new antarctic.BattleNet(app),
		"https://oauth.battle.net/userinfo",
		{ sub: "1", id: 1, battletag: "Ada#1234" },
		{ id: "1", name: "Ada#1234", username: "Ada#1234" }
	),
	fromProfile(
		"Box",
		() => new antarctic.Box(app),
		"https://api.box.com/2.0/users/me",
		{ id: "1", name: "Ada Lovelace", login: email, avatar_url: image },
		{ id: "1", name: "Ada Lovelace", email, image }
	),
	fromProfile(
		"Coinbase",
		() => new antarctic.Coinbase(app),
		"https://api.coinbase.com/v2/user",
		{ id: "1", name: "Ada Lovelace", username: "ada", email, avatar_url: image },
		{ id: "1", name: "Ada Lovelace", username: "ada", email, image },
		data
	),
	fromProfile(
		"DonationAlerts",
		() => new antarctic.DonationAlerts(app),
		"https://www.donationalerts.com/api/v1/user/oauth",
		{ id: 1, code: "ada", name: "Ada", email, avatar: image },
		{ id: "1", name: "Ada", username: "ada", email, image },
		data
	),
	fromProfile(
		"Dribbble",
		() => new antarctic.Dribbble(app),
		"https://api.dribbble.com/v2/user",
		{ id: 1, name: "Ada Lovelace", login: "ada", avatar_url: image },
		{ id: "1", name: "Ada Lovelace", username: "ada", image }
	),
	fromProfile(
		"Dropbox",
		() => new antarctic.Dropbox(app),
		"https://api.dropboxapi.com/2/users/get_current_account",
		{
			account_id: "dbid:1",
			name: { display_name: "Ada Lovelace" },
			email,
			email_verified: true,
			profile_photo_url: image
		},
		{ id: "dbid:1", name: "Ada Lovelace", email, emailVerified: true, image }
	),
	fromProfile(
		"Epic Games",
		() => new antarctic.EpicGames(app),
		"https://api.epicgames.dev/epic/oauth/v2/userInfo",
		{ sub: "1", preferred_username: "ada" },
		{ id: "1", name: "ada", username: "ada" }
	),
	{
		name: "Etsy",
		client: () => new antarctic.Etsy(app),
		routes: {
			"https://openapi.etsy.com/v3/application/users/me": { user_id: 1, shop_id: 2 },
			"https://openapi.etsy.com/v3/application/users/1": {
				user_id: 1,
				primary_email: email,
				first_name: "Ada",
				last_name: "Lovelace",
				image_url_75x75: image
			}
		},
		user: { ...unknown, id: "1", name: "Ada Lovelace", email, image },
		raw: {
			user_id: 1,
			primary_email: email,
			first_name: "Ada",
			last_name: "Lovelace",
			image_url_75x75: image
		}
	},
	fromProfile(
		"Facebook",
		() => new antarctic.Facebook(app),
		"https://graph.facebook.com/v27.0/me?fields=id,name,email,picture.width(256)",
		{ id: "1", name: "Ada Lovelace", email, picture: { data: { url: image } } },
		{ id: "1", name: "Ada Lovelace", email, image }
	),
	fromProfile(
		"Figma",
		() => new antarctic.Figma(app),
		"https://api.figma.com/v1/me",
		{ id: "1", handle: "Ada Lovelace", email, img_url: image },
		{ id: "1", name: "Ada Lovelace", email, image }
	),
	fromProfile(
		"Kick",
		() => new antarctic.Kick(app),
		"https://api.kick.com/public/v1/users",
		{ user_id: 1, name: "ada", email, profile_picture: image },
		{ id: "1", name: "ada", username: "ada", email, image },
		(user) => ({ data: [user], message: "OK" })
	),
	{
		name: "Lichess",
		client: () => new antarctic.Lichess(app),
		routes: {
			"https://lichess.org/api/account": { id: "ada", username: "Ada" },
			"https://lichess.org/api/account/email": { email }
		},
		user: { ...unknown, id: "ada", name: "Ada", username: "Ada", email },
		raw: { id: "ada", username: "Ada" }
	},
	fromProfile(
		"Mastodon",
		() => new antarctic.Mastodon({ ...app, baseURL }),
		`${baseURL}/api/v1/accounts/verify_credentials`,
		{ id: "1", username: "ada", display_name: "Ada Lovelace", avatar: image },
		{ id: "1", name: "Ada Lovelace", username: "ada", image }
	),
	fromProfile(
		"Mercado Pago",
		() => new antarctic.MercadoPago(app),
		"https://api.mercadopago.com/users/me",
		{
			id: 1,
			nickname: "ADA",
			first_name: "Ada",
			last_name: "Lovelace",
			email,
			status: { confirmed_email: true },
			thumbnail: { picture_url: image }
		},
		{ id: "1", name: "Ada Lovelace", username: "ADA", email, emailVerified: true, image }
	),
	fromProfile(
		"MyAnimeList",
		() => new antarctic.MyAnimeList(app),
		"https://api.myanimelist.net/v2/users/@me",
		{ id: 1, name: "ada", picture: image },
		{ id: "1", name: "ada", username: "ada", image }
	),
	fromProfile(
		"Naver",
		() => new antarctic.Naver(app),
		"https://openapi.naver.com/v1/nid/me",
		{ id: "1", name: "Ada Lovelace", nickname: "ada", email, profile_image: image },
		{ id: "1", name: "Ada Lovelace", email, image },
		(response) => ({ resultcode: "00", message: "success", response })
	),
	fromProfile(
		"osu!",
		() => new antarctic.Osu(app),
		"https://osu.ppy.sh/api/v2/me",
		{ id: 1, username: "ada", avatar_url: image },
		{ id: "1", name: "ada", username: "ada", image }
	),
	fromProfile(
		"Reddit",
		() => new antarctic.Reddit(app),
		"https://oauth.reddit.com/api/v1/me?raw_json=1",
		{ id: "1", name: "ada", icon_img: image },
		{ id: "1", name: "ada", username: "ada", image }
	),
	fromProfile(
		"Shikimori",
		() => new antarctic.Shikimori(app),
		"https://shikimori.io/api/users/whoami",
		{ id: 1, nickname: "ada", avatar: "https://example.com/small.jpg", image: { x160: image } },
		{ id: "1", name: "ada", username: "ada", image }
	),
	fromProfile(
		"Strava",
		() => new antarctic.Strava(app),
		"https://www.strava.com/api/v3/athlete",
		{ id: 1, username: "ada", firstname: "Ada", lastname: "Lovelace", profile: image },
		{ id: "1", name: "Ada Lovelace", username: "ada", image }
	),
	fromProfile(
		"Tiltify",
		() => new antarctic.Tiltify(app),
		"https://v5api.tiltify.com/api/public/current-user",
		{ id: "1", username: "ada", avatar: { src: image } },
		{ id: "1", name: "ada", username: "ada", image },
		data
	),
	fromProfile(
		"Twitter",
		() => new antarctic.Twitter(app),
		"https://api.twitter.com/2/users/me?user.fields=profile_image_url",
		{ id: "1", name: "Ada Lovelace", username: "ada", profile_image_url: image },
		{ id: "1", name: "Ada Lovelace", username: "ada", image },
		data
	),
	{
		name: "Withings",
		client: () => new antarctic.Withings(app),
		token: { status: 0, body: { userid: 1, access_token: "token" } },
		user: { ...unknown, id: "1" },
		raw: { userid: 1, access_token: "token" }
	},
	fromProfile(
		"WorkOS",
		() => new antarctic.WorkOS(app),
		"https://api.workos.com/sso/profile",
		{ id: "1", first_name: "Ada", last_name: "Lovelace", email, profile_picture_url: image },
		{ id: "1", name: "Ada Lovelace", email, image }
	),
	{
		...fromProfile(
			"Yandex",
			() => new antarctic.Yandex(app),
			"https://login.yandex.ru/info?format=json",
			{
				id: "1",
				login: "ada",
				real_name: "Ada Lovelace",
				default_email: email,
				default_avatar_id: "2/3",
				is_avatar_empty: false
			},
			{
				id: "1",
				name: "Ada Lovelace",
				username: "ada",
				email,
				image: "https://avatars.yandex.net/get-yapic/2/3/islands-200"
			}
		),
		authorization: "OAuth token"
	}
];

vitest.test.each(cases)("$name getUser()", async (test) => {
	const { user, requests } = await login(test.client(), test);
	const { raw, accessToken, accessTokenExpiresAt, refreshToken, scopes, ...profile } = user;
	vitest.expect(profile as object).toStrictEqual(test.user);
	vitest.expect(raw as object).toStrictEqual(test.raw);
	vitest.expect({ accessToken, accessTokenExpiresAt, refreshToken, scopes }).toStrictEqual({
		accessToken: "token",
		accessTokenExpiresAt: null,
		refreshToken: null,
		scopes: null
	});

	const profileRequests = requests.slice(1);
	vitest
		.expect(profileRequests.map((request) => decodeURIComponent(request.url)))
		.toStrictEqual(Object.keys(test.routes ?? {}));
	for (const request of profileRequests) {
		vitest.expect(request.headers.get("Authorization")).toBe(test.authorization ?? "Bearer token");
	}
});

vitest.test("Entra ID does not use the username as the email", async () => {
	const token = idToken({ sub: "1", preferred_username: email });
	const { user } = await login(entraId(), { token });
	vitest.expect(user.username).toBe(email);
	vitest.expect(user.email).toBe(null);
});

vitest.test("Apple.getUser() reads the form_post callback", async () => {
	const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
		"sign",
		"verify"
	]);
	const pkcs8PrivateKey = new Uint8Array(await crypto.subtle.exportKey("pkcs8", keys.privateKey));
	const apple = new antarctic.Apple({ ...app, teamId: "team", keyId: "key", pkcs8PrivateKey });
	const { url, state, payload } = await apple.getAuthorizationURL();
	vitest.expect(url.searchParams.get("response_mode")).toBe("form_post");

	const appleClaims = { sub: "1", email, email_verified: "true" };
	let secret = "";
	const fetchSpy = vitest
		.spyOn(globalThis, "fetch")
		.mockImplementation(async (input: Request | string | URL) => {
			const body = new URLSearchParams(await new Request(input).text());
			secret = body.get("client_secret") ?? "";
			return Response.json({ access_token: "token", ...idToken(appleClaims) });
		});
	try {
		const form = new FormData();
		form.set("code", "abc");
		form.set("state", state);
		const user = await apple.getUser(form, { state, payload });
		vitest.expect(user).toStrictEqual({
			...unknown,
			id: "1",
			email,
			emailVerified: true,
			raw: appleClaims,
			accessToken: "token",
			accessTokenExpiresAt: null,
			refreshToken: null,
			scopes: null
		});
	} finally {
		fetchSpy.mockRestore();
	}

	const [header, body, signature] = secret.split(".") as [string, string, string];
	const valid = await crypto.subtle.verify(
		{ name: "ECDSA", hash: "SHA-256" },
		keys.publicKey,
		Buffer.from(signature, "base64url"),
		new TextEncoder().encode(`${header}.${body}`)
	);
	vitest.expect(valid).toBe(true);
	vitest.expect(antarctic.decodeIdToken(secret)).toMatchObject({ iss: "team", sub: "id" });
});

vitest.test("Linear.refreshAccessToken()", async () => {
	let sent = "";
	const fetchSpy = vitest
		.spyOn(globalThis, "fetch")
		.mockImplementation(async (input: Request | string | URL) => {
			const request = new Request(input);
			sent = `${request.url}?${await request.text()}`;
			return Response.json({ access_token: "new", refresh_token: "next", expires_in: 86399 });
		});
	try {
		const tokens = await new antarctic.Linear(app).refreshAccessToken("old");
		vitest.expect(tokens.accessToken()).toBe("new");
		vitest.expect(tokens.refreshToken()).toBe("next");
	} finally {
		fetchSpy.mockRestore();
	}
	const url = new URL(sent);
	vitest.expect(url.origin + url.pathname).toBe("https://api.linear.app/oauth/token");
	vitest.expect(Object.fromEntries(url.searchParams)).toStrictEqual({
		grant_type: "refresh_token",
		refresh_token: "old",
		client_id: "id",
		client_secret: "secret"
	});
});

// Answers every request with the same response, and returns what was sent.
async function capture(response: () => Response, run: () => Promise<unknown>) {
	const requests: { headers: Headers; body: Record<string, string> }[] = [];
	const fetchSpy = vitest
		.spyOn(globalThis, "fetch")
		.mockImplementation(async (input: Request | string | URL) => {
			const request = new Request(input);
			const body = Object.fromEntries(new URLSearchParams(await request.text()));
			requests.push({ headers: request.headers, body });
			return response();
		});
	try {
		const result = await run().catch((error: unknown) => error);
		return { result, requests };
	} finally {
		fetchSpy.mockRestore();
	}
}

vitest.test.each([
	["Okta", okta, "/oauth2/v1/userinfo"],
	["Salesforce", salesforce, "/services/oauth2/userinfo"]
] as [string, () => Client, string][])(
	"%s ignores the thin ID token",
	async (_name, client, path) => {
		const { user } = await login(client(), {
			token: idToken({ sub: "1" }),
			routes: { [baseURL + path]: claims }
		});
		vitest.expect(user.email).toBe(email);
		vitest.expect(user.name).toBe("Ada Lovelace");
	}
);

vitest.test("Etsy sends the keystring and shared secret", async () => {
	const etsy = cases.find((test) => test.name === "Etsy")!;
	const { requests } = await login(etsy.client(), etsy);
	for (const request of requests.slice(1)) {
		vitest.expect(request.headers.get("x-api-key")).toBe("id:secret");
	}
	vitest
		.expect(() => new antarctic.Etsy({ clientId: "id", redirectURI: app.redirectURI }))
		.toThrow(antarctic.OAuthConfigurationError);
});

vitest.test("WorkOS sends the identity provider options", async () => {
	const plain = await new antarctic.WorkOS(app).getAuthorizationURL();
	for (const name of ["connection", "organization", "provider"]) {
		vitest.expect(plain.url.searchParams.has(name)).toBe(false);
		const { url } = await new antarctic.WorkOS({ ...app, [name]: "value" }).getAuthorizationURL();
		vitest.expect(url.searchParams.get(name)).toBe("value");
	}
});

vitest.test("Polar and Kick authenticate revocation", async () => {
	const ok = () => new Response(null, { status: 200 });
	const polar = await capture(ok, () => new antarctic.Polar(app).revokeToken("token"));
	vitest.expect(polar.requests[0]!.body).toStrictEqual({
		token: "token",
		client_id: "id",
		client_secret: "secret"
	});
	const kick = await capture(ok, () => new antarctic.Kick(app).revokeToken("token"));
	vitest.expect(kick.requests[0]!.headers.get("Authorization")).toBe(`Basic ${btoa("id:secret")}`);
});

vitest.test("Withings.refreshAccessToken()", async () => {
	const { result, requests } = await capture(
		() => Response.json({ status: 0, body: { access_token: "new", refresh_token: "next" } }),
		() => new antarctic.Withings(app).refreshAccessToken("old")
	);
	vitest.expect((result as antarctic.OAuth2Tokens).refreshToken()).toBe("next");
	vitest.expect(requests[0]!.body).toStrictEqual({
		action: "requesttoken",
		grant_type: "refresh_token",
		refresh_token: "old",
		client_id: "id",
		client_secret: "secret"
	});
});

vitest.test.each([
	["Slack", slack, 200, { ok: false, error: "invalid_code" }, "invalid_code", null],
	[
		"Naver",
		() => new antarctic.Naver(app),
		200,
		{ error: "invalid_request", error_description: "no valid data in session" },
		"invalid_request",
		"no valid data in session"
	],
	[
		"TikTok",
		() => new antarctic.TikTok(app),
		200,
		{ error: "invalid_grant", error_description: "Authorization code is expired.", log_id: "1" },
		"invalid_grant",
		"Authorization code is expired."
	],
	[
		"Facebook",
		() => new antarctic.Facebook(app),
		400,
		{ error: { message: "Error validating application.", type: "OAuthException", code: 101 } },
		"101",
		"Error validating application."
	]
] as [string, () => Client, number, object, string, string | null][])(
	"%s token errors keep the provider's code",
	async (_name, provider, status, body, code, description) => {
		const client = provider();
		const saved = await client.getAuthorizationURL();
		const { result } = await capture(
			() => Response.json(body, { status }),
			() => client.getUser({ code: "abc", state: saved.state }, saved)
		);
		const error = result as antarctic.OAuth2RequestError;
		vitest.expect(error).toBeInstanceOf(antarctic.OAuth2RequestError);
		vitest.expect(error.code).toBe(code);
		vitest.expect(error.description).toBe(description);
	}
);

vitest.test.each([
	[3600, 3600],
	["3600", 3600],
	[0, null],
	[null, null],
	["soon", null],
	[undefined, null]
])("accessTokenExpiresAt with expires_in %p", async (expiresIn, seconds) => {
	const before = Date.now();
	const { user } = await login(entraId(), {
		token: { ...idToken(claims), expires_in: expiresIn }
	});
	if (seconds === null) {
		vitest.expect(user.accessTokenExpiresAt).toBe(null);
		return;
	}
	const expiresAt = user.accessTokenExpiresAt!.getTime();
	vitest.expect(expiresAt).toBeGreaterThanOrEqual(before + seconds * 1000);
	vitest.expect(expiresAt).toBeLessThanOrEqual(Date.now() + seconds * 1000);
});

vitest.test("Twitter returns the email with the users.email scope", async () => {
	const { user } = await login(new antarctic.Twitter(app), {
		token: { scope: "users.read tweet.read users.email" },
		routes: {
			"https://api.twitter.com/2/users/me?user.fields=profile_image_url,confirmed_email": {
				data: { id: "1", username: "ada", confirmed_email: email }
			}
		}
	});
	vitest.expect(user.email).toBe(email);
	vitest.expect(user.emailVerified).toBe(true);
});

vitest.test("Notion.refreshAccessToken()", async () => {
	const { result, requests } = await capture(
		() => Response.json({ access_token: "new", refresh_token: "next" }),
		() => new antarctic.Notion(app).refreshAccessToken("old")
	);
	vitest.expect((result as antarctic.OAuth2Tokens).refreshToken()).toBe("next");
	vitest.expect(requests[0]!.headers.get("Authorization")).toBe(`Basic ${btoa("id:secret")}`);
	vitest.expect(requests[0]!.body).toStrictEqual({
		grant_type: "refresh_token",
		refresh_token: "old"
	});
});

vitest.test("an expired login cookie throws InvalidOAuthStateError", async () => {
	const github = new antarctic.GitHub(app);
	await vitest
		.expect(github.getUser("?code=abc&state=xyz", JSON.parse("null")))
		.rejects.toThrow(antarctic.InvalidOAuthStateError);
});
