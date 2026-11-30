import { z } from 'zod';

export const extractedItemSchema = z.object({
  serviceQuery: z.string().min(2).max(200),
  quantity: z.number().positive().max(1_000_000).nullable(),
  unitCode: z.string().min(1).max(16).nullable(),
  confidence: z.number().min(0).max(1),
});

export const estimateExtractionSchema = z.object({
  items: z.array(extractedItemSchema).max(200),
  questions: z.array(z.string().min(5).max(300)).max(10),
});

export type ExtractedItem = z.infer<typeof extractedItemSchema>;
export type EstimateExtraction = z.infer<typeof estimateExtractionSchema>;

/**
 * Схема для response_format провайдера: только типы и required.
 * Без anyOf / minimum / maximum — на них GigaChat обрывает генерацию.
 * Полная валидация — estimateExtractionSchema выше.
 */
export const ESTIMATE_EXTRACTION_WIRE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          serviceQuery: { type: 'string' },
          quantity: { type: ['number', 'null'] },
          unitCode: { type: ['string', 'null'] },
          confidence: { type: 'number' },
        },
        required: ['serviceQuery', 'quantity', 'unitCode', 'confidence'],
      },
    },
    questions: { type: 'array', items: { type: 'string' } },
  },
  required: ['items', 'questions'],
};

/** @deprecated оставлено для совместимости; в API уходит WIRE_SCHEMA */
export const ESTIMATE_EXTRACTION_JSON_SCHEMA = z.toJSONSchema(
  estimateExtractionSchema,
) as Record<string, unknown>;
