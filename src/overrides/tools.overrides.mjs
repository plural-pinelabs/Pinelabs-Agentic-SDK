/**
 * Hand-tuned overrides for codegen'd tools.
 *
 * The generator (`portal/scripts/generate-agent-toolkit.mjs`) reads this
 * file at codegen time and merges its values into
 * `src/generated/tools.generated.ts`. Use it to:
 *   - Skip operations that shouldn't become LLM tools (auth, internal).
 *   - Rename tools (operationId → friendlier camelCase).
 *   - Tighten LLM-facing descriptions when OpenAPI text is too terse.
 *
 * The generator is plain JS, so this file is consumed via dynamic import.
 * Keep exports plain values (no TS-only types).
 */

/**
 * Operations to EXCLUDE from the toolkit. These are operations that
 * don't make sense to expose to an LLM (e.g. token generation is
 * handled automatically by the wrapper client).
 */
export const operationDenylist = [
    "generateToken",
];

/**
 * Map an OpenAPI operationId to a different LLM-facing tool name.
 * Default is the operationId itself (camelCase already in the spec).
 */
export const nameOverrides = {
    // Example:
    // getOrderByRef: "getOrderByMerchantReference",
};

/**
 * Override the LLM-facing description for a tool.
 * Keyed by operationId.
 */
export const descriptionOverrides = {
    createOrder:
        "Create a new Pine Labs payment order with an amount and your unique merchant reference. This is the first step in any payment flow — the returned order_id is required to process payments, capture, cancel, or refund the order.",
    getOrder:
        "Retrieve full details of a Pine Labs order by its order_id, including current status, amount, and any payments or refunds attached to it.",
    getOrderByRef:
        "Look up a Pine Labs order using your merchant_order_reference. Use this when you have your own reference and not the Pine Labs order_id.",
    captureOrder:
        "Capture a previously authorized Pine Labs order. Only applicable to orders created with pre-authorization. Returns the updated order with CHARGED status.",
    cancelOrder:
        "Cancel a Pine Labs order that has not yet been captured. Cancelled orders cannot be paid against.",
    createRefund:
        "Initiate a full or partial refund against a captured Pine Labs order. Refund amount cannot exceed the original captured amount.",
    getRefunds:
        "List all refunds that have been initiated against a Pine Labs order.",
};

/**
 * Per-parameter description overrides. Keyed by `${operationId}.${paramName}`.
 * The value replaces the OpenAPI description for that field at codegen time.
 */
export const parameterDescriptionOverrides = {
    // Example:
    // "createOrder.merchant_order_reference":
    //     "Your unique reference for this order. Must be unique per merchant — Pine Labs rejects duplicates with 409. Max 50 chars.",
};
