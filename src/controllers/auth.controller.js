import { env } from '../config/env.js';
import * as authService from '../services/auth.service.js';
import { formatUser } from '../utils/format.js';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export async function login(req, res) {
  const { email, password } = req.body;
  const { user, token } = await authService.login(email, password);

  res.cookie('token', token, {
    httpOnly: true, // JavaScript on the page can't read it
    sameSite: 'lax', // other websites can't use it to make changes
    secure: env.isProduction,
    maxAge: ONE_DAY_MS,
  });
  res.json({ user: formatUser(user) });
}

export function logout(req, res) {
  res.clearCookie('token');
  res.status(204).end();
}

export function me(req, res) {
  res.json({ user: formatUser(req.user) });
}
