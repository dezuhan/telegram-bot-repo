import 'dotenv/config';
import TelegramBot from 'node-telegram-bot-api';
import { createAgent, Agent } from './agent.js';
import { defaultTools } from './tools.js';
import { saveMessage, getMessages, clearMessages, saveGenerationParams, isUserAuthorized, authorizeUser } from './db.js';
import { config } from './config.js';

// Retrieve keys from environment
const token = process.env.TELEGRAM_BOT_TOKEN;
const openRouterKey = process.env.OPENROUTER_API_KEY;

if (!token || !openRouterKey || token === 'YOUR_TELEGRAM_BOT_TOKEN_HERE') {
  console.error("Missing or invalid TELEGRAM_BOT_TOKEN or OPENROUTER_API_KEY in .env");
  process.exit(1);
}

// Create the bot
const bot = new TelegramBot(token, { polling: true });
console.log("🤖 Telegram Bot started and waiting for messages...");

// Create a map to securely store an interaction session for each chat
const agents = new Map<number, Agent>();

function getAgentForChat(chatId: number): Agent {
  if (!agents.has(chatId)) {
    console.log(`[Chat ${chatId}] Creating new agent instance`);
    const agent = createAgent({
      apiKey: openRouterKey!,
      model: config.model,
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
    agent.on('message:user', (msg) => saveMessage(chatId, msg));
    agent.on('message:assistant', (msg) => saveMessage(chatId, msg));

    // Handle Generation stats fetching
    agent.on('generation:id', (id) => {
        // Wait 10 seconds for the stats to be populated in OpenRouter's DB, then fetch and save
        setTimeout(async () => {
            try {
                console.log(`[Chat ${chatId}] Fetching generation stats for ${id}...`);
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
    agent.on('tool:call', (name, args) => {
        console.log(`[Chat ${chatId}] 🔧 Tool used: ${name}`, args);
    });

    agent.on('error', (err) => {
        console.error(`[Chat ${chatId}] ❌ Agent Error: ${err.message}`);
    });

    agents.set(chatId, agent);
  }
  return agents.get(chatId)!;
}

bot.on('message', async (msg) => {
  const chatId = msg.chat.id;

  // 1. Check if user is already authorized in DB
  let authorized = isUserAuthorized(chatId);

  // 2. Handle Contact Sharing (Verification)
  if (msg.contact) {
    const phone = msg.contact.phone_number.replace(/\D/g, ''); // Clean phone number
    const isAllowed = config.allowedPhoneNumbers.some(p => phone.includes(p));

    if (isAllowed) {
      authorizeUser(chatId, phone);
      console.log(`[Chat ${chatId}] User authorized with phone: ${phone}`);
      return bot.sendMessage(chatId, "✅ Akses diterima! Nomor Anda terdaftar. Silakan gunakan bot ini.");
    } else {
      console.log(`[Chat ${chatId}] Access denied for phone: ${phone}`);
      return bot.sendMessage(chatId, "❌ Maaf, nomor Anda tidak terdaftar dalam daftar akses.");
    }
  }

  // Handle photo messages
  let imageUrl: string | undefined;
  if (msg.photo && authorized) {
    const photo = msg.photo[msg.photo.length - 1]; // Get highest resolution
    const file = await bot.getFile(photo.file_id);
    imageUrl = `https://api.telegram.org/file/bot${token}/${file.file_path}`;
    console.log(`[Chat ${chatId}] Received photo: ${imageUrl}`);
  }

  const text = msg.text || msg.caption; // Use caption if it's a photo message

  // 3. If not authorized and no contact shared, block and ask for contact
  if (!authorized) {
    return bot.sendMessage(chatId, "🔒 Bot ini diprivat. Silakan bagikan kontak Anda untuk verifikasi akses.", {
      reply_markup: {
        keyboard: [[{ text: "📲 Bagikan Kontak untuk Verifikasi", request_contact: true }]],
        one_time_keyboard: true,
        resize_keyboard: true
      }
    });
  }

  // Ignore non-text and non-photo messages
  if (!text && !imageUrl) return;

  // Handle /start command
  if (text === '/start') {
    return bot.sendMessage(chatId, config.welcomeMessage);
  }
  
  // Handle /clear command
  if (text === '/clear') {
    getAgentForChat(chatId).clearHistory();
    clearMessages(chatId);
    return bot.sendMessage(chatId, config.clearHistoryMessage);
  }

  try {
    const agent = getAgentForChat(chatId);
    
    // Send initial loading state
    const pendingMsg = await bot.sendMessage(chatId, "🤔 Thinking...");
    
    // Get full response synchronously from SDK to avoid Telegram's rate limits on message editing
    const response = await agent.sendSync(text || "", imageUrl);
    
    // Telegram has a 4096 character limit per message
    const MAX_LENGTH = 4000; 
    
    if (response.length <= MAX_LENGTH) {
      // Replace "Thinking..." with the full AI response
      await bot.editMessageText(response, {
        chat_id: chatId,
        message_id: pendingMsg.message_id,
        parse_mode: 'HTML'
      });
    } else {
      // Handle long messages by splitting them
      const chunks = [];
      for (let i = 0; i < response.length; i += MAX_LENGTH) {
        chunks.push(response.substring(i, i + MAX_LENGTH));
      }

      // Edit the first message part
      await bot.editMessageText(chunks[0], {
        chat_id: chatId,
        message_id: pendingMsg.message_id,
        parse_mode: 'HTML'
      });

      // Send subsequent parts as new messages
      for (let i = 1; i < chunks.length; i++) {
        await bot.sendMessage(chatId, chunks[i], { parse_mode: 'HTML' });
      }
    }
    console.log(`[Chat ${chatId}] Replied to user (Length: ${response.length}).`);

  } catch (err: any) {
    console.error(`[Chat ${chatId}] Failed to respond:`, err.message);
    bot.sendMessage(chatId, "Sorry, I encountered an error while processing that.");
  }
});
