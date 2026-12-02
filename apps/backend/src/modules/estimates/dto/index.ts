import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CreateDraftDto {
  @ApiProperty({ description: 'Описание заказа от мастера', minLength: 5, maxLength: 12000 })
  text!: string;

  @ApiProperty({ required: false, description: 'Код региона РФ, две цифры', example: '77' })
  regionCode?: string;

  @ApiProperty({ required: false, description: 'UUID организации (нужно членство)' })
  organizationId?: string;

  @ApiProperty({ required: false, description: 'UUID существующего диалога' })
  conversationId?: string;
}

export class DiscountDto {
  @ApiProperty({ enum: ['percent', 'amount'], example: 'percent' })
  kind!: 'percent' | 'amount';

  @ApiProperty({
    type: Number,
    minimum: 0,
    example: 10,
    description: 'Проценты (0–100) при kind=percent, сумма в ₽ при kind=amount',
  })
  value!: number;
}

export class CreateEstimateDto {
  @ApiProperty({ format: 'uuid', description: 'ID диалога, в котором лежит черновик' })
  conversationId!: string;

  @ApiPropertyOptional({ maxLength: 255, example: 'Санузел, ул. Ленина 5' })
  title?: string;

  @ApiPropertyOptional({ maxLength: 255, example: 'Иван Петров' })
  customerName?: string;

  @ApiPropertyOptional({ type: () => DiscountDto })
  discount?: DiscountDto;
}

export class EstimateItemDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'ID услуги из GET /api/v1/catalog/services. Без него позиция ручная и требует unitPrice',
  })
  serviceId?: string;

  @ApiProperty({
    format: 'uuid',
    description: 'ID единицы из GET /api/v1/catalog/units. Для каталожной услуги обязана совпадать с её defaultUnitId',
  })
  unitId!: string;

  @ApiProperty({ maxLength: 512, example: 'Укладка плитки на пол' })
  description!: string;

  @ApiProperty({ type: Number, minimum: 0.001, example: 12 })
  quantity!: number;

  @ApiPropertyOptional({ type: Number, minimum: 0.001, maximum: 999.999, default: 1 })
  coefficient?: number;

  @ApiPropertyOptional({
    type: Number,
    minimum: 0,
    description:
      'Только для ручной позиции. Для каталожной игнорируется — цену берёт PriceResolver',
  })
  unitPrice?: number;
}

export class UpdateEstimateDto {
  @ApiPropertyOptional({ maxLength: 255 })
  title?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 255 })
  customerName?: string | null;

  @ApiPropertyOptional({ enum: ['draft', 'ready', 'sent', 'archived'] })
  status?: 'draft' | 'ready' | 'sent' | 'archived';

  @ApiPropertyOptional({
    type: () => [EstimateItemDto],
    description: 'Полная замена позиций. При передаче обязательно нужен явный discount',
  })
  items?: EstimateItemDto[];

  @ApiPropertyOptional({
    type: () => [EstimateMaterialDto],
    description: 'Полная замена материалов. Нетронутые работы сохраняют снимок цены',
  })
  materials?: EstimateMaterialDto[];
}

export class EstimateMaterialDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'ID материала из справочника. Без него — свободная позиция',
  })
  materialId?: string;

  @ApiProperty({ format: 'uuid', description: 'При materialId обязана совпадать с его unitId' })
  unitId!: string;

  @ApiProperty({ maxLength: 512, example: 'Клей плиточный, мешок 25 кг' })
  description!: string;

  @ApiProperty({ type: Number, minimum: 0.001, example: 8 })
  quantity!: number;

  @ApiPropertyOptional({ type: Number, minimum: 0.001, maximum: 999.999, default: 1 })
  coefficient?: number;

  @ApiProperty({ type: Number, minimum: 0, example: 450, description: 'Справочник материалов не хранит цен — вводится вручную' })
  unitPrice!: number;
}
