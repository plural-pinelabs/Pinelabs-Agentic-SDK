"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/ai-sdk/index.ts
var index_exports = {};
__export(index_exports, {
  PinelabsAgentToolkit: () => PinelabsAgentToolkit,
  pinelabsEnvironment: () => pinelabsEnvironment
});
module.exports = __toCommonJS(index_exports);

// src/shared/types.ts
var pinelabsEnvironment = {
  UAT: "https://pluraluat.v2.pinepg.in",
  PRODUCTION: "https://api.pluralpay.in"
};
var PinelabsApiError = class extends Error {
  constructor(statusCode, method, path) {
    super(`Pinelabs API error (HTTP ${statusCode} ${method} ${path})`);
    this.statusCode = statusCode;
    this.method = method;
    this.path = path;
    this.name = "PinelabsApiError";
  }
};

// src/shared/api-client.ts
var PinelabsApiClient = class {
  baseUrl;
  clientId;
  clientSecret;
  timeoutMs = 3e4;
  accessToken = null;
  tokenExpiresAt = null;
  authInFlight = null;
  constructor(environment, clientId, clientSecret) {
    if (!clientId.trim() || !clientSecret.trim()) {
      throw new Error(
        "Pinelabs client_id and client_secret are required and cannot be empty"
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
  async authenticate() {
    const url = `${this.baseUrl}/api/auth/v1/token`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Request-Timestamp": (/* @__PURE__ */ new Date()).toISOString(),
        "Request-ID": crypto.randomUUID()
      },
      body: JSON.stringify({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: "client_credentials"
      }),
      signal: controller.signal
    }).finally(() => clearTimeout(timer));
    if (!response.ok) {
      throw new Error(
        `Pinelabs authentication failed (HTTP ${response.status})`
      );
    }
    const raw = await response.json();
    if (typeof raw !== "object" || raw === null || typeof raw.access_token !== "string" || typeof raw.expires_at !== "string") {
      throw new Error(
        "Pinelabs authentication failed: unexpected response shape"
      );
    }
    const data = raw;
    const expiresAt = new Date(data.expires_at);
    if (isNaN(expiresAt.getTime())) {
      throw new Error(
        "Pinelabs authentication failed: invalid token expiry"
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
  async ensureAuthenticated() {
    const now = /* @__PURE__ */ new Date();
    const bufferMs = 6e4;
    if (this.accessToken && this.tokenExpiresAt && this.tokenExpiresAt.getTime() - now.getTime() > bufferMs) {
      return;
    }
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
  async request(method, path, body) {
    await this.ensureAuthenticated();
    const url = `${this.baseUrl}${path}`;
    const bodyStr = body !== void 0 ? JSON.stringify(body) : void 0;
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.accessToken}`,
      "Request-Timestamp": (/* @__PURE__ */ new Date()).toISOString(),
      "Request-ID": crypto.randomUUID()
    };
    const fetchWithTimeout = () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      return fetch(url, {
        method,
        headers,
        body: bodyStr,
        signal: controller.signal
      }).finally(() => clearTimeout(timer));
    };
    let response = await fetchWithTimeout();
    if (response.status === 401) {
      await this.authenticate();
      headers["Authorization"] = `Bearer ${this.accessToken}`;
      headers["Request-Timestamp"] = (/* @__PURE__ */ new Date()).toISOString();
      headers["Request-ID"] = crypto.randomUUID();
      response = await fetchWithTimeout();
    }
    if (!response.ok) {
      throw new PinelabsApiError(response.status, method, path);
    }
    return await response.json();
  }
  // ─── Order APIs ──────────────────────────────────────────────────────────
  /**
   * Create a new payment order.
   * POST /api/pay/v1/orders
   *
   * @see https://developer.pinelabsonline.com/reference/orders-create
   */
  async createOrder(params) {
    return this.request("POST", "/api/pay/v1/orders", params);
  }
  /**
   * Retrieve details of an existing order by ID.
   * GET /api/pay/v1/orders/{order_id}
   */
  async getOrder(params) {
    return this.request("GET", `/api/pay/v1/orders/${params.order_id}`);
  }
  /**
   * Cancel (terminate) an existing order.
   * PUT /api/pay/v1/orders/{order_id}/cancel
   */
  async cancelOrder(params) {
    return this.request("PUT", `/api/pay/v1/orders/${params.order_id}/cancel`);
  }
  /**
   * Capture a pre-authorized order.
   * PUT /api/pay/v1/orders/{order_id}/capture
   */
  async captureOrder(params) {
    return this.request("PUT", `/api/pay/v1/orders/${params.order_id}/capture`);
  }
  // ─── Refund APIs ──────────────────────────────────────────────────────────
  /**
   * Initiate a refund for an order.
   * POST /api/pay/v1/orders/{order_id}/refunds
   */
  async createRefund(params) {
    const { order_id, ...body } = params;
    return this.request("POST", `/api/pay/v1/orders/${order_id}/refunds`, body);
  }
  /**
   * List all refunds for an order.
   * GET /api/pay/v1/orders/{order_id}/refunds
   */
  async getAllRefunds(params) {
    return this.request("GET", `/api/pay/v1/orders/${params.order_id}/refunds`);
  }
  /**
   * Retrieve details of a specific refund.
   * GET /api/pay/v1/orders/{order_id}/refunds/{refund_id}
   */
  async getRefund(params) {
    return this.request("GET", `/api/pay/v1/orders/${params.order_id}/refunds/${params.refund_id}`);
  }
};

// src/shared/tool-definitions.ts
var import_zod = require("zod");
var orderAmountSchema = import_zod.z.object({
  value: import_zod.z.number().int().positive().describe("Amount in smallest currency unit (e.g., paise). Example: 50000 for \u20B9500"),
  currency: import_zod.z.string().describe('ISO 4217 currency code. Example: "INR"')
}).strict();
var paymentMethodSchema = import_zod.z.enum([
  "CARD",
  "UPI",
  "NETBANKING",
  "POINTS",
  "WALLET",
  "CREDIT_EMI",
  "DEBIT_EMI"
]);
var customerDetailsSchema = import_zod.z.object({
  email_id: import_zod.z.string().email().nullable().optional().describe("Customer email address"),
  first_name: import_zod.z.string().nullable().optional().describe("Customer first name"),
  last_name: import_zod.z.string().nullable().optional().describe("Customer last name"),
  customer_id: import_zod.z.string().nullable().optional().describe("Unique customer identifier"),
  mobile_number: import_zod.z.string().nullable().optional().describe("Customer mobile number"),
  country_code: import_zod.z.string().nullable().optional().describe("Country code for mobile number")
}).strict();
var addressSchema = import_zod.z.object({
  address1: import_zod.z.string().nullable().optional().describe("Street address line 1"),
  address2: import_zod.z.string().nullable().optional().describe("Street address line 2"),
  address3: import_zod.z.string().nullable().optional().describe("Street address line 3"),
  pincode: import_zod.z.string().nullable().optional().describe("Postal / ZIP code"),
  city: import_zod.z.string().nullable().optional().describe("City name"),
  state: import_zod.z.string().nullable().optional().describe("State or province name"),
  country: import_zod.z.string().nullable().optional().describe("Country name")
}).strict();
var purchaseDetailsSchema = import_zod.z.object({
  customer: customerDetailsSchema.nullable().optional().describe("Customer information"),
  shipping_address: addressSchema.nullable().optional().describe("Shipping address"),
  billing_address: addressSchema.nullable().optional().describe("Billing address")
}).strict();
var splitInfoSchema = import_zod.z.object({
  sub_merchant_id: import_zod.z.string().nullable().optional().describe("Sub-merchant identifier"),
  split_amount: orderAmountSchema.nullable().optional().describe("Split settlement amount")
}).strict();
var createOrderSchema = import_zod.z.object({
  merchant_order_reference: import_zod.z.string().min(1).max(50).regex(/^[A-Za-z0-9_-]+$/).describe(
    'Unique identifier for the order (1-50 chars, alphanumeric, hyphens, underscores). Example: "order_12345"'
  ),
  order_amount: orderAmountSchema.describe("Transaction amount details"),
  pre_auth: import_zod.z.boolean().nullable().optional().describe("Whether pre-authorization is required. Defaults to false"),
  allowed_payment_methods: import_zod.z.array(paymentMethodSchema).nullable().optional().describe(
    "Payment methods to offer (e.g., CARD, UPI, NETBANKING, POINTS, WALLET, CREDIT_EMI, DEBIT_EMI)"
  ),
  notes: import_zod.z.string().nullable().optional().describe('A note to show against the order. Example: "Order for product X"'),
  callback_url: import_zod.z.string().url().nullable().optional().describe("Redirect URL after payment success"),
  purchase_details: purchaseDetailsSchema.nullable().optional().describe("Customer, shipping, and billing details"),
  failure_callback_url: import_zod.z.string().url().nullable().optional().describe("Redirect URL for failed transactions"),
  split_info: splitInfoSchema.nullable().optional().describe("Split settlement information"),
  is_mcc_transaction: import_zod.z.string().nullable().optional().describe('Whether this is a MCC transaction ("true" or "false")'),
  base_amount: orderAmountSchema.nullable().optional().describe("Base amount in INR for MCC transactions")
}).strict();
var createOrderTool = {
  name: "createOrder",
  description: "Create a new payment order via Pine Labs. Use this to initiate a payment by specifying the amount, currency, and optional details like customer info, payment methods, and callback URLs. Returns the created order with its order_id and status.",
  parameters: createOrderSchema,
  execute: async (apiClient, input) => {
    const parsed = createOrderSchema.parse(input);
    const result = await apiClient.createOrder(parsed);
    return JSON.stringify(result, null, 2);
  }
};
var getOrderSchema = import_zod.z.object({
  order_id: import_zod.z.string().describe('The Pine Labs order ID to retrieve. Example: "v1-4405071524-aa-qlAtAf"')
}).strict();
var getOrderTool = {
  name: "getOrder",
  description: "Retrieve details of an existing Pine Labs payment order by its order ID. Returns order status, amount, payment methods, and transaction details.",
  parameters: getOrderSchema,
  execute: async (apiClient, input) => {
    const parsed = getOrderSchema.parse(input);
    const result = await apiClient.getOrder(parsed);
    return JSON.stringify(result, null, 2);
  }
};
var cancelOrderSchema = import_zod.z.object({
  order_id: import_zod.z.string().describe('The Pine Labs order ID to cancel. Example: "v1-4405071524-aa-qlAtAf"')
}).strict();
var cancelOrderTool = {
  name: "cancelOrder",
  description: "Cancel (terminate) an existing Pine Labs payment order. Only orders that have not yet been paid can be cancelled. Returns the updated order status.",
  parameters: cancelOrderSchema,
  execute: async (apiClient, input) => {
    const parsed = cancelOrderSchema.parse(input);
    const result = await apiClient.cancelOrder(parsed);
    return JSON.stringify(result, null, 2);
  }
};
var captureOrderSchema = import_zod.z.object({
  order_id: import_zod.z.string().describe('The Pine Labs order ID to capture. Must be a pre-authorized order. Example: "v1-4405071524-aa-qlAtAf"')
}).strict();
var captureOrderTool = {
  name: "captureOrder",
  description: "Capture a pre-authorized Pine Labs payment order, completing the charge. Only applicable for orders created with pre_auth=true. Returns the updated order with captured status.",
  parameters: captureOrderSchema,
  execute: async (apiClient, input) => {
    const parsed = captureOrderSchema.parse(input);
    const result = await apiClient.captureOrder(parsed);
    return JSON.stringify(result, null, 2);
  }
};
var refundAmountSchema = import_zod.z.object({
  value: import_zod.z.number().int().positive().describe("Refund amount in smallest currency unit (e.g., paise). Example: 50000 for \u20B9500"),
  currency: import_zod.z.string().describe('ISO 4217 currency code. Example: "INR"')
}).strict();
var createRefundSchema = import_zod.z.object({
  order_id: import_zod.z.string().describe('The Pine Labs order ID to refund. Example: "v1-4405071524-aa-qlAtAf"'),
  merchant_refund_reference: import_zod.z.string().min(1).max(50).describe('Unique merchant-side reference for this refund. Example: "refund_12345"'),
  refund_amount: refundAmountSchema.describe("Amount to refund (cannot exceed original order amount)"),
  notes: import_zod.z.string().nullable().optional().describe('Optional note for this refund. Example: "Customer requested refund"')
}).strict();
var createRefundTool = {
  name: "createRefund",
  description: "Initiate a refund for a completed Pine Labs payment order. Specify the order ID, a unique refund reference, and the amount to refund. Returns the refund details including refund_id and status.",
  parameters: createRefundSchema,
  execute: async (apiClient, input) => {
    const parsed = createRefundSchema.parse(input);
    const result = await apiClient.createRefund(parsed);
    return JSON.stringify(result, null, 2);
  }
};
var getAllRefundsSchema = import_zod.z.object({
  order_id: import_zod.z.string().describe('The Pine Labs order ID to list refunds for. Example: "v1-4405071524-aa-qlAtAf"')
}).strict();
var getAllRefundsTool = {
  name: "getAllRefunds",
  description: "List all refunds for a Pine Labs payment order. Returns an array of refund records, each with refund_id, status, amount, and timestamp.",
  parameters: getAllRefundsSchema,
  execute: async (apiClient, input) => {
    const parsed = getAllRefundsSchema.parse(input);
    const result = await apiClient.getAllRefunds(parsed);
    return JSON.stringify(result, null, 2);
  }
};
var getRefundSchema = import_zod.z.object({
  order_id: import_zod.z.string().describe('The Pine Labs order ID the refund belongs to. Example: "v1-4405071524-aa-qlAtAf"'),
  refund_id: import_zod.z.string().describe('The specific refund ID to retrieve. Example: "refund_abc123"')
}).strict();
var getRefundTool = {
  name: "getRefund",
  description: "Retrieve details of a specific refund for a Pine Labs order. Returns refund status, amount, merchant reference, and timestamps.",
  parameters: getRefundSchema,
  execute: async (apiClient, input) => {
    const parsed = getRefundSchema.parse(input);
    const result = await apiClient.getRefund(parsed);
    return JSON.stringify(result, null, 2);
  }
};
var allToolDefinitions = [
  createOrderTool,
  getOrderTool,
  cancelOrderTool,
  captureOrderTool,
  createRefundTool,
  getAllRefundsTool,
  getRefundTool
];

// src/ai-sdk/toolkit.ts
var PinelabsAgentToolkit = class {
  apiClient;
  toolDefinitions;
  constructor(environment, clientId, clientSecret) {
    this.apiClient = new PinelabsApiClient(environment, clientId, clientSecret);
    this.toolDefinitions = allToolDefinitions;
  }
  /**
   * Get tools formatted for Vercel AI SDK.
   * Returns a `Record<string, CoreTool>` to pass directly to `generateText` / `streamText`.
   *
   * Usage:
   * ```ts
   * const result = await generateText({
   *   model: openai('gpt-4o'),
   *   tools: pinelabs.getTools(),
   *   prompt: '...',
   * });
   * ```
   */
  getTools() {
    const tools = {};
    for (const def of this.toolDefinitions) {
      tools[def.name] = {
        description: def.description,
        inputSchema: def.parameters,
        execute: async (input) => {
          const result = await def.execute(this.apiClient, input);
          return JSON.parse(result);
        }
      };
    }
    return tools;
  }
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  PinelabsAgentToolkit,
  pinelabsEnvironment
});
//# sourceMappingURL=index.js.map