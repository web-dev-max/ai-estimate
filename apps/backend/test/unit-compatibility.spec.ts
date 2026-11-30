import { unitsCompatible } from "../src/common/utils/catalogMatcher";

describe('unitsCompatible', () => {
  it('считает pcs и usl совместимыми в обе стороны', () => {
    expect(unitsCompatible('usl', 'pcs')).toBe(true);
    expect(unitsCompatible('pcs', 'usl')).toBe(true);
  });

  it('доверяет каталогу, если AI не дал единицу', () => {
    expect(unitsCompatible(null, 'm2')).toBe(true);
    expect(unitsCompatible(undefined, 'pcs')).toBe(true);
  });

  it('не смешивает площадь и длину', () => {
    expect(unitsCompatible('m_p', 'm2')).toBe(false);
    expect(unitsCompatible('m2', 'm_p')).toBe(false);
  });

  it('не смешивает сотку и квадратный метр', () => {
    expect(unitsCompatible('sotka', 'm2')).toBe(false);
    expect(unitsCompatible('m2', 'sotka')).toBe(false);
  });

  it('не смешивает счётные и измеряемые', () => {
    expect(unitsCompatible('m2', 'pcs')).toBe(false);
    expect(unitsCompatible('t', 'hour')).toBe(false);
  });

  it('отклоняет неизвестные коды', () => {
    expect(unitsCompatible('parrot', 'pcs')).toBe(false);
  });
});
