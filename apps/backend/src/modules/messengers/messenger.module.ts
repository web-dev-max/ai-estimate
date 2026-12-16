import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { EstimatesDraftModule } from '../estimates/estimates-draft.module';
import { RedisModule } from '../redis/redis.module';
import { IntentClassifierService } from './intent-classifier.service';
import { MaxAdapter } from './max/max.adapter';
import { MessengerDispatcherService } from './messenger-dispatcher.service';
import { MESSENGER_ADAPTERS, type MessengerAdapter } from './messenger.types';
import { PollingRunner } from './polling.runner';
import { UpdateDedupService } from './update-dedup.service';
import { CatalogMatcherModule } from '../catalog/catalog-matcher.module';

@Module({
  imports: [PrismaModule, EstimatesDraftModule, RedisModule, CatalogMatcherModule],
  providers: [
    UpdateDedupService,
    IntentClassifierService,
    MessengerDispatcherService,
    MaxAdapter,
    {
      provide: MESSENGER_ADAPTERS,
      inject: [MaxAdapter],
      useFactory: (max: MaxAdapter): MessengerAdapter[] => [max],
    },
    PollingRunner,
  ],
  exports: [MessengerDispatcherService],
})
export class MessengerModule {}
