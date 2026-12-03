import 'dotenv/config';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT) || 3001;
const { app, dbClient } = createApp();

const server = app.listen(PORT, () => {
  console.log(`OneStopMealPrep server listening on http://localhost:${PORT}`);
});

const shutdown = async () => {
  server.close();
  await dbClient.close();
  process.exit(0);
};

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
