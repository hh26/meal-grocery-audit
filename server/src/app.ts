import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import type { DatabaseSync } from 'node:sqlite';
import { createDbClient } from './db/database.js';
import type { DbClient } from './db/dbClient.js';
import { seedDatabase } from './db/seed.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createBootstrapRouter } from './routes/bootstrap.js';
import { createChatRouter } from './routes/chat.js';
import { createChecklistRouter } from './routes/checklist.js';
import { createHouseholdsRouter } from './routes/households.js';
import { createMealPlanRouter } from './routes/mealPlan.js';
import { createPantryRouter } from './routes/pantry.js';
import { createPrepRouter } from './routes/prep.js';
import { createProfileRouter } from './routes/profile.js';
import { createRecipesRouter } from './routes/recipes.js';
import { createRemindersRouter } from './routes/reminders.js';
import { createSettingsRouter } from './routes/settings.js';
import { createTasksRouter } from './routes/tasks.js';
import { sendDailyCronPush } from './services/pushService.js';

export interface AppInstance {
  app: express.Express;
  db: DatabaseSync;
  dbClient: DbClient;
}

function getAllowedOrigins(): string[] {
  const origins = new Set<string>(['http://localhost:5173', 'http://127.0.0.1:5173']);
  const raw = process.env.ALLOWED_ORIGINS?.trim();
  if (raw) {
    for (const entry of raw.split(',')) {
      const trimmed = entry.trim();
      if (trimmed) origins.add(trimmed);
    }
  }
  if (process.env.VERCEL_URL?.trim()) {
    origins.add(`https://${process.env.VERCEL_URL.trim()}`);
  }
  if (process.env.VERCEL_BRANCH_URL?.trim()) {
    origins.add(`https://${process.env.VERCEL_BRANCH_URL.trim()}`);
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()) {
    origins.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`);
  }
  return Array.from(origins);
}

/**
 * Creates and configures the Express application with an initialized database client
 * (Postgres via DATABASE_URL in production, or local SQLite in dev/test).
 */
export function createApp(dbPath?: string): AppInstance {
  const { client: dbClient, sqlite } = createDbClient({ dbPath });
  if (sqlite) {
    seedDatabase(sqlite);
  }

  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());

  const allowedOrigins = getAllowedOrigins();
  app.use((req, res, next) => {
    const requestOrigin = req.headers.origin;
    const host = req.headers.host;
    const isSameHost =
      Boolean(requestOrigin && host) &&
      (requestOrigin === `https://${host}` || requestOrigin === `http://${host}`);
    const isVercelPreviewOrigin =
      process.env.VERCEL_ENV === 'preview' &&
      Boolean(requestOrigin && /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(requestOrigin));

    cors({
      origin(origin, callback) {
        if (
          !origin ||
          isSameHost ||
          isVercelPreviewOrigin ||
          allowedOrigins.includes(origin) ||
          process.env.NODE_ENV !== 'production'
        ) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
    })(req, res, next);
  });

  app.use(express.json({ limit: '1mb' }));

  const isTest = process.env.NODE_ENV === 'test' || dbPath === ':memory:';
  if (!isTest) {
    app.use(
      '/api',
      rateLimit({
        windowMs: 60 * 1000,
        limit: 300,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
      })
    );
    app.use(
      '/api/chat',
      rateLimit({
        windowMs: 60 * 1000,
        limit: 30,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
      })
    );
    app.use(
      '/api/households/join',
      rateLimit({
        windowMs: 60 * 1000,
        limit: 15,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
      })
    );
  }

  app.get('/api/health', (_req, res) => {
    const authEnabled = Boolean(
      process.env.SUPABASE_URL?.trim() &&
        (process.env.SUPABASE_SECRET_KEY?.trim() ||
          process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
          process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
          process.env.SUPABASE_ANON_KEY?.trim())
    );
    res.json({ ok: true, name: 'OneStopMealPrep', version: '6.0.0', authEnabled });
  });

  app.get('/api/reminders/cron', async (req, res, next) => {
    try {
      const cronSecret = process.env.CRON_SECRET?.trim();
      if (cronSecret) {
        const authHeader = req.headers.authorization;
        if (authHeader !== `Bearer ${cronSecret}`) {
          res.status(401).json({ error: 'Unauthorized cron trigger' });
          return;
        }
      }
      const rawType = typeof req.query.type === 'string' ? req.query.type : 'all';
      const cronType =
        rawType === 'daily_review' || rawType === 'tasks' ? rawType : 'all';
      const result = await sendDailyCronPush(dbClient, cronType);
      res.json({ ok: true, ...result });
    } catch (err) {
      next(err);
    }
  });

  const requireAuth = createAuthMiddleware(dbClient);
  app.use('/api', requireAuth);

  app.use('/api/bootstrap', createBootstrapRouter(dbClient));
  app.use('/api/households', createHouseholdsRouter(dbClient));
  app.use('/api/pantry', createPantryRouter(dbClient));
  app.use('/api/recipes', createRecipesRouter(dbClient));
  app.use('/api/profile', createProfileRouter(dbClient));
  app.use('/api/meal-plan', createMealPlanRouter(dbClient));
  app.use('/api/checklist', createChecklistRouter(dbClient));
  app.use('/api/prep', createPrepRouter(dbClient));
  app.use('/api/tasks', createTasksRouter(dbClient));
  app.use('/api/reminders', createRemindersRouter(dbClient));
  app.use('/api/chat', createChatRouter(dbClient));
  app.use('/api/settings', createSettingsRouter(dbClient));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ error: 'Invalid JSON request body' });
      return;
    }
    const message = err instanceof Error ? err.message : 'Internal server error';
    const status = message === 'Origin not allowed by CORS' ? 403 : 500;
    res.status(status).json({ error: message });
  });

  return { app, db: sqlite as DatabaseSync, dbClient };
}
