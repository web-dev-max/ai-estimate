import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { ExtractedItem } from '@ai-smeta/validation';
import { Prisma } from '../../database/generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { WorkExtractorService } from '../ai/work-extractor.service';
import { CatalogMatcherService } from '../catalog/catalog-matcher.service';
import { PriceResolverService } from '../pricing/price-resolver.service';
import { QuestionEngineService } from './question-engine.service';
import { UsageQuotaService } from './usage-quota.service';
import type { DraftLine, EstimateDraft } from './draft/draft.types';

export interface BuildDraftInput {
  text: string;
  userId: string;
  organizationId?: string | null;
  regionCode?: string | null;
  conversationId?: string | null;
  previousDraft?: EstimateDraft | null;
  previousText?: string | null;
}

@Injectable()
export class EstimateDraftService {
  private readonly logger = new Logger(EstimateDraftService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly extractor: WorkExtractorService,
    private readonly matcher: CatalogMatcherService,
    private readonly prices: PriceResolverService,
    private readonly questions: QuestionEngineService,
    private readonly quota: UsageQuotaService,
  ) {}

  async buildDraft(input: BuildDraftInput): Promise<EstimateDraft> {
    if (input.organizationId) {
      await this.assertOrganizationAccess(input.organizationId, input.userId);
    }
    await this.quota.assertCanExtract(input.userId);

    const region = await this.resolveRegion(input.regionCode);
    const allowedUnitCodes = await this.matcher.listUnitCodes();

    const extraction = await this.extractor.extract({
      text: input.text,
      allowedUnitCodes,
      regionName: region?.name ?? null,
      userId: input.userId,
      conversationId: input.conversationId,
      previousText: input.previousText ?? null,
    });

    const lines: DraftLine[] = [];
    for (const item of extraction.items) {
      lines.push(
        await this.buildLine(item, input, region?.id ?? null, input.previousDraft ?? null),
      );
    }

    const pricedTotal = lines
      .filter((line) => line.status === 'priced' && line.total)
      .reduce((sum, line) => sum.plus(line.total as string), new Prisma.Decimal(0));

    this.logger.log(
      `draft: ${lines.length} lines, ${lines.filter((l) => l.status === 'priced').length} priced`,
    );

    return {
      lines,
      questions: this.questions.build(lines, extraction.questions),
      pricedTotal: pricedTotal.toFixed(2),
      currency: lines.find((line) => line.currency)?.currency ?? 'RUB',
      hasGaps: lines.some((line) => line.status !== 'priced'),
      regionCode: region?.code ?? null,
      regionName: region?.name ?? null,
    };
  }

  private async buildLine(
    item: ExtractedItem,
    input: BuildDraftInput,
    regionId: string | null,
    previous: EstimateDraft | null,
  ): Promise<DraftLine> {
    const base: DraftLine = {
      serviceQuery: item.serviceQuery,
      quantity: item.quantity,
      requestedUnitCode: item.unitCode,
      requestedUnitName: item.unitCode ? await this.matcher.unitName(item.unitCode) : null,
      confidence: item.confidence,
      status: 'unmatched',
    };

    const outcome = await this.matcher.match(item.serviceQuery, item.unitCode);

    if (outcome.status === 'not_found') {
      return base;
    }

    if (outcome.status === 'ambiguous') {
      return {
        ...base,
        status: 'ambiguous',
        candidates: outcome.candidates.map((candidate) => ({
          serviceId: candidate.serviceId,
          serviceName: candidate.serviceName,
        })),
      };
    }

    const matched: DraftLine = {
      ...base,
      serviceId: outcome.serviceId,
      serviceCode: outcome.serviceCode,
      serviceName: outcome.serviceName,
      unitId: outcome.unitId,
      unitCode: outcome.unitCode,
      unitName: outcome.unitName,
      requestedUnitName: outcome.requestedUnitName,
      matchScore: outcome.score,
      status: 'needs_quantity',
    };

    // Объём, названный раньше по той же услуге, не переспрашиваем.
    const inherited =
      previous?.lines.find(
        (line) => line.serviceId === outcome.serviceId && line.quantity != null,
      )?.quantity ?? null;

    const quantity = item.quantity ?? inherited;

    if (quantity === null) {
      return matched;
    }

    const withQuantity: DraftLine = { ...matched, quantity };

    if (outcome.unitMismatch) {
      return { ...withQuantity, status: 'needs_unit' };
    }

    const resolved = await this.prices.resolve(outcome.serviceId, outcome.unitId, {
      userId: input.userId,
      organizationId: input.organizationId ?? undefined,
      regionId: regionId ?? undefined,
    });

    if (!resolved.found || !resolved.price) {
      return { ...withQuantity, status: 'no_price' };
    }

    return {
      ...withQuantity,
      status: 'priced',
      price: resolved.price.toFixed(2),
      currency: resolved.currency ?? 'RUB',
      source: resolved.source,
      priceListItemId: resolved.priceListItemId,
      total: resolved.price.mul(quantity).toFixed(2),
    };
  }

  async assertOrganizationAccess(
    organizationId: string,
    userId: string,
  ): Promise<void> {
    const member = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      select: { id: true },
    });
    if (member) return;

    const owned = await this.prisma.organization.findFirst({
      where: { id: organizationId, ownerId: userId },
      select: { id: true },
    });
    if (owned) return;

    throw new ForbiddenException('Нет доступа к прайсу этой организации');
  }

  private async resolveRegion(regionCode?: string | null) {
    if (!regionCode) return null;

    const region = await this.prisma.region.findUnique({
      where: { code: regionCode },
      select: { id: true, code: true, name: true },
    });

    if (!region) {
      throw new BadRequestException(`Неизвестный код региона: ${regionCode}`);
    }
    return region;
  }
}
