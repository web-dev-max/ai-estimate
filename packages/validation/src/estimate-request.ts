import { z } from 'zod';

export const discountSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('percent'), value: z.number().min(0).max(100) }),
  z.object({ kind: z.literal('amount'), value: z.number().min(0) }),
]);

export const createEstimateSchema = z.object({
  conversationId: z.uuid(),
  title: z.string().min(1).max(255).optional(),
  customerName: z.string().min(1).max(255).optional(),
  discount: discountSchema.optional(),
});

export const estimateItemInputSchema = z.object({
  serviceId: z.uuid().optional(),
  unitId: z.uuid(),
  description: z.string().min(1).max(512),
  quantity: z.number().positive(),
  coefficient: z.number().min(0.001).max(999.999).optional(),
  /** Допустимо только для позиции без serviceId (ручной ввод). */
  unitPrice: z.number().min(0).optional(),
});

export const estimateMaterialInputSchema = z.object({
  materialId: z.uuid().optional(),
  unitId: z.uuid(),
  description: z.string().min(1).max(512),
  quantity: z.number().positive(),
  coefficient: z.number().min(0.001).max(999.999).optional(),
  /** Обязательна: справочник материалов не хранит цен. */
  unitPrice: z.number().min(0),
});

export const updateEstimateSchema = z.object({
  title: z.string().min(1).max(255).optional(),
  customerName: z.string().min(1).max(255).nullable().optional(),
  status: z.enum(['draft', 'ready', 'sent', 'archived']).optional(),
  items: z.array(estimateItemInputSchema).min(1).max(500).optional(),
  materials: z.array(estimateMaterialInputSchema).min(1).max(500).optional(),
  discount: discountSchema.nullable().optional(),
});

export type CreateEstimateRequest = z.infer<typeof createEstimateSchema>;
export type UpdateEstimateRequest = z.infer<typeof updateEstimateSchema>;
export type EstimateItemRequest = z.infer<typeof estimateItemInputSchema>;
export type EstimateMaterialRequest = z.infer<typeof estimateMaterialInputSchema>;
