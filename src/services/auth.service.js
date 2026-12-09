import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/user.model.js';
import { AppError } from '../utils/app-error.js';

// Checked when the email is unknown. See login() below.
const DUMMY_HASH = bcrypt.hashSync('no account has this password', 10);

/** Checks the email and password. Returns the user and a login token. */
export async function login(email, password) {
  const user = await User.findOne({ email });
  // Same message for "no such email" and "wrong password", so nobody learns who has an account.
  // Same TIME too: checking a password is slow on purpose (about 0.1 s). If we skipped it for an
  // unknown email, a fast answer would tell an attacker "this email has no account".
  const passwordOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !passwordOk) {
    throw new AppError(401, 'wrong_login', 'Wrong email or password');
  }
  const token = jwt.sign({ userId: user.id }, env.jwtSecret, { expiresIn: '1d' });
  return { user, token };
}

/** Returns the user a login token belongs to, or null. */
export async function findUserByToken(token) {
  if (!token) return null;
  try {
    const { userId } = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
    return await User.findById(userId);
  } catch (err) {
    // A fake or expired token just means "not logged in". Any other error is a real problem.
    if (err instanceof jwt.JsonWebTokenError) return null;
    throw err;
  }
}
