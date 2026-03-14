import Database from 'better-sqlite3';
import type { Message } from '../core/agent.js';

const db = new Database('bot-memory.db');

// Setup tables
db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id INTEGER NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    image_url TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS generations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id INTEGER NOT NULL,
    generation_id TEXT UNIQUE NOT NULL,
    provider_name TEXT,
    model TEXT,
    app_id INTEGER,
    external_user TEXT,
    streamed BOOLEAN,
    cancelled BOOLEAN,
    generation_time INTEGER,
    latency INTEGER,
    tokens_prompt INTEGER,
    tokens_completion INTEGER,
    native_tokens_prompt INTEGER,
    native_tokens_completion INTEGER,
    native_tokens_reasoning INTEGER,
    total_cost REAL,
    raw_data TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS authorized_users (
    chat_id INTEGER PRIMARY KEY,
    phone_number TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Migration: Add image_url column if it doesn't exist
const tableInfo = db.pragma('table_info(messages)') as any[];
const hasImageUrl = tableInfo.some(col => col.name === 'image_url');
if (!hasImageUrl) {
  db.exec('ALTER TABLE messages ADD COLUMN image_url TEXT');
}

const insertStmt = db.prepare('INSERT INTO messages (chat_id, role, content, image_url) VALUES (@chat_id, @role, @content, @image_url)');
const selectStmt = db.prepare('SELECT role, content, image_url FROM messages WHERE chat_id = ? ORDER BY id ASC');
const deleteStmt = db.prepare('DELETE FROM messages WHERE chat_id = ?');

export function saveMessage(chatId: number, msg: Message) {
  insertStmt.run({ chat_id: chatId, role: msg.role, content: msg.content, image_url: msg.imageUrl || null });
}

export function getMessages(chatId: number): Message[] {
  const rows = selectStmt.all(chatId) as { role: string, content: string, image_url: string | null }[];
  return rows.map(r => ({ 
    role: r.role as 'user' | 'assistant' | 'system', 
    content: r.content,
    imageUrl: r.image_url || undefined
  }));
}

export function clearMessages(chatId: number) {
  deleteStmt.run(chatId);
}

const insertGenStmt = db.prepare(`
  INSERT INTO generations (
    chat_id, generation_id, provider_name, model, app_id, external_user, streamed, cancelled, 
    generation_time, latency, tokens_prompt, tokens_completion, native_tokens_prompt, 
    native_tokens_completion, native_tokens_reasoning, total_cost, raw_data
  ) VALUES (
    @chat_id, @generation_id, @provider_name, @model, @app_id, @external_user, @streamed, @cancelled, 
    @generation_time, @latency, @tokens_prompt, @tokens_completion, @native_tokens_prompt, 
    @native_tokens_completion, @native_tokens_reasoning, @total_cost, @raw_data
  )
  ON CONFLICT(generation_id) DO NOTHING
`);

export function saveGenerationParams(chatId: number, genData: any) {
  const genId = genData.generation_id || genData.id;
  if (!genId) {
    console.error('saveGenerationParams failed: No generation ID found in data', genData);
    return;
  }

  insertGenStmt.run({
    chat_id: chatId,
    generation_id: genId,
    provider_name: genData.provider_name || null,
    model: genData.model || null,
    app_id: genData.app_id || null,
    external_user: genData.external_user || null,
    streamed: genData.streamed ? 1 : 0,
    cancelled: genData.cancelled ? 1 : 0,
    generation_time: genData.generation_time || null,
    latency: genData.latency || null,
    tokens_prompt: genData.tokens_prompt || null,
    tokens_completion: genData.tokens_completion || null,
    native_tokens_prompt: genData.native_tokens_prompt || null,
    native_tokens_completion: genData.native_tokens_completion || null,
    native_tokens_reasoning: genData.native_tokens_reasoning || null,
    total_cost: genData.total_cost || 0,
    raw_data: JSON.stringify(genData)
  });
}

const selectAuthStmt = db.prepare('SELECT chat_id FROM authorized_users WHERE chat_id = ?');
const insertAuthStmt = db.prepare('INSERT INTO authorized_users (chat_id, phone_number) VALUES (?, ?)');

export function isUserAuthorized(chatId: number): boolean {
  return !!selectAuthStmt.get(chatId);
}

export function authorizeUser(chatId: number, phoneNumber: string) {
  insertAuthStmt.run(chatId, phoneNumber);
}
