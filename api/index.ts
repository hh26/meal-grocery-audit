import { createApp, type AppInstance } from '../server/dist/app.js';

let cached: AppInstance | null = null;

function getApp(): AppInstance {
  if (!cached) {
    const dbPath = process.env.DB_PATH || '/tmp/onestopmealprep.db';
    cached = createApp(dbPath);
  }
  return cached;
}

export default function handler(req: unknown, res: unknown) {
  const { app } = getApp();
  return (app as (req: unknown, res: unknown) => void)(req, res);
}
