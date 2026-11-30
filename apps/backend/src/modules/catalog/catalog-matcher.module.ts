import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { CatalogMatcherService } from './catalog-matcher.service';

@Module({
  imports: [PrismaModule],
  providers: [CatalogMatcherService],
  exports: [CatalogMatcherService],
})
export class CatalogMatcherModule {}
