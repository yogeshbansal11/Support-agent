import { AppError } from '../utils/app-error.js';

/** Runs when no route matched. */
export function notFoundHandler(req) {
  throw new AppError(404, 'route_not_found', `No route for ${req.method} ${req.path}`);
}

/** The one place where errors become responses. Express 5 sends async errors here by itself. */
export function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  // express.json() throws this when the body is broken JSON or too big.
  if (err.expose === true && err.status) {
    res.status(err.status).json({ error: { code: 'bad_request', message: err.message } });
    return;
  }
  console.error(err);
  res.status(500).json({ error: { code: 'internal_error', message: 'Something went wrong' } });
}
