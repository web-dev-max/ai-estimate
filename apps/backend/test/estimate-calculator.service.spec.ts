import { BadRequestException } from '@nestjs/common';
import { EstimateCalculatorService } from '../src/modules/estimates/estimate-calculator.service';
import { Numeric } from '../src/modules/estimates/draft/draft.types';

describe('EstimateCalculatorService', () => {
  const calc = new EstimateCalculatorService();

  const line = (quantity: Numeric, unitPrice: Numeric, coefficient?: Numeric) => ({
    quantity,
    unitPrice,
    ...(coefficient === undefined ? {} : { coefficient }),
  });

  describe('округление', () => {
    it('не теряет точность на десятичных дробях', () => {
      const result = calc.calculate({ works: [line('3', '0.1')] });
      expect(result.works[0].totalPrice).toBe('0.30');
      expect(result.grandTotal).toBe('0.30');
    });

    it('округляет 2.675 вверх, а не как JS toFixed', () => {
      expect((2.675).toFixed(2)).toBe('2.67');
      const result = calc.calculate({ works: [line('1', '2.675')] });
      expect(result.works[0].unitPrice).toBe('2.68');
      expect(result.works[0].totalPrice).toBe('2.68');
    });

    it('округляет итог позиции, а не только цену', () => {
      const result = calc.calculate({ works: [line('0.333', '3')] });
      expect(result.works[0].totalPrice).toBe('1.00');
    });

    it('суммирует уже округлённые позиции', () => {
      const result = calc.calculate({
        works: [line('1', '0.005'), line('1', '0.005'), line('1', '0.005')],
      });
      expect(result.workTotal).toBe('0.03');
    });

    it('округляет количество до трёх знаков', () => {
      const result = calc.calculate({ works: [line('1.23456', '100')] });
      expect(result.works[0].quantity).toBe('1.235');
      expect(result.works[0].totalPrice).toBe('123.50');
    });

    it('применяет коэффициент', () => {
      const result = calc.calculate({ works: [line('3', '100', '1.5')] });
      expect(result.works[0].totalPrice).toBe('450.00');
    });
  });

  describe('границы', () => {
    it('принимает максимальное количество', () => {
      const result = calc.calculate({ works: [line('99999999999.999', '1')] });
      expect(result.works[0].totalPrice).toBe('100000000000.00');
    });

    it('отклоняет количество выше лимита Decimal(14,3)', () => {
      expect(() => calc.calculate({ works: [line('100000000000', '1')] })).toThrow(
        BadRequestException,
      );
    });

    it('отклоняет переполнение итога позиции', () => {
      expect(() =>
        calc.calculate({ works: [line('99999999999.999', '999999999999.99')] }),
      ).toThrow(BadRequestException);
    });

    it('обнуляет итог при скидке 100 процентов', () => {
      const result = calc.calculate({
        works: [line('12', '1500')],
        discount: { kind: 'percent', value: '100' },
      });
      expect(result.discountTotal).toBe('18000.00');
      expect(result.grandTotal).toBe('0.00');
    });

    it('принимает скидку ровно в сумму сметы', () => {
      const result = calc.calculate({
        works: [line('1', '1000')],
        discount: { kind: 'amount', value: '1000' },
      });
      expect(result.grandTotal).toBe('0.00');
    });

    it('отклоняет скидку больше суммы сметы', () => {
      expect(() =>
        calc.calculate({
          works: [line('1', '1000')],
          discount: { kind: 'amount', value: '1000.01' },
        }),
      ).toThrow(BadRequestException);
    });

    it('отклоняет процент выше 100', () => {
      expect(() =>
        calc.calculate({
          works: [line('1', '1000')],
          discount: { kind: 'percent', value: '101' },
        }),
      ).toThrow(BadRequestException);
    });
  });

  describe('отрицательные и нулевые значения', () => {
    it('отклоняет нулевое количество', () => {
      expect(() => calc.calculate({ works: [line('0', '100')] })).toThrow(
        BadRequestException,
      );
    });

    it('отклоняет отрицательное количество', () => {
      expect(() => calc.calculate({ works: [line('-1', '100')] })).toThrow(
        BadRequestException,
      );
    });

    it('отклоняет отрицательную цену', () => {
      expect(() => calc.calculate({ works: [line('1', '-100')] })).toThrow(
        BadRequestException,
      );
    });

    it('допускает нулевую цену', () => {
      const result = calc.calculate({ works: [line('5', '0')] });
      expect(result.grandTotal).toBe('0.00');
    });

    it('отклоняет нулевой и отрицательный коэффициент', () => {
      expect(() => calc.calculate({ works: [line('1', '100', '0')] })).toThrow(
        BadRequestException,
      );
      expect(() => calc.calculate({ works: [line('1', '100', '-1')] })).toThrow(
        BadRequestException,
      );
    });

    it('отклоняет отрицательную скидку', () => {
      expect(() =>
        calc.calculate({
          works: [line('1', '100')],
          discount: { kind: 'amount', value: '-1' },
        }),
      ).toThrow(BadRequestException);
    });

    it('отклоняет NaN и Infinity', () => {
      expect(() => calc.calculate({ works: [line('1', NaN)] })).toThrow(
        BadRequestException,
      );
      expect(() => calc.calculate({ works: [line(Infinity, '1')] })).toThrow(
        BadRequestException,
      );
    });

    it('отклоняет мусорную строку', () => {
      expect(() => calc.calculate({ works: [line('1', 'abc')] })).toThrow(
        BadRequestException,
      );
    });
  });

  describe('итоги', () => {
    it('считает работы и материалы вместе', () => {
      const result = calc.calculate({
        works: [line('12', '1500'), line('1', '2000')],
        materials: [line('13', '450')],
        discount: { kind: 'percent', value: '10' },
      });
      expect(result.workTotal).toBe('20000.00');
      expect(result.materialTotal).toBe('5850.00');
      expect(result.discountTotal).toBe('2585.00');
      expect(result.grandTotal).toBe('23265.00');
    });

    it('отдаёт нули для пустой сметы', () => {
      const result = calc.calculate({ works: [] });
      expect(result.workTotal).toBe('0.00');
      expect(result.materialTotal).toBe('0.00');
      expect(result.grandTotal).toBe('0.00');
    });
  });
});
