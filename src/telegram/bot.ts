import 'dotenv/config';
import TelegramBot from 'node-telegram-bot-api';
import { saveMessage, getMessages, clearMessages, saveGenerationParams, isUserAuthorized, authorizeUser } from '../database/db.js';
import { config } from '../config/index.js';
import { getAgentForChat } from '../core/manager.js';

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
    
    // Show typing status to make it feel natural
    await bot.sendChatAction(chatId, 'typing');
    
    // Get full response synchronously from SDK
    const response = await agent.sendSync(text || "", imageUrl);
    
    // Telegram has a 4096 character limit per message
    const MAX_LENGTH = 4000; 
    
    if (response.length <= MAX_LENGTH) {
      await bot.sendMessage(chatId, response);
    } else {
      // Handle long messages by splitting them
      const chunks = [];
      for (let i = 0; i < response.length; i += MAX_LENGTH) {
        chunks.push(response.substring(i, i + MAX_LENGTH));
      }

      for (const chunk of chunks) {
        await bot.sendMessage(chatId, chunk);
      }
    }
    console.log(`[Chat ${chatId}] Replied to user (Length: ${response.length}).`);

  } catch (err: any) {
    console.error(`[Chat ${chatId}] Failed to respond:`, err.message);
    bot.sendMessage(chatId, "Sorry, I encountered an error while processing that.");
  }
});
