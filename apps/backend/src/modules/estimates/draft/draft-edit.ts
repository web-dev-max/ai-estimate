import { Prisma } from '../../../database/generated/prisma/client';
import type { DraftLine, EstimateDraft } from './draft.types';

export interface UnitInfo {
  id: string;
  code: string;
  name: string;
}

export function recalcDraft(draft: EstimateDraft): EstimateDraft {
  const total = draft.lines
    .filter((line) => line.status === 'priced' && line.total)
    .reduce((sum, line) => sum.plus(line.total as string), new Prisma.Decimal(0));

  return {
    ...draft,
    pricedTotal: total.toFixed(2),
    hasGaps: draft.lines.some((line) => line.status !== 'priced'),
  };
}

/**
 * Мастер назвал свою цену. Источник становится manual, ссылка на расценку
 * снимается — иначе снимок цены указывал бы на чужое число.
 */
export function applyManualPrice(
  draft: EstimateDraft,
  index: number,
  price: string,
  unit?: UnitInfo,
): EstimateDraft {
  const line = draft.lines[index];
  const unitPrice = new Prisma.Decimal(price).toFixed(2);

  const unitId = line.unitId ?? unit?.id;
  const unitCode = line.unitCode ?? unit?.code;
  const unitName = line.unitName ?? unit?.name;

  const quantity = line.quantity;
  const total =
    quantity == null ? undefined : new Prisma.Decimal(unitPrice).mul(quantity).toFixed(2);

  const updated: DraftLine = {
    ...line,
    unitId,
    unitCode,
    unitName,
    serviceName: line.serviceName ?? line.serviceQuery,
    price: unitPrice,
    currency: line.currency ?? 'RUB',
    source: 'manual',
    priceListItemId: undefined,
    total,
    status: quantity == null || !unitId ? 'needs_quantity' : 'priced',
  };

  const lines = [...draft.lines];
  lines[index] = updated;

  return recalcDraft({
    ...draft,
    lines,
    questions: draft.questions.filter(
      (q) => !(q.itemIndex === index && (q.code === 'no_price' || q.code === 'unmatched')),
    ),
  });
}

/** Индекс строки: сначала по услуге каталога, потом по тексту мастера. */
export function findLineIndex(draft: EstimateDraft, serviceId: string | null, work: string): number {
  if (serviceId) {
    const byService = draft.lines.findIndex((line) => line.serviceId === serviceId);
    if (byService >= 0) return byService;
  }
  const needle = work.toLowerCase().trim();
  return draft.lines.findIndex((line) => {
    const hay = `${line.serviceName ?? ''} ${line.serviceQuery}`.toLowerCase();
    return hay.includes(needle) || needle.includes(line.serviceQuery.toLowerCase());
  });
}
