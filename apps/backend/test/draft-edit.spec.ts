import {
  applyManualPrice,
  findLineIndex,
  recalcDraft,
} from '../src/modules/estimates/draft/draft-edit';
import { EstimateDraft } from '../src/modules/estimates/draft/draft.types';

const draft = (overrides: Partial<EstimateDraft> = {}): EstimateDraft => ({
  lines: [
    {
      serviceQuery: 'укладка плитки',
      serviceName: 'Укладка плитки',
      serviceId: 's-tile',
      unitId: 'u-m2',
      unitCode: 'm2',
      unitName: 'м²',
      quantity: 24,
      price: '1350.00',
      total: '32400.00',
      source: 'system_national',
      priceListItemId: 'pli-1',
      confidence: 1,
      status: 'priced',
    },
  ],
  questions: [],
  pricedTotal: '32400.00',
  currency: 'RUB',
  hasGaps: false,
  regionCode: null,
  regionName: null,
  ...overrides,
});

describe('draft-edit', () => {
  it('своя цена меняет источник и снимает ссылку на расценку', () => {
    const result = applyManualPrice(draft(), 0, '1800');
    expect(result.lines[0].price).toBe('1800.00');
    expect(result.lines[0].total).toBe('43200.00');
    expect(result.lines[0].source).toBe('manual');
    expect(result.lines[0].priceListItemId).toBeUndefined();
    expect(result.pricedTotal).toBe('43200.00');
  });

  it('непутёвая единица не мешает, если она уже известна', () => {
    const result = applyManualPrice(draft(), 0, '1800.5');
    expect(result.lines[0].unitName).toBe('м²');
    expect(result.lines[0].total).toBe('43212.00');
  });

  it('без объёма цена не превращается в итог', () => {
    const base = draft();
    base.lines[0] = { ...base.lines[0], quantity: null, total: undefined, status: 'needs_quantity' };
    const result = applyManualPrice(base, 0, '1800');
    expect(result.lines[0].status).toBe('needs_quantity');
    expect(result.pricedTotal).toBe('0.00');
  });

  it('ищет строку по услуге, потом по тексту', () => {
    expect(findLineIndex(draft(), 's-tile', 'что угодно')).toBe(0);
    expect(findLineIndex(draft(), null, 'плитки')).toBe(0);
    expect(findLineIndex(draft(), null, 'холодильник')).toBe(-1);
  });

  it('пересчёт собирает только подтверждённые строки', () => {
    const base = draft();
    base.lines.push({ serviceQuery: 'розетка', quantity: 1, confidence: 1, status: 'unmatched' });
    expect(recalcDraft(base).pricedTotal).toBe('32400.00');
    expect(recalcDraft(base).hasGaps).toBe(true);
  });
});
