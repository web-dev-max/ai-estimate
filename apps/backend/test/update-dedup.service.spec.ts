import { Test } from '@nestjs/testing';
import { RedisService } from '../src/modules/redis/redis.service';
import { UpdateDedupService } from '../src/modules/messengers/update-dedup.service';

describe('UpdateDedupService', () => {
  let dedup: UpdateDedupService;
  let redis: { setIfAbsent: jest.Mock };

  beforeEach(async () => {
    redis = { setIfAbsent: jest.fn().mockResolvedValue(true) };

    const module = await Test.createTestingModule({
      providers: [UpdateDedupService, { provide: RedisService, useValue: redis }],
    }).compile();

    dedup = module.get(UpdateDedupService);
  });

  it('забирает новое обновление с суточным TTL', async () => {
    await expect(dedup.claim('max', 'u-1')).resolves.toBe(true);
    expect(redis.setIfAbsent).toHaveBeenCalledWith(
      'messenger:max:update:u-1',
      '1',
      86400,
    );
  });

  it('отклоняет повторную доставку', async () => {
    redis.setIfAbsent.mockResolvedValue(false);
    await expect(dedup.claim('max', 'u-1')).resolves.toBe(false);
  });

  it('ключи разных провайдеров не пересекаются', async () => {
    await dedup.claim('telegram', 'u-1');
    expect(redis.setIfAbsent).toHaveBeenCalledWith(
      'messenger:telegram:update:u-1',
      '1',
      86400,
    );
  });
});
