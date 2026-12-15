import { Injectable } from '@nestjs/common';
import { MAX_QUESTIONS } from '../../common/constant';
import { lineQuestion } from '../../common/utils/estimate-serializer';
import type { DraftLine, DraftQuestion } from './draft/draft.types';

@Injectable()
export class QuestionEngineService {
  build(lines: DraftLine[], modelQuestions: string[] = []): DraftQuestion[] {
    const fromLines = lines.flatMap((line, index) => {
      const question = lineQuestion(line, index);
      return question ? [question] : [];
    });

    // Вопросы модели — только когда своих нет: иначе они дублируют наши.
    const fromModel: DraftQuestion[] =
      fromLines.length === 0
        ? modelQuestions.map((text) => ({
            code: 'model',
            itemIndex: null,
            text,
          }))
        : [];

    const byKey = new Map<string, DraftQuestion>();
    for (const question of [...fromLines, ...fromModel]) {
      const key = `${question.code}:${question.itemIndex}:${question.text}`;
      if (!byKey.has(key)) byKey.set(key, question);
    }

    return [...byKey.values()].slice(0, MAX_QUESTIONS);
  }
}
