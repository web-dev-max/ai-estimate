import { Prisma } from '../../../database/generated/prisma/client';
import type { DraftLine, EstimateDraft } from './draft.types';

export interface MergeResult {
  draft: EstimateDraft;
  added: number;
  updated: number;
}

const keyOf = (line: DraftLine): string =>
  line.serviceId ?? `q:${line.serviceQuery.toLowerCase().trim()}`;

/**
 * Новая смета накладывается на предыдущую: та же услуга — обновляем,
 * новая — добавляем. Индексы вопросов переносим в новые позиции.
 */
export function mergeDrafts(
  previous: EstimateDraft | null,
  incoming: EstimateDraft,
): MergeResult {
  const lines: DraftLine[] = [...(previous?.lines ?? [])];
  const indexMap = new Map<number, number>();
  let added = 0;
  let updated = 0;

  incoming.lines.forEach((line, index) => {
    const key = keyOf(line);
    const at = lines.findIndex((existing) => keyOf(existing) === key);

    if (at >= 0) {
      lines[at] = line;
      indexMap.set(index, at);
      updated += 1;
    } else {
      lines.push(line);
      indexMap.set(index, lines.length - 1);
      added += 1;
    }
  });

  const pricedTotal = lines
    .filter((line) => line.status === 'priced' && line.total)
    .reduce((sum, line) => sum.plus(line.total as string), new Prisma.Decimal(0));

  return {
    draft: {
      lines,
      questions: incoming.questions.map((question) => ({
        ...question,
        itemIndex:
          question.itemIndex == null ? null : (indexMap.get(question.itemIndex) ?? null),
      })),
      pricedTotal: pricedTotal.toFixed(2),
      currency: incoming.currency,
      hasGaps: lines.some((line) => line.status !== 'priced'),
      regionCode: incoming.regionCode ?? previous?.regionCode ?? null,
      regionName: incoming.regionName ?? previous?.regionName ?? null,
    },
    added,
    updated,
  };
}
