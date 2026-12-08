import { z } from 'zod';

// z.string() matters for security. Without it, someone could send { "email": { "$gt": "" } },
// and MongoDB would treat that as a search command ("NoSQL injection").
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase(),
  password: z.string().min(1),
});
