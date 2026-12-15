import { MIN_CONTAINMENT_LENGTH, VOWELS } from "../constant";

export function normalizePhrase(input: string): string {
  return input
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function bigrams(text: string): Set<string> {
  const padded = ` ${text} `;
  const result = new Set<string>();
  for (let i = 0; i < padded.length - 1; i += 1) {
    result.add(padded.slice(i, i + 2));
  }
  return result;
}

/** Срезаем падежные окончания: плитки→плитк, ванна/ванны→ванн. */
function stem(word: string): string {
  if (word.length < 5) return word;
  let end = word.length;
  while (end > 4 && VOWELS.includes(word[end - 1])) end -= 1;
  return word.slice(0, end);
}

export function containsWholePhrase(query: string, phrase: string): boolean {
  if (phrase.length < MIN_CONTAINMENT_LENGTH) return false;
  const queryWords = new Set(query.split(' ').map(stem));
  return phrase
    .split(' ')
    .map(stem)
    .every((word) => queryWords.has(word));
}

export function diceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const left = bigrams(a);
  const right = bigrams(b);
  let shared = 0;
  for (const gram of left) {
    if (right.has(gram)) shared += 1;
  }
  return (2 * shared) / (left.size + right.size);
}

/**
 * Группы совместимости единиц. Каталог авторитетен: у услуги ровно одна
 * допустимая единица (defaultUnitId), а unitCode от AI — только подсказка.
 *
 * pcs и usl — обе счётные, безразмерные: «1 унитаз» и «1 услуга установки»
 * это одно и то же, подстановка безопасна.
 *
 * sotka намеренно ОТДЕЛЬНО от m2: 1 сотка = 100 м², тихая подстановка дала бы
 * ошибку в 100 раз. Такие случаи обязаны идти в вопрос мастеру.
 */
const UNIT_GROUPS: Record<string, string> = {
  pcs: 'count',
  usl: 'count',
  m2: 'area',
  m_p: 'length',
  m3: 'volume',
  t: 'mass',
  hour: 'time',
  sotka: 'land',
};

export function unitsCompatible(
  requested: string | null | undefined,
  catalogUnit: string,
): boolean {
  if (!requested) return true;
  if (requested === catalogUnit) return true;

  const requestedGroup = UNIT_GROUPS[requested];
  const catalogGroup = UNIT_GROUPS[catalogUnit];
  return Boolean(requestedGroup && catalogGroup && requestedGroup === catalogGroup);
}
