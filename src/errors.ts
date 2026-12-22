// The names are literals on the prototype so that minifiers keep them and stack traces show them.
export class OAuthError extends Error {
	static {
		this.prototype.name = "OAuthError";
	}

	// The provider's own error code, when it sent one.
	public code: string | null;

	constructor(message: string, options?: { code?: string | null; cause?: unknown }) {
		super(message, options);
		this.code = options?.code ?? null;
	}
}

export class OAuthConfigurationError extends OAuthError {
	static {
		this.prototype.name = "OAuthConfigurationError";
	}
}

export class InvalidOAuthCallbackError extends OAuthError {
	static {
		this.prototype.name = "InvalidOAuthCallbackError";
	}
}

export class InvalidOAuthStateError extends OAuthError {
	static {
		this.prototype.name = "InvalidOAuthStateError";
	}

	constructor() {
		super("OAuth state does not match the saved state");
	}
}

export class OAuthProviderError extends OAuthError {
	static {
		this.prototype.name = "OAuthProviderError";
	}

	public status: number | null;

	constructor(
		message: string,
		code?: string | null,
		options?: { status?: number; cause?: unknown }
	) {
		super(message, { ...options, code });
		this.status = options?.status ?? null;
	}
}
