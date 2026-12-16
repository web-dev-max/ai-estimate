import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ConversationStateService } from '../conversations/conversation-state.service';
import { EstimateDraftService } from '../estimates/estimate-draft.service';
import { EstimatesService } from '../estimates/estimates.service';
import { formatDraftReply, formatSummaryReply, helpText } from '../estimates/draft/draft-reply';
import { IntentClassifierService } from './intent-classifier.service';
import type { IncomingMessage, MessengerAdapter, MessengerIntent } from './messenger.types';
import { UpdateDedupService } from './update-dedup.service';
import { FAILURE_REPLY } from '../../common/constant';
import { mergeDrafts } from '../estimates/draft/draft-merge';
import { applyManualPrice, findLineIndex, UnitInfo } from '../estimates/draft/draft-edit';
import { CatalogMatcherService } from '../catalog/catalog-matcher.service';

@Injectable()
export class MessengerDispatcherService {
  private readonly logger = new Logger(MessengerDispatcherService.name);

  constructor(
    private readonly dedup: UpdateDedupService,
    private readonly intent: IntentClassifierService,
    private readonly prisma: PrismaService,
    private readonly conversations: ConversationStateService,
    private readonly drafts: EstimateDraftService,
    private readonly estimates: EstimatesService,
    private readonly matcher: CatalogMatcherService,
  ) {}

  async handle(adapter: MessengerAdapter, message: IncomingMessage): Promise<void> {
    if (!(await this.dedup.claim(adapter.provider, message.updateId))) {
      this.logger.log(`duplicate skipped: ${adapter.provider}:${message.updateId}`);
      return;
    }

    const started = Date.now();
    const target = {
      chatId: message.chatId,
      chatType: message.chatType,
      peerUserId: message.externalUserId,
    };

    try {
      const userId = await this.resolveUser(message);
      const intent = this.intent.classify(message.text);
      let typing: NodeJS.Timeout | undefined;

      if (intent.kind === 'estimate') {
        await adapter.sendTyping?.(target).catch(() => undefined);
        typing = setInterval(() => {
          void adapter.sendTyping?.(target).catch(() => undefined);
        }, 4_000);
      }

      try {
        const text = await this.buildReply(userId, intent);
        await adapter.sendMessage({ ...target, text });
        this.logger.log(
          `handled ${adapter.provider}:${message.updateId} user=${userId} in ${Date.now() - started}ms`,
        );
      } finally {
        if (typing) clearInterval(typing);
      }
    } catch (error) {
      this.logger.error(`dispatch failed: ${String(error)}`);
      await adapter
        .sendMessage({ ...target, text: FAILURE_REPLY })
        .catch(() => undefined);
    }
  }

  private async applyPrice(
    userId: string,
    intent: { work: string; price: string; unitCode?: string },
  ): Promise<string> {
    const conversationId = await this.conversations.ensureActive(userId);
    const state = await this.conversations.read(conversationId, userId);

    if (!state.draft || state.draft.lines.length === 0) {
      return 'Сметы пока нет. Сначала опишите работы текстом.';
    }

    const outcome = await this.matcher.match(intent.work);
    const serviceId = outcome.status === 'matched' ? outcome.serviceId : null;
    const index = findLineIndex(state.draft, serviceId, intent.work);

    if (index < 0) {
      return `Не нашёл в смете работу «${intent.work}». Напишите название как в списке.`;
    }

    const line = state.draft.lines[index];
    let unit: UnitInfo | undefined;

    if (!line.unitId) {
      const code = intent.unitCode ?? line.requestedUnitCode;
      if (!code) {
        return `Укажите единицу: цена ${intent.work} ${intent.price} шт`;
      }
      const found = await this.matcher.unitByCode(code);
      if (!found) {
        return `Не понял единицу «${code}». Напишите: шт, м2, м.п., час.`;
      }
      unit = found;
    }

    const updated = applyManualPrice(state.draft, index, intent.price, unit);

    await this.conversations.save(conversationId, userId, {
      ...state,
      draft: updated,
      lastUserText: `цена ${intent.work} ${intent.price}`,
    });

    return `Поставил вашу цену.\n${formatDraftReply(updated)}`;
  }

  private async applyRegion(userId: string, query: string): Promise<string> {
    const stem = query.toLowerCase().replace(/ё/g, 'е').replace(/[аеёиоуыэюя]+$/u, '');
    const candidates = await this.prisma.region.findMany({
      where: { name: { startsWith: stem.length >= 4 ? stem : query, mode: 'insensitive' } },
      select: { code: true, name: true },
      take: 5,
    });

    if (candidates.length === 0) {
      return `Не нашёл регион «${query}». Напишите город, например: я в Краснодаре`;
    }

    const region = candidates.sort((a, b) => a.name.length - b.name.length)[0];
    const conversationId = await this.conversations.ensureActive(userId);
    const state = await this.conversations.read(conversationId, userId);

    await this.conversations.save(conversationId, userId, {
      ...state,
      regionCode: region.code,
      lastUserText: `я в ${query}`,
    });

    return `Регион: ${region.name}. Пришлите работы заново — пересчитаю по местным ценам.`;
  }

  private async buildReply(userId: string, intent: MessengerIntent): Promise<string> {
    if (intent.kind === 'smalltalk') return helpText();

    if (intent.kind === 'command') {
      if (intent.name === 'estimates') return this.listEstimates(userId);
      if (intent.name === 'cancel') return this.cancelDraft(userId);
      return helpText();
    }

    if (intent.kind === 'price') return this.applyPrice(userId, intent);
    if (intent.kind === 'region') return this.applyRegion(userId, intent.query);

    const conversationId = await this.conversations.ensureActive(userId);
    const state = await this.conversations.read(conversationId, userId);

    if (intent.kind === 'summary') {
      return formatSummaryReply(state.draft);
    }

    const draft = await this.drafts.buildDraft({
      text: intent.text,
      userId,
      organizationId: state.organizationId,
      regionCode: state.regionCode,
      conversationId,
      previousDraft: state.draft,
      previousText: state.lastUserText,
    });

    const merged = mergeDrafts(state.draft, draft);
    const hadDraft = (state.draft?.lines.length ?? 0) > 0;
    const prefix = !hadDraft
      ? ''
      : merged.added > 0
        ? 'Добавил.\n'
        : merged.updated > 0
          ? 'Обновил.\n'
          : '';

    const reply = prefix + formatDraftReply(merged.draft);

    await this.conversations.save(conversationId, userId, {
      draft: merged.draft,
      regionCode: merged.draft.regionCode,
      organizationId: state.organizationId,
      lastUserText: intent.text,
    });

    await this.conversations.appendMessage({
      conversationId,
      role: 'user',
      content: intent.text,
      messageType: 'text',
    });
    await this.conversations.appendMessage({
      conversationId,
      role: 'assistant',
      content: reply,
      messageType: 'estimate_draft',
      metadata: {
        hasGaps: merged.draft.hasGaps,
        questions: merged.draft.questions.length,
        added: merged.added,
        updated: merged.updated,
      },
    });

    return reply;
  }

  private async listEstimates(userId: string): Promise<string> {
    const { items } = await this.estimates.listForUser({ userId, limit: 5 });
    if (items.length === 0) return 'Смет пока нет. Опишите работы текстом.';

    return [
      'Последние сметы:',
      ...items.map((e) => `— ${e.title}: ${e.grandTotal} ${e.currency} (${e.status})`),
    ].join('\n');
  }

  private async cancelDraft(userId: string): Promise<string> {
    const conversationId = await this.conversations.ensureActive(userId);
    await this.conversations.save(conversationId, userId, {
      draft: null,
      regionCode: null,
      organizationId: null,
      lastUserText: null,
    });
    return 'Черновик сброшен. Опишите работы заново.';
  }

  /** Тот же путь, что в AuthService: аккаунт мессенджера → пользователь. */
  private async resolveUser(message: IncomingMessage): Promise<string> {
    const existing = await this.prisma.messengerAccount.findUnique({
      where: {
        provider_externalUserId: {
          provider: message.provider,
          externalUserId: message.externalUserId,
        },
      },
      select: { userId: true },
    });
    if (existing) return existing.userId;

    const created = await this.prisma.user.create({
      data: {
        status: 'active',
        messengerAccounts: {
          create: {
            provider: message.provider,
            externalUserId: message.externalUserId,
            username: message.username ?? null,
          },
        },
      },
      select: { id: true },
    });
    return created.id;
  }
}
