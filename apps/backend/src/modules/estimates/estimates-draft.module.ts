import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AiModule } from '../ai/ai.module';
import { CatalogMatcherModule } from '../catalog/catalog-matcher.module';
import { PricingModule } from '../pricing/pricing.module';
import { ConversationStateService } from '../conversations/conversation-state.service';
import { EstimateDraftService } from './estimate-draft.service';
import { EstimatesDraftController } from './estimates-draft.controller';
import { QuestionEngineService } from './question-engine.service';
import { EstimateCalculatorService } from './estimate-calculator.service';
import { EstimatesController } from './estimates.controller';
import { EstimatesService } from './estimates.service';
import { UsageQuotaService } from './usage-quota.service';

@Module({
  imports: [PrismaModule, AiModule, CatalogMatcherModule, PricingModule],
  controllers: [EstimatesDraftController, EstimatesController],
  providers: [
    QuestionEngineService,
    EstimateCalculatorService,
    EstimateDraftService,
    EstimatesService,
    ConversationStateService,
    UsageQuotaService
  ],
  exports: [
    EstimateDraftService,
    EstimateCalculatorService,
    EstimatesService,
    ConversationStateService,
    QuestionEngineService,
    UsageQuotaService
  ],
})
export class EstimatesDraftModule {}
