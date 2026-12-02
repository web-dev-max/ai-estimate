import { Prisma } from '../src/database/generated/prisma/client';
import { serializeEstimate } from '../src/common/utils/estimatesLineQuestion';

describe('serializeEstimate', () => {
  it('приводит деньги к двум знакам, количество и коэффициент к трём', () => {
    const result = serializeEstimate({
      id: 'e-1',
      userId: 'u-1',
      organizationId: null,
      title: 'Смета',
      customerName: null,
      locationId: null,
      status: 'draft',
      workTotal: new Prisma.Decimal('20000'),
      materialTotal: new Prisma.Decimal('0'),
      discountTotal: new Prisma.Decimal('2000'),
      grandTotal: new Prisma.Decimal('18000'),
      currency: 'RUB',
      createdAt: new Date(),
      updatedAt: new Date(),
      items: [
        {
          id: 'i-1',
          estimateId: 'e-1',
          serviceId: 's-1',
          description: 'Плитка',
          quantity: new Prisma.Decimal('12'),
          unitId: 'u-m2',
          unitPrice: new Prisma.Decimal('1500'),
          coefficient: new Prisma.Decimal('1'),
          totalPrice: new Prisma.Decimal('18000'),
          source: 'system',
          position: 0,
        },
      ],
    });

    expect(result.grandTotal).toBe('18000.00');
    expect(result.materialTotal).toBe('0.00');
    expect(result.items[0].quantity).toBe('12.000');
    expect(result.items[0].unitPrice).toBe('1500.00');
    expect(result.items[0].coefficient).toBe('1.000');
  });
});
