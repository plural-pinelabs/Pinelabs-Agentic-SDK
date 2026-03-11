import type { Tool } from 'ai';
import {
  PinelabsApiClient,
  allToolDefinitions,
} from '../shared/index.js';
import type { PinelabsEnvironment, ToolDefinition } from '../shared/index.js';

/**
 * Pinelabs Agent Toolkit for Vercel AI SDK.
 *
 * Provides Pine Labs payment tools compatible with Vercel's `ai` package
 * (`generateText`, `streamText`, etc.).
 *
 * @example
 * ```ts
 * import { generateText } from 'ai';
 * import { openai } from '@ai-sdk/openai';
 * import { PinelabsAgentToolkit, pinelabsEnvironment } from '@pinelabsonline/agent-toolkit/ai-sdk';
 *
 * const pinelabs = new PinelabsAgentToolkit(
 *   pinelabsEnvironment.UAT,
 *   process.env.PINE_CLIENT_ID!,
 *   process.env.PINE_CLIENT_SECRET!
 * );
 *
 * const result = await generateText({
 *   model: openai('gpt-4o'),
 *   tools: pinelabs.getTools(),
 *   prompt: 'Create an order for Rs. 500',
 * });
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
  getTools(): Record<string, Tool<any, any>> {
    const tools: Record<string, Tool<any, any>> = {};

    for (const def of this.toolDefinitions) {
      // Cast required: ToolDefinition uses ZodObject<any> which TypeScript
      // cannot narrow to a specific INPUT type for the overload resolution.
      tools[def.name] = {
        description: def.description,
        inputSchema: def.parameters,
        execute: async (input: unknown) => {
          const result = await def.execute(this.apiClient, input);
          // Vercel AI SDK expects an object result, not a raw string
          return JSON.parse(result) as unknown;
        },
      } as Tool<any, any>;
    }

    return tools;
  }
}
