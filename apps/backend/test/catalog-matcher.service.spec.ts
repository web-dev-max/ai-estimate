import { Test } from '@nestjs/testing';
import { CatalogMatcherService } from '../src/modules/catalog/catalog-matcher.service';
import { PrismaService } from '../src/database/prisma.service';

const units = [
  { id: 'u-m2', code: 'm2', name: 'м²' },
  { id: 'u-pcs', code: 'pcs', name: 'шт' },
  { id: 'u-usl', code: 'usl', name: 'усл.' },
];

const services = [
  { id: 's-tile', code: 'tile_install', name: 'Укладка плитки', defaultUnitId: 'u-m2' },
  { id: 's-putty', code: 'putty_walls', name: 'Шпаклевка стен', defaultUnitId: 'u-m2' },
  { id: 's-toilet', code: 'toilet_install', name: 'Установка унитаза', defaultUnitId: 'u-pcs' },
];

const aliases = [
  { alias: 'кафель', serviceId: 's-tile' },
  { alias: 'плитка', serviceId: 's-tile' },
  { alias: 'плитка на пол', serviceId: 's-tile' },
  { alias: 'шпаклёвка', serviceId: 's-putty' },
  { alias: 'унитаз', serviceId: 's-toilet' },
];

describe('CatalogMatcherService', () => {
  let matcher: CatalogMatcherService;
  let prisma: {
    service: { findMany: jest.Mock };
    serviceAlias: { findMany: jest.Mock };
    unit: { findMany: jest.Mock };
  };

  const build = async (serviceRows = services) => {
    prisma = {
      service: { findMany: jest.fn().mockResolvedValue(serviceRows) },
      serviceAlias: { findMany: jest.fn().mockResolvedValue(aliases) },
      unit: { findMany: jest.fn().mockResolvedValue(units) },
    };

    const module = await Test.createTestingModule({
      providers: [
        CatalogMatcherService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    matcher = module.get(CatalogMatcherService);
  };

  beforeEach(async () => {
    await build();
  });

  it('находит услугу по алиасу', async () => {
    const result = await matcher.match('кафель');
    expect(result.status).toBe('matched');
    if (result.status === 'matched') {
      expect(result.serviceCode).toBe('tile_install');
      expect(result.unitCode).toBe('m2');
      expect(result.unitMismatch).toBe(false);
    }
  });

  it('находит по многословному алиасу', async () => {
    const result = await matcher.match('плитка на пол');
    expect(result.status).toBe('matched');
  });

  it('находит работу, когда мастер добавил помещение', async () => {
    const result = await matcher.match('плитка в санузле');
    expect(result.status).toBe('matched');
    if (result.status === 'matched') {
      expect(result.serviceCode).toBe('tile_install');
    }
  });

  it('не путает работы при двух покрытых фразах', async () => {
    const result = await matcher.match('плитка и унитаз');
    expect(result.status).toBe('ambiguous');
  });

  it('нормализует ё и регистр', async () => {
    const result = await matcher.match('Шпаклёвка стен');
    expect(result.status).toBe('matched');
    if (result.status === 'matched') {
      expect(result.serviceCode).toBe('putty_walls');
    }
  });

  it('не подменяет единицу молча', async () => {
    const result = await matcher.match('унитаз', 'm2');
    expect(result.status).toBe('matched');
    if (result.status === 'matched') {
      expect(result.unitCode).toBe('pcs');
      expect(result.unitMismatch).toBe(true);
    }
  });

  it('возвращает not_found для чужой работы', async () => {
    const result = await matcher.match('монтаж ядерного реактора');
    expect(result.status).toBe('not_found');
  });

  it('возвращает ambiguous при одинаковых названиях', async () => {
    await build([
      { id: 's-d1', code: 'd1', name: 'Монтаж люстры', defaultUnitId: 'u-pcs' },
      { id: 's-d2', code: 'd2', name: 'Монтаж люстры', defaultUnitId: 'u-pcs' },
    ]);
    const result = await matcher.match('монтаж люстры');
    expect(result.status).toBe('ambiguous');
  });

  it('кэширует каталог между вызовами', async () => {
    await matcher.match('кафель');
    await matcher.match('унитаз');
    expect(prisma.service.findMany).toHaveBeenCalledTimes(1);
  });

  it('считает usl и pcs одной счётной единицей', async () => {
    const result = await matcher.match('унитаз', 'usl');
    expect(result.status).toBe('matched');
    if (result.status === 'matched') {
      expect(result.unitCode).toBe('pcs');
      expect(result.unitMismatch).toBe(false);
    }
  });
  it('отдаёт человекочитаемые имена единиц', async () => {
    const result = await matcher.match('унитаз', 'm2');
    expect(result.status).toBe('matched');
    if (result.status === 'matched') {
      expect(result.unitName).toBe('шт');
      expect(result.requestedUnitName).toBe('м²');
      expect(result.unitMismatch).toBe(true);
    }
  });
});
