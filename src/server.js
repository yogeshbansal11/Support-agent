// Starts everything: connect to the database, then listen for requests.
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { DEMO_PASSWORD, seed } from './utils/seed.js';

const disconnect = await connectDatabase(env.mongoUri);
await seed();

const server = createApp().listen(env.port, (err) => {
  if (err) {
    console.error(`Could not start on port ${env.port}: ${err.message}`);
    process.exit(1);
  }
  console.log(`Support agent API: http://localhost:${env.port}`);
  console.log(`Log in as priya@example.com, rahul@example.com or staff@example.com (password: ${DEMO_PASSWORD})`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.closeAllConnections();
    server.close(async () => {
      await disconnect();
      process.exit(0);
    });
  });
}
