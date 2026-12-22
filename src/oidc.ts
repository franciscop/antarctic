import { OAuthProviderError } from "./errors.js";
import { decodeJWT } from "./jwt.js";

export function decodeIdToken(idToken: string): object {
	try {
		return decodeJWT(idToken);
	} catch (e) {
		throw new OAuthProviderError("Invalid ID token", null, {
			cause: e
		});
	}
}
