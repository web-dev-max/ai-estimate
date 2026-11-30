import { BadRequestException } from "@nestjs/common";
import { Prisma } from "../../database/generated/prisma/client";
import { DraftLine, DraftQuestion, Numeric } from "../../modules/estimates/draft.types";
import { HALF_UP, MONEY_DP } from "../constant";

/** Чистая функция: одна строка черновика -> один вопрос либо null. */
export function lineQuestion(line: DraftLine, itemIndex: number): DraftQuestion | null {
  const title = line.serviceName ?? line.serviceQuery;
  const unit = line.unitName ?? line.unitCode;

  switch (line.status) {
    case 'needs_quantity':
      return {
        code: 'missing_quantity',
        itemIndex,
        text: `Какой объём работы «${line.serviceQuery}»? Укажите число в ${unit ?? 'подходящей единице'}.`,
      };

    case 'needs_unit':
      return {
        code: 'needs_unit',
        itemIndex,
        text: `«${title}» в каталоге считается в ${unit}, но распознана единица ${line.requestedUnitName ?? line.requestedUnitCode}. Подтвердите единицу или уточните объём.`,
      };

    case 'unmatched':
      return {
        code: 'unmatched',
        itemIndex,
        text: `Не нашёл в каталоге работу «${line.serviceQuery}». Выберите услугу вручную или опишите иначе.`,
      };

    case 'ambiguous':
      return {
        code: 'ambiguous',
        itemIndex,
        text: `«${line.serviceQuery}» подходит нескольким услугам. Какая нужна?`,
        candidates: line.candidates,
      };

    case 'no_price':
      return {
        code: 'no_price',
        itemIndex,
        text: `Для «${title}» нет расценки в вашем прайсе и справочнике. Укажите цену за ${unit ?? 'единицу'}.`,
      };

    case 'priced':
      return null;
  }
}

export function toDecimal(value: Numeric, field: string): Prisma.Decimal {
  if (value instanceof Prisma.Decimal) return value;
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new BadRequestException(`${field}: недопустимое число`);
  }
  try {
    return new Prisma.Decimal(value);
  } catch {
    throw new BadRequestException(`${field}: некорректное числовое значение`);
  }
}

export const roundMoney = (value: Prisma.Decimal): Prisma.Decimal =>
  value.toDecimalPlaces(MONEY_DP, HALF_UP);
