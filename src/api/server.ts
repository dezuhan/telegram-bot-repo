import express from 'express';
import cors from 'cors';
import { getAgentForChat } from '../core/manager.js';
import { getMessages, isUserAuthorized } from '../database/db.js';
import { config } from '../config/index.js';

const app = express();

// Enable CORS for cross-origin requests (e.g., from a web dashboard)
app.use(cors());

app.use(express.json());

// Middleware to check API Key (optional but recommended)
app.use((req, res, next) => {
    const key = req.headers['x-api-key'];
    if (key !== config.apiSecretKey) {
        return res.status(401).json({ error: 'Unauthorized: Invalid API Key' });
    }
    next();
});

/**
 * POST /chat
 * Body: { chatId: number, message: string }
 * Sends a message to the agent and returns the response.
 */
app.post('/chat', async (req, res) => {
    const { chatId, message } = req.body;
    
    if (!chatId || !message) {
        return res.status(400).json({ error: 'Missing chatId or message' });
    }

    try {
        const agent = getAgentForChat(Number(chatId));
        const response = await agent.sendSync(message);
        res.json({ response });
    } catch (err: any) {
        res.status(500).json({ error: err.message });
    }
});

/**
 * GET /history/:chatId
 * Returns the conversation history for a specific chat.
 */
app.get('/history/:chatId', (req, res) => {
    const chatId = Number(req.params.chatId);
    try {
        const history = getMessages(chatId);
        res.json({ history });
    } catch (err: any) {
        res.status(500).json({ error: err.message });
    }
});

/**
 * GET /status
 * Simple health check
 */
app.get('/status', (req, res) => {
    res.json({ status: 'online', botName: config.botName });
});

export function startApiServer(port: number = 3000) {
    app.listen(port, '0.0.0.0', () => {
        console.log(`🚀 API Server running on http://localhost:${port}`);
        console.log(`🔗 Accessible via IP on your local network.`);
    });
}
