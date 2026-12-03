import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/dist/app.js';

let cachedApp: ReturnType<typeof createApp>['app'] | null = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createApp().app;
  }
  return cachedApp;
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const app = getApp();
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
