import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-f]{24}$/i, 'is not a valid conversation id');

export const chatMessageSchema = z.object({
  conversationId: objectId.optional(), // left out = start a new conversation
  message: z.string().trim().min(1).max(2000),
});

export const conversationIdSchema = z.object({ id: objectId });
