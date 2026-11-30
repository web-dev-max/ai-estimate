// Страховка от расхождения двух схем — иначе через месяц добавлю поле в Zod и забуду в wire.

import {
  ESTIMATE_EXTRACTION_WIRE_SCHEMA,
  estimateExtractionSchema,
  extractedItemSchema,
} from '@ai-smeta/validation';

interface WireObject {
  properties: Record<string, unknown>;
  required: string[];
}

describe('ESTIMATE_EXTRACTION_WIRE_SCHEMA', () => {
  const wire = ESTIMATE_EXTRACTION_WIRE_SCHEMA as unknown as WireObject;

  it('покрывает те же верхнеуровневые поля, что Zod', () => {
    const expected = Object.keys(estimateExtractionSchema.shape).sort();
    expect(Object.keys(wire.properties).sort()).toEqual(expected);
    expect([...wire.required].sort()).toEqual(expected);
  });

  it('покрывает те же поля элемента, что Zod', () => {
    const items = wire.properties.items as { items: WireObject };
    const expected = Object.keys(extractedItemSchema.shape).sort();
    expect(Object.keys(items.items.properties).sort()).toEqual(expected);
    expect([...items.items.required].sort()).toEqual(expected);
  });

  it('не содержит anyOf и числовых ограничений', () => {
    const serialized = JSON.stringify(ESTIMATE_EXTRACTION_WIRE_SCHEMA);
    for (const banned of ['anyOf', 'minimum', 'maximum', 'minLength', 'maxItems']) {
      expect(serialized).not.toContain(banned);
    }
  });
});
