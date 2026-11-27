import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { createDatabase } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { createPantryRouter } from './routes/pantry.js';
import { createRecipesRouter } from './routes/recipes.js';
import { createProfileRouter } from './routes/profile.js';
import { createMealPlanRouter } from './routes/mealPlan.js';
import { createChecklistRouter } from './routes/checklist.js';
import { createPrepRouter } from './routes/prep.js';
import { createChatRouter } from './routes/chat.js';
import { createSettingsRouter } from './routes/settings.js';

export interface AppInstance {
  app: express.Express;
  db: DatabaseSync;
}

/**
 * Creates and configures the Express application with an initialized and seeded SQLite database.
 */
export function createApp(dbPath?: string): AppInstance {
  const db = createDatabase(dbPath);
  seedDatabase(db);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, name: 'OneStopMealPrep', version: '5.0.0' });
  });

  app.use('/api/pantry', createPantryRouter(db));
  app.use('/api/recipes', createRecipesRouter(db));
  app.use('/api/profile', createProfileRouter(db));
  app.use('/api/meal-plan', createMealPlanRouter(db));
  app.use('/api/checklist', createChecklistRouter(db));
  app.use('/api/prep', createPrepRouter(db));
  app.use('/api/chat', createChatRouter(db));
  app.use('/api/settings', createSettingsRouter(db));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ error: 'Invalid JSON request body' });
      return;
    }
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: message });
  });

  return { app, db };
}
