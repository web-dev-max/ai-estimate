export const UNIT_ALIASES: Record<string, string> = {
  шт: 'pcs', штук: 'pcs', штука: 'pcs', штуки: 'pcs', pcs: 'pcs',
  м2: 'm2', 'м²': 'm2', кв: 'm2', 'кв.м': 'm2', мкв: 'm2',
  мп: 'm_p', 'м.п': 'm_p', 'м.п.': 'm_p', погонных: 'm_p', погонный: 'm_p',
  м3: 'm3', 'м³': 'm3', куб: 'm3', кубов: 'm3',
  час: 'hour', часов: 'hour', часа: 'hour',
  сотка: 'sotka', соток: 'sotka', сотки: 'sotka',
  т: 't', тонн: 't', тонны: 't',
  усл: 'usl', услуга: 'usl', услуг: 'usl',
};

export function resolveUnitCode(word?: string): string | null {
  if (!word) return null;
  return UNIT_ALIASES[word.toLowerCase().replace(/ё/g, 'е')] ?? null;
}
