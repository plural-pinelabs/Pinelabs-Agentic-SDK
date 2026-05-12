import type Anthropic from "@anthropic-ai/sdk";
import { zodToJsonSchema } from "zod-to-json-schema";
import { Pinelabs, allToolDefinitions } from "../shared/index.js";
import type {
    PinelabsClientOptions,
    ToolDefinition,
} from "../shared/index.js";

/**
 * Pine Labs Agent Toolkit for Anthropic Claude.
 *
 * Two surfaces, mirroring the OpenAI adapter:
 * - `getTools()` + `handleToolCall()` — for the raw `@anthropic-ai/sdk`
 *   Messages API (`messages.create({ tools, ... })`).
 * - `getAgentTools()` — tool definitions for the
 *   `@anthropic-ai/claude-agent-sdk`. The Agent SDK consumes regular
 *   Messages-API-shaped tool definitions, plus a JSON-stringified
 *   result, so we expose helpers in both shapes.
 *
 * @example
 * ```ts
 * import Anthropic from "@anthropic-ai/sdk";
 * import { PinelabsAgentToolkit, pinelabsEnvironment }
 *   from "@pinelabsonline/agent-toolkit/anthropic";
 *
 * const toolkit = new PinelabsAgentToolkit({
 *     environment: pinelabsEnvironment.UAT,
 *     clientId: process.env.PINELABS_CLIENT_ID!,
 *     clientSecret: process.env.PINELABS_CLIENT_SECRET!,
 * });
 * const anthropic = new Anthropic();
 *
 * const message = await anthropic.messages.create({
 *     model: "claude-3-5-sonnet-latest",
 *     max_tokens: 1024,
 *     tools: toolkit.getTools(),
 *     messages: [{ role: "user", content: "Create an order for Rs. 500" }],
 * });
 *
 * for (const block of message.content) {
 *     if (block.type === "tool_use") {
 *         const result = await toolkit.handleToolCall(block.name, block.input);
 *         // feed `result` back as a tool_result content block on the next turn
 *     }
 * }
 * ```
 */
export class PinelabsAgentToolkit {
    private readonly client: Pinelabs;
    private readonly toolDefinitions: readonly ToolDefinition[];

    constructor(options: PinelabsClientOptions) {
        this.client = new Pinelabs(options);
        this.toolDefinitions = allToolDefinitions;
    }

    // ─── Anthropic Messages API ────────────────────────────────────────

    /**
     * Tools formatted for `messages.create({ tools })`.
     * Returns `Anthropic.Tool[]` — `{ name, description, input_schema }`.
     */
    getTools(): Anthropic.Tool[] {
        return this.toolDefinitions.map((def) => ({
            name: def.name,
            description: def.description,
            input_schema: zodToJsonSchema(def.parameters) as Anthropic.Tool["input_schema"],
        }));
    }

    /**
     * Execute a `tool_use` block from a Claude response.
     * Returns a JSON string suitable for a `tool_result` content block.
     */
    async handleToolCall(name: string, input: unknown): Promise<string> {
        const def = this.toolDefinitions.find((d) => d.name === name);
        if (!def) throw new Error(`Unknown Pine Labs tool: ${name}`);
        return def.execute(this.client, def.parameters.parse(input));
    }

    // ─── Claude Agent SDK ──────────────────────────────────────────────

    /**
     * Tools formatted for `@anthropic-ai/claude-agent-sdk`.
     *
     * The Agent SDK expects MCP-style tool descriptors with JSON Schema
     * `inputSchema` and an async `handler(input) -> string` that returns
     * the result content. This wraps each ToolDefinition accordingly.
     */
    getAgentTools(): Array<{
        name: string;
        description: string;
        inputSchema: Record<string, unknown>;
        handler: (input: unknown) => Promise<string>;
    }> {
        return this.toolDefinitions.map((def) => ({
            name: def.name,
            description: def.description,
            inputSchema: zodToJsonSchema(def.parameters) as Record<string, unknown>,
            handler: async (input: unknown) =>
                def.execute(this.client, def.parameters.parse(input)),
        }));
    }
}
