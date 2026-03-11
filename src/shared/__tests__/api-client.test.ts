import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PinelabsApiClient } from '../api-client.js';
import { pinelabsEnvironment, PinelabsApiError } from '../types.js';

// Mock global fetch
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

// Mock crypto.randomUUID
vi.stubGlobal('crypto', {
  randomUUID: () => 'test-uuid-1234',
});

describe('PinelabsApiClient', () => {
  const CLIENT_ID = 'test-client-id';
  const CLIENT_SECRET = 'test-client-secret';
  let client: PinelabsApiClient;

  beforeEach(() => {
    client = new PinelabsApiClient(
      pinelabsEnvironment.UAT,
      CLIENT_ID,
      CLIENT_SECRET
    );
    mockFetch.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ─── Constructor ───────────────────────────────────────────────────────

  describe('constructor', () => {
    it('should throw if clientId is empty', () => {
      expect(
        () => new PinelabsApiClient(pinelabsEnvironment.UAT, '', 'secret')
      ).toThrow('required and cannot be empty');
    });

    it('should throw if clientSecret is empty', () => {
      expect(
        () => new PinelabsApiClient(pinelabsEnvironment.UAT, 'id', '')
      ).toThrow('required and cannot be empty');
    });

    it('should throw if clientId is whitespace-only', () => {
      expect(
        () => new PinelabsApiClient(pinelabsEnvironment.UAT, '   ', 'secret')
      ).toThrow('required and cannot be empty');
    });
  });

  // ─── Authentication ────────────────────────────────────────────────────

  describe('authentication', () => {
    it('should authenticate with client_credentials grant', async () => {
      // Mock token response
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'test-access-token',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });

      // Mock order response
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { order_id: 'order_123' } }),
      });

      await client.createOrder({
        merchant_order_reference: 'ref_123',
        order_amount: { value: 50000, currency: 'INR' },
      });

      // First call should be auth
      const authCall = mockFetch.mock.calls[0];
      expect(authCall[0]).toBe(
        'https://pluraluat.v2.pinepg.in/api/auth/v1/token'
      );
      expect(authCall[1].method).toBe('POST');

      const authBody = JSON.parse(authCall[1].body);
      expect(authBody).toEqual({
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        grant_type: 'client_credentials',
      });
    });

    it('should cache the token for subsequent requests', async () => {
      // Mock token response (only once)
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'cached-token',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });

      // Mock two order responses
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { order_id: 'order_1' } }),
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { order_id: 'order_2' } }),
      });

      await client.createOrder({
        merchant_order_reference: 'ref_1',
        order_amount: { value: 10000, currency: 'INR' },
      });

      await client.createOrder({
        merchant_order_reference: 'ref_2',
        order_amount: { value: 20000, currency: 'INR' },
      });

      // Should have: 1 auth call + 2 order calls = 3 total
      expect(mockFetch).toHaveBeenCalledTimes(3);

      // Both order calls should use the cached token
      const orderCall1 = mockFetch.mock.calls[1];
      const orderCall2 = mockFetch.mock.calls[2];
      expect(orderCall1[1].headers['Authorization']).toBe(
        'Bearer cached-token'
      );
      expect(orderCall2[1].headers['Authorization']).toBe(
        'Bearer cached-token'
      );
    });

    it('should throw on auth failure', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 422,
        text: async () => '{"error":"invalid_client"}',
      });

      await expect(
        client.createOrder({
          merchant_order_reference: 'ref_fail',
          order_amount: { value: 1000, currency: 'INR' },
        })
      ).rejects.toThrow('Pinelabs authentication failed (HTTP 422)');
    });

    it('should throw on unexpected token response shape', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ wrong_field: 'no_token_here' }),
      });

      await expect(
        client.createOrder({
          merchant_order_reference: 'ref_bad_shape',
          order_amount: { value: 1000, currency: 'INR' },
        })
      ).rejects.toThrow('Pinelabs authentication failed: unexpected response shape');
    });

    it('should throw on invalid expires_at in token response', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'test-token',
          expires_at: 'not-a-valid-date',
        }),
      });

      await expect(
        client.createOrder({
          merchant_order_reference: 'ref_bad_expiry',
          order_amount: { value: 1000, currency: 'INR' },
        })
      ).rejects.toThrow('Pinelabs authentication failed: invalid token expiry');
    });

    it('should proactively refresh a soon-to-expire token', async () => {
      // First call: token that expires in 30s (within the 60s refresh buffer)
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'expiring-soon-token',
          expires_at: new Date(Date.now() + 30_000).toISOString(),
        }),
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { order_id: 'order_1' } }),
      });
      await client.createOrder({
        merchant_order_reference: 'ref_1',
        order_amount: { value: 10000, currency: 'INR' },
      });

      // Second call: should refresh because token expires in < 60s
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'refreshed-token',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { order_id: 'order_2' } }),
      });
      await client.createOrder({
        merchant_order_reference: 'ref_2',
        order_amount: { value: 20000, currency: 'INR' },
      });

      // 2 auth calls + 2 order calls = 4
      expect(mockFetch).toHaveBeenCalledTimes(4);
      const secondOrderCall = mockFetch.mock.calls[3];
      expect(secondOrderCall[1].headers['Authorization']).toBe('Bearer refreshed-token');
    });

    it('should deduplicate concurrent authentication requests', async () => {
      // Only one token response queued — both concurrent calls must share it
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'shared-token',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { order_id: 'order_1' } }),
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { order_id: 'order_2' } }),
      });

      await Promise.all([
        client.createOrder({ merchant_order_reference: 'ref_1', order_amount: { value: 10000, currency: 'INR' } }),
        client.createOrder({ merchant_order_reference: 'ref_2', order_amount: { value: 20000, currency: 'INR' } }),
      ]);

      // 1 auth + 2 orders = 3 (not 4 — auth was not duplicated)
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });

    it('should retry on 401 by refreshing the token', async () => {
      // Initial auth
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'old-token',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });

      // First order call returns 401
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => 'Unauthorized',
      });

      // Re-auth
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'new-token',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });

      // Retry order call succeeds
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { order_id: 'order_retry' } }),
      });

      const result = await client.createOrder({
        merchant_order_reference: 'ref_retry',
        order_amount: { value: 5000, currency: 'INR' },
      });

      expect(result.data.order_id).toBe('order_retry');
      // 1 auth + 1 failed order + 1 re-auth + 1 retry order = 4
      expect(mockFetch).toHaveBeenCalledTimes(4);
    });
  });

  // ─── Create Order ──────────────────────────────────────────────────────

  describe('createOrder', () => {
    beforeEach(() => {
      // Pre-auth for all order tests
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'test-token',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });
    });

    it('should create an order with required params', async () => {
      const mockResponse = {
        data: {
          order_id: 'v1-4405071524-aa-qlAtAf',
          merchant_order_reference: 'order_123',
          type: 'CHARGE',
          status: 'CREATED',
          merchant_id: '104359',
          order_amount: { value: 50000, currency: 'INR' },
          pre_auth: false,
          allowed_payment_methods: ['CARD', 'UPI'],
        },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      const result = await client.createOrder({
        merchant_order_reference: 'order_123',
        order_amount: { value: 50000, currency: 'INR' },
      });

      expect(result.data.order_id).toBe('v1-4405071524-aa-qlAtAf');
      expect(result.data.status).toBe('CREATED');

      // Verify the order API call
      const orderCall = mockFetch.mock.calls[1];
      expect(orderCall[0]).toBe(
        'https://pluraluat.v2.pinepg.in/api/pay/v1/orders'
      );
      expect(orderCall[1].method).toBe('POST');
      expect(orderCall[1].headers['Content-Type']).toBe('application/json');
      expect(orderCall[1].headers['Authorization']).toBe('Bearer test-token');
      expect(orderCall[1].headers['Request-Timestamp']).toBeDefined();
      expect(orderCall[1].headers['Request-ID']).toBeDefined();
    });

    it('should create an order with all optional params', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: {
            order_id: 'order_full',
            merchant_order_reference: 'full_order',
            type: 'CHARGE',
            status: 'CREATED',
          },
        }),
      });

      await client.createOrder({
        merchant_order_reference: 'full_order',
        order_amount: { value: 100000, currency: 'INR' },
        pre_auth: true,
        allowed_payment_methods: ['CARD', 'UPI', 'NETBANKING'],
        notes: 'Test order',
        callback_url: 'https://example.com/success',
        failure_callback_url: 'https://example.com/failure',
        purchase_details: {
          customer: {
            email_id: 'test@example.com',
            first_name: 'John',
            last_name: 'Doe',
            customer_id: 'cust_123',
            mobile_number: '9876543210',
          },
        },
      });

      const orderBody = JSON.parse(mockFetch.mock.calls[1][1].body);
      expect(orderBody.pre_auth).toBe(true);
      expect(orderBody.allowed_payment_methods).toEqual([
        'CARD',
        'UPI',
        'NETBANKING',
      ]);
      expect(orderBody.notes).toBe('Test order');
      expect(orderBody.callback_url).toBe('https://example.com/success');
      expect(orderBody.purchase_details.customer.email_id).toBe(
        'test@example.com'
      );
    });

    it('should throw on API error', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        text: async () =>
          '{"error_code":"INVALID_REQUEST","error_message":"Invalid amount"}',
      });

      await expect(
        client.createOrder({
          merchant_order_reference: 'bad_order',
          order_amount: { value: -100, currency: 'INR' },
        })
      ).rejects.toThrow(PinelabsApiError);
    });
  });

  // ─── Get Order ────────────────────────────────────────────────────────

  describe('getOrder', () => {
    beforeEach(() => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'test-token',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });
    });

    it('should get an order by ID', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: { order_id: 'order_123', status: 'CREATED' },
        }),
      });

      const result = await client.getOrder({ order_id: 'order_123' });
      expect(result.data.order_id).toBe('order_123');

      const apiCall = mockFetch.mock.calls[1];
      expect(apiCall[0]).toBe(
        'https://pluraluat.v2.pinepg.in/api/pay/v1/orders/order_123'
      );
      expect(apiCall[1].method).toBe('GET');
    });
  });

  // ─── Cancel Order ─────────────────────────────────────────────────────

  describe('cancelOrder', () => {
    beforeEach(() => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'test-token',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });
    });

    it('should cancel an order by ID', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: { order_id: 'order_123', status: 'CANCELLED' },
        }),
      });

      const result = await client.cancelOrder({ order_id: 'order_123' });
      expect(result.data.status).toBe('CANCELLED');

      const apiCall = mockFetch.mock.calls[1];
      expect(apiCall[0]).toBe(
        'https://pluraluat.v2.pinepg.in/api/pay/v1/orders/order_123/cancel'
      );
      expect(apiCall[1].method).toBe('PUT');
    });
  });

  // ─── Capture Order ────────────────────────────────────────────────────

  describe('captureOrder', () => {
    beforeEach(() => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'test-token',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });
    });

    it('should capture an order by ID', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: { order_id: 'order_123', status: 'CAPTURED' },
        }),
      });

      const result = await client.captureOrder({ order_id: 'order_123' });
      expect(result.data.status).toBe('CAPTURED');

      const apiCall = mockFetch.mock.calls[1];
      expect(apiCall[0]).toBe(
        'https://pluraluat.v2.pinepg.in/api/pay/v1/orders/order_123/capture'
      );
      expect(apiCall[1].method).toBe('PUT');
    });
  });

  // ─── Create Refund ────────────────────────────────────────────────────

  describe('createRefund', () => {
    beforeEach(() => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'test-token',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });
    });

    it('should create a refund for an order', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: { refund_id: 'refund_abc', status: 'PENDING' },
        }),
      });

      const result = await client.createRefund({
        order_id: 'order_123',
        merchant_refund_reference: 'ref_refund_1',
        refund_amount: 10000,
      });

      expect(result.data.refund_id).toBe('refund_abc');

      const apiCall = mockFetch.mock.calls[1];
      expect(apiCall[0]).toBe(
        'https://pluraluat.v2.pinepg.in/api/pay/v1/orders/order_123/refunds'
      );
      expect(apiCall[1].method).toBe('POST');

      // order_id should not be in the request body
      const body = JSON.parse(apiCall[1].body);
      expect(body.order_id).toBeUndefined();
      expect(body.merchant_refund_reference).toBe('ref_refund_1');
      expect(body.refund_amount).toBe(10000);
    });
  });

  // ─── Get All Refunds ──────────────────────────────────────────────────

  describe('getAllRefunds', () => {
    beforeEach(() => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'test-token',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });
    });

    it('should get all refunds for an order', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [{ refund_id: 'refund_abc', status: 'PENDING' }],
        }),
      });

      const result = await client.getAllRefunds({ order_id: 'order_123' });
      expect(result.data).toHaveLength(1);
      expect(result.data[0].refund_id).toBe('refund_abc');

      const apiCall = mockFetch.mock.calls[1];
      expect(apiCall[0]).toBe(
        'https://pluraluat.v2.pinepg.in/api/pay/v1/orders/order_123/refunds'
      );
      expect(apiCall[1].method).toBe('GET');
    });
  });

  // ─── Get Refund ───────────────────────────────────────────────────────

  describe('getRefund', () => {
    beforeEach(() => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'test-token',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });
    });

    it('should get a specific refund by ID', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: { refund_id: 'refund_abc', status: 'SUCCESS' },
        }),
      });

      const result = await client.getRefund({
        order_id: 'order_123',
        refund_id: 'refund_abc',
      });

      expect(result.data.refund_id).toBe('refund_abc');
      expect(result.data.status).toBe('SUCCESS');

      const apiCall = mockFetch.mock.calls[1];
      expect(apiCall[0]).toBe(
        'https://pluraluat.v2.pinepg.in/api/pay/v1/orders/order_123/refunds/refund_abc'
      );
      expect(apiCall[1].method).toBe('GET');
    });
  });

  // ─── Environment URLs ─────────────────────────────────────────────────

  describe('environments', () => {
    it('should use UAT base URL', () => {
      expect(pinelabsEnvironment.UAT).toBe(
        'https://pluraluat.v2.pinepg.in'
      );
    });

    it('should use PRODUCTION base URL', () => {
      expect(pinelabsEnvironment.PRODUCTION).toBe(
        'https://api.pluralpay.in'
      );
    });
  });
});
