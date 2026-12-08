import cookieParser from 'cookie-parser';
import express from 'express';
import { loadUser } from './middleware/auth.middleware.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import routes from './routes/index.js';

/** Builds the app without starting it, so tests can use it directly. */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/api', loadUser, routes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
