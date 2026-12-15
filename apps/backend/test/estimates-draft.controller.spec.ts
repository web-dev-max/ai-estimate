import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConversationStateService } from '../src/modules/conversations/conversation-state.service';
import { EstimateDraftService } from '../src/modules/estimates/estimate-draft.service';
import { EstimatesDraftController } from '../src/modules/estimates/estimates-draft.controller';

const user = { userId: 'user-1', provider: 'telegram' };

const draft = {
  lines: [],
  questions: [],
  pricedTotal: '0.00',
  currency: 'RUB',
  hasGaps: false,
  regionCode: null,
  regionName: null,
};

describe('EstimatesDraftController', () => {
  let controller: EstimatesDraftController;
  let drafts: { buildDraft: jest.Mock };
  let state: {
    ensure: jest.Mock;
    read: jest.Mock;
    save: jest.Mock;
    appendMessage: jest.Mock;
  };

  beforeEach(async () => {
    drafts = { buildDraft: jest.fn().mockResolvedValue(draft) };
    state = {
      ensure: jest.fn().mockResolvedValue('conv-1'),
      read: jest.fn().mockResolvedValue({
        draft: null,
        regionCode: null,
        organizationId: null,
        lastUserText: null,
      }),
      save: jest.fn().mockResolvedValue(undefined),
      appendMessage: jest.fn().mockResolvedValue(undefined),
    };

    const module = await Test.createTestingModule({
      controllers: [EstimatesDraftController],
      providers: [
        { provide: EstimateDraftService, useValue: drafts },
        { provide: ConversationStateService, useValue: state },
      ],
    }).compile();

    controller = module.get(EstimatesDraftController);
  });

  it('отклоняет слишком короткий текст', async () => {
    await expect(controller.createDraft(user, { text: 'аб' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(drafts.buildDraft).not.toHaveBeenCalled();
  });

  it('берёт userId из сессии, а не из тела', async () => {
    await controller.createDraft(user, {
      text: 'уложить плитку 12 м2',
      userId: 'hacker',
    });

    expect(drafts.buildDraft).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', conversationId: 'conv-1' }),
    );
  });

  it('сохраняет состояние и пишет два сообщения', async () => {
    const result = await controller.createDraft(user, { text: 'уложить плитку 12 м2' });

    expect(result.conversationId).toBe('conv-1');
    expect(state.save).toHaveBeenCalledTimes(1);
    expect(state.appendMessage).toHaveBeenCalledTimes(2);
  });

  it('отклоняет невалидный uuid диалога', async () => {
    await expect(controller.getDraft(user, 'not-a-uuid')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(state.read).not.toHaveBeenCalled();
  });
});
