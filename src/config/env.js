// All settings from the .env file, in one place.
import { randomBytes } from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const { NODE_ENV, PORT, MONGODB_URI, JWT_SECRET } = process.env;

export const env = {
  isProduction: NODE_ENV === 'production',
  port: PORT || 4000,
  mongoUri: MONGODB_URI,
  // No secret set? Make a random one. Then everyone is logged out when the server restarts.
  jwtSecret: JWT_SECRET || randomBytes(32).toString('hex'),
};

if (env.isProduction && (!MONGODB_URI || !JWT_SECRET)) {
  console.error('Set MONGODB_URI and JWT_SECRET before running in production.');
  process.exit(1);
}
