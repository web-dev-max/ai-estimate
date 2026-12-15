import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../src/database/generated/prisma/client';
import { PrismaService } from '../src/database/prisma.service';
import { WorkExtractorService } from '../src/modules/ai/work-extractor.service';
import { CatalogMatcherService } from '../src/modules/catalog/catalog-matcher.service';
import { EstimateDraftService } from '../src/modules/estimates/estimate-draft.service';
import { QuestionEngineService } from '../src/modules/estimates/question-engine.service';
import { PriceResolverService } from '../src/modules/pricing/price-resolver.service';
import { UsageQuotaService } from '../src/modules/estimates/usage-quota.service';

const matched = {
  status: 'matched' as const,
  serviceId: 's-tile',
  serviceCode: 'tile_install',
  serviceName: 'Укладка плитки',
  unitId: 'u-m2',
  unitCode: 'm2',
  score: 1,
  unitMismatch: false,
  unitName: 'м²',
  requestedUnitName: null,
};

const item = (overrides: Record<string, unknown> = {}) => ({
  serviceQuery: 'укладка плитки',
  quantity: 12,
  unitCode: 'm2',
  room: null,
  confidence: 0.9,
  ...overrides,
});

describe('EstimateDraftService', () => {
  let service: EstimateDraftService;
  let extractor: { extract: jest.Mock };
  let matcher: { match: jest.Mock; listUnitCodes: jest.Mock; unitName: jest.Mock };
  let prices: { resolve: jest.Mock };
  let prisma: { region: { findUnique: jest.Mock } };

  beforeEach(async () => {
    extractor = { extract: jest.fn().mockResolvedValue({ items: [item()], questions: [] }) };
    matcher = {
      match: jest.fn().mockResolvedValue(matched),
      listUnitCodes: jest.fn().mockResolvedValue(['m2', 'm_p', 'pcs']),
      unitName: jest.fn().mockResolvedValue(null),
    };
    prices = {
      resolve: jest.fn().mockResolvedValue({
        found: true,
        price: new Prisma.Decimal('1350'),
        currency: 'RUB',
        source: 'system_national',
        priceListItemId: 'pli-1',
      }),
    };
    prisma = { region: { findUnique: jest.fn().mockResolvedValue(null) } };

    const module = await Test.createTestingModule({
      providers: [
        EstimateDraftService,
        QuestionEngineService,
        { provide: PrismaService, useValue: prisma },
        { provide: WorkExtractorService, useValue: extractor },
        { provide: CatalogMatcherService, useValue: matcher },
        { provide: PriceResolverService, useValue: prices },
        { provide: UsageQuotaService, useValue: { assertCanExtract: jest.fn() } }
      ],
    }).compile();

    service = module.get(EstimateDraftService);
  });

  const build = (overrides: Record<string, unknown> = {}) =>
    service.buildDraft({ text: 'плитка 12 м2', userId: 'user-1', ...overrides });

  it('считает итог на Decimal и не оставляет дыр', async () => {
    const draft = await build();

    expect(draft.lines[0].status).toBe('priced');
    expect(draft.lines[0].total).toBe('16200.00');
    expect(draft.pricedTotal).toBe('16200.00');
    expect(draft.hasGaps).toBe(false);
    expect(draft.questions).toEqual([]);
  });

  it('не выдумывает услугу, если её нет в каталоге', async () => {
    matcher.match.mockResolvedValue({ status: 'not_found' });
    const draft = await build();

    expect(draft.lines[0].status).toBe('unmatched');
    expect(draft.lines[0].price).toBeUndefined();
    expect(draft.hasGaps).toBe(true);
    expect(draft.questions[0].code).toBe('unmatched');
    expect(prices.resolve).not.toHaveBeenCalled();
  });

  it('спрашивает объём вместо подстановки числа', async () => {
    extractor.extract.mockResolvedValue({ items: [item({ quantity: null })], questions: [] });
    const draft = await build();

    expect(draft.lines[0].status).toBe('needs_quantity');
    expect(draft.questions[0].code).toBe('missing_quantity');
    expect(prices.resolve).not.toHaveBeenCalled();
  });

  it('не считает цену в чужой единице', async () => {
    matcher.match.mockResolvedValue({ ...matched, unitMismatch: true });
    extractor.extract.mockResolvedValue({ items: [item({ unitCode: 'm_p' })], questions: [] });
    const draft = await build();

    expect(draft.lines[0].status).toBe('needs_unit');
    expect(draft.questions[0].code).toBe('needs_unit');
    expect(prices.resolve).not.toHaveBeenCalled();
  });

  it('оставляет строку без цены, если расценки нет', async () => {
    prices.resolve.mockResolvedValue({ found: false });
    const draft = await build();

    expect(draft.lines[0].status).toBe('no_price');
    expect(draft.pricedTotal).toBe('0.00');
    expect(draft.questions[0].code).toBe('no_price');
  });

  it('передаёт кандидатов при неоднозначности', async () => {
    matcher.match.mockResolvedValue({
      status: 'ambiguous',
      candidates: [
        { serviceId: 'a', serviceName: 'Монтаж люстры', score: 1 },
        { serviceId: 'b', serviceName: 'Монтаж светильника', score: 1 },
      ],
    });
    const draft = await build();

    expect(draft.lines[0].status).toBe('ambiguous');
    expect(draft.questions[0].candidates).toHaveLength(2);
  });

  it('передаёт регион в резолвер', async () => {
    prisma.region.findUnique.mockResolvedValue({ id: 'r-77', code: '77', name: 'Москва' });
    const draft = await build({ regionCode: '77' });

    expect(prices.resolve).toHaveBeenCalledWith('s-tile', 'u-m2', {
      userId: 'user-1',
      organizationId: undefined,
      regionId: 'r-77',
    });
    expect(draft.regionName).toBe('Москва');
  });

  it('не переспрашивает объём, названный раньше', async () => {
    extractor.extract.mockResolvedValue({
      items: [item({ quantity: null })],
      questions: [],
    });

    const draft = await service.buildDraft({
      text: 'плитка будет в ванной',
      userId: 'user-1',
      previousDraft: {
        lines: [
          {
            serviceQuery: 'укладка плитки',
            serviceId: 's-tile',
            serviceName: 'Укладка плитки',
            unitId: 'u-m2',
            unitCode: 'm2',
            quantity: 24,
            price: '1350.00',
            total: '32400.00',
            confidence: 1,
            status: 'priced',
          },
        ],
        questions: [],
        pricedTotal: '32400.00',
        currency: 'RUB',
        hasGaps: false,
        regionCode: null,
        regionName: null,
      },
    });

    expect(draft.lines[0].quantity).toBe(24);
    expect(draft.lines[0].status).toBe('priced');
    expect(draft.lines[0].total).toBe('32400.00');
    expect(prices.resolve).toHaveBeenCalledTimes(1);
  });

  it('отклоняет неизвестный код региона', async () => {
    await expect(build({ regionCode: '99' })).rejects.toBeInstanceOf(BadRequestException);
  });
});
