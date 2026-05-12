import type { Tool } from "ai";
import { Pinelabs, allToolDefinitions } from "../shared/index.js";
import type {
    PinelabsClientOptions,
    ToolDefinition,
} from "../shared/index.js";

/**
 * Pine Labs Agent Toolkit for the Vercel AI SDK.
 *
 * Returns a `Record<name, Tool>` that you can pass directly to
 * `generateText({ tools, ... })` or `streamText({ tools, ... })`.
 */
export class PinelabsAgentToolkit {
    private readonly client: Pinelabs;
    private readonly toolDefinitions: readonly ToolDefinition[];

    constructor(options: PinelabsClientOptions) {
        this.client = new Pinelabs(options);
        this.toolDefinitions = allToolDefinitions;
    }

    getTools(): Record<string, Tool<any, any>> {
        const tools: Record<string, Tool<any, any>> = {};
        for (const def of this.toolDefinitions) {
            tools[def.name] = {
                description: def.description,
                // Vercel AI SDK v4 uses `parameters`; v5+ also accepts it.
                // Cast through unknown because the SDK's generic parameter
                // type can't be narrowed across heterogeneous Zod schemas.
                parameters: def.parameters,
                execute: async (input: unknown) => {
                    const result = await def.execute(this.client, input);
                    return JSON.parse(result) as unknown;
                },
            } as unknown as Tool<any, any>;
        }
        return tools;
    }
}
