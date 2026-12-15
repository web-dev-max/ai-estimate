import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../src/database/generated/prisma/client';
import { PrismaService } from '../src/database/prisma.service';
import { ConversationStateService } from '../src/modules/conversations/conversation-state.service';
import { EstimateCalculatorService } from '../src/modules/estimates/estimate-calculator.service';
import { EstimateDraftService } from '../src/modules/estimates/estimate-draft.service';
import { EstimatesService } from '../src/modules/estimates/estimates.service';
import { PriceResolverService } from '../src/modules/pricing/price-resolver.service';

const pricedLine = {
  serviceQuery: 'укладка плитки',
  serviceName: 'Укладка плитки',
  serviceId: 's-tile',
  unitId: 'u-m2',
  unitCode: 'm2',
  quantity: 12,
  price: '1500.00',
  currency: 'RUB',
  source: 'system_regional',
  priceListItemId: 'pli-1',
  total: '18000.00',
  confidence: 1,
  status: 'priced' as const,
};

const draft = {
  lines: [pricedLine],
  questions: [],
  pricedTotal: '18000.00',
  currency: 'RUB',
  hasGaps: false,
  regionCode: '77',
  regionName: 'Москва',
};

/** Сериализатор строгий: объект из БД обязан содержать все денежные поля. */
const storedEstimate = (overrides: Record<string, unknown> = {}) => ({
  id: 'e-1',
  userId: 'user-1',
  organizationId: null,
  locationId: 'r-77',
  title: 'Смета',
  customerName: null,
  status: 'draft',
  workTotal: '20000',
  materialTotal: '0',
  discountTotal: '0',
  discountKind: null,
  discountValue: null,
  grandTotal: '20000',
  currency: 'RUB',
  createdAt: new Date(),
  updatedAt: new Date(),
  items: [],
  materials: [],
  location: null,
  ...overrides,
});

const storedItem = (overrides: Record<string, unknown> = {}) => ({
  id: 'i-0',
  estimateId: 'e-1',
  description: 'Плитка',
  quantity: '12',
  unitId: 'u-m2',
  unitPrice: '1500',
  coefficient: '1',
  totalPrice: '18000',
  source: 'system',
  position: 0,
  ...overrides,
});

describe('EstimatesService', () => {
  let service: EstimatesService;
  let tx: {
    estimateItem: { deleteMany: jest.Mock; createMany: jest.Mock };
    estimate: { update: jest.Mock };
    estimateMaterial: { deleteMany: jest.Mock; createMany: jest.Mock };
  };
  let prisma: {
    region: { findUnique: jest.Mock };
    priceListItem: { findMany: jest.Mock };
    estimate: {
      create: jest.Mock;
      findFirst: jest.Mock;
      findMany: jest.Mock;
      update: jest.Mock;
    };
    service: { findMany: jest.Mock };
    unit: { findMany: jest.Mock };
    $transaction: jest.Mock;
    material: { findMany: jest.Mock };
  };
  let conversations: { read: jest.Mock };
  let drafts: { assertOrganizationAccess: jest.Mock };
  let prices: { resolve: jest.Mock };

  beforeEach(async () => {
    tx = {
      estimateItem: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      estimate: { update: jest.fn().mockImplementation(({ data }) => storedEstimate(data)) },
      estimateMaterial: {
         deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
         createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    prisma = {
      region: { findUnique: jest.fn().mockResolvedValue({ id: 'r-77' }) },
      priceListItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'pli-1',
            serviceId: 's-tile',
            unitId: 'u-m2',
            price: new Prisma.Decimal('1500'),
          },
        ]),
      },
      estimate: {
        create: jest.fn().mockImplementation(({ data }) =>
          storedEstimate({
            userId: data.userId,
            organizationId: data.organizationId ?? null,
            locationId: data.locationId ?? null,
            title: data.title,
            customerName: data.customerName ?? null,
            status: data.status,
            workTotal: data.workTotal,
            materialTotal: data.materialTotal,
            discountTotal: data.discountTotal,
            grandTotal: data.grandTotal,
            discountKind: data.discountKind ?? null,
            discountValue: data.discountValue ?? null,
            items: (data.items?.create ?? []).map(
              (row: Record<string, unknown>, index: number) =>
                storedItem({ id: `i-${index}`, ...row }),
            ),
          }),
        ),
        findFirst: jest.fn().mockImplementation(() => Promise.resolve(storedEstimate())),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockImplementation(({ data }) => storedEstimate(data)),
      },
      material: { findMany: jest.fn().mockResolvedValue([]) },
      service: { findMany: jest.fn().mockResolvedValue([]) },
      unit: { findMany: jest.fn().mockResolvedValue([{ id: 'u-m2' }]) },
      $transaction: jest.fn().mockImplementation((fn: (t: typeof tx) => unknown) => fn(tx)),
    };

    conversations = {
      read: jest.fn().mockResolvedValue({
        draft,
        regionCode: '77',
        organizationId: null,
        lastUserText: null,
      }),
    };
    drafts = { assertOrganizationAccess: jest.fn().mockResolvedValue(undefined) };
    prices = { resolve: jest.fn() };

    const module = await Test.createTestingModule({
      providers: [
        EstimatesService,
        EstimateCalculatorService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConversationStateService, useValue: conversations },
        { provide: EstimateDraftService, useValue: drafts },
        { provide: PriceResolverService, useValue: prices },
      ],
    }).compile();

    service = module.get(EstimatesService);
  });

  const create = (extra: Record<string, unknown> = {}) =>
    service.createFromConversation('user-1', { conversationId: 'conv-1', ...extra });

  it('сохраняет снимок цены, описания и источника', async () => {
    const { estimate } = await create();
    const data = prisma.estimate.create.mock.calls[0][0].data;

    expect(data.workTotal).toBe('18000.00');
    expect(data.grandTotal).toBe('18000.00');
    expect(data.items.create[0]).toMatchObject({
      description: 'Укладка плитки',
      unitPrice: '1500.00',
      coefficient: '1.000',
      totalPrice: '18000.00',
      source: 'system',
      priceSourceDetail: 'system_regional',
      priceListItemId: 'pli-1',
      position: 0,
    });
    expect(estimate.id).toBe('e-1');
    expect(estimate.items[0].unitPrice).toBe('1500.00');
    expect(estimate.grandTotal).toBe('18000.00');
  });

  it('пропускает позиции без подтверждённой цены и сообщает о них', async () => {
    conversations.read.mockResolvedValue({
      draft: {
        ...draft,
        lines: [pricedLine, { ...pricedLine, status: 'no_price', price: undefined }],
      },
      regionCode: '77',
      organizationId: null,
      lastUserText: null,
    });

    const { skipped } = await create();
    expect(skipped).toEqual([{ serviceQuery: 'укладка плитки', status: 'no_price' }]);
    expect(prisma.estimate.create.mock.calls[0][0].data.items.create).toHaveLength(1);
  });

  it('применяет скидку', async () => {
    await create({ discount: { kind: 'percent', value: 10 } });
    const data = prisma.estimate.create.mock.calls[0][0].data;
    expect(data.discountTotal).toBe('1800.00');
    expect(data.grandTotal).toBe('16200.00');
  });

  it('отказывает, если цена изменилась с момента черновика', async () => {
    prisma.priceListItem.findMany.mockResolvedValue([
      { id: 'pli-1', serviceId: 's-tile', unitId: 'u-m2', price: new Prisma.Decimal('1600') },
    ]);
    await expect(create()).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.estimate.create).not.toHaveBeenCalled();
  });

  it('отказывает без черновика', async () => {
    conversations.read.mockResolvedValue({
      draft: null,
      regionCode: null,
      organizationId: null,
      lastUserText: null,
    });
    await expect(create()).rejects.toBeInstanceOf(BadRequestException);
  });

  it('не пропускает чужую смету', async () => {
    prisma.estimate.findFirst.mockResolvedValue(null);
    await expect(service.getOwned('e-2', 'user-1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('не даёт передать свою цену для каталожной услуги', async () => {
    prisma.service.findMany.mockResolvedValue([
      { id: 's-tile', name: 'Укладка плитки', defaultUnitId: 'u-m2' },
    ]);
    prices.resolve.mockResolvedValue({
      found: true,
      price: new Prisma.Decimal('1500'),
      currency: 'RUB',
      source: 'system_regional',
      priceListItemId: 'pli-1',
    });

    await service.update('e-1', 'user-1', {
      items: [
        {
          serviceId: 's-tile',
          unitId: 'u-m2',
          description: 'Плитка',
          quantity: 2,
          unitPrice: 1,
        },
      ],
      discount: null,
    });

    expect(tx.estimateItem.createMany.mock.calls[0][0].data[0].unitPrice).toBe('1500.00');
  });

  it('отклоняет недопустимую для услуги единицу', async () => {
    prisma.service.findMany.mockResolvedValue([
      { id: 's-tile', name: 'Укладка плитки', defaultUnitId: 'u-m2' },
    ]);
    prisma.unit.findMany.mockResolvedValue([{ id: 'u-m2' }, { id: 'u-pcs' }]);

    await expect(
      service.update('e-1', 'user-1', {
        items: [{ serviceId: 's-tile', unitId: 'u-pcs', description: 'Плитка', quantity: 2 }],
        discount: null,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('пересчитывает скидку без изменения позиций', async () => {
    prisma.estimate.findFirst.mockResolvedValue(
      storedEstimate({
        discountTotal: '2000',
        grandTotal: '18000',
        items: [
          storedItem(),
          storedItem({
            id: 'i-1',
            description: 'Унитаз',
            quantity: '1',
            unitId: 'u-pcs',
            unitPrice: '2000',
            totalPrice: '2000',
            position: 1,
          }),
        ],
      }),
    );

    await service.update('e-1', 'user-1', { discount: { kind: 'percent', value: 20 } });

    const data = tx.estimate.update.mock.calls[0][0].data;
    expect(data.discountTotal).toBe('4000.00');
    expect(data.grandTotal).toBe('16000.00');
    expect(tx.estimateItem.createMany).not.toHaveBeenCalled();
  });
  it('материалы попадают в итог, работы не пересобираются', async () => {
    prisma.estimate.findFirst.mockResolvedValue(
      storedEstimate({ items: [storedItem()] }),
    );

    await service.update('e-1', 'user-1', {
      materials: [{ unitId: 'u-m2', description: 'Клей', quantity: 8, unitPrice: 450 }],
      discount: null,
    });

    const data = tx.estimate.update.mock.calls[0][0].data;
    expect(data.workTotal).toBe('18000.00');
    expect(data.materialTotal).toBe('3600.00');
    expect(data.grandTotal).toBe('21600.00');
    expect(tx.estimateItem.createMany).not.toHaveBeenCalled();
    expect(tx.estimateMaterial.createMany).toHaveBeenCalledTimes(1);
  });

  it('сохранённая скидка применяется без повторной передачи', async () => {
    prisma.estimate.findFirst.mockResolvedValue(
      storedEstimate({
        items: [storedItem()],
        discountKind: 'percent',
        discountValue: '10',
      }),
    );

    await service.update('e-1', 'user-1', {
      materials: [{ unitId: 'u-m2', description: 'Клей', quantity: 8, unitPrice: 450 }],
    });

    const data = tx.estimate.update.mock.calls[0][0].data;
    expect(data.discountKind).toBe('percent');
    expect(data.discountValue).toBe('10.00');
    expect(data.discountTotal).toBe('2160.00');
    expect(data.grandTotal).toBe('19440.00');
  });

  it('явный null снимает сохранённую скидку', async () => {
    prisma.estimate.findFirst.mockResolvedValue(
      storedEstimate({
        items: [storedItem()],
        discountKind: 'percent',
        discountValue: '10',
      }),
    );

    await service.update('e-1', 'user-1', { discount: null });

    const data = tx.estimate.update.mock.calls[0][0].data;
    expect(data.discountKind).toBeNull();
    expect(data.discountValue).toBeNull();
    expect(data.discountTotal).toBe('0.00');
    expect(data.grandTotal).toBe('18000.00');
  });

  it('правит только метаданные, не трогая итоги', async () => {
    await service.update('e-1', 'user-1', { title: 'Новое название' });

    expect(prisma.estimate.update).toHaveBeenCalledTimes(1);
    const data = prisma.estimate.update.mock.calls[0][0].data;
    expect(data).toEqual({ title: 'Новое название' });
    expect(tx.estimateItem.createMany).not.toHaveBeenCalled();
    expect(tx.estimateMaterial.createMany).not.toHaveBeenCalled();
  });

  it('отклоняет единицу, недопустимую для материала', async () => {
    prisma.material.findMany.mockResolvedValue([
      { id: 'm-glue', name: 'Клей плиточный', unitId: 'u-pcs' },
    ]);
    prisma.unit.findMany.mockResolvedValue([{ id: 'u-m2' }, { id: 'u-pcs' }]);

    await expect(
      service.update('e-1', 'user-1', {
        materials: [
          {
            materialId: 'm-glue',
            unitId: 'u-m2',
            description: 'Клей',
            quantity: 8,
            unitPrice: 450,
          },
        ],
        discount: null,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
