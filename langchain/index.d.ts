import { DynamicStructuredTool } from '@langchain/core/tools';

/**
 * Core types for the Pinelabs Agent Toolkit.
 */
/**
 * Pinelabs API environment base URLs.
 */
declare const pinelabsEnvironment: {
    readonly UAT: "https://pluraluat.v2.pinepg.in";
    readonly PRODUCTION: "https://api.pluralpay.in";
};
type PinelabsEnvironment = (typeof pinelabsEnvironment)[keyof typeof pinelabsEnvironment];
/**
 * Amount object used across orders and refunds.
 */
interface OrderAmount {
    /** Amount in smallest currency unit (e.g., paise for INR). */
    value: number;
    /** ISO 4217 currency code. */
    currency: string;
}
/**
 * Allowed payment method types.
 */
type PaymentMethod = 'CARD' | 'UPI' | 'NETBANKING' | 'POINTS' | 'WALLET' | 'CREDIT_EMI' | 'DEBIT_EMI';
/**
 * Customer details within purchase_details.
 */
interface CustomerDetails {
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
interface AddressDetails {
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
interface PurchaseDetails {
    customer?: CustomerDetails | null;
    shipping_address?: AddressDetails | null;
    billing_address?: AddressDetails | null;
}
/**
 * Split settlement info for an order.
 */
interface SplitInfo {
    sub_merchant_id?: string | null;
    split_amount?: OrderAmount | null;
}
/**
 * Parameters for the Create Order API.
 * POST /api/pay/v1/orders
 */
interface CreateOrderParams {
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
interface CreateOrderResponse {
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

/**
 * Pinelabs Agent Toolkit for LangChain.
 *
 * Provides Pine Labs payment tools as `DynamicStructuredTool` objects
 * compatible with LangChain agents and chains.
 *
 * @example
 * ```ts
 * import { ChatOpenAI } from '@langchain/openai';
 * import { AgentExecutor, createOpenAIFunctionsAgent } from 'langchain/agents';
 * import { PinelabsAgentToolkit, pinelabsEnvironment } from '@pinelabsonline/agent-toolkit/langchain';
 *
 * const pinelabs = new PinelabsAgentToolkit(
 *   pinelabsEnvironment.UAT,
 *   process.env.PINE_CLIENT_ID!,
 *   process.env.PINE_CLIENT_SECRET!
 * );
 *
 * const llm = new ChatOpenAI({ model: 'gpt-4o' });
 * const agent = await createOpenAIFunctionsAgent({ llm, tools: pinelabs.getTools(), prompt });
 * const executor = new AgentExecutor({ agent, tools: pinelabs.getTools() });
 *
 * const result = await executor.invoke({ input: 'Create an order for Rs. 500' });
 * ```
 */
declare class PinelabsAgentToolkit {
    private readonly apiClient;
    private readonly toolDefinitions;
    constructor(environment: PinelabsEnvironment, clientId: string, clientSecret: string);
    /**
     * Get tools formatted for LangChain agents.
     * Returns an array of `DynamicStructuredTool` objects.
     *
     * Usage:
     * ```ts
     * const executor = new AgentExecutor({
     *   agent,
     *   tools: pinelabs.getTools(),
     * });
     * ```
     */
    getTools(): DynamicStructuredTool[];
}

export { type CreateOrderParams, type CreateOrderResponse, type OrderAmount, type PaymentMethod, PinelabsAgentToolkit, type PinelabsEnvironment, pinelabsEnvironment };
