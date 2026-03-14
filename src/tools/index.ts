import { tool } from '@openrouter/sdk';
import { z } from 'zod';

// A simple tool that returns the current time
export const timeTool = tool({
  name: 'get_time',
  description: 'Get the current time in a human-readable format',
  inputSchema: z.object({}),
  execute: async () => {
    return new Date().toLocaleString();
  },
});

// A simple tool for calculations
export const calculatorTool = tool({
  name: 'calculate',
  description: 'Perform basic math operations',
  inputSchema: z.object({
    expression: z.string().describe('The expression to calculate (e.g., "2 + 2")'),
  }),
  execute: async ({ expression }) => {
    try {
      // In a real app, use a safer math library instead of eval
      // Removing potentially dangerous characters
      const sanitized = expression.replace(/[^0-9+\-*/().\s]/g, '');
      const result = eval(sanitized);
      return `The result is ${result}`;
    } catch (err) {
      return `Error calculating expression: ${err}`;
    }
  },
});

export const defaultTools = [timeTool, calculatorTool];
