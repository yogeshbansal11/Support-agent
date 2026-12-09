// All settings from the .env file, in one place.
import { randomBytes } from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const { NODE_ENV, PORT, MONGODB_URI, JWT_SECRET, GEMINI_API_KEY, SUPPORT_AI_MODEL, SUPPORT_AI_EFFORT, SEED_DEMO_DATA } =
  process.env;

const isProduction = NODE_ENV === 'production';

const EFFORTS = ['low', 'medium', 'high'];
const aiEffort = (SUPPORT_AI_EFFORT || 'medium').toLowerCase();
if (!EFFORTS.includes(aiEffort)) {
  console.error(`SUPPORT_AI_EFFORT must be one of: ${EFFORTS.join(', ')}.`);
  process.exit(1);
}

export const env = {
  isProduction,
  port: PORT || 4000,
  mongoUri: MONGODB_URI,
  // No secret set? Make a random one. Then everyone is logged out when the server restarts.
  jwtSecret: JWT_SECRET || randomBytes(32).toString('hex'),
  // The AI: Google Gemini. Get a free key at https://aistudio.google.com/apikey
  geminiApiKey: GEMINI_API_KEY || null,
  aiModel: SUPPORT_AI_MODEL || 'gemini-3.8-flash',
  // How much the model thinks before it answers: low | medium | high. More = more careful, but slower.
  aiEffort,
  // Demo accounts (password demo1234) are created in an empty database. Online, anyone could use them,
  // so in production they are only created if you ask for them.
  seedDemoData: isProduction ? SEED_DEMO_DATA === 'true' : true,
};

if (isProduction && (!MONGODB_URI || !JWT_SECRET || !GEMINI_API_KEY)) {
  console.error('Set MONGODB_URI, JWT_SECRET and GEMINI_API_KEY before running in production.');
  process.exit(1);
}
