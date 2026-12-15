import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { containsWholePhrase, diceSimilarity, normalizePhrase, unitsCompatible } from '../../common/utils/catalogMatcher';
import { AMBIGUITY_GAP, CACHE_TTL_MS, CONTAINMENT_SCORE, MATCH_THRESHOLD } from '../../common/constant';
import { CatalogEntry, MatchOutcome, CatalogCache } from './interface';

@Injectable()
export class CatalogMatcherService {
  private cache: CatalogCache | null = null;

  constructor(private readonly prisma: PrismaService) {}

  invalidate(): void {
    this.cache = null;
  }

  private async load(): Promise<CatalogCache> {
    if (this.cache && Date.now() - this.cache.loadedAt < CACHE_TTL_MS) {
      return this.cache;
    }

    const [services, aliases, units] = await Promise.all([
      this.prisma.service.findMany({
        where: { isActive: true },
        select: { id: true, code: true, name: true, defaultUnitId: true },
      }),
      this.prisma.serviceAlias.findMany({ select: { alias: true, serviceId: true } }),
      this.prisma.unit.findMany({ select: { id: true, code: true, name: true } }),
    ]);

    const unitById = new Map(units.map((unit) => [unit.id, unit]));
    const unitNameByCode = new Map(units.map((unit) => [unit.code, unit.name]));

    const aliasesByService = new Map<string, string[]>();
    for (const alias of aliases) {
      const list = aliasesByService.get(alias.serviceId) ?? [];
      list.push(normalizePhrase(alias.alias));
      aliasesByService.set(alias.serviceId, list);
    }

    const entries: CatalogEntry[] = services.map((service) => {
      const unit = unitById.get(service.defaultUnitId);
      return {
        serviceId: service.id,
        serviceCode: service.code,
        serviceName: service.name,
        unitId: service.defaultUnitId,
        unitCode: unit?.code ?? '',
        unitName: unit?.name ?? unit?.code ?? '',
        phrases: [
          normalizePhrase(service.name),
          ...(aliasesByService.get(service.id) ?? []),
        ],
      };
    });

    this.cache = { entries, unitNameByCode, loadedAt: Date.now() };
    return this.cache;
  }

  async unitName(code: string): Promise<string | null> {
    const { unitNameByCode } = await this.load();
    return unitNameByCode.get(code) ?? null;
  }

  async listUnitCodes(): Promise<string[]> {
    const units = await this.prisma.unit.findMany({
      select: { code: true },
      orderBy: { code: 'asc' },
    });
    return units.map((unit) => unit.code);
  }

  async match(query: string, requestedUnitCode?: string | null): Promise<MatchOutcome> {
    const normalized = normalizePhrase(query);
    if (normalized.length < 2) return { status: 'not_found' };

    const { entries, unitNameByCode } = await this.load();

    const scored = entries
      .map((entry) => {
        let best = 0;
        for (const phrase of entry.phrases) {
          const dice = diceSimilarity(normalized, phrase);
          const score = containsWholePhrase(normalized, phrase)
            ? Math.max(CONTAINMENT_SCORE, dice)
            : dice;
          if (score > best) best = score;
        }
        return { entry, score: best };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);

    const top = scored[0];
    if (!top || top.score < MATCH_THRESHOLD) return { status: 'not_found' };

    const runnerUp = scored[1];
    const isTooClose =
      runnerUp !== undefined &&
      runnerUp.score >= MATCH_THRESHOLD &&
      top.score - runnerUp.score < AMBIGUITY_GAP &&
      (top.score < 1 || runnerUp.score === 1);

    if (isTooClose) {
      return {
        status: 'ambiguous',
        candidates: scored.slice(0, 3).map((item) => ({
          serviceId: item.entry.serviceId,
          serviceName: item.entry.serviceName,
          score: Number(item.score.toFixed(3)),
        })),
      };
    }

    return {
      status: 'matched',
      serviceId: top.entry.serviceId,
      serviceCode: top.entry.serviceCode,
      serviceName: top.entry.serviceName,
      unitId: top.entry.unitId,
      unitCode: top.entry.unitCode,
      unitName: top.entry.unitName,
      requestedUnitName: requestedUnitCode
        ? (unitNameByCode.get(requestedUnitCode) ?? requestedUnitCode)
        : null,
      score: Number(top.score.toFixed(3)),
      unitMismatch: !unitsCompatible(requestedUnitCode, top.entry.unitCode),
    };
  }
}
