import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../../database/generated/prisma/client';
import {
  HALF_UP,
  MONEY_DP,
  QUANTITY_DP,
  COEFFICIENT_DP,
  MONEY_MAX,
  QUANTITY_MAX,
  COEFFICIENT_MIN,
  COEFFICIENT_MAX,
} from '../../common/constant';
import {
  CalculationLineInput,
  CalculatedLine,
  DiscountInput,
  CalculateInput,
  CalculationResult,
} from './draft/draft.types';
import { toDecimal, roundMoney } from '../../common/utils/estimate-serializer';

@Injectable()
export class EstimateCalculatorService {
  calculateLine(input: CalculationLineInput): CalculatedLine {
    const quantity = toDecimal(input.quantity, 'Количество').toDecimalPlaces(
      QUANTITY_DP,
      HALF_UP,
    );
    if (quantity.lte(0)) {
      throw new BadRequestException('Количество должно быть больше нуля');
    }
    if (quantity.gt(QUANTITY_MAX)) {
      throw new BadRequestException(
        `Количество превышает допустимое ${QUANTITY_MAX.toFixed(QUANTITY_DP)}`,
      );
    }

    const unitPrice = roundMoney(toDecimal(input.unitPrice, 'Цена'));
    if (unitPrice.lt(0)) {
      throw new BadRequestException('Цена не может быть отрицательной');
    }
    if (unitPrice.gt(MONEY_MAX)) {
      throw new BadRequestException(
        `Цена превышает допустимую ${MONEY_MAX.toFixed(MONEY_DP)}`,
      );
    }

    const coefficient = input.coefficient === undefined
        ? new Prisma.Decimal(1)
        : toDecimal(input.coefficient, 'Коэффициент').toDecimalPlaces(
            COEFFICIENT_DP,
            HALF_UP,
          );
    if (coefficient.lt(COEFFICIENT_MIN) || coefficient.gt(COEFFICIENT_MAX)) {
      throw new BadRequestException(
        `Коэффициент должен быть от ${COEFFICIENT_MIN.toFixed(3)} до ${COEFFICIENT_MAX.toFixed(3)}`,
      );
    }

    const totalPrice = roundMoney(quantity.mul(unitPrice).mul(coefficient));
    if (totalPrice.gt(MONEY_MAX)) {
      throw new BadRequestException(
        `Итог позиции превышает допустимую сумму ${MONEY_MAX.toFixed(MONEY_DP)}`,
      );
    }

    return {
      quantity: quantity.toFixed(QUANTITY_DP),
      unitPrice: unitPrice.toFixed(MONEY_DP),
      coefficient: coefficient.toFixed(COEFFICIENT_DP),
      totalPrice: totalPrice.toFixed(MONEY_DP),
    };
  }

  calculate(input: CalculateInput): CalculationResult {
    const works = input.works.map((line) => this.calculateLine(line));
    const materials = (input.materials ?? []).map((line) => this.calculateLine(line));

    const workTotal = this.sum(works, 'Работы');
    const materialTotal = this.sum(materials, 'Материалы');
    const subtotal = workTotal.plus(materialTotal);

    const discountTotal = this.resolveDiscount(input.discount ?? null, subtotal);
    const grandTotal = roundMoney(subtotal.minus(discountTotal));

    return {
      works,
      materials,
      workTotal: workTotal.toFixed(MONEY_DP),
      materialTotal: materialTotal.toFixed(MONEY_DP),
      discountTotal: discountTotal.toFixed(MONEY_DP),
      grandTotal: grandTotal.toFixed(MONEY_DP),
    };
  }

  private sum(lines: CalculatedLine[], label: string): Prisma.Decimal {
    const total = lines.reduce(
      (acc, line) => acc.plus(line.totalPrice),
      new Prisma.Decimal(0),
    );
    if (total.gt(MONEY_MAX)) {
      throw new BadRequestException(
        `${label}: сумма превышает допустимую ${MONEY_MAX.toFixed(MONEY_DP)}`,
      );
    }
    return roundMoney(total);
  }

  private resolveDiscount(
    discount: DiscountInput | null,
    subtotal: Prisma.Decimal,
  ): Prisma.Decimal {
    if (!discount) return new Prisma.Decimal(0);

    const value = toDecimal(discount.value, 'Скидка');
    if (value.lt(0)) {
      throw new BadRequestException('Скидка не может быть отрицательной');
    }

    if (discount.kind === 'percent') {
      if (value.gt(100)) {
        throw new BadRequestException('Скидка в процентах не может превышать 100');
      }
      return roundMoney(subtotal.mul(value).div(100));
    }

    const amount = roundMoney(value);
    if (amount.gt(subtotal)) {
      throw new BadRequestException('Скидка превышает сумму сметы');
    }
    return amount;
  }
}
