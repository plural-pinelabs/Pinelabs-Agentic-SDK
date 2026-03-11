import { describe, it, expect, vi } from 'vitest';
import { PinelabsAgentToolkit } from '../toolkit.js';
import { pinelabsEnvironment } from '../../shared/index.js';

// Mock fetch globally so the API client doesn't make real requests
vi.stubGlobal('fetch', vi.fn());
vi.stubGlobal('crypto', { randomUUID: () => 'test-uuid' });

describe('PinelabsAgentToolkit', () => {
  const toolkit = new PinelabsAgentToolkit(
    pinelabsEnvironment.UAT,
    'test-client-id',
    'test-client-secret'
  );

  describe('getAgentTools()', () => {
    it('should return an array of tools', () => {
      const tools = toolkit.getAgentTools();
      expect(Array.isArray(tools)).toBe(true);
      expect(tools.length).toBeGreaterThan(0);
    });

    it('should include createOrder tool', () => {
      const tools = toolkit.getAgentTools();
      const createOrder = tools.find((t) => t.name === 'createOrder');
      expect(createOrder).toBeDefined();
    });

    it('should have correct tool structure', () => {
      const tools = toolkit.getAgentTools();
      const createOrder = tools.find((t) => t.name === 'createOrder');

      expect(createOrder).toBeDefined();
      expect(createOrder!.type).toBe('function');
      expect(createOrder!.name).toBe('createOrder');
      expect(typeof createOrder!.description).toBe('string');
      expect(createOrder!.description.length).toBeGreaterThan(0);
    });
  });

  describe('getTools()', () => {
    it('should return ChatCompletionTool[] format', () => {
      const tools = toolkit.getTools();
      expect(Array.isArray(tools)).toBe(true);
      expect(tools.length).toBeGreaterThan(0);
    });

    it('should have correct ChatCompletionTool structure', () => {
      const tools = toolkit.getTools();
      const createOrder = tools.find(
        (t) => t.function.name === 'createOrder'
      );

      expect(createOrder).toBeDefined();
      expect(createOrder!.type).toBe('function');
      expect(createOrder!.function.name).toBe('createOrder');
      expect(typeof createOrder!.function.description).toBe('string');
      expect(createOrder!.function.parameters).toBeDefined();
      expect(typeof createOrder!.function.parameters).toBe('object');
    });

    it('should include required properties in JSON schema', () => {
      const tools = toolkit.getTools();
      const createOrder = tools.find(
        (t) => t.function.name === 'createOrder'
      );
      const params = createOrder!.function.parameters as Record<string, any>;

      // Should be a JSON Schema object
      expect(params.type).toBe('object');
      // Should have required fields
      expect(params.required).toContain('merchant_order_reference');
      expect(params.required).toContain('order_amount');
      // Should have properties
      expect(params.properties).toBeDefined();
      expect(params.properties.merchant_order_reference).toBeDefined();
      expect(params.properties.order_amount).toBeDefined();
    });
  });

  describe('handleToolCall()', () => {
    it('should throw on unknown tool name', async () => {
      await expect(
        toolkit.handleToolCall('nonExistentTool', {})
      ).rejects.toThrow('Unknown tool: nonExistentTool');
    });

    it('should throw ZodError when required args are missing', async () => {
      // createOrder requires merchant_order_reference and order_amount
      await expect(
        toolkit.handleToolCall('createOrder', {})
      ).rejects.toThrow();
    });
  });
});
