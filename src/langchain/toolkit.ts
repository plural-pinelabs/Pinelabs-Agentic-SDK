import { DynamicStructuredTool } from "@langchain/core/tools";
import { Pinelabs, allToolDefinitions } from "../shared/index.js";
import type {
    PinelabsClientOptions,
    ToolDefinition,
} from "../shared/index.js";

/**
 * Pine Labs Agent Toolkit for LangChain.
 *
 * Exposes every Pine Labs operation as a `DynamicStructuredTool`,
 * ready for `AgentExecutor`, `createOpenAIFunctionsAgent`, etc.
 */
export class PinelabsAgentToolkit {
    private readonly client: Pinelabs;
    private readonly toolDefinitions: readonly ToolDefinition[];

    constructor(options: PinelabsClientOptions) {
        this.client = new Pinelabs(options);
        this.toolDefinitions = allToolDefinitions;
    }

    getTools(): DynamicStructuredTool[] {
        return this.toolDefinitions.map(
            (def) =>
                new DynamicStructuredTool({
                    name: def.name,
                    description: def.description,
                    schema: def.parameters,
                    func: async (input: unknown) => def.execute(this.client, input),
                }),
        );
    }
}
