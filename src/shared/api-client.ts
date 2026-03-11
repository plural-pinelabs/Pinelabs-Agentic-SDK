import type {
  PinelabsEnvironment,
  TokenResponse,
  CreateOrderParams,
  CreateOrderResponse,
  GetOrderParams,
  GetOrderResponse,
  CancelOrderParams,
  CancelOrderResponse,
  CaptureOrderParams,
  CaptureOrderResponse,
  CreateRefundParams,
  CreateRefundResponse,
  GetAllRefundsParams,
  GetAllRefundsResponse,
  GetRefundParams,
  GetRefundResponse,
} from './types.js';
import { PinelabsApiError } from './types.js';

/**
 * HTTP client for Pinelabs APIs with automatic OAuth2 token management.
 *
 * Handles:
 * - Token generation via client_credentials grant
 * - Token caching with automatic refresh (60s before expiry)
 * - Concurrent auth request deduplication
 * - Request headers (Authorization, Content-Type, Request-Timestamp, Request-ID)
 * - Per-request 30s timeout
 * - 401 retry with token refresh (once)
 */
export class PinelabsApiClient {
  private readonly baseUrl: string;
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly timeoutMs = 30_000;

  private accessToken: string | null = null;
  private tokenExpiresAt: Date | null = null;
  private authInFlight: Promise<void> | null = null;

  constructor(
    environment: PinelabsEnvironment,
    clientId: string,
    clientSecret: string
  ) {
    if (!clientId.trim() || !clientSecret.trim()) {
      throw new Error(
        'Pinelabs client_id and client_secret are required and cannot be empty'
      );
    }
    this.baseUrl = environment;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
  }

  // ─── Authentication ──────────────────────────────────────────────────────

  /**
   * Generate a new access token via the Generate Token API.
   * POST /api/auth/v1/token
   */
  private async authenticate(): Promise<void> {
    const url = `${this.baseUrl}/api/auth/v1/token`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Request-Timestamp': new Date().toISOString(),
        'Request-ID': crypto.randomUUID(),
      },
      body: JSON.stringify({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: 'client_credentials',
      }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    if (!response.ok) {
      // Do NOT include the response body — it may contain sensitive details.
      throw new Error(
        `Pinelabs authentication failed (HTTP ${response.status})`
      );
    }

    const raw = (await response.json()) as unknown;
    if (
      typeof raw !== 'object' ||
      raw === null ||
      typeof (raw as Record<string, unknown>).access_token !== 'string' ||
      typeof (raw as Record<string, unknown>).expires_at !== 'string'
    ) {
      throw new Error(
        'Pinelabs authentication failed: unexpected response shape'
      );
    }

    const data = raw as TokenResponse;
    const expiresAt = new Date(data.expires_at);
    if (isNaN(expiresAt.getTime())) {
      throw new Error(
        'Pinelabs authentication failed: invalid token expiry'
      );
    }

    this.accessToken = data.access_token;
    this.tokenExpiresAt = expiresAt;
  }

  /**
   * Ensure we have a valid, non-expired token.
   * Refreshes the token if it's missing or expiring within 60 seconds.
   * Deduplicates concurrent calls so only one auth request is made at a time.
   */
  private async ensureAuthenticated(): Promise<void> {
    const now = new Date();
    const bufferMs = 60_000; // refresh 60s before expiry

    if (
      this.accessToken &&
      this.tokenExpiresAt &&
      this.tokenExpiresAt.getTime() - now.getTime() > bufferMs
    ) {
      return; // token still valid
    }

    // Deduplicate: if auth is already in progress, await the same promise
    if (!this.authInFlight) {
      this.authInFlight = this.authenticate().finally(() => {
        this.authInFlight = null;
      });
    }
    await this.authInFlight;
  }

  // ─── HTTP Requests ───────────────────────────────────────────────────────

  /**
   * Make an authenticated HTTP request to the Pinelabs API.
   *
   * Automatically handles:
   * - Bearer token injection
   * - Standard headers (Content-Type, Request-Timestamp, Request-ID)
   * - 30-second per-request timeout
   * - 401 retry with token refresh (once)
   */
  protected async request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH',
    path: string,
    body?: unknown
  ): Promise<T> {
    await this.ensureAuthenticated();

    const url = `${this.baseUrl}${path}`;
    const bodyStr = body !== undefined ? JSON.stringify(body) : undefined;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.accessToken}`,
      'Request-Timestamp': new Date().toISOString(),
      'Request-ID': crypto.randomUUID(),
    };

    // Wraps each fetch in a 30s AbortController timeout
    const fetchWithTimeout = (): Promise<Response> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      return fetch(url, {
        method,
        headers,
        body: bodyStr,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));
    };

    let response = await fetchWithTimeout();

    // Retry once on 401 (token may have been revoked server-side)
    if (response.status === 401) {
      await this.authenticate();
      headers['Authorization'] = `Bearer ${this.accessToken}`;
      headers['Request-Timestamp'] = new Date().toISOString();
      headers['Request-ID'] = crypto.randomUUID();
      response = await fetchWithTimeout();
    }

    if (!response.ok) {
      throw new PinelabsApiError(response.status, method, path);
    }

    return (await response.json()) as T;
  }

  // ─── Order APIs ──────────────────────────────────────────────────────────

  /**
   * Create a new payment order.
   * POST /api/pay/v1/orders
   *
   * @see https://developer.pinelabsonline.com/reference/orders-create
   */
  async createOrder(params: CreateOrderParams): Promise<CreateOrderResponse> {
    return this.request<CreateOrderResponse>('POST', '/api/pay/v1/orders', params);
  }

  /**
   * Retrieve details of an existing order by ID.
   * GET /api/pay/v1/orders/{order_id}
   */
  async getOrder(params: GetOrderParams): Promise<GetOrderResponse> {
    return this.request<GetOrderResponse>('GET', `/api/pay/v1/orders/${params.order_id}`);
  }

  /**
   * Cancel (terminate) an existing order.
   * PUT /api/pay/v1/orders/{order_id}/cancel
   */
  async cancelOrder(params: CancelOrderParams): Promise<CancelOrderResponse> {
    return this.request<CancelOrderResponse>('PUT', `/api/pay/v1/orders/${params.order_id}/cancel`);
  }

  /**
   * Capture a pre-authorized order.
   * PUT /api/pay/v1/orders/{order_id}/capture
   */
  async captureOrder(params: CaptureOrderParams): Promise<CaptureOrderResponse> {
    return this.request<CaptureOrderResponse>('PUT', `/api/pay/v1/orders/${params.order_id}/capture`);
  }

  // ─── Refund APIs ──────────────────────────────────────────────────────────

  /**
   * Initiate a refund for an order.
   * POST /api/pay/v1/orders/{order_id}/refunds
   */
  async createRefund(params: CreateRefundParams): Promise<CreateRefundResponse> {
    const { order_id, ...body } = params;
    return this.request<CreateRefundResponse>('POST', `/api/pay/v1/orders/${order_id}/refunds`, body);
  }

  /**
   * List all refunds for an order.
   * GET /api/pay/v1/orders/{order_id}/refunds
   */
  async getAllRefunds(params: GetAllRefundsParams): Promise<GetAllRefundsResponse> {
    return this.request<GetAllRefundsResponse>('GET', `/api/pay/v1/orders/${params.order_id}/refunds`);
  }

  /**
   * Retrieve details of a specific refund.
   * GET /api/pay/v1/orders/{order_id}/refunds/{refund_id}
   */
  async getRefund(params: GetRefundParams): Promise<GetRefundResponse> {
    return this.request<GetRefundResponse>('GET', `/api/pay/v1/orders/${params.order_id}/refunds/${params.refund_id}`);
  }
}
