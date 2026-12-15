import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags, ApiParam } from '@nestjs/swagger';
import { createDraftSchema } from '@ai-smeta/validation';
import { z } from 'zod';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { ConversationStateService } from '../conversations/conversation-state.service';
import { EstimateDraftService } from './estimate-draft.service';
import { CreateDraftDto } from './dto';

@ApiTags('Estimates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('estimates')
export class EstimatesDraftController {
  constructor(
    private readonly drafts: EstimateDraftService,
    private readonly state: ConversationStateService,
  ) {}

  @Post('draft')
  @ApiOperation({ summary: 'Черновик сметы из текста заказа' })
  @ApiBody({ type: CreateDraftDto })
  async createDraft(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const { data, success, error } = createDraftSchema.safeParse(body);
    if (!success) {
      throw new BadRequestException({
        message: 'Некорректный запрос',
        issues: error.issues,
      });
    }

    const conversationId = await this.state.ensure(user.userId, data.conversationId);

    const draft = await this.drafts.buildDraft({
      text: data.text,
      userId: user.userId,
      organizationId: data.organizationId ?? null,
      regionCode: data.regionCode ?? null,
      conversationId,
    });

    const previous = await this.state.read(conversationId, user.userId);
    await this.state.save(conversationId, user.userId, {
      draft,
      regionCode: data.regionCode ?? previous.regionCode,
      organizationId: data.organizationId ?? previous.organizationId,
      lastUserText: data.text,
    });

    await this.state.appendMessage({
      conversationId,
      role: 'user',
      content: data.text,
      messageType: 'text',
    });
    await this.state.appendMessage({
      conversationId,
      role: 'assistant',
      content: `Черновик: ${draft.lines.length} позиций, итог ${draft.pricedTotal} ${draft.currency}`,
      messageType: 'estimate_draft',
      metadata: { hasGaps: draft.hasGaps, questions: draft.questions.length },
    });

    return { conversationId, draft };
  }

  @Get('draft/:conversationId')
  @ApiOperation({ summary: 'Сохранённый черновик диалога' })
  @ApiParam({ name: 'conversationId', type: String, format: 'uuid' })
  async getDraft(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conversationId') conversationId: string,
  ) {
    if (!z.uuid().safeParse(conversationId).success) {
      throw new BadRequestException('Некорректный идентификатор диалога');
    }
    const state = await this.state.read(conversationId, user.userId);
    return { conversationId, ...state };
  }
}
