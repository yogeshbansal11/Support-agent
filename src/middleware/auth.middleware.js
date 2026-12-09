import { findUserByToken } from '../services/auth.service.js';
import { AppError } from '../utils/app-error.js';

/** Finds who is logged in (from the cookie) and puts them in req.user. Doesn't block anyone. */
export async function loadUser(req, res, next) {
  req.user = await findUserByToken(req.cookies.token);
  next();
}

/** Blocks people who are not logged in. */
export function requireLogin(req, res, next) {
  if (!req.user) throw new AppError(401, 'not_logged_in', 'Please log in first');
  next();
}

/** Blocks everyone except customers. */
export function requireCustomer(req, res, next) {
  if (!req.user) throw new AppError(401, 'not_logged_in', 'Please log in first');
  if (req.user.role !== 'customer') throw new AppError(403, 'customers_only', 'Only customers can do this');
  next();
}

/** Blocks everyone except staff. */
export function requireStaff(req, res, next) {
  if (!req.user) throw new AppError(401, 'not_logged_in', 'Please log in first');
  if (req.user.role !== 'staff') throw new AppError(403, 'staff_only', 'Only staff can do this');
  next();
}
