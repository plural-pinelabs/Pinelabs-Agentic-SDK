import { tool } from '@openai/agents';
import type { FunctionTool } from '@openai/agents';
import type { ChatCompletionTool } from 'openai/resources/chat/completions';
import { zodToJsonSchema } from 'zod-to-json-schema';
import {
  PinelabsApiClient,
  allToolDefinitions,
  pinelabsEnvironment,
} from '../shared/index.js';
import type { PinelabsEnvironment, ToolDefinition } from '../shared/index.js';

/**
 * Pinelabs Agent Toolkit for OpenAI.
 *
 * Provides Pine Labs payment tools in formats compatible with:
 * - **OpenAI Agents SDK** (`getAgentTools()`) — returns `FunctionTool[]`
 * - **OpenAI Chat Completions API** (`getTools()` + `handleToolCall()`) — returns `ChatCompletionTool[]`
 *
 * @example
 * ```ts
 * import { Agent, run } from '@openai/agents';
 * import { PinelabsAgentToolkit, pinelabsEnvironment } from '@pinelabsonline/agent-toolkit/openai';
 *
 * const pinelabs = new PinelabsAgentToolkit(
 *   pinelabsEnvironment.UAT,
 *   process.env.PINE_CLIENT_ID!,
 *   process.env.PINE_CLIENT_SECRET!
 * );
 *
 * const agent = new Agent({
 *   name: 'Payment Agent',
 *   instructions: 'You are a helpful payment assistant.',
 *   model: 'gpt-4o',
 *   tools: pinelabs.getAgentTools(),
 * });
 *
 * const result = await run(agent, 'Create an order for Rs. 500');
 * ```
 */
export class PinelabsAgentToolkit {
  private readonly apiClient: PinelabsApiClient;
  private readonly toolDefinitions: readonly ToolDefinition[];

  constructor(
    environment: PinelabsEnvironment,
    clientId: string,
    clientSecret: string
  ) {
    this.apiClient = new PinelabsApiClient(environment, clientId, clientSecret);
    this.toolDefinitions = allToolDefinitions;
  }

  // ─── OpenAI Agents SDK ─────────────────────────────────────────────────

  /**
   * Get tools formatted for the OpenAI Agents SDK.
   * Returns an array of `FunctionTool` objects created with `tool()` from `@openai/agents`.
   *
   * Usage:
   * ```ts
   * const agent = new Agent({
   *   tools: pinelabs.getAgentTools(),
   * });
   * ```
   */
  getAgentTools(): FunctionTool<any, any, any>[] {
    return this.toolDefinitions.map((def) =>
      tool({
        name: def.name,
        description: def.description,
        parameters: def.parameters,
        execute: async (input: unknown) => {
          return def.execute(this.apiClient, input);
        },
      })
    );
  }

  // ─── OpenAI Chat Completions API ───────────────────────────────────────

  /**
   * Get tools formatted for the OpenAI Chat Completions API.
   * Returns `ChatCompletionTool[]` for use with `openai.chat.completions.create()`.
   *
   * Usage:
   * ```ts
   * const response = await openai.chat.completions.create({
   *   model: 'gpt-4o',
   *   tools: pinelabs.getTools(),
   *   messages: [...],
   * });
   * ```
   */
  getTools(): ChatCompletionTool[] {
    return this.toolDefinitions.map((def) => ({
      type: 'function' as const,
      function: {
        name: def.name,
        description: def.description,
        parameters: zodToJsonSchema(def.parameters) as Record<string, unknown>,
      },
    }));
  }

  /**
   * Execute a tool call from the Chat Completions API response.
   *
   * Usage:
   * ```ts
   * for (const toolCall of message.tool_calls) {
   *   const result = await pinelabs.handleToolCall(
   *     toolCall.function.name,
   *     JSON.parse(toolCall.function.arguments)
   *   );
   * }
   * ```
   */
  async handleToolCall(name: string, args: unknown): Promise<string> {
    const def = this.toolDefinitions.find((d) => d.name === name);
    if (!def) {
      throw new Error(`Unknown tool: ${name}`);
    }

    const parsed = def.parameters.parse(args);
    return def.execute(this.apiClient, parsed);
  }
}
