import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { createEstimateSchema, updateEstimateSchema } from '@ai-smeta/validation';
import { z } from 'zod';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { EstimatesService } from './estimates.service';
import { CreateEstimateDto, UpdateEstimateDto } from './dto';

const idSchema = z.uuid();
const listQuerySchema = z.object({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

@ApiTags('Estimates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('estimates')
export class EstimatesController {
  constructor(private readonly estimates: EstimatesService) {}

  @Post()
  @ApiOperation({ summary: 'Сохранить смету из черновика диалога' })
  @ApiBody({ type: CreateEstimateDto })
  @ApiResponse({ status: 201, description: 'Смета создана, пропущенные позиции в skipped' })
  @ApiResponse({ status: 400, description: 'Нарушена валидация: единица, количество, цена или скидка' })
  @ApiResponse({ status: 409, description: 'Цены изменились с момента черновика' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const parsed = createEstimateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Некорректный запрос',
        issues: parsed.error.issues,
      });
    }
    return this.estimates.createFromConversation(user.userId, parsed.data);
  }

  @Get()
  @ApiOperation({ summary: 'История смет по курсору' })
  @ApiQuery({ name: 'cursor', required: false, type: String, description: 'UUID последней сметы' })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: '1–100, по умолчанию 20' })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: unknown) {
    const parsed = listQuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Некорректные параметры',
        issues: parsed.error.issues,
      });
    }
    return this.estimates.listForUser({ userId: user.userId, ...parsed.data });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Смета с позициями' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({ status: 404, description: 'Смета не найдена или принадлежит другому пользователю' })
  @ApiResponse({ status: 400, description: 'Нарушена валидация: единица, количество, цена или скидка' })
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    if (!idSchema.safeParse(id).success) {
      throw new BadRequestException('Некорректный идентификатор');
    }
    return this.estimates.getOwned(id, user.userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Редактирование и пересчёт' })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({ status: 400, description: 'Нарушена валидация: единица, количество, цена или скидка' })
  @ApiBody({ type: UpdateEstimateDto })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    if (!idSchema.safeParse(id).success) {
      throw new BadRequestException('Некорректный идентификатор');
    }
    const parsed = updateEstimateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Некорректный запрос',
        issues: parsed.error.issues,
      });
    }
    return this.estimates.update(id, user.userId, parsed.data);
  }
}
