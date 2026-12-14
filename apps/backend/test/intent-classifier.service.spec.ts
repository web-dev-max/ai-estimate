import { IntentClassifierService } from "../src/modules/messengers/intent-classifier.service";

describe('IntentClassifierService', () => {
  const classifier = new IntentClassifierService();

  it('распознаёт команду', () => {
    expect(classifier.classify('/estimates')).toEqual({
      kind: 'command',
      name: 'estimates',
    });
  });

  it('срезает упоминание бота в команде', () => {
    expect(classifier.classify('/start@ai_smeta_bot')).toEqual({
      kind: 'command',
      name: 'start',
    });
  });

  it('неизвестную команду сводит к подсказке', () => {
    expect(classifier.classify('/foobar')).toEqual({ kind: 'command', name: 'help' });
  });

  it('приветствие не тратит токены', () => {
    expect(classifier.classify('Привет!')).toEqual({ kind: 'smalltalk' });
  });

  it('короткий шум не тратит токены', () => {
    expect(classifier.classify('ок')).toEqual({ kind: 'smalltalk' });
  });

  it('описание работ идёт в разбор', () => {
    expect(classifier.classify('укладка плитки 12 м2')).toEqual({
      kind: 'estimate',
      text: 'укладка плитки 12 м2',
    });
  });
});
