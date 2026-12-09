/**
 * Creates an account in your database (the one in MONGODB_URI), with a random password that is printed once.
 *
 *   node scripts/create-user.js staff anita@yourstore.com "Anita"
 *   node scripts/create-user.js customer ravi@gmail.com "Ravi"
 */
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { connectDatabase } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';

const [role, email, name] = process.argv.slice(2);
if (!['staff', 'customer'].includes(role) || !email || !name) {
  console.error('Usage: node scripts/create-user.js <staff|customer> <email> "<name>"');
  process.exit(2);
}
if (!env.mongoUri) {
  console.error('Set MONGODB_URI first (in .env or the environment): without it there is no database to save to.');
  process.exit(2);
}

const disconnect = await connectDatabase(env.mongoUri);
try {
  const password = randomBytes(12).toString('base64url');
  await User.create({ email, name, role, passwordHash: await bcrypt.hash(password, 10) });
  console.log(`Created ${role} ${email}. Password (shown only now): ${password}`);
} catch (err) {
  console.error(err.code === 11000 ? `An account with ${email} already exists.` : err.message);
  process.exitCode = 1;
} finally {
  await disconnect();
}
