import * as vitest from "bun:test";

import * as antarctic from "./index.js";

const app = { clientId: "id", clientSecret: "secret", redirectURI: "https://example.com/callback" };

async function failedLogin(
	provider: Pick<antarctic.GitHub, "getAuthorizationURL" | "getUser">,
	respond: (url: string) => Response,
	query: Record<string, string> = { code: "abc" }
): Promise<antarctic.OAuthProviderError> {
	const { state, payload } = await provider.getAuthorizationURL();
	const fetchSpy = vitest
		.spyOn(globalThis, "fetch")
		.mockImplementation(async (input: Request | string | URL) => respond(new Request(input).url));
	try {
		await provider.getUser({ state, ...query }, { state, payload });
	} catch (error) {
		vitest.expect(error).toBeInstanceOf(antarctic.OAuthError);
		return error as antarctic.OAuthProviderError;
	} finally {
		fetchSpy.mockRestore();
	}
	throw new Error("getUser() did not throw");
}

const token = { access_token: "token", token_type: "bearer" };

vitest.test("every error is an OAuthError with its own name", () => {
	const errors = {
		OAuthError: new antarctic.OAuthError("message"),
		OAuthConfigurationError: new antarctic.OAuthConfigurationError("message"),
		InvalidOAuthCallbackError: new antarctic.InvalidOAuthCallbackError("message"),
		InvalidOAuthStateError: new antarctic.InvalidOAuthStateError(),
		OAuthProviderError: new antarctic.OAuthProviderError("message"),
		OAuth2RequestError: new antarctic.OAuth2RequestError("invalid_grant", null, null, null),
		AntarcticError: new antarctic.AntarcticError(null),
		UnexpectedResponseError: new antarctic.UnexpectedResponseError(500),
		UnexpectedErrorResponseBodyError: new antarctic.UnexpectedErrorResponseBodyError(400, null)
	};
	for (const [name, error] of Object.entries(errors)) {
		vitest.expect(error).toBeInstanceOf(antarctic.OAuthError);
		vitest.expect(error.name).toBe(name);
		vitest.expect(String(error)).toStartWith(name);
		vitest.expect(error.code).toBe(name === "OAuth2RequestError" ? "invalid_grant" : null);
	}
	// Every exported error is covered above.
	const exported = Object.keys(antarctic).filter((name) => name.endsWith("Error"));
	vitest.expect(exported.sort()).toStrictEqual(Object.keys(errors).sort());
});

vitest.test("getUser() reports token failures", async () => {
	const expired = await failedLogin(new antarctic.Google(app), () =>
		Response.json({ error: "invalid_grant" }, { status: 400 })
	);
	vitest.expect(expired.name).toBe("OAuth2RequestError");
	vitest.expect(expired.code).toBe("invalid_grant");

	const missing = await failedLogin(new antarctic.Google(app), () => Response.json({}));
	vitest.expect(missing.name).toBe("OAuthProviderError");

	const malformed = await failedLogin(new antarctic.Google(app), () =>
		Response.json({ ...token, id_token: "nope" })
	);
	vitest.expect(malformed.name).toBe("OAuthProviderError");
	vitest.expect(malformed.cause).toBeInstanceOf(Error);
});

vitest.test("getUser() keeps the status and cause of profile failures", async () => {
	const rejected = await failedLogin(new antarctic.Discord(app), (url) =>
		url.endsWith("/token") ? Response.json(token) : new Response(null, { status: 503 })
	);
	vitest.expect(rejected.name).toBe("OAuthProviderError");
	vitest.expect(rejected.status).toBe(503);

	const offline = new TypeError("offline");
	const unreachable = await failedLogin(new antarctic.Discord(app), (url) => {
		if (url.endsWith("/token")) {
			return Response.json(token);
		}
		throw offline;
	});
	vitest.expect(unreachable.name).toBe("OAuthProviderError");
	vitest.expect(unreachable.status).toBe(null);
	vitest.expect(unreachable.cause).toBe(offline);
});

vitest.test("getUser() reports a cancelled login", async () => {
	const cancelled = await failedLogin(new antarctic.GitHub(app), () => Response.json({}), {
		error: "access_denied"
	});
	vitest.expect(cancelled.name).toBe("OAuthProviderError");
	vitest.expect(cancelled.code).toBe("access_denied");
});

vitest.test("getUser() reports invalid input", async () => {
	const github = new antarctic.GitHub(app);
	await vitest
		.expect(github.getUser("https://", { state: "state" }))
		.rejects.toBeInstanceOf(antarctic.InvalidOAuthCallbackError);

	const apple = new antarctic.Apple({
		...app,
		teamId: "team",
		keyId: "key",
		pkcs8PrivateKey: new Uint8Array([1])
	});
	const invalidKey = await failedLogin(apple, () => Response.json({}));
	vitest.expect(invalidKey.name).toBe("OAuthConfigurationError");
});
