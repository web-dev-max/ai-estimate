import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import type { MessengerProvider } from './messenger.types';

const TTL_SECONDS = 24 * 60 * 60;

@Injectable()
export class UpdateDedupService {
  constructor(private readonly redis: RedisService) {}

  /** true — обновление наше, false — уже обработано. */
  async claim(provider: MessengerProvider, updateId: string): Promise<boolean> {
    return this.redis.setIfAbsent(
      `messenger:${provider}:update:${updateId}`,
      '1',
      TTL_SECONDS,
    );
  }
}
