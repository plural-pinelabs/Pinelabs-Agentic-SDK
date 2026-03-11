import { describe, it, expect, vi } from 'vitest';
import { PinelabsAgentToolkit } from '../toolkit.js';
import { pinelabsEnvironment } from '../../shared/index.js';

// Mock fetch globally so the API client doesn't make real requests
vi.stubGlobal('fetch', vi.fn());
vi.stubGlobal('crypto', { randomUUID: () => 'test-uuid' });

describe('PinelabsAgentToolkit (Vercel AI SDK)', () => {
  const toolkit = new PinelabsAgentToolkit(
    pinelabsEnvironment.UAT,
    'test-client-id',
    'test-client-secret'
  );

  describe('getTools()', () => {
    it('should return a non-empty record of tools', () => {
      const tools = toolkit.getTools();
      expect(typeof tools).toBe('object');
      expect(Object.keys(tools).length).toBeGreaterThan(0);
    });

    it('should include createOrder tool', () => {
      const tools = toolkit.getTools();
      expect(tools['createOrder']).toBeDefined();
    });

    it('should have correct Vercel AI SDK tool structure', () => {
      const tools = toolkit.getTools();
      const createOrder = tools['createOrder'];

      expect(createOrder).toBeDefined();
      // Vercel AI SDK v6 tools expose description and inputSchema (not parameters)
      expect(typeof createOrder.description).toBe('string');
      expect(createOrder.description.length).toBeGreaterThan(0);
      expect(createOrder.inputSchema).toBeDefined();
    });

    it('should expose execute function on each tool', () => {
      const tools = toolkit.getTools();
      for (const [, t] of Object.entries(tools)) {
        expect(typeof t.execute).toBe('function');
      }
    });

    it('should have Zod schema as inputSchema', () => {
      const tools = toolkit.getTools();
      const createOrder = tools['createOrder'];
      // Zod schema objects have a _def property
      expect((createOrder.inputSchema as any)._def).toBeDefined();
    });
  });
});
