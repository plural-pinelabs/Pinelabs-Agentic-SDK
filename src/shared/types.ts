/**
 * Core types for the Pinelabs Agent Toolkit.
 */

/**
 * Pinelabs API environment base URLs.
 */
export const pinelabsEnvironment = {
  UAT: 'https://pluraluat.v2.pinepg.in',
  PRODUCTION: 'https://api.pluralpay.in',
} as const;

export type PinelabsEnvironment =
  (typeof pinelabsEnvironment)[keyof typeof pinelabsEnvironment];

// ─── Auth ────────────────────────────────────────────────────────────────────

/**
 * Response from the Generate Token API.
 * POST /api/auth/v1/token
 */
export interface TokenResponse {
  access_token: string;
  expires_at: string;
}

// ─── Orders ──────────────────────────────────────────────────────────────────

/**
 * Amount object used across orders and refunds.
 */
export interface OrderAmount {
  /** Amount in smallest currency unit (e.g., paise for INR). */
  value: number;
  /** ISO 4217 currency code. */
  currency: string;
}

/**
 * Allowed payment method types.
 */
export type PaymentMethod =
  | 'CARD'
  | 'UPI'
  | 'NETBANKING'
  | 'POINTS'
  | 'WALLET'
  | 'CREDIT_EMI'
  | 'DEBIT_EMI';

/**
 * Customer details within purchase_details.
 */
export interface CustomerDetails {
  email_id?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  customer_id?: string | null;
  mobile_number?: string | null;
  country_code?: string | null;
}

/**
 * Address details for shipping or billing.
 */
export interface AddressDetails {
  address1?: string | null;
  address2?: string | null;
  address3?: string | null;
  pincode?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
}

/**
 * Purchase details containing customer, shipping, and billing info.
 */
export interface PurchaseDetails {
  customer?: CustomerDetails | null;
  shipping_address?: AddressDetails | null;
  billing_address?: AddressDetails | null;
}

/**
 * Split settlement info for an order.
 */
export interface SplitInfo {
  sub_merchant_id?: string | null;
  split_amount?: OrderAmount | null;
}

/**
 * Parameters for the Create Order API.
 * POST /api/pay/v1/orders
 */
export interface CreateOrderParams {
  /** Unique identifier for the order (1-50 chars, A-Za-z0-9, -, _). */
  merchant_order_reference: string;
  /** Transaction amount details. */
  order_amount: OrderAmount;
  /** Whether pre-authorization is required. Defaults to false. */
  pre_auth?: boolean | null;
  /** Payment methods to offer (e.g., CARD, UPI, NETBANKING). */
  allowed_payment_methods?: PaymentMethod[] | null;
  /** Note to show against the order. */
  notes?: string | null;
  /** Redirect URL for success (or both success/failure if failure_callback_url not set). */
  callback_url?: string | null;
  /** Customer, shipping, and billing details. */
  purchase_details?: PurchaseDetails | null;
  /** Redirect URL specifically for failed transactions. */
  failure_callback_url?: string | null;
  /** Split settlement information. */
  split_info?: SplitInfo | null;
  /** Whether this is a MCC transaction ("true" or "false"). */
  is_mcc_transaction?: string | null;
  /** Base amount in INR for MCC transactions. */
  base_amount?: OrderAmount | null;
}

/**
 * Response from the Create Order API.
 */
export interface CreateOrderResponse {
  data: {
    order_id: string;
    merchant_order_reference: string;
    type: string;
    status: string;
    merchant_id: string;
    order_amount: OrderAmount;
    pre_auth: boolean;
    allowed_payment_methods: string[];
    notes?: string;
    callback_url?: string;
    failure_callback_url?: string;
    purchase_details?: PurchaseDetails;
  };
}

// ─── Get Order ───────────────────────────────────────────────────────────────

export interface GetOrderParams {
  order_id: string;
}

export interface GetOrderResponse {
  data: {
    order_id: string;
    merchant_order_reference: string;
    type: string;
    status: string;
    merchant_id: string;
    order_amount: OrderAmount;
    pre_auth: boolean;
    allowed_payment_methods: string[];
    notes?: string;
    callback_url?: string;
    failure_callback_url?: string;
    purchase_details?: PurchaseDetails;
  };
}

// ─── Cancel Order ────────────────────────────────────────────────────────────

export interface CancelOrderParams {
  order_id: string;
}

export interface CancelOrderResponse {
  data: {
    order_id: string;
    status: string;
    merchant_order_reference: string;
  };
}

// ─── Capture Order ───────────────────────────────────────────────────────────

export interface CaptureOrderParams {
  order_id: string;
}

export interface CaptureOrderResponse {
  data: {
    order_id: string;
    status: string;
    merchant_order_reference: string;
    order_amount: OrderAmount;
  };
}

// ─── Refunds ─────────────────────────────────────────────────────────────────

export interface CreateRefundParams {
  order_id: string;
  merchant_refund_reference: string;
  refund_amount: OrderAmount;
  notes?: string | null;
}

export interface RefundData {
  refund_id: string;
  order_id: string;
  merchant_refund_reference: string;
  status: string;
  refund_amount: OrderAmount;
  notes?: string;
  created_at?: string;
}

export interface CreateRefundResponse {
  data: RefundData;
}

export interface GetAllRefundsParams {
  order_id: string;
}

export interface GetAllRefundsResponse {
  data: RefundData[];
}

export interface GetRefundParams {
  order_id: string;
  refund_id: string;
}

export interface GetRefundResponse {
  data: RefundData;
}

// ─── Error ───────────────────────────────────────────────────────────────────

/**
 * Shape of the error response body returned by Pinelabs APIs.
 */
export interface PinelabsErrorResponse {
  error_code: string;
  error_message: string;
  error_details?: Record<string, unknown>;
}

/**
 * Error thrown by PinelabsApiClient for non-2xx API responses.
 * Use `instanceof PinelabsApiError` to distinguish API errors from network errors.
 */
export class PinelabsApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly method: string,
    public readonly path: string
  ) {
    super(`Pinelabs API error (HTTP ${statusCode} ${method} ${path})`);
    this.name = 'PinelabsApiError';
  }
}
