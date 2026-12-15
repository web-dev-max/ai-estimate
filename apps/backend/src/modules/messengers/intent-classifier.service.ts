import { Injectable } from '@nestjs/common';
import { MessengerIntent } from './messenger.types';
import { COMMANDS, GREETING, SUMMARY_ASK, SUMMARY_TOPIC } from '../../common/constant';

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

    if (SUMMARY_ASK.test(text) && SUMMARY_TOPIC.test(text)) {
      return { kind: 'summary' };
    }

    if (text.length < 5 || GREETING.test(text)) {
      return { kind: 'smalltalk' };
    }

    return { kind: 'estimate', text };
  }
}
