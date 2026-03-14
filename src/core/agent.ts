import { OpenRouter, tool, stepCountIs } from '@openrouter/sdk';
import type { Tool, StreamableOutputItem } from '@openrouter/sdk';
import { Ollama } from 'ollama';
import { EventEmitter } from 'eventemitter3';
import { z } from 'zod';

// Message types
export interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
  imageUrl?: string;
}

// Agent events for hooks
export interface AgentEvents {
  'message:user': (message: Message) => void;
  'message:assistant': (message: Message) => void;
  'message:history': (messages: Message[]) => void;
  'item:update': (item: StreamableOutputItem) => void;
  'stream:start': () => void;
  'stream:delta': (delta: string, accumulated: string) => void;
  'stream:end': (fullText: string) => void;
  'generation:id': (id: string) => void;
  'tool:call': (name: string, args: unknown) => void;
  'tool:result': (name: string, result: unknown) => void;
  'reasoning:update': (text: string) => void;
  'error': (error: Error) => void;
  'thinking:start': () => void;
  'thinking:end': () => void;
}

// Agent configuration
export interface AgentConfig {
  apiKey: string;
  serverURL?: string;
  model?: string;
  instructions?: string;
  tools?: Tool[];
  maxSteps?: number;
}

export class Agent extends EventEmitter<AgentEvents> {
  private client: OpenRouter;
  private ollama: Ollama;
  private messages: Message[] = [];
  public config: Required<Omit<AgentConfig, 'apiKey' | 'serverURL'>> & { apiKey: string; serverURL?: string };

  constructor(config: AgentConfig) {
    super();
    this.client = new OpenRouter({ 
      apiKey: config.apiKey,
      serverURL: config.serverURL 
    });

    // Initialize Ollama client with the base URL (removing /v1 if present)
    const ollamaUrl = (config.serverURL || 'http://localhost:11434').replace(/\/v1$/, '').replace(/\/$/, '');
    this.ollama = new Ollama({ host: ollamaUrl });

    this.config = {
      apiKey: config.apiKey,
      serverURL: config.serverURL ?? 'https://openrouter.ai/api/v1',
      model: config.model ?? 'openrouter/auto',
      instructions: config.instructions ?? 'You are a helpful assistant.',
      tools: config.tools ?? [],
      maxSteps: config.maxSteps ?? 5,
    };
  }

  getMessages(): Message[] {
    return [...this.messages];
  }

  clearHistory(): void {
    this.messages = [];
  }

  loadHistory(history: Message[]): void {
    this.messages = [...history];
  }

  setInstructions(instructions: string): void {
    this.config.instructions = instructions;
  }

  addTool(newTool: Tool): void {
    this.config.tools.push(newTool);
  }

  // Send a message with streaming
  async send(content: string, imageUrl?: string): Promise<string> {
    const userMessage: Message = { role: 'user', content, imageUrl };
    // DO NOT push here, getAgentForChat in manager.ts handles standard flow
    // or we handle it inside local handlers for cleaner state management.
    // Actually, manager.ts subscribes to 'message:user', so we should emit it.
    this.emit('message:user', userMessage);
    
    console.log(`[Agent] Sending message. Provider: ${process.env.AI_PROVIDER}`);
    
    if (process.env.AI_PROVIDER === 'local') {
      return this.sendLocal();
    }

    this.emit('thinking:start');

    try {
      const result = this.client.callModel({
        model: this.config.model,
        instructions: this.config.instructions,
        input: this.messages.map((m) => {
          if (m.imageUrl) {
            return {
              role: m.role,
              content: [
                { type: 'input_text', text: m.content || 'Analyze this image.' },
                { type: 'input_image', imageUrl: m.imageUrl, detail: 'auto' }
              ]
            } as any;
          }
          return { role: m.role, content: m.content || '' } as any;
        }),
        tools: this.config.tools.length > 0 ? this.config.tools : undefined,
        stopWhen: [stepCountIs(this.config.maxSteps)],
      });

      this.emit('stream:start');
      let fullText = '';

      for await (const item of result.getItemsStream()) {
        this.emit('item:update', item);

        switch (item.type) {
          case 'message':
            const textContent = item.content?.find((c: { type: string }) => c.type === 'output_text');
            if (textContent && 'text' in textContent) {
              const newText = textContent.text;
              if (newText !== fullText) {
                const delta = newText.slice(fullText.length);
                fullText = newText;
                this.emit('stream:delta', delta, fullText);
              }
            }
            break;
          case 'function_call':
            if (item.status === 'completed') {
              this.emit('tool:call', item.name, JSON.parse(item.arguments || '{}'));
            }
            break;
          case 'function_call_output':
            this.emit('tool:result', item.callId, item.output);
            break;
          case 'reasoning':
            const reasoningText = item.content?.find((c: { type: string }) => c.type === 'reasoning_text');
            if (reasoningText && 'text' in reasoningText) {
              this.emit('reasoning:update', reasoningText.text);
            }
            break;
        }
      }

      if (!fullText) {
        fullText = await result.getText();
      }

      this.emit('stream:end', fullText);

      const finalResponse = await result.getResponse();
      if (finalResponse?.id) {
        this.emit('generation:id', finalResponse.id);
      }

      const assistantMessage: Message = { role: 'assistant', content: fullText };
      this.messages.push(assistantMessage);
      this.emit('message:assistant', assistantMessage);

      return fullText;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.emit('error', error);
      throw error;
    } finally {
      this.emit('thinking:end');
    }
  }

  // Send without streaming
  async sendSync(content: string, imageUrl?: string): Promise<string> {
    const userMessage: Message = { role: 'user', content, imageUrl };
    this.emit('message:user', userMessage);

    console.log(`[Agent] Sending sync message. Provider: ${process.env.AI_PROVIDER}`);

    if (process.env.AI_PROVIDER === 'local') {
      return this.sendSyncLocal();
    }

    this.emit('thinking:start');

    try {
      const result = this.client.callModel({
        model: this.config.model,
        instructions: this.config.instructions,
        input: this.messages.map((m) => {
          if (m.imageUrl) {
            return {
              role: m.role,
              content: [
                { type: 'input_text', text: m.content || 'Analyze this image.' },
                { type: 'input_image', imageUrl: m.imageUrl, detail: 'auto' }
              ]
            } as any;
          }
          return { role: m.role, content: m.content || '' } as any;
        }),
        tools: this.config.tools.length > 0 ? this.config.tools : undefined,
        stopWhen: [stepCountIs(this.config.maxSteps)],
      });

      const fullText = await result.getText();

      const finalResponse = await result.getResponse();
      if (finalResponse?.id) {
        this.emit('generation:id', finalResponse.id);
      }

      const assistantMessage: Message = { role: 'assistant', content: fullText };
      this.messages.push(assistantMessage);
      this.emit('message:assistant', assistantMessage);

      return fullText;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.emit('error', error);
      throw error;
    } finally {
      this.emit('thinking:end');
    }
  }

  // --- Local model support (Bypasses OpenRouter SDK for high compatibility with Ollama) ---

  // --- Local model support using official Ollama SDK ---

  private async getBase64FromUrl(url: string): Promise<string> {
    try {
      const response = await fetch(url);
      const buffer = await response.arrayBuffer();
      return Buffer.from(buffer).toString('base64');
    } catch (err) {
      console.error('[Agent] Failed to fetch image for Ollama:', err);
      return '';
    }
  }

  private async getCleanedMessages(): Promise<any[]> {
    const cleaned: any[] = [];
    let lastRole: string | null = null;

    for (const m of this.messages) {
      if (m.role === lastRole) {
        // Skip consecutive messages with the same role (Ollama/Deepseek requirement)
        continue;
      }
      
      if (m.imageUrl) {
        const base64 = await this.getBase64FromUrl(m.imageUrl);
        cleaned.push({
          role: m.role,
          content: m.content || 'Analyze this image.',
          images: base64 ? [base64] : []
        });
      } else {
        cleaned.push({
          role: m.role,
          content: m.content || ''
        });
      }
      lastRole = m.role;
    }

    // Ensure it starts with user if it's not empty
    if (cleaned.length > 0 && cleaned[0].role !== 'user') {
      cleaned.shift();
    }

    return cleaned;
  }

  private async sendLocal(): Promise<string> {
    this.emit('thinking:start');

    try {
      console.log(`[Agent] Preparing local chat with ${this.messages.length} total messages`);
      const messages = [
        { role: 'system', content: this.config.instructions },
        ...await this.getCleanedMessages()
      ];

      const stream = await this.ollama.chat({
        model: this.config.model,
        messages: messages,
        stream: true
      });

      this.emit('stream:start');
      let fullText = '';

      for await (const part of stream) {
        const delta = part.message.content;
        fullText += delta;
        this.emit('stream:delta', delta, fullText);
      }

      this.emit('stream:end', fullText);
      const assistantMessage: Message = { role: 'assistant', content: fullText };
      this.emit('message:assistant', assistantMessage);
      return fullText;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.emit('error', error);
      throw error;
    } finally {
      this.emit('thinking:end');
    }
  }

  private async sendSyncLocal(): Promise<string> {
    this.emit('thinking:start');

    try {
      const messages = [
        { role: 'system', content: this.config.instructions },
        ...await this.getCleanedMessages()
      ];

      const response = await this.ollama.chat({
        model: this.config.model,
        messages: messages,
        stream: false
      });

      const fullText = response.message.content;

      const assistantMessage: Message = { role: 'assistant', content: fullText };
      this.emit('message:assistant', assistantMessage);
      return fullText;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.emit('error', error);
      throw error;
    } finally {
      this.emit('thinking:end');
    }
  }
}

export function createAgent(config: AgentConfig): Agent {
  return new Agent(config);
}
