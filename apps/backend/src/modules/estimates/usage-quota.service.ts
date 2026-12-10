import { HttpException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class UsageQuotaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Пустая FREE_EXTRACTION_LIMIT — лимита нет (режим тестирования).
   * После запуска ставим 2 — бесплатный тариф ограничен без правки кода.
   */
  async assertCanExtract(userId: string): Promise<void> {
    const raw = this.config.get<string>('FREE_EXTRACTION_LIMIT');
    if (!raw) return;

    const limit = Number(raw);
    if (!Number.isFinite(limit) || limit <= 0) return;

    const used = await this.prisma.aiRequest.count({
      where: { userId, status: 'success' },
    });

    if (used >= limit) {
      throw new HttpException(
        `Бесплатный лимит исчерпан: ${used} из ${limit}. Оформите подписку.`,
        402,
      );
    }
  }
}
