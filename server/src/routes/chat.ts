import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db/dbClient.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  clearChatHistory,
  getChatHistory,
  handleChatMessage,
} from '../services/geminiAgentService.js';
import { asyncRoute } from '../utils/asyncRoute.js';

const chatMessageSchema = z.object({
  message: z.string().trim().min(1, 'Message cannot be empty').max(2000),
});

export function createChatRouter(db: DbClient): Router {
  const router = Router();

  router.get(
    '/',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const history = await getChatHistory(db, householdId);
      res.json(history);
    })
  );

  router.post(
    '/',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      const parsed = chatMessageSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid chat message', details: parsed.error.flatten() });
        return;
      }

      const result = await handleChatMessage(db, householdId, parsed.data.message);
      res.json(result);
    })
  );

  router.delete(
    '/',
    asyncRoute(async (req, res) => {
      const householdId = (req as AuthenticatedRequest).householdId!;
      await clearChatHistory(db, householdId);
      res.json({ cleared: true });
    })
  );

  return router;
}
