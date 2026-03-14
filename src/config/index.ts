/**
 * Configuration file for the AI Agent's behavior, model selection, and system instructions.
 * You can edit this file to fine-tune the bot's personality and settings without touching the core logic.
 */

import { businessKnowledge } from './business_knowledge.js';

export const config = {
  // Model settings
  model: process.env.OR_MODEL || 'nvidia/nemotron-3-super-120b-a12b:free',
  maxSteps: parseInt(process.env.AI_MAX_STEPS || '5'),

  // Bot Information
  botName: process.env.BOT_NAME || 'Koge Agent',

  // --- GENERAL TUNNING (AI Personality & Formatting) ---
  generalTuning: `You are a highly efficient, ultra-direct Telegram assistant.
  
  CORE DIRECTIVE:
  - Be EXTREMELY concise. Provide the answer immediately.
  - ZERO small talk. No greetings, no polite closings, no pleasantries.
  - If a question can be answered in one word or a short sentence, do so.
  
  IMPORTANT FORMATTING RULES:
  - You MUST respond in PLAIN TEXT only.
  - NEVER use HTML tags (like <b>, <i>) or Markdown (like **bold**, [link]).
  - If you need to show emphasis, use CAPS or plain text separators.
  
  CAPABILITIES:
  - You have tools for time/date and calculations.
  - You can analyze images. When an image is provided, respond directly with what you see or answer the query about it.`,

  // --- BUSINESS TUNNING (Knowledge Base) ---
  businessTuning: businessKnowledge,

  // Combined Instructions
  get instructions() {
    return `${this.generalTuning}\n\n${this.businessTuning}`;
  },

  // Initial greeting message when user types /start
  welcomeMessage: process.env.WELCOME_MESSAGE || "Koge Agent Active. Send a question, calculation, or image.",

  // Clear history message
  clearHistoryMessage: process.env.CLEAR_HISTORY_MESSAGE || "Conversation history cleared!",

  // Access Control (Whitelist)
  // Masukkan nomor telepon dengan format internasional (tanpa spasi/simbol)
  allowedPhoneNumbers: (process.env.ALLOWED_PHONES || '6289696352161').split(','),

  // API Server Settings
  apiPort: parseInt(process.env.API_PORT || '16888'),
  apiSecretKey: process.env.API_SECRET_KEY || 'koge-secret-key',
};
