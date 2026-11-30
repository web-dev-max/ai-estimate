import { ApiProperty } from "@nestjs/swagger";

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
