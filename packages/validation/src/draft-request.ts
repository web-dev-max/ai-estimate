import { z } from 'zod';

export const createDraftSchema = z.object({
  text: z.string().min(5).max(12_000),
  regionCode: z.string().regex(/^\d{2}$/, 'Код региона — две цифры').optional(),
  organizationId: z.uuid().optional(),
  conversationId: z.uuid().optional(),
});

export type CreateDraftInput = z.infer<typeof createDraftSchema>;
