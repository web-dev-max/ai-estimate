import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AiModule } from '../ai/ai.module';
import { CatalogMatcherModule } from '../catalog/catalog-matcher.module';
import { PricingModule } from '../pricing/pricing.module';
import { ConversationStateService } from './conversation-state.service';
import { EstimateDraftService } from './estimate-draft.service';
import { EstimatesDraftController } from './estimates-draft.controller';
import { QuestionEngineService } from './question-engine.service';
import { EstimateCalculatorService } from './estimate-calculator.service';

@Module({
  imports: [PrismaModule, AiModule, CatalogMatcherModule, PricingModule],
  controllers: [EstimatesDraftController],
  providers: [QuestionEngineService, EstimateDraftService, ConversationStateService, EstimateCalculatorService],
  exports: [EstimateDraftService, ConversationStateService, QuestionEngineService, EstimateCalculatorService],
})
export class EstimatesDraftModule {}
