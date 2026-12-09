import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import { loadUser } from './middleware/auth.middleware.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import routes from './routes/index.js';

// The website (React), after `npm run build`.
const WEB_DIR = fileURLToPath(new URL('../web/dist', import.meta.url));

/**
 * Builds the app without starting it, so tests can use it directly.
 * `ai`: the Gemini client. Tests pass a fake one (or null for "no API key"); leave it out to use the real one.
 */
export function createApp({ ai } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.locals.ai = ai;
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/api', loadUser, routes);

  if (existsSync(WEB_DIR)) {
    app.use(express.static(WEB_DIR));
    // Any other page address (not /api) gets the website, which shows the right screen itself.
    app.use((req, res, next) => {
      if (req.method !== 'GET' || /^\/api(\/|$)/.test(req.path)) return next();
      res.sendFile(join(WEB_DIR, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
