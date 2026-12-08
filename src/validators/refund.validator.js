import { z } from 'zod';

export const refundRequestSchema = z.object({
  amountPaise: z.number().int().positive().optional(), // left out = refund everything that is left
  reason: z.string().trim().min(3).max(500),
});

export const refundIdSchema = z.object({
  id: z.string().regex(/^[0-9a-f]{24}$/i, 'is not a valid refund id'),
});

export const decisionSchema = z.object({
  note: z.string().trim().max(500).optional(),
});
