import type { EstimateDraft } from './draft.types';
import { HELP } from '../../../common/constant';

export function helpText(): string {
  return HELP;
}

export function formatSummaryReply(draft: EstimateDraft | null): string {
  if (!draft || draft.lines.length === 0) {
    return 'Смета пока пустая. Опишите работы текстом — посчитаю.';
  }

  const rows = draft.lines.map((line, index) => {
    const title = line.serviceName ?? line.serviceQuery;
    return line.status === 'priced'
      ? `${index + 1}. ${title} — ${line.total} ₽`
      : `${index + 1}. ${title} — без цены`;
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

  return parts.join('\n');
}
