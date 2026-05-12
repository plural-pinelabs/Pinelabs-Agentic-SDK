// Re-export & wrap the generated TypeScript SDK so that downstream
// adapters (openai, langchain, ai-sdk, anthropic) speak in terms of a
// single `PinelabsClient`.
//
// Auth (OAuth2 client_credentials) is handled here with the same
// token-supplier pattern used by `portal/sdks/cli/src/client.ts`.
// We MUST guard against re-entrancy because the SDK invokes the token
// supplier on every request, including the `/api/auth/v1/token` call
// itself — without the guard, refreshing the token would deadlock.
import { PinelabsApiClient } from "pinelabs-node";

export { PinelabsApiClient as PineLabsClient };

/** Pinelabs API environments. */
export const pinelabsEnvironment = {
    UAT: "https://pluraluat.v2.pinepg.in",
    PROD: "https://api.pluralpay.in",
} as const;

export type PinelabsEnvironment =
    (typeof pinelabsEnvironment)[keyof typeof pinelabsEnvironment];

export interface PinelabsClientOptions {
    /** Pine Labs base URL (e.g. `pinelabsEnvironment.UAT`). */
    environment: PinelabsEnvironment | string;
    /** OAuth client_id from the Pine Labs dashboard. */
    clientId: string;
    /** OAuth client_secret from the Pine Labs dashboard. */
    clientSecret: string;
    /** Refresh the cached token this many ms before it expires. Defaults to 30s. */
    refreshSkewMs?: number;
}

const DEFAULT_SKEW_MS = 30_000;

/**
 * Pine Labs SDK with automatic OAuth2 token management.
 *
 * Extends the generated `PineLabsClient` and supplies a token via
 * the supplier callback. The first authenticated call refreshes the
 * token; subsequent calls reuse it until it nears expiry.
 */
export class Pinelabs extends PinelabsApiClient {
    private readonly _clientId: string;
    private readonly _clientSecret: string;
    private readonly _refreshSkewMs: number;
    private _cachedToken: string | undefined;
    private _cachedExpiry = 0;
    private _inflight: Promise<string> | undefined;
    private _fetching = false;

    constructor(options: PinelabsClientOptions) {
        const baseUrl = `${options.environment}/api`;
        super({ baseUrl, token: async () => (await this._getAccessToken()) ?? "" });
        this._clientId = options.clientId;
        this._clientSecret = options.clientSecret;
        this._refreshSkewMs = options.refreshSkewMs ?? DEFAULT_SKEW_MS;
    }

    private async _getAccessToken(): Promise<string | undefined> {
        // Re-entrancy guard: the SDK calls the token supplier on EVERY request,
        // including the one that fetches the token. Returning undefined here
        // tells the SDK to send the request with no Authorization header (which
        // is what the auth endpoint wants).
        if (this._fetching) return undefined;
        const now = Date.now();
        if (this._cachedToken && now + this._refreshSkewMs < this._cachedExpiry) {
            return this._cachedToken;
        }
        if (this._inflight) return this._inflight;
        this._inflight = (async () => {
            this._fetching = true;
            try {
                const response = await this.authentication.generateToken({
                    client_id: this._clientId,
                    client_secret: this._clientSecret,
                    grant_type: "client_credentials",
                });
                this._cachedToken = response.access_token;
                const tokenResponse = response as { expires_at?: string; expires_in?: number };
                const expiryMs = tokenResponse.expires_at
                    ? new Date(tokenResponse.expires_at).getTime()
                    : Date.now() + (tokenResponse.expires_in ?? 300) * 1000;
                this._cachedExpiry = expiryMs;
                return this._cachedToken!;
            } finally {
                this._fetching = false;
            }
        })();
        try {
            return await this._inflight;
        } finally {
            this._inflight = undefined;
        }
    }
}
