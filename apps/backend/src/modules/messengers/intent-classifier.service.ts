import { Injectable } from '@nestjs/common';
import { MessengerIntent } from './messenger.types';
import { COMMANDS, GREETING, PRICE_CMD, REGION_CMD, SUMMARY_ASK, SUMMARY_TOPIC } from '../../common/constant';
import { resolveUnitCode } from '../../common/utils/unit-alias';

@Injectable()
export class IntentClassifierService {
  /**
   * Дешёвый детерминированный фильтр перед платным AI.
   *Authority по «о чём текст» — сам экстрактор: на не-работы он вернёт
   * {"items":[],"questions":[]}. Здесь только команды и явный шум.
   */
  classify(raw: string): MessengerIntent {
    const text = raw.trim();

    if (text.startsWith('/')) {
      const token = text.split(/\s+/)[0].toLowerCase().replace(/@.+$/, '');
      return { kind: 'command', name: COMMANDS.get(token) ?? 'help' };
    }

    const price = PRICE_CMD.exec(text);
    if (price) {
      const unitCode = resolveUnitCode(price[3]);
      return {
        kind: 'price',
        work: price[1].trim(),
        price: price[2].replace(',', '.'),
        ...(unitCode ? { unitCode } : {}),
      };
    }

    const region = REGION_CMD.exec(text);
    if (region) {
      return { kind: 'region', query: region[1].trim() };
    }

    if (SUMMARY_ASK.test(text) && SUMMARY_TOPIC.test(text)) {
      return { kind: 'summary' };
    }

    if (text.length < 5 || GREETING.test(text)) {
      return { kind: 'smalltalk' };
    }

    return { kind: 'estimate', text };
  }
}
