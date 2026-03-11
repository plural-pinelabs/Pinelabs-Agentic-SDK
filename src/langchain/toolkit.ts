import { DynamicStructuredTool } from '@langchain/core/tools';
import {
  PinelabsApiClient,
  allToolDefinitions,
} from '../shared/index.js';
import type { PinelabsEnvironment, ToolDefinition } from '../shared/index.js';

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
  getTools(): DynamicStructuredTool[] {
    return this.toolDefinitions.map(
      (def) =>
        new DynamicStructuredTool({
          name: def.name,
          description: def.description,
          schema: def.parameters,
          func: async (input: unknown) => {
            return def.execute(this.apiClient, input);
          },
        })
    );
  }
}
