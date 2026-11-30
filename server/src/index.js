import mongoose from 'mongoose';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { startCronJobs } from './jobs/cronJobs.js';

async function main() {
  await mongoose.connect(env.mongoUri);
  console.log('[server] Connected to MongoDB');

  const app = createApp();
  const crons = startCronJobs();

  const server = app.listen(env.port, () => {
    console.log(`[server] Listening on http://localhost:${env.port} (RAG_MODE=${env.ragMode})`);
  });

  const shutdown = async () => {
    crons.stopAll();
    server.close();
    await mongoose.disconnect();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
