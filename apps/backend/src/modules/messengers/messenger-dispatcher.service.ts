import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ConversationStateService } from '../estimates/conversation-state.service';
import { EstimateDraftService } from '../estimates/estimate-draft.service';
import { EstimatesService } from '../estimates/estimates.service';
import { formatDraftReply, helpText } from '../../common/utils/draft-reply';
import { IntentClassifierService } from './intent-classifier.service';
import type { IncomingMessage, MessengerAdapter } from './messenger.types';
import { UpdateDedupService } from './update-dedup.service';
import { FAILURE_REPLY } from '../../common/constant';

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
  ) {}

  async handle(adapter: MessengerAdapter, message: IncomingMessage): Promise<void> {
    if (!(await this.dedup.claim(adapter.provider, message.updateId))) {
      return;
    }

    try {
      const userId = await this.resolveUser(message);
      const text = await this.buildReply(userId, message.text);
      await adapter.sendMessage({
        chatId: message.chatId,
        chatType: message.chatType,
        peerUserId: message.externalUserId,
        text,
      });
    } catch (error) {
      this.logger.error(`dispatch failed: ${String(error)}`);
      await adapter
        .sendMessage({
          chatId: message.chatId,
          chatType: message.chatType,
          peerUserId: message.externalUserId,
          text: FAILURE_REPLY
        })
        .catch(() => undefined);
    }
  }

  private async buildReply(userId: string, raw: string): Promise<string> {
    const intent = this.intent.classify(raw);

    if (intent.kind === 'smalltalk') return helpText();

    if (intent.kind === 'command') {
      if (intent.name === 'estimates') return this.listEstimates(userId);
      if (intent.name === 'cancel') return this.cancelDraft(userId);
      return helpText();
    }

    const state = await this.conversations.read(
      await this.conversations.ensure(userId),
      userId,
    );
    const conversationId = await this.conversations.ensure(userId);

    const draft = await this.drafts.buildDraft({
      text: intent.text,
      userId,
      organizationId: state.organizationId,
      regionCode: state.regionCode,
      conversationId,
    });

    await this.conversations.save(conversationId, userId, {
      draft,
      regionCode: state.regionCode,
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
      content: formatDraftReply(draft),
      messageType: 'estimate_draft',
      metadata: { hasGaps: draft.hasGaps, questions: draft.questions.length },
    });

    return formatDraftReply(draft);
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
    const conversationId = await this.conversations.ensure(userId);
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
