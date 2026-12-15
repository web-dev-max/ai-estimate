
import { formatDraftReply } from '../src/modules/estimates/draft/draft-reply';
import type { EstimateDraft } from '../src/modules/estimates/draft/draft.types';

const draft = (overrides: Partial<EstimateDraft> = {}): EstimateDraft => ({
  lines: [],
  questions: [],
  pricedTotal: '0.00',
  currency: 'RUB',
  hasGaps: false,
  regionCode: null,
  regionName: null,
  ...overrides,
});

describe('formatDraftReply', () => {
  it('на пустом разборе просит описать работы', () => {
    expect(formatDraftReply(draft())).toContain('Не распознал работы');
  });

  it('показывает цену и итог для подтверждённой позиции', () => {
    const text = formatDraftReply(
      draft({
        lines: [
          {
            serviceQuery: 'укладка плитки',
            serviceName: 'Укладка плитки',
            quantity: 12,
            unitName: 'м²',
            price: '1500.00',
            total: '18000.00',
            confidence: 1,
            status: 'priced',
          },
        ],
        pricedTotal: '18000.00',
      }),
    );
    expect(text).toContain('18000.00');
    expect(text).toContain('м²');
    expect(text).toContain('Итого: 18000.00 RUB');
  });

  it('не показывает цену для неподтверждённой позиции', () => {
    const text = formatDraftReply(
      draft({
        lines: [
          {
            serviceQuery: 'что-то',
            quantity: null,
            confidence: 0.5,
            status: 'unmatched',
          },
        ],
        hasGaps: true,
      }),
    );
    expect(text).toContain('цена не подтверждена');
    expect(text).not.toContain('₽');
  });
});
