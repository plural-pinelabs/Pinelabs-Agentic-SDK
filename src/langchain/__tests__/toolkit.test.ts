import { describe, it, expect, vi } from 'vitest';
import { PinelabsAgentToolkit } from '../toolkit.js';
import { pinelabsEnvironment } from '../../shared/index.js';

// Mock fetch globally so the API client doesn't make real requests
vi.stubGlobal('fetch', vi.fn());
vi.stubGlobal('crypto', { randomUUID: () => 'test-uuid' });

describe('PinelabsAgentToolkit (LangChain)', () => {
  const toolkit = new PinelabsAgentToolkit(
    pinelabsEnvironment.UAT,
    'test-client-id',
    'test-client-secret'
  );

  describe('getTools()', () => {
    it('should return an array of tools', () => {
      const tools = toolkit.getTools();
      expect(Array.isArray(tools)).toBe(true);
      expect(tools.length).toBeGreaterThan(0);
    });

    it('should include createOrder tool', () => {
      const tools = toolkit.getTools();
      const createOrder = tools.find((t) => t.name === 'createOrder');
      expect(createOrder).toBeDefined();
    });

    it('should have correct DynamicStructuredTool structure', () => {
      const tools = toolkit.getTools();
      const createOrder = tools.find((t) => t.name === 'createOrder');

      expect(createOrder).toBeDefined();
      expect(createOrder!.name).toBe('createOrder');
      expect(typeof createOrder!.description).toBe('string');
      expect(createOrder!.description.length).toBeGreaterThan(0);
      // DynamicStructuredTool has a schema property
      expect(createOrder!.schema).toBeDefined();
    });

    it('should return tools with callable func', () => {
      const tools = toolkit.getTools();
      for (const tool of tools) {
        expect(typeof tool.func).toBe('function');
      }
    });

    it('should throw when required args are missing', async () => {
      const tools = toolkit.getTools();
      const createOrder = tools.find((t) => t.name === 'createOrder');
      // LangChain calls func after schema validation; invoking with empty object should throw
      await expect(createOrder!.func({} as any, {} as any)).rejects.toThrow();
    });
  });
});
