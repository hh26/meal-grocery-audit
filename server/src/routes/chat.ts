import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  clearChatHistory,
  getChatHistory,
  handleChatMessage,
} from '../services/geminiAgentService.js';

const chatMessageSchema = z.object({
  message: z.string().trim().min(1, 'Message cannot be empty').max(2000),
});

export function createChatRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const history = getChatHistory(db);
    res.json(history);
  });

  router.post('/', async (req, res, next) => {
    const parsed = chatMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid chat message', details: parsed.error.flatten() });
      return;
    }

    try {
      const result = await handleChatMessage(db, parsed.data.message);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/', (_req, res) => {
    clearChatHistory(db);
    res.json({ cleared: true });
  });

  return router;
}
