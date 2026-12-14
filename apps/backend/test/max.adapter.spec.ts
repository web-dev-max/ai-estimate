import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { MaxAdapter } from '../src/modules/messengers/max/max.adapter';

const textUpdate = {
  update_type: 'message_created',
  timestamp: 1739184000000,
  message: {
    recipient: { chat_id: -100000000, chat_type: 'dialog', user_id: 12345 },
    body: { mid: 'mid.abc', seq: 1, text: 'плитка 12 м2' },
    sender: { user_id: 54321, first_name: 'Мастер', is_bot: false },
  },
};

describe('MaxAdapter', () => {
  let adapter: MaxAdapter;
  const fetchMock = jest.fn();

  beforeEach(async () => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;

    const module = await Test.createTestingModule({
      providers: [
        MaxAdapter,
        {
          provide: ConfigService,
          useValue: {
            get: (k: string) => (k === 'MAX_BOT_TOKEN' ? 'test-token' : undefined),
          },
        },
      ],
    }).compile();

    adapter = module.get(MaxAdapter);
  });

  const respond = (body: unknown) =>
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => body });

  it('достаёт текст из message.body.text и mid для дедупа', async () => {
    respond({ updates: [textUpdate], marker: 777 });
    const batch = await adapter.fetchUpdates(null);

    expect(batch.messages[0]).toMatchObject({
      updateId: 'mid.abc',
      externalUserId: '54321',
      chatId: '-100000000',
      chatType: 'dialog',
      text: 'плитка 12 м2',
    });
    expect(batch.nextCursor).toBe('777');
  });

  it('пропускает собственные сообщения бота', async () => {
    respond({
      updates: [
        {
          ...textUpdate,
          message: {
            ...textUpdate.message,
            sender: { user_id: 12345, is_bot: true },
          },
        },
      ],
      marker: 1,
    });
    expect((await adapter.fetchUpdates(null)).messages).toHaveLength(0);
  });

  it('bot_started превращает в /start', async () => {
    respond({
      updates: [
        {
          update_type: 'bot_started',
          timestamp: 1,
          chat_id: -5,
          user: { user_id: 999 },
        },
      ],
      marker: 2,
    });
    expect((await adapter.fetchUpdates(null)).messages[0].text).toBe('/start');
  });

  it('в диалоге отвечает по user_id собеседника', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '' });
    await adapter.sendMessage({
      chatId: '-100000000',
      chatType: 'dialog',
      peerUserId: '54321',
      text: 'готово',
    });

    expect(fetchMock.mock.calls[0][0]).toContain('/messages?user_id=54321');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('test-token');
  });

  it('403 не роняет цикл', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 403, text: async () => '{"code":"chat.denied"}' });
    await expect(
      adapter.sendMessage({ chatId: '1', chatType: 'chat', peerUserId: '2', text: 'x' }),
    ).resolves.toBeUndefined();
  });
});
