import readline from 'readline';
import { startApiServer } from './api/server.js';
import { config } from './config/index.js';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const ask = (query: string): Promise<string> => new Promise(resolve => rl.question(query, resolve));

async function startup() {
  console.log("\n--- AI Agent Configuration ---");
  
  // 1. Choose Provider with validation
  let isLocal = false;
  while (true) {
    const providerAns = await ask('Choose AI Provider:\n1. OpenRouter (Cloud)\n2. Local (Ollama)\nSelection: ');
    if (providerAns === '1') {
      isLocal = false;
      process.env.AI_PROVIDER = 'openrouter';
      break;
    } else if (providerAns === '2') {
      isLocal = true;
      process.env.AI_PROVIDER = 'local';
      break;
    }
    console.log('❌ Invalid selection. Please enter 1 or 2.');
  }
  console.log(`✅ Provider set to: ${isLocal ? 'Local (Ollama)' : 'OpenRouter'}`);

  // 2. Choose Model (With .env default)
  let selectedModel = '';
  const envModel = isLocal ? process.env.OL_MODEL : process.env.OR_MODEL;
  const defaultModel = envModel || (isLocal ? 'qwen3:4b' : 'openrouter/auto');

  if (isLocal) {
    try {
      const { Ollama } = await import('ollama');
      const ollamaHost = process.env.LOCAL_MODEL_URL || 'http://localhost:11434';
      const ollama = new Ollama({ host: ollamaHost });
      const listRes = await ollama.list();
      const existingModels = listRes.models || [];
      
      if (existingModels.length > 0) {
        console.log('\n📦 Available Ollama Models:');
        existingModels.forEach((m: any, i: number) => {
          const isDefault = m.name === defaultModel ? ' (default)' : '';
          console.log(`${i + 1}. ${m.name}${isDefault}`);
        });

        while (true) {
          const modelChoice = await ask(`Select model # or enter custom name (Enter for default): `);
          
          if (!modelChoice.trim()) {
            selectedModel = defaultModel;
            break;
          }
          
          const index = parseInt(modelChoice) - 1;
          if (!isNaN(index)) {
            if (existingModels[index]) {
              selectedModel = existingModels[index].name;
              break;
            } else {
              console.log(`❌ Invalid number. Please choose between 1 and ${existingModels.length}.`);
              continue;
            }
          }
          
          selectedModel = modelChoice.trim();
          break;
        }
      } else {
        console.log('\n⚠️ No local models found in Ollama.');
        const modelAns = await ask(`Enter AI Model name (Default: ${defaultModel}): `);
        selectedModel = modelAns.trim() || defaultModel;
      }

      // Check if we need to pull the model
      const isModelLocal = existingModels.some((m: any) => m.name === selectedModel || m.name.split(':')[0] === selectedModel);
      
      if (!isModelLocal) {
        console.log(`\n📥 Model "${selectedModel}" not found locally. Pulling from Ollama hub...`);
        try {
          const pullStream = await ollama.pull({ model: selectedModel, stream: true });
          for await (const part of pullStream) {
            if (part.digest) {
              const percent = part.completed && part.total ? Math.round((part.completed / part.total) * 100) : 0;
              process.stdout.write(`\r[Ollama] Pulling ${selectedModel}: ${percent}% - ${part.status}          `);
            } else {
              process.stdout.write(`\r[Ollama] ${part.status}          `);
            }
          }
          console.log(`\n✅ Model "${selectedModel}" pulled successfully!`);
        } catch (pullErr: any) {
          console.log(`\n❌ Failed to pull model "${selectedModel}": ${pullErr.message}`);
          console.log(`⚠️ Continuing anyway, but the model may fail to load.`);
          await new Promise(resolve => setTimeout(resolve, 3000));
        }
      }

    } catch (err: any) {
      console.log(`\n⚠️ Ollama Connection Error: ${err.message}`);
      const modelAns = await ask(`Enter AI Model name (Default: ${defaultModel}): `);
      selectedModel = modelAns.trim() || defaultModel;
    }
  } else {
    console.log(`\nDefault Model: ${defaultModel}`);
    const modelAns = await ask(`Enter AI Model name (leave empty to use default): `);
    selectedModel = modelAns.trim() || defaultModel;
  }
  
  // Update both env and config to ensure consistency
  if (isLocal) {
    process.env.OL_MODEL = selectedModel;
  } else {
    process.env.OR_MODEL = selectedModel;
  }
  (config as any).model = selectedModel;
  
  console.log(`✅ Model set to: ${selectedModel}`);

  rl.close();

  console.log("\n🚀 Starting system...");
  console.log(`🤖 Model: ${selectedModel} (${isLocal ? 'Local' : 'Cloud'})`);
  
  // Start the REST API server
  startApiServer(config.apiPort);

  // Dynamically import and start the Telegram bot
  await import('./telegram/bot.js');
}

startup().catch(err => {
  console.error("Critical error during startup:", err);
  process.exit(1);
});
