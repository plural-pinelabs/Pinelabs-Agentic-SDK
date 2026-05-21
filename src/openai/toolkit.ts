import type { FunctionTool } from "@openai/agents";
import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { zodToJsonSchema } from "zod-to-json-schema";
import { Pinelabs, allToolDefinitions } from "../shared/index.js";
import type {
    PinelabsClientOptions,
    ToolDefinition,
} from "../shared/index.js";

/**
 * Pine Labs Agent Toolkit for OpenAI.
 *
 * Exposes Pine Labs payment APIs in two formats:
 * - `getAgentTools()` — `FunctionTool[]` for the OpenAI Agents SDK.
 * - `getTools()` + `handleToolCall()` — for the Chat Completions API.
 *
 * @example
 * ```ts
 * import { Agent, run } from "@openai/agents";
 * import { PinelabsAgentToolkit, pinelabsEnvironment }
 *   from "@pinelabsonline/agent-toolkit/openai";
 *
 * const toolkit = new PinelabsAgentToolkit({
 *     environment: pinelabsEnvironment.UAT,
 *     clientId: process.env.PINELABS_CLIENT_ID!,
 *     clientSecret: process.env.PINELABS_CLIENT_SECRET!,
 * });
 *
 * const agent = new Agent({
 *     name: "Payment Agent",
 *     instructions: "Help the user manage Pine Labs payments.",
 *     model: "gpt-4o",
 *     tools: toolkit.getAgentTools(),
 * });
 * await run(agent, "Create an order for Rs. 500");
 * ```
 */
export class PinelabsAgentToolkit {
    private readonly client: Pinelabs;
    private readonly toolDefinitions: readonly ToolDefinition[];

    constructor(options: PinelabsClientOptions) {
        this.client = new Pinelabs(options);
        this.toolDefinitions = allToolDefinitions;
    }

    // ─── OpenAI Agents SDK ─────────────────────────────────────────────
    //
    // `@openai/agents` is loaded lazily so consumers who only use the Chat
    // Completions path (`getTools()` / `handleToolCall()`) do not need to
    // install it. The peer range is pinned to versions that accept zod 3.

    async getAgentTools(): Promise<FunctionTool<any, any, any>[]> {
        const { tool } = await import("@openai/agents");
        return this.toolDefinitions.map((def) =>
            tool({
                name: def.name,
                description: def.description,
                parameters: def.parameters,
                execute: async (input: unknown) => def.execute(this.client, input),
            }),
        );
    }

    // ─── OpenAI Chat Completions API ───────────────────────────────────

    getTools(): ChatCompletionTool[] {
        return this.toolDefinitions.map((def) => ({
            type: "function" as const,
            function: {
                name: def.name,
                description: def.description,
                parameters: zodToJsonSchema(def.parameters) as Record<string, unknown>,
            },
        }));
    }

    async handleToolCall(name: string, args: unknown): Promise<string> {
        const def = this.toolDefinitions.find((d) => d.name === name);
        if (!def) throw new Error(`Unknown Pine Labs tool: ${name}`);
        return def.execute(this.client, def.parameters.parse(args));
    }
}
