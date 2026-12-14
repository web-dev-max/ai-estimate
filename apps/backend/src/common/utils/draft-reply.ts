import type { EstimateDraft } from '../../modules/estimates/draft.types';
import { HELP } from '../constant';

export function helpText(): string {
  return HELP;
}

export function formatDraftReply(draft: EstimateDraft): string {
  if (draft.lines.length === 0) {
    return [
      'Не распознал работы в тексте.',
      'Опишите, что нужно сделать и в каком объёме — например:',
      '«укладка плитки 12 м2, установка унитаза»',
    ].join('\n');
  }

  const rows = draft.lines.map((line, index) => {
    const title = line.serviceName ?? line.serviceQuery;
    if (line.status === 'priced') {
      const unit = line.unitName ?? line.unitCode ?? '';
      return `${index + 1}. ${title} — ${line.quantity} ${unit} × ${line.price} = ${line.total} ₽`;
    }
    return `${index + 1}. ${title} — цена не подтверждена`;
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
