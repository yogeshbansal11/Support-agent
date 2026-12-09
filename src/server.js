// Starts everything: connect to the database, then listen for requests.
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { DEMO_PASSWORD, seed } from './utils/seed.js';

const disconnect = await connectDatabase(env.mongoUri);
if (env.seedDemoData) await seed();

const server = createApp().listen(env.port, (err) => {
  if (err) {
    console.error(`Could not start on port ${env.port}: ${err.message}`);
    process.exit(1);
  }
  console.log(`Support agent: http://localhost:${env.port}`);
  if (env.seedDemoData) {
    console.log(`Log in as priya@example.com, rahul@example.com or staff@example.com (password: ${DEMO_PASSWORD})`);
  }
  if (!env.geminiApiKey) {
    console.log('No GEMINI_API_KEY in .env, so the AI chat will say it is not set up. Get a free key: https://aistudio.google.com/apikey');
  }
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    // Stop taking new requests, but let the ones in progress finish (a refund may be saving).
    server.close(async () => {
      await disconnect();
      process.exit(0);
    });
    // If a request hangs, don't wait forever.
    setTimeout(() => server.closeAllConnections(), 10_000).unref();
  });
}
