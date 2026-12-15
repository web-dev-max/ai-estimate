import { DraftLine } from '../src/modules/estimates/draft/draft.types';
import { QuestionEngineService } from '../src/modules/estimates/question-engine.service';

const line = (overrides: Partial<DraftLine>): DraftLine => ({
  serviceQuery: 'работа',
  quantity: null,
  confidence: 0.8,
  status: 'priced',
  ...overrides,
});

describe('QuestionEngineService', () => {
  const engine = new QuestionEngineService();

  it('не задаёт вопросов по готовым строкам', () => {
    const questions = engine.build([
      line({ status: 'priced', price: '1350.00', total: '16200.00', quantity: 12 }),
    ]);
    expect(questions).toEqual([]);
  });

  it('спрашивает объём', () => {
    const questions = engine.build([
      line({ status: 'needs_quantity', serviceQuery: 'покраска стен', unitCode: 'm2' }),
    ]);
    expect(questions[0].code).toBe('missing_quantity');
    expect(questions[0].text).toContain('m2');
  });

  it('спрашивает про расхождение единиц', () => {
    const questions = engine.build([
      line({
        status: 'needs_unit',
        serviceName: 'Укладка плитки',
        unitCode: 'm2',
        requestedUnitCode: 'm_p',
      }),
    ]);
    expect(questions[0].code).toBe('needs_unit');
    expect(questions[0].text).toContain('m_p');
  });

  it('передаёт кандидатов при неоднозначности', () => {
    const questions = engine.build([
      line({
        status: 'ambiguous',
        candidates: [
          { serviceId: 'a', serviceName: 'Монтаж люстры' },
          { serviceId: 'b', serviceName: 'Монтаж светильника' },
        ],
      }),
    ]);
    expect(questions[0].code).toBe('ambiguous');
    expect(questions[0].candidates).toHaveLength(2);
  });

  it('просит цену, когда её нет', () => {
    const questions = engine.build([
      line({ status: 'no_price', serviceName: 'Монтаж кровли', unitCode: 'm2', quantity: 30 }),
    ]);
    expect(questions[0].code).toBe('no_price');
  });

  it('ограничивает список пятью вопросами и убирает дубли', () => {
    const lines = Array.from({ length: 10 }, () =>
      line({ status: 'unmatched', serviceQuery: 'неизвестная работа' }),
    );
    const questions = engine.build(lines, ['Уточните город', 'Уточните город']);
    expect(questions).toHaveLength(5);
  });

  it('показывает единицы по-русски, а не кодами', () => {
    const questions = engine.build([
      line({
        status: 'needs_unit',
        serviceName: 'Укладка плитки',
        unitCode: 'm2',
        unitName: 'м²',
        requestedUnitCode: 'm_p',
        requestedUnitName: 'м.п.',
      }),
    ]);
    expect(questions[0].text).toContain('м²');
    expect(questions[0].text).toContain('м.п.');
    expect(questions[0].text).not.toContain('m2');
  });
});
