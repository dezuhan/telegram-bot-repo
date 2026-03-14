import { Agent, createAgent } from './agent.js';
import { defaultTools } from '../tools/index.js';
import { getMessages, saveMessage, saveGenerationParams } from '../database/db.js';
import { config } from '../config/index.js';

const agents = new Map<number, Agent>();
const openRouterKey = process.env.OPENROUTER_API_KEY;

export function getAgentForChat(chatId: number): Agent {
  if (!agents.has(chatId)) {
    console.log(`[Manager] Creating new agent instance for chat ${chatId}`);
    const agent = createAgent({
      apiKey: openRouterKey || 'not-needed',
      serverURL: process.env.AI_PROVIDER === 'local' ? (process.env.LOCAL_MODEL_URL) : undefined,
      model: process.env.AI_PROVIDER === 'local' ? (process.env.OL_MODEL) : config.model,
      instructions: config.instructions,
      tools: defaultTools,
      maxSteps: config.maxSteps,
    });

    // Load previously saved history for this chat
    const history = getMessages(chatId);
    if (history.length > 0) {
      agent.loadHistory(history);
      console.log(`[Chat ${chatId}] Loaded ${history.length} messages from memory.`);
    }

    // Automatically save new messages into the SQLite db
    agent.on('message:user', (msg) => {
      (agent as any).messages.push(msg); // Reach into history
      saveMessage(chatId, msg);
    });
    agent.on('message:assistant', (msg) => {
      (agent as any).messages.push(msg);
      saveMessage(chatId, msg);
    });

    // Handle Generation stats fetching (OpenRouter only)
    agent.on('generation:id', (id: string) => {
      if (process.env.AI_PROVIDER === 'local') return;

      // Wait 10 seconds for the stats to be populated in OpenRouter's DB, then fetch and save
      setTimeout(async () => {
        try {
          const req = await fetch(`https://openrouter.ai/api/v1/generation?id=${id}`, {
            headers: { 'Authorization': `Bearer ${openRouterKey}` }
          });
          const res = await req.json();
          if (res.data) {
            saveGenerationParams(chatId, res.data);
            console.log(`[Chat ${chatId}] Successfully saved generation stats for ${id}!`);
          }
        } catch (err: any) {
          console.error(`[Chat ${chatId}] Failed to fetch generation info:`, err.message);
        }
      }, 10000);
    });

    // Hook into agent events for debugging tool usage
    agent.on('tool:call', (name: string, args: any) => {
      console.log(`[Chat ${chatId}] 🔧 Tool used: ${name}`, args);
    });

    agent.on('error', (err: any) => {
      console.error(`[Chat ${chatId}] ❌ Agent Error: ${err.message}`);
    });

    agents.set(chatId, agent);
  }
  return agents.get(chatId)!;
}
