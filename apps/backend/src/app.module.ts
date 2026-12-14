import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { PrismaModule } from './database/prisma.module';
import { HealthModule } from './health/health.module';
import { RedisModule } from './modules/redis/redis.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { EstimatesDraftModule } from './modules/estimates/estimates-draft.module';
import { CatalogMatcherModule } from './modules/catalog/catalog-matcher.module';
import { MessengerModule } from './modules/messengers/messenger.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../../.env', '.env'],
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? 'info',
        redact: ['req.headers.authorization', 'req.headers.cookie'],
      },
    }),
    PrismaModule,
    HealthModule,
    RedisModule,
    AuthModule,
    UsersModule,
    CatalogModule,
    EstimatesDraftModule,
    CatalogMatcherModule,
    MessengerModule
  ],
})
export class AppModule {}
