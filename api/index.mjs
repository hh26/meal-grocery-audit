import { createApp } from '../server/dist/app.js';

let cached = null;

function getApp() {
  if (!cached) {
    const dbPath = process.env.DB_PATH || '/tmp/onestopmealprep.db';
    cached = createApp(dbPath);
  }
  return cached;
}

export default function handler(req, res) {
  try {
    const { app } = getApp();
    return app(req, res);
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  }
}
