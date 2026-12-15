import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateEstimateRequest,
  EstimateItemRequest,
  EstimateMaterialRequest,
  UpdateEstimateRequest,
} from '@ai-smeta/validation';
import { PrismaService } from '../../database/prisma.service';
import { PriceResolverService } from '../pricing/price-resolver.service';
import { ConversationStateService } from '../conversations/conversation-state.service';
import type { Decimalish, DiscountInput, DraftLine, ItemSourceValue } from './draft/draft.types';
import { EstimateDraftService } from './estimate-draft.service';
import { EstimateCalculatorService } from './estimate-calculator.service';
import { PriceSource } from '../pricing/interface';
import { ESTIMATE_INCLUDE } from '../../common/constant';
import { mapSource } from '../../common/utils/estimate-serializer';
import { serializeEstimate, serializeEstimateListItem } from '../../common/utils/estimate-serializer';
import { Prisma } from '../../database/generated/prisma/client';

@Injectable()
export class EstimatesService {
  private readonly logger = new Logger(EstimatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly calculator: EstimateCalculatorService,
    private readonly conversations: ConversationStateService,
    private readonly drafts: EstimateDraftService,
    private readonly prices: PriceResolverService,
  ) {}

  /** Скидка берётся из запроса, иначе восстанавливается из сохранённой. */
  private resolveDiscount(
    input: UpdateEstimateRequest,
    current: { discountKind?: string | null; discountValue?: Decimalish | null },
  ): DiscountInput | null {
    if (input.discount !== undefined) {
      return (input.discount ?? null) as DiscountInput | null;
    }
    if (current.discountValue == null) return null;

    if (current.discountKind === 'percent') {
      return { kind: 'percent', value: String(current.discountValue) };
    }
    if (current.discountKind === 'amount') {
      return { kind: 'amount', value: String(current.discountValue) };
    }
    return null;
  }

  private async resolveMaterials(items: EstimateMaterialRequest[]) {
    const materialIds = [
      ...new Set(items.flatMap((i) => (i.materialId ? [i.materialId] : []))),
    ];
    const unitIds = [...new Set(items.map((i) => i.unitId))];

    const [materials, units] = await Promise.all([
      materialIds.length
        ? this.prisma.material.findMany({
            where: { id: { in: materialIds }, isActive: true },
            select: { id: true, name: true, unitId: true },
          })
        : Promise.resolve([]),
      this.prisma.unit.findMany({ where: { id: { in: unitIds } }, select: { id: true } }),
    ]);

    const byId = new Map(materials.map((m) => [m.id, m]));
    const knownUnits = new Set(units.map((u) => u.id));

    return items.map((item) => {
      if (!knownUnits.has(item.unitId)) {
        throw new BadRequestException('Неизвестная единица измерения');
      }
      if (item.materialId) {
        const material = byId.get(item.materialId);
        if (!material) {
          throw new BadRequestException('Материал отсутствует в справочнике');
        }
        if (material.unitId !== item.unitId) {
          throw new BadRequestException(
            `Единица недопустима для материала «${material.name}»`,
          );
        }
      }
      return {
        materialId: item.materialId ?? null,
        unitId: item.unitId,
        description: item.description,
        quantity: item.quantity,
        coefficient: item.coefficient ?? 1,
        unitPrice: item.unitPrice,
        source: 'manual' as ItemSourceValue,
      };
    });
  }

  async createFromConversation(userId: string, input: CreateEstimateRequest) {
    const state = await this.conversations.read(input.conversationId, userId);
    const { draft } = state;
    if (!draft) {
      throw new BadRequestException('В диалоге нет черновика сметы');
    }

    if (state.organizationId) {
      await this.drafts.assertOrganizationAccess(state.organizationId, userId);
    }

    const priced = draft.lines.filter((line) => line.status === 'priced');
    if (priced.length === 0) {
      throw new BadRequestException('Нет ни одной позиции с подтверждённой ценой');
    }

    const skipped = draft.lines
      .filter((line) => line.status !== 'priced')
      .map((line) => ({ serviceQuery: line.serviceQuery, status: line.status }));

    await this.assertPricesUnchanged(priced);

    const region = state.regionCode
      ? await this.prisma.region.findUnique({
          where: { code: state.regionCode },
          select: { id: true },
        })
      : null;

    const calculation = this.calculator.calculate({
      works: priced.map((line) => ({
        quantity: line.quantity as number,
        unitPrice: line.price as string,
      })),
      discount: (input.discount ?? null) as DiscountInput | null,
    });

    const items = priced.map((line, index) => ({
      serviceId: line.serviceId as string,
      unitId: line.unitId as string,
      // Снимок описания на момент создания — требование DATABASE.md.
      description: (line.serviceName ?? line.serviceQuery).slice(0, 512),
      quantity: calculation.works[index].quantity,
      unitPrice: calculation.works[index].unitPrice,
      coefficient: calculation.works[index].coefficient,
      totalPrice: calculation.works[index].totalPrice,
      source: mapSource(line.source as PriceSource),
      priceSourceDetail: line.source as PriceSource,
      priceListItemId: line.priceListItemId as string,
      position: index,
    }));

    const estimate = await this.prisma.estimate.create({
      data: {
        userId,
        organizationId: state.organizationId,
        locationId: region?.id ?? null,
        title: (input.title ?? `Смета: ${items[0].description}`).slice(0, 255),
        customerName: input.customerName ?? null,
        status: 'draft',
        currency: 'RUB',
        workTotal: calculation.workTotal,
        materialTotal: calculation.materialTotal,
        discountTotal: calculation.discountTotal,
        discountKind: input.discount?.kind ?? null,
        discountValue: input.discount
          ? new Prisma.Decimal(input.discount.value).toFixed(2)
          : null,
        grandTotal: calculation.grandTotal,
        items: { create: items },
      },
      include: ESTIMATE_INCLUDE,
    });

    this.logger.log(
      `estimate ${estimate.id}: ${items.length} позиций, ${skipped.length} пропущено`,
    );

    return { estimate: serializeEstimate(estimate), skipped };
  }

  async listForUser(params: { userId: string; cursor?: string; limit?: number }) {
    const limit = Math.min(params.limit ?? 20, 100);
    const rows = await this.prisma.estimate.findMany({
      where: { userId: params.userId },
      take: limit + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        title: true,
        status: true,
        grandTotal: true,
        currency: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    const hasNext = rows.length > limit;
    const items = hasNext ? rows.slice(0, limit) : rows;
    return {
      items: items.map(serializeEstimateListItem),
      nextCursor: hasNext ? items[items.length - 1].id : null,
    };
  }

  async getOwned(estimateId: string, userId: string) {
    const estimate = await this.prisma.estimate.findFirst({
      where: { id: estimateId, userId },
      include: ESTIMATE_INCLUDE,
    });
    if (!estimate) throw new NotFoundException('Смета не найдена');
    return serializeEstimate(estimate);
  }

  async update(estimateId: string, userId: string, input: UpdateEstimateRequest) {
    const current = await this.getOwned(estimateId, userId);
    const discount = this.resolveDiscount(input, current);

    const meta = {
      ...(input.title === undefined ? {} : { title: input.title }),
      ...(input.customerName === undefined ? {} : { customerName: input.customerName }),
      ...(input.status === undefined ? {} : { status: input.status }),
    };

    const replacesWorks = input.items !== undefined;
    const replacesMaterials = input.materials !== undefined;

    if (!replacesWorks && !replacesMaterials && input.discount === undefined) {
      const updated = await this.prisma.estimate.update({
        where: { id: estimateId },
        data: meta,
        include: ESTIMATE_INCLUDE,
      });
      return serializeEstimate(updated);
    }

    // Нетронутую сторону не пересобираем: снимок цены обязан сохраниться.
    const resolvedWorks = replacesWorks
      ? await this.resolveItems(input.items as EstimateItemRequest[], {
          userId,
          organizationId: current.organizationId,
          regionId: current.locationId,
        })
      : null;

    const resolvedMaterials = replacesMaterials
      ? await this.resolveMaterials(input.materials as EstimateMaterialRequest[])
      : null;

    const calculation = this.calculator.calculate({
      works: (resolvedWorks ?? current.items).map((i) => ({
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        coefficient: i.coefficient,
      })),
      materials: (resolvedMaterials ?? current.materials).map((i) => ({
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        coefficient: i.coefficient,
      })),
      discount,
    });

    const workRows = resolvedWorks?.map((item, index) => ({
      estimateId,
      serviceId: item.serviceId,
      unitId: item.unitId,
      description: item.description.slice(0, 512),
      quantity: calculation.works[index].quantity,
      unitPrice: calculation.works[index].unitPrice,
      coefficient: calculation.works[index].coefficient,
      totalPrice: calculation.works[index].totalPrice,
      source: item.source,
      priceSourceDetail: item.priceSourceDetail,
      priceListItemId: item.priceListItemId,
      position: index,
    }));

    const materialRows = resolvedMaterials?.map((item, index) => ({
      estimateId,
      materialId: item.materialId,
      unitId: item.unitId,
      description: item.description.slice(0, 512),
      quantity: calculation.materials[index].quantity,
      unitPrice: calculation.materials[index].unitPrice,
      coefficient: calculation.materials[index].coefficient,
      totalPrice: calculation.materials[index].totalPrice,
      source: item.source,
      position: index,
    }));

    const updated = await this.prisma.$transaction(async (tx) => {
      if (workRows) {
        await tx.estimateItem.deleteMany({ where: { estimateId } });
        await tx.estimateItem.createMany({ data: workRows });
      }
      if (materialRows) {
        await tx.estimateMaterial.deleteMany({ where: { estimateId } });
        await tx.estimateMaterial.createMany({ data: materialRows });
      }
      return tx.estimate.update({
        where: { id: estimateId },
        data: {
          ...meta,
          workTotal: calculation.workTotal,
          materialTotal: calculation.materialTotal,
          discountTotal: calculation.discountTotal,
          grandTotal: calculation.grandTotal,
          discountKind: discount?.kind ?? null,
          discountValue: discount ? new Prisma.Decimal(discount.value).toFixed(2) : null,
        },
        include: ESTIMATE_INCLUDE,
      });
    });

    return serializeEstimate(updated);
  }

  /** Каталог авторитетен: цену для услуги клиент передать не может. */
  private async resolveItems(
    items: EstimateItemRequest[],
    context: { userId: string; organizationId: string | null; regionId: string | null },
  ) {
    const serviceIds = [...new Set(items.flatMap((i) => (i.serviceId ? [i.serviceId] : [])))];
    const unitIds = [...new Set(items.map((i) => i.unitId))];

    const [services, units] = await Promise.all([
      serviceIds.length
        ? this.prisma.service.findMany({
            where: { id: { in: serviceIds }, isActive: true },
            select: { id: true, name: true, defaultUnitId: true },
          })
        : Promise.resolve([]),
      this.prisma.unit.findMany({ where: { id: { in: unitIds } }, select: { id: true } }),
    ]);

    const serviceById = new Map(services.map((s) => [s.id, s]));
    const unitIdsKnown = new Set(units.map((u) => u.id));

    const result = [];
    for (const item of items) {
      if (!unitIdsKnown.has(item.unitId)) {
        throw new BadRequestException('Неизвестная единица измерения');
      }

      if (!item.serviceId) {
        if (item.unitPrice === undefined) {
          throw new BadRequestException('Для ручной позиции нужна цена за единицу');
        }
        result.push({
          serviceId: null,
          unitId: item.unitId,
          description: item.description,
          quantity: item.quantity,
          coefficient: item.coefficient ?? 1,
          unitPrice: item.unitPrice,
          source: 'manual' as ItemSourceValue,
          priceSourceDetail: 'manual',
          priceListItemId: null,
        });
        continue;
      }

      const service = serviceById.get(item.serviceId);
      if (!service) {
        throw new BadRequestException('Услуга отсутствует в каталоге');
      }
      if (service.defaultUnitId !== item.unitId) {
        throw new BadRequestException(
          `Единица недопустима для услуги «${service.name}»`,
        );
      }

      const price = await this.prices.resolve(item.serviceId, item.unitId, {
        userId: context.userId,
        organizationId: context.organizationId ?? undefined,
        regionId: context.regionId ?? undefined,
      });
      if (!price.found || !price.price || !price.source) {
        throw new BadRequestException(
          `Нет подтверждённой цены для «${service.name}»`,
        );
      }

      result.push({
        serviceId: item.serviceId,
        unitId: item.unitId,
        description: item.description,
        quantity: item.quantity,
        coefficient: item.coefficient ?? 1,
        unitPrice: price.price.toFixed(2),
        source: mapSource(price.source),
        priceSourceDetail: price.source,
        priceListItemId: price.priceListItemId ?? null,
      });
    }
    return result;
  }

  /** Цена могла измениться между черновиком и сохранением — снимок обязан быть актуальным. */
  private async assertPricesUnchanged(lines: DraftLine[]): Promise<void> {
    const ids = lines.flatMap((l) => (l.priceListItemId ? [l.priceListItemId] : []));
    if (ids.length !== lines.length) {
      throw new BadRequestException('Позиция без ссылки на расценку не может быть сохранена');
    }

    const rows = await this.prisma.priceListItem.findMany({
      where: { id: { in: ids } },
      select: { id: true, serviceId: true, unitId: true, price: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));

    const stale: string[] = [];
    for (const line of lines) {
      const row = byId.get(line.priceListItemId as string);
      if (
        !row ||
        row.serviceId !== line.serviceId ||
        row.unitId !== line.unitId ||
        row.price.toFixed(2) !== line.price
      ) {
        stale.push(line.serviceName ?? line.serviceQuery);
      }
    }

    if (stale.length) {
      throw new ConflictException(
        `Цены изменились: ${stale.join(', ')}. Обновите черновик и повторите сохранение.`,
      );
    }
  }
}
