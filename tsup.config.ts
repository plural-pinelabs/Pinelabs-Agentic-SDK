import { defineConfig } from "tsup";

const common = {
    format: ["cjs", "esm"] as const,
    dts: true,
    sourcemap: true,
    clean: true,
};

export default defineConfig([
    {
        ...common,
        entry: ["src/openai/index.ts"],
        outDir: "openai",
        external: ["openai", "@openai/agents", "zod", "pinelabs"],
    },
    {
        ...common,
        entry: ["src/langchain/index.ts"],
        outDir: "langchain",
        external: ["@langchain/core", "zod", "pinelabs"],
    },
    {
        ...common,
        entry: ["src/ai-sdk/index.ts"],
        outDir: "ai-sdk",
        external: ["ai", "zod", "pinelabs"],
    },
    {
        ...common,
        entry: ["src/anthropic/index.ts"],
        outDir: "anthropic",
        external: ["@anthropic-ai/sdk", "@anthropic-ai/claude-agent-sdk", "zod", "pinelabs"],
    },
    {
        ...common,
        entry: ["src/shared/index.ts"],
        outDir: "shared",
        external: ["zod", "pinelabs"],
    },
]);
