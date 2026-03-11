import { z } from 'zod';
import type { PinelabsApiClient } from './api-client.js';

// ─── Zod Schemas ─────────────────────────────────────────────────────────────
// OpenAI Agents SDK requires strict mode: all optional fields must be
// `.nullable().optional()` and objects must use `.strict()`.

const orderAmountSchema = z
  .object({
    value: z
      .number()
      .int()
      .positive()
      .describe('Amount in smallest currency unit (e.g., paise). Example: 50000 for ₹500'),
    currency: z
      .string()
      .describe('ISO 4217 currency code. Example: "INR"'),
  })
  .strict();

const paymentMethodSchema = z.enum([
  'CARD',
  'UPI',
  'NETBANKING',
  'POINTS',
  'WALLET',
  'CREDIT_EMI',
  'DEBIT_EMI',
]);

const customerDetailsSchema = z
  .object({
    email_id: z.string().email().nullable().optional().describe('Customer email address'),
    first_name: z.string().nullable().optional().describe('Customer first name'),
    last_name: z.string().nullable().optional().describe('Customer last name'),
    customer_id: z.string().nullable().optional().describe('Unique customer identifier'),
    mobile_number: z.string().nullable().optional().describe('Customer mobile number'),
    country_code: z.string().nullable().optional().describe('Country code for mobile number'),
  })
  .strict();

const addressSchema = z
  .object({
    address1: z.string().nullable().optional().describe('Street address line 1'),
    address2: z.string().nullable().optional().describe('Street address line 2'),
    address3: z.string().nullable().optional().describe('Street address line 3'),
    pincode: z.string().nullable().optional().describe('Postal / ZIP code'),
    city: z.string().nullable().optional().describe('City name'),
    state: z.string().nullable().optional().describe('State or province name'),
    country: z.string().nullable().optional().describe('Country name'),
  })
  .strict();

const purchaseDetailsSchema = z
  .object({
    customer: customerDetailsSchema.nullable().optional().describe('Customer information'),
    shipping_address: addressSchema.nullable().optional().describe('Shipping address'),
    billing_address: addressSchema.nullable().optional().describe('Billing address'),
  })
  .strict();

const splitInfoSchema = z
  .object({
    sub_merchant_id: z.string().nullable().optional().describe('Sub-merchant identifier'),
    split_amount: orderAmountSchema.nullable().optional().describe('Split settlement amount'),
  })
  .strict();

export const createOrderSchema = z
  .object({
    merchant_order_reference: z
      .string()
      .min(1)
      .max(50)
      .regex(/^[A-Za-z0-9_-]+$/)
      .describe(
        'Unique identifier for the order (1-50 chars, alphanumeric, hyphens, underscores). Example: "order_12345"'
      ),
    order_amount: orderAmountSchema.describe('Transaction amount details'),
    pre_auth: z
      .boolean()
      .nullable()
      .optional()
      .describe('Whether pre-authorization is required. Defaults to false'),
    allowed_payment_methods: z
      .array(paymentMethodSchema)
      .nullable()
      .optional()
      .describe(
        'Payment methods to offer (e.g., CARD, UPI, NETBANKING, POINTS, WALLET, CREDIT_EMI, DEBIT_EMI)'
      ),
    notes: z
      .string()
      .nullable()
      .optional()
      .describe('A note to show against the order. Example: "Order for product X"'),
    callback_url: z
      .string()
      .url()
      .nullable()
      .optional()
      .describe('Redirect URL after payment success'),
    purchase_details: purchaseDetailsSchema
      .nullable()
      .optional()
      .describe('Customer, shipping, and billing details'),
    failure_callback_url: z
      .string()
      .url()
      .nullable()
      .optional()
      .describe('Redirect URL for failed transactions'),
    split_info: splitInfoSchema.nullable().optional().describe('Split settlement information'),
    is_mcc_transaction: z
      .string()
      .nullable()
      .optional()
      .describe('Whether this is a MCC transaction ("true" or "false")'),
    base_amount: orderAmountSchema
      .nullable()
      .optional()
      .describe('Base amount in INR for MCC transactions'),
  })
  .strict();

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

// ─── Tool Definitions ────────────────────────────────────────────────────────

/**
 * A framework-agnostic tool definition.
 * Each framework adapter (OpenAI, LangChain, AI SDK) converts these
 * into framework-specific tool formats.
 */
export interface ToolDefinition {
  /** Tool name (used as function name by the LLM). */
  name: string;
  /** Human-readable description of what the tool does. */
  description: string;
  /** Zod schema for the tool's input parameters. */
  parameters: z.ZodObject<any>;
  /** Execute the tool against the Pinelabs API. */
  execute: (apiClient: PinelabsApiClient, input: any) => Promise<string>;
}

/**
 * Create Order tool definition.
 */
export const createOrderTool: ToolDefinition = {
  name: 'createOrder',
  description:
    'Create a new payment order via Pine Labs. Use this to initiate a payment by specifying the amount, currency, and optional details like customer info, payment methods, and callback URLs. Returns the created order with its order_id and status.',
  parameters: createOrderSchema,
  execute: async (apiClient, input) => {
    const parsed = createOrderSchema.parse(input);
    const result = await apiClient.createOrder(parsed);
    return JSON.stringify(result, null, 2);
  },
};

// ─── Get Order ───────────────────────────────────────────────────────────────

export const getOrderSchema = z
  .object({
    order_id: z
      .string()
      .describe('The Pine Labs order ID to retrieve. Example: "v1-4405071524-aa-qlAtAf"'),
  })
  .strict();

export type GetOrderInput = z.infer<typeof getOrderSchema>;

export const getOrderTool: ToolDefinition = {
  name: 'getOrder',
  description:
    'Retrieve details of an existing Pine Labs payment order by its order ID. Returns order status, amount, payment methods, and transaction details.',
  parameters: getOrderSchema,
  execute: async (apiClient, input) => {
    const parsed = getOrderSchema.parse(input);
    const result = await apiClient.getOrder(parsed);
    return JSON.stringify(result, null, 2);
  },
};

// ─── Cancel Order ────────────────────────────────────────────────────────────

export const cancelOrderSchema = z
  .object({
    order_id: z
      .string()
      .describe('The Pine Labs order ID to cancel. Example: "v1-4405071524-aa-qlAtAf"'),
  })
  .strict();

export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;

export const cancelOrderTool: ToolDefinition = {
  name: 'cancelOrder',
  description:
    'Cancel (terminate) an existing Pine Labs payment order. Only orders that have not yet been paid can be cancelled. Returns the updated order status.',
  parameters: cancelOrderSchema,
  execute: async (apiClient, input) => {
    const parsed = cancelOrderSchema.parse(input);
    const result = await apiClient.cancelOrder(parsed);
    return JSON.stringify(result, null, 2);
  },
};

// ─── Capture Order ───────────────────────────────────────────────────────────

export const captureOrderSchema = z
  .object({
    order_id: z
      .string()
      .describe('The Pine Labs order ID to capture. Must be a pre-authorized order. Example: "v1-4405071524-aa-qlAtAf"'),
  })
  .strict();

export type CaptureOrderInput = z.infer<typeof captureOrderSchema>;

export const captureOrderTool: ToolDefinition = {
  name: 'captureOrder',
  description:
    'Capture a pre-authorized Pine Labs payment order, completing the charge. Only applicable for orders created with pre_auth=true. Returns the updated order with captured status.',
  parameters: captureOrderSchema,
  execute: async (apiClient, input) => {
    const parsed = captureOrderSchema.parse(input);
    const result = await apiClient.captureOrder(parsed);
    return JSON.stringify(result, null, 2);
  },
};

// ─── Create Refund ───────────────────────────────────────────────────────────

const refundAmountSchema = z
  .object({
    value: z
      .number()
      .int()
      .positive()
      .describe('Refund amount in smallest currency unit (e.g., paise). Example: 50000 for ₹500'),
    currency: z
      .string()
      .describe('ISO 4217 currency code. Example: "INR"'),
  })
  .strict();

export const createRefundSchema = z
  .object({
    order_id: z
      .string()
      .describe('The Pine Labs order ID to refund. Example: "v1-4405071524-aa-qlAtAf"'),
    merchant_refund_reference: z
      .string()
      .min(1)
      .max(50)
      .describe('Unique merchant-side reference for this refund. Example: "refund_12345"'),
    refund_amount: refundAmountSchema.describe('Amount to refund (cannot exceed original order amount)'),
    notes: z
      .string()
      .nullable()
      .optional()
      .describe('Optional note for this refund. Example: "Customer requested refund"'),
  })
  .strict();

export type CreateRefundInput = z.infer<typeof createRefundSchema>;

export const createRefundTool: ToolDefinition = {
  name: 'createRefund',
  description:
    'Initiate a refund for a completed Pine Labs payment order. Specify the order ID, a unique refund reference, and the amount to refund. Returns the refund details including refund_id and status.',
  parameters: createRefundSchema,
  execute: async (apiClient, input) => {
    const parsed = createRefundSchema.parse(input);
    const result = await apiClient.createRefund(parsed);
    return JSON.stringify(result, null, 2);
  },
};

// ─── Get All Refunds ─────────────────────────────────────────────────────────

export const getAllRefundsSchema = z
  .object({
    order_id: z
      .string()
      .describe('The Pine Labs order ID to list refunds for. Example: "v1-4405071524-aa-qlAtAf"'),
  })
  .strict();

export type GetAllRefundsInput = z.infer<typeof getAllRefundsSchema>;

export const getAllRefundsTool: ToolDefinition = {
  name: 'getAllRefunds',
  description:
    'List all refunds for a Pine Labs payment order. Returns an array of refund records, each with refund_id, status, amount, and timestamp.',
  parameters: getAllRefundsSchema,
  execute: async (apiClient, input) => {
    const parsed = getAllRefundsSchema.parse(input);
    const result = await apiClient.getAllRefunds(parsed);
    return JSON.stringify(result, null, 2);
  },
};

// ─── Get Refund ──────────────────────────────────────────────────────────────

export const getRefundSchema = z
  .object({
    order_id: z
      .string()
      .describe('The Pine Labs order ID the refund belongs to. Example: "v1-4405071524-aa-qlAtAf"'),
    refund_id: z
      .string()
      .describe('The specific refund ID to retrieve. Example: "refund_abc123"'),
  })
  .strict();

export type GetRefundInput = z.infer<typeof getRefundSchema>;

export const getRefundTool: ToolDefinition = {
  name: 'getRefund',
  description:
    'Retrieve details of a specific refund for a Pine Labs order. Returns refund status, amount, merchant reference, and timestamps.',
  parameters: getRefundSchema,
  execute: async (apiClient, input) => {
    const parsed = getRefundSchema.parse(input);
    const result = await apiClient.getRefund(parsed);
    return JSON.stringify(result, null, 2);
  },
};

// ─── Registry ────────────────────────────────────────────────────────────────

/**
 * Registry of all available tool definitions.
 * Framework adapters (OpenAI, LangChain, AI SDK) pick these up automatically.
 */
export const allToolDefinitions: readonly ToolDefinition[] = [
  createOrderTool,
  getOrderTool,
  cancelOrderTool,
  captureOrderTool,
  createRefundTool,
  getAllRefundsTool,
  getRefundTool,
];
