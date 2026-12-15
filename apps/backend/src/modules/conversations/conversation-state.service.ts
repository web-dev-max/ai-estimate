import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../database/generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { ConversationState } from '../estimates/draft/draft.types';
import { EMPTY_CONVERSATION_STATE } from '../../common/constant';

@Injectable()
export class ConversationStateService {
  constructor(private readonly prisma: PrismaService) {}

  /** Проверка принадлежности диалога — как для смет в API.md. */
  private async assertOwner(conversationId: string, userId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true, state: true },
    });

    if (!conversation) {
      throw new NotFoundException('Диалог не найден');
    }
    return conversation;
  }

  async ensure(userId: string, conversationId?: string | null): Promise<string> {
    if (conversationId) {
      await this.assertOwner(conversationId, userId);
      return conversationId;
    }

    const created = await this.prisma.conversation.create({
      data: {
        userId,
        state: EMPTY_CONVERSATION_STATE as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
    return created.id;
  }

  async read(conversationId: string, userId: string): Promise<ConversationState> {
    const conversation = await this.assertOwner(conversationId, userId);
    return (conversation.state as ConversationState | null) ?? EMPTY_CONVERSATION_STATE;
  }

  async save(
    conversationId: string,
    userId: string,
    state: ConversationState,
  ): Promise<void> {
    await this.assertOwner(conversationId, userId);
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { state: state as unknown as Prisma.InputJsonValue },
    });
  }

  /** Последний диалог пользователя или новый — иначе памяти не будет. */
  async ensureActive(userId: string): Promise<string> {
    const existing = await this.prisma.conversation.findFirst({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      select: { id: true },
    });
    if (existing) return existing.id;
    return this.ensure(userId);
  }

  async appendMessage(params: {
    conversationId: string;
    role: 'user' | 'assistant';
    content: string;
    messageType: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    await this.prisma.message.create({
      data: {
        conversationId: params.conversationId,
        role: params.role,
        content: params.content,
        messageType: params.messageType,
        metadata: params.metadata as Prisma.InputJsonValue | undefined,
      },
    });
  }
}
