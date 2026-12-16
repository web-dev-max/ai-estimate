import type { EstimateDraft } from './draft.types';
import { HELP, SOURCE_LABEL } from '../../../common/constant';

export function helpText(): string {
  return HELP;
}

export function formatSummaryReply(draft: EstimateDraft | null): string {
  if (!draft || draft.lines.length === 0) {
    return 'Смета пока пустая. Опишите работы текстом — посчитаю.';
  }

  const rows = draft.lines.map((line, index, unit) => {
    const title = line.serviceName ?? line.serviceQuery;
    if (line.status === 'priced') {
      const label = line.source ? SOURCE_LABEL[line.source] : undefined;
      const mark = label ? ` (${label})` : '';
      return `${index + 1}. ${title} — ${line.quantity} ${unit} × ${line.price} = ${line.total} ₽${mark}`;
    }
  });

  return [
    `В смете ${draft.lines.length} поз.:`,
    ...rows,
    '',
    `Итого: ${draft.pricedTotal} ${draft.currency}`,
    ...(draft.hasGaps ? ['', 'Часть позиций без цены — итог неполный.'] : []),
  ].join('\n');
}

export function formatDraftReply(draft: EstimateDraft): string {
  if (draft.lines.length === 0) {
    return [
      'Не распознал работы в тексте.',
      'Опишите, что нужно сделать и в каком объёме — например:',
      '«плитка 12 м2, установка ванны»',
    ].join('\n');
  }

  const rows = draft.lines.map((line, index) => {
    const title = line.serviceName ?? line.serviceQuery;
    const unit =
      line.unitName ?? line.requestedUnitName ?? line.unitCode ?? line.requestedUnitCode ?? '';

    if (line.status === 'priced') {
      return `${index + 1}. ${title} — ${line.quantity} ${unit} × ${line.price} = ${line.total} ₽`;
    }

    const volume = line.quantity != null && unit ? ` — ${line.quantity} ${unit}` : '';
    return `${index + 1}. ${title}${volume} — цена не подтверждена`;
  });

  const parts = [...rows, '', `Итого: ${draft.pricedTotal} ${draft.currency}`];

  if (draft.regionName) {
    parts.push(`Регион: ${draft.regionName}`);
  }

  if (draft.questions.length > 0) {
    parts.push('', 'Уточните:');
    parts.push(...draft.questions.map((question) => `— ${question.text}`));
  }

  if (draft.lines.some((l) => l.source?.startsWith('system_'))) {
    parts.push('', '«ориентир» — справочная цена. Поправить: цена плитки 1800');
  }
  if (draft.lines.some((l) => l.status === 'unmatched')) {
    parts.push('Нет в справочнике? Напишите: цена холодильника 3000 шт');
  }
  if (!draft.regionCode) {
    parts.push('Город не указан, цены по РФ. Напишите: я в Краснодаре');
  }

  return parts.join('\n');
}
