# Khaoyu Agent - AI Telegram Bot

A powerful Telegram bot agent that supports both cloud models (via OpenRouter) and local models (via Ollama). Built with TypeScript and optimized for direct, concise interactions.

## 🚀 Features

- **Dual Provider Support**: Seamlessly switch between OpenRouter (Cloud) and Ollama (Local).
- **Interactive Startup**: Choose provider and model directly from the CLI.
- **Auto-Pull (Ollama)**: Automatically downloads local models if they aren't already available.
- **Image Recognition**: Analyze and chat about imagessent to the bot.
- **Business Knowledge Base**: Easy to customize for specific business information.
- **Natural Interaction**: Uses Telegram's typing indicators for a more human feel.
- **Access Control**: Built-in whitelist system for authorized users.

## 🛠️ Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/yourusername/telegram-bot-agent.git
   cd telegram-bot-agent
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment:**
   Copy `.env.example` to `.env` and fill in your keys:
   ```bash
   cp .env.example .env
   ```

4. **Required Keys:**
   - `TELEGRAM_BOT_TOKEN`: Get from [@BotFather](https://t.me/BotFather).
   - `OPENROUTER_API_KEY`: Get from [OpenRouter](https://openrouter.ai/).

## 🖥️ Usage

Start the bot with:
```bash
npm start
```
Follow the CLI prompts to select your provider and model.

## 📂 Project Structure

- `src/index.ts`: Entry point with interactive config.
- `src/config/`: Configuration and business knowledge.
- `src/core/`: Agent logic and Ollama/OpenRouter handlers.
- `src/telegram/`: Telegram bot event handlers.
- `src/database/`: SQLite persistence for history and stats.
- `src/tools/`: Custom tools for the AI (Time, Calculations).

## 📝 Configuration

You can customize the AI personality and business knowledge in:
- `src/config/index.ts`: General personality and rules.
- `src/config/business_knowledge.ts`: Company-specific info.

---
Built by [Khaoyu Studio](https://dezuhan.my.id)
