# Copilot Instructions — @pinelabsonline/agent-toolkit

## Architecture

Multi-entry-point npm package wrapping Pine Labs payment APIs for AI agent frameworks.

```
src/
├── shared/                        ← Framework-agnostic core (touched by EVERY change)
│   ├── types.ts                   ← TypeScript interfaces for request/response types
│   ├── api-client.ts              ← PinelabsApiClient: HTTP client with auto OAuth2 auth
│   ├── tool-definitions.ts        ← Zod schemas + ToolDefinition registry (single source of truth)
│   ├── index.ts                   ← Barrel re-exports
│   └── __tests__/api-client.test.ts
├── openai/                        ← OpenAI Agents SDK + Chat Completions adapter
│   ├── toolkit.ts                 ← PinelabsAgentToolkit class
│   ├── index.ts                   ← Entry point: @pinelabsonline/agent-toolkit/openai
│   └── __tests__/toolkit.test.ts
├── langchain/                     ← (planned) LangChain adapter
└── ai-sdk/                        ← (planned) Vercel AI SDK adapter
```

**Data flow:** Framework adapter (`src/openai/toolkit.ts`) reads from `allToolDefinitions` array (`src/shared/tool-definitions.ts`) → each tool's `execute` calls `PinelabsApiClient` methods (`src/shared/api-client.ts`) → Pine Labs REST API.

**Build outputs** go to **top-level directories** (`openai/`, `shared/`), NOT `dist/`. These are the npm package entry points via `package.json` `exports` field. They are gitignored.

**Key design decision:** `ToolDefinition` is the abstraction boundary. The shared layer defines tools once; each framework adapter converts them into framework-specific formats. Adding a new API tool requires NO changes to framework adapters — they automatically pick up new entries from `allToolDefinitions`.

---

## Adding a New API Tool (e.g., `getOrder`)

Follow these 4 files in order. Use `createOrder` as the reference pattern throughout.

### Step 1 — `src/shared/types.ts`: Add request/response types

```ts
// Add params interface (match the Pine Labs API docs field names exactly)
export interface GetOrderParams {
  order_id: string;
}

// Add response interface
export interface GetOrderResponse {
  data: {
    order_id: string;
    merchant_order_reference: string;
    status: string;
    order_amount: OrderAmount;
    // ... mirror the API response shape
  };
}
```

Reference the API docs at https://developer.pinelabsonline.com/reference for field names and types.

### Step 2 — `src/shared/api-client.ts`: Add the API method

Add a new method to the `PinelabsApiClient` class. Use `this.request<T>()` which handles auth, headers, and 401 retry automatically:

```ts
// ─── Order APIs ──────────────────────────────────────────────────────────

async getOrder(params: GetOrderParams): Promise<GetOrderResponse> {
  return this.request<GetOrderResponse>(
    'GET',
    `/api/pay/v1/orders/${params.order_id}`
  );
}
```

**API path patterns:**
- Auth: `/api/auth/v1/token`
- Orders: `/api/pay/v1/orders` (POST create, GET by ID, PUT cancel/capture)
- Refunds: `/api/pay/v1/orders/{order_id}/refunds`

### Step 3 — `src/shared/tool-definitions.ts`: Add Zod schema + ToolDefinition

**⚠️ CRITICAL — Zod strict-mode rules (required by OpenAI Agents SDK):**
- All optional fields MUST use `.nullable().optional()` — NOT just `.optional()`
- All object schemas MUST use `.strict()` at the end
- Add `.describe()` to every field — these become the LLM's parameter descriptions
- See `createOrderSchema` in the same file for the reference pattern

```ts
export const getOrderSchema = z
  .object({
    order_id: z
      .string()
      .describe('The Pine Labs order ID. Example: "v1-4405071524-aa-qlAtAf"'),
  })
  .strict();

export const getOrderTool: ToolDefinition = {
  name: 'getOrder',
  description:
    'Retrieve details of an existing payment order by its order ID. Returns order status, amount, payment methods, and transaction details.',
  parameters: getOrderSchema,
  execute: async (apiClient, input) => {
    const result = await apiClient.getOrder(input);
    return JSON.stringify(result, null, 2);  // ← MUST return string
  },
};
```

Then register it in the array at the bottom of the file:

```ts
export const allToolDefinitions: readonly ToolDefinition[] = [
  createOrderTool,
  getOrderTool,  // ← add here, framework adapters pick it up automatically
];
```

### Step 4 — `src/shared/index.ts`: Export the new schema

```ts
export {
  createOrderSchema,
  createOrderTool,
  getOrderSchema,     // ← add
  getOrderTool,       // ← add
  allToolDefinitions,
} from './tool-definitions.js';
```

### Step 5 — Add tests

Add API client tests in `src/shared/__tests__/api-client.test.ts`. Follow the existing pattern:

```ts
describe('getOrder', () => {
  beforeEach(() => {
    // Pre-auth mock (required for every API test)
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        access_token: 'test-token',
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
      }),
    });
  });

  it('should get an order by ID', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { order_id: 'order_123', status: 'CREATED' } }),
    });

    const result = await client.getOrder({ order_id: 'order_123' });
    expect(result.data.order_id).toBe('order_123');

    const apiCall = mockFetch.mock.calls[1];
    expect(apiCall[0]).toBe('https://pluraluat.v2.pinepg.in/api/pay/v1/orders/order_123');
    expect(apiCall[1].method).toBe('GET');
  });
});
```

The toolkit tests in `src/openai/__tests__/toolkit.test.ts` auto-validate new tools (they assert `tools.length > 0` and check tool structure), but add a specific test if needed.

### Step 6 — Verify

```bash
npm run lint   # tsc --noEmit — catches type errors
npm test       # vitest — all tests must pass
npm run build  # tsup — must succeed (CJS + ESM + DTS)
```

---

## Adding a New Framework Adapter (e.g., Vercel AI SDK)

### Step 1 — Create the adapter directory

```
src/ai-sdk/
├── toolkit.ts     ← Main adapter class
└── index.ts       ← Barrel export (entry point)
```

### Step 2 — `src/ai-sdk/toolkit.ts`: Implement the adapter

Each adapter reads from `allToolDefinitions` and converts to framework-specific format. Follow the pattern in `src/openai/toolkit.ts`:

```ts
import { tool } from 'ai';  // Vercel AI SDK's tool helper
import {
  PinelabsApiClient,
  allToolDefinitions,
} from '../shared/index.js';
import type { PinelabsEnvironment, ToolDefinition } from '../shared/index.js';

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

  // Convert each ToolDefinition to Vercel AI SDK format
  getTools(): Record<string, ReturnType<typeof tool>> {
    const tools: Record<string, ReturnType<typeof tool>> = {};
    for (const def of this.toolDefinitions) {
      tools[def.name] = tool({
        description: def.description,
        parameters: def.parameters,
        execute: async (input) => {
          const result = await def.execute(this.apiClient, input);
          return JSON.parse(result);  // AI SDK expects object, not string
        },
      });
    }
    return tools;
  }
}
```

### Step 3 — `src/ai-sdk/index.ts`: Create barrel export

```ts
export { PinelabsAgentToolkit } from './toolkit.js';
export { pinelabsEnvironment } from '../shared/index.js';
export type { PinelabsEnvironment } from '../shared/index.js';
```

### Step 4 — Update build config in `tsup.config.ts`

Add a new entry to the `defineConfig` array:

```ts
{
  entry: ['src/ai-sdk/index.ts'],
  outDir: 'ai-sdk',
  format: ['cjs', 'esm'],
  dts: true,
  sourcemap: true,
  clean: true,
  external: ['ai', 'zod'],  // ← framework dep is external
},
```

### Step 5 — Update `package.json`

The `exports` field already has the `./ai-sdk` entry. Add the peer dependency:

```json
"peerDependencies": {
  "ai": ">=3.0.0"
},
"peerDependenciesMeta": {
  "ai": { "optional": true }
},
"devDependencies": {
  "ai": "^3.0.0"
}
```

### Step 6 — Add tests in `src/ai-sdk/__tests__/toolkit.test.ts`

Follow the pattern from `src/openai/__tests__/toolkit.test.ts` — mock `fetch` and `crypto`, instantiate toolkit, verify `getTools()` returns expected shape.

### Step 7 — Verify

```bash
npm install          # install new peer dep
npm run lint && npm test && npm run build
npm pack --dry-run   # verify ai-sdk/ files appear in package
```

---

## API & Auth Details

- **Base URLs:** UAT `https://pluraluat.v2.pinepg.in`, Prod `https://api.pluralpay.in`
- **Auth:** OAuth2 `client_credentials` → `POST {baseUrl}/api/auth/v1/token` → Bearer token
- **Auth is fully automatic:** `PinelabsApiClient` caches tokens and refreshes 60s before expiry. Retries once on 401.
- **Required headers on every request:** `Authorization: Bearer <token>`, `Content-Type: application/json`, `Request-Timestamp` (ISO 8601 UTC), `Request-ID` (UUID v4)
- **API docs:** https://developer.pinelabsonline.com/reference

## Commands

| Command | What it does |
|---------|-------------|
| `npm run build` | tsup build → CJS + ESM + DTS into `openai/`, `shared/` (and future `ai-sdk/`, `langchain/`) |
| `npm test` | vitest run — unit tests in `src/**/__tests__/` |
| `npm run test:watch` | vitest in watch mode |
| `npm run lint` | `tsc --noEmit` — type checking only |
| `npm run clean` | Remove all build output directories |
| `npm pack --dry-run` | Preview which files would be published to npm |

## Key Conventions

- **Tool execute functions MUST return `JSON.stringify(result, null, 2)`** — OpenAI agents expect string results from tools
- **Framework deps are optional peer dependencies** (`openai`, `@openai/agents`, `ai`) — users only install what they need
- **Use `.js` extension in all relative imports** (`from './types.js'`) — required for `NodeNext` module resolution
- **Tests mock `fetch` and `crypto.randomUUID`** globally via `vi.stubGlobal` — see `src/shared/__tests__/api-client.test.ts` for the pattern
- **`ToolDefinition` interface is intentionally non-generic** with `parameters: z.ZodObject<any>` — this avoids TypeScript variance issues when different tool schemas are stored in the same `allToolDefinitions` array
- **Every Zod `.describe()` string matters** — it becomes the LLM's understanding of each parameter. Include examples.
- **Build outputs are gitignored** — `openai/`, `shared/`, `ai-sdk/`, `langchain/` directories at root are build artifacts, not source code
