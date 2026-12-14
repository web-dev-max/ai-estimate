import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../redis/redis.service';
import { MessengerDispatcherService } from './messenger-dispatcher.service';
import { MESSENGER_ADAPTERS, type MessengerAdapter } from './messenger.types';
import { sleep } from '../../common/utils/helpFuncAI';

@Injectable()
export class PollingRunner implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PollingRunner.name);
  private running = false;

  constructor(
    private readonly config: ConfigService,
    private readonly redis: RedisService,
    private readonly dispatcher: MessengerDispatcherService,
    @Inject(MESSENGER_ADAPTERS) private readonly adapters: MessengerAdapter[],
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get<string>('MESSENGER_POLLING') !== 'true') return;
    this.running = true;
    for (const adapter of this.adapters) {
      void this.loop(adapter);
    }
  }

  onModuleDestroy(): void {
    this.running = false;
  }

  private async loop(adapter: MessengerAdapter): Promise<void> {
    const key = `messenger:${adapter.provider}:cursor`;
    let cursor = await this.redis.get(key);
    let failures = 0;

    this.logger.log(`polling started: ${adapter.provider}`);

    while (this.running) {
      try {
        const batch = await adapter.fetchUpdates(cursor);
        failures = 0;

        if (batch.nextCursor && batch.nextCursor !== cursor) {
          cursor = batch.nextCursor;
          await this.redis.set(key, cursor);
        }

        for (const message of batch.messages) {
          if (!this.running) break;
          await this.dispatcher.handle(adapter, message);
        }
      } catch (error) {
        failures += 1;
        const delay = Math.min(30_000, 1000 * 2 ** failures);
        this.logger.error(`polling ${adapter.provider} failed: ${String(error)}`);
        await sleep(delay);
      }
    }

    this.logger.log(`polling stopped: ${adapter.provider}`);
  }
}
