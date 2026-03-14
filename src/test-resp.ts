import { OpenRouter } from '@openrouter/sdk';
import 'dotenv/config';

async function main() {
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const client = new OpenRouter({ apiKey: openRouterKey });
  
  const result = client.callModel({
    model: 'nvidia/nemotron-3-super-120b-a12b:free',
    input: [{ role: 'user', content: 'hello' }]
  });

  await result.getText();
  const res = await result.getResponse();
  const genId = res.id;
  console.log("Fetching generation:", genId);

  // Poll it once?
  const fetchRes = await fetch(`https://openrouter.ai/api/v1/generation?id=${genId}`, {
    headers: { Authorization: `Bearer ${openRouterKey}` }
  });
  console.log(await fetchRes.json());
}
main().catch(console.error);
