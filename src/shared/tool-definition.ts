import type { z } from "zod";
import type { Pinelabs } from "./client.js";

/**
 * A framework-agnostic tool definition. Each framework adapter
 * (openai, langchain, ai-sdk, anthropic) converts these into a
 * framework-specific tool format.
 *
 * Generated entries live in `src/generated/tools.generated.ts`;
 * hand-tuned descriptions live in `src/overrides/tools.overrides.ts`
 * and are merged at codegen time.
 */
export interface ToolDefinition {
    /** Function name surfaced to the LLM (camelCase). */
    name: string;
    /** Description shown to the LLM — informs when to call this tool. */
    description: string;
    /** Zod schema describing the tool's input. Must use `.strict()`. */
    parameters: z.ZodObject<any>;
    /** Source operationId from the OpenAPI spec. */
    operationId: string;
    /** OpenAPI tag (used for the SDK sub-client, e.g. "orders"). */
    tag: string;
    /** HTTP method (informational). */
    method: string;
    /** HTTP path template (informational). */
    path: string;
    /** Path parameter names. */
    pathParams: readonly string[];
    /** Query parameter names. */
    queryParams: readonly string[];
    /** Whether the operation has a request body. */
    hasBody: boolean;
    /** Execute the tool against the Pine Labs SDK. Returns a JSON string. */
    execute: (client: Pinelabs, input: unknown) => Promise<string>;
}
