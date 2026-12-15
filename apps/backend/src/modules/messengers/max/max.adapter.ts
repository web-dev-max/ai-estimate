import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  IncomingMessage,
  MessageTarget,
  MessengerAdapter,
  MessengerChatType,
  OutgoingMessage,
  UpdateBatch,
} from '../messenger.types';
import { sleep } from '../../../common/utils/helpFuncAI';

interface MaxUser {
  user_id: number;
  username?: string | null;
  is_bot?: boolean;
}

interface MaxUpdate {
  update_type: string;
  timestamp?: number;
  chat_id?: number;
  user?: MaxUser;
  message?: {
    sender?: MaxUser;
    recipient?: { chat_id?: number | null; chat_type?: MessengerChatType };
    body?: { mid?: string; text?: string | null };
  };
}

interface MaxUpdatesResponse {
  updates?: MaxUpdate[];
  marker?: number | null;
}

const MIN_SEND_INTERVAL_MS = 550; // лимит MAX: 2 сообщения/сек в один диалог
const MAX_TEXT_LENGTH = 4000;
const POLL_TIMEOUT_SECONDS = 30;

function chunkText(text: string): string[] {
  if (text.length <= MAX_TEXT_LENGTH) return [text];
  const parts: string[] = [];
  let rest = text;
  while (rest.length > MAX_TEXT_LENGTH) {
    const cut = rest.lastIndexOf('\n', MAX_TEXT_LENGTH);
    const at = cut > MAX_TEXT_LENGTH / 2 ? cut : MAX_TEXT_LENGTH;
    parts.push(rest.slice(0, at));
    rest = rest.slice(at);
  }
  if (rest.length > 0) parts.push(rest);
  return parts;
}

@Injectable()
export class MaxAdapter implements MessengerAdapter {
  readonly provider = 'max' as const;

  private readonly logger = new Logger(MaxAdapter.name);
  private readonly token: string;
  private readonly baseUrl: string;
  private readonly lastSend = new Map<string, number>();

  constructor(config: ConfigService) {
    this.token = config.get<string>('MAX_BOT_TOKEN') ?? '';
    this.baseUrl = config.get<string>('MAX_API_URL') ?? 'https://platform-api2.max.ru';
  }

  async sendTyping(target: MessageTarget): Promise<void> {
    const res = await fetch(`${this.baseUrl}/chats/${target.chatId}/actions`, {
      method: 'POST',
      headers: {
        Authorization: this.token,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ action: 'typing_on' }),
      signal: AbortSignal.timeout(8_000),
    });

    const raw = await res.text();
    if (!res.ok) {
      this.logger.warn(`typing_on http ${res.status}: ${raw.slice(0, 200)}`);
      return;
    }
    const json = JSON.parse(raw) as { success?: boolean; code?: string };
    if (json.success === false) {
      this.logger.warn(`typing_on rejected: ${json.code ?? 'unknown'}`);
    }
  }

  async fetchUpdates(cursor: string | null): Promise<UpdateBatch> {
    const params = new URLSearchParams({
      limit: '100',
      timeout: String(POLL_TIMEOUT_SECONDS),
    });
    if (cursor) params.set('marker', cursor);

    const res = await fetch(`${this.baseUrl}/updates?${params.toString()}`, {
      headers: { Authorization: this.token, Accept: 'application/json' },
      signal: AbortSignal.timeout((POLL_TIMEOUT_SECONDS + 15) * 1000),
    });

    if (!res.ok) {
      throw new Error(`MAX /updates ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }

    const json = (await res.json()) as MaxUpdatesResponse;
    const messages: IncomingMessage[] = [];

    for (const update of json.updates ?? []) {
      const mapped = this.mapUpdate(update);
      if (mapped) messages.push(mapped);
    }

    return {
      messages,
      nextCursor: json.marker == null ? cursor : String(json.marker),
    };
  }

  private mapUpdate(update: MaxUpdate): IncomingMessage | null {
    if (update.update_type === 'bot_started' && update.user && update.chat_id != null) {
      return {
        provider: this.provider,
        updateId: `bot_started:${update.chat_id}:${update.timestamp ?? 0}`,
        externalUserId: String(update.user.user_id),
        chatId: String(update.chat_id),
        chatType: 'dialog',
        text: '/start',
        username: update.user.username ?? null,
      };
    }

    if (update.update_type !== 'message_created') return null;

    const message = update.message;
    const sender = message?.sender;
    const body = message?.body;
    const chatId = message?.recipient?.chat_id;

    if (!sender || sender.is_bot) return null;
    if (!body?.mid || chatId == null) return null;

    const text = body.text?.trim();
    if (!text) return null;

    return {
      provider: this.provider,
      updateId: body.mid,
      externalUserId: String(sender.user_id),
      chatId: String(chatId),
      chatType: message?.recipient?.chat_type ?? 'dialog',
      text,
      username: sender.username ?? null,
    };
  }

  async sendMessage(message: OutgoingMessage): Promise<void> {
    if (!this.token) throw new Error('MAX_BOT_TOKEN не задан');

    const params = new URLSearchParams();
    if (message.chatType === 'dialog') {
      params.set('user_id', message.peerUserId);
    } else {
      params.set('chat_id', message.chatId);
    }

    for (const part of chunkText(message.text)) {
      await this.throttle(message.chatId);
      await this.post(params, part);
    }
  }

  private async throttle(chatId: string): Promise<void> {
    const wait = MIN_SEND_INTERVAL_MS - (Date.now() - (this.lastSend.get(chatId) ?? 0));
    if (wait > 0) await sleep(wait);
    this.lastSend.set(chatId, Date.now());
  }

  private async post(params: URLSearchParams, text: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/messages?${params.toString()}`, {
      method: 'POST',
      headers: {
        Authorization: this.token,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(15_000),
    });

    if (res.ok) return;

    const raw = (await res.text()).slice(0, 300);
    if (res.status === 403) {
      this.logger.warn(`MAX 403: диалог недоступен (бот остановлен?): ${raw}`);
      return;
    }
    throw new Error(`MAX /messages ${res.status}: ${raw}`);
  }
}
