export type MessengerProvider = 'max' | 'telegram';

export interface IncomingMessage {
  provider: MessengerProvider;
  updateId: string;
  externalUserId: string;
  chatId: string;
  text: string;
  username?: string | null;
}

export interface OutgoingMessage {
  chatId: string;
  text: string;
}

export interface UpdateBatch {
  messages: IncomingMessage[];
  nextCursor: string | null;
}

export interface MessengerAdapter {
  readonly provider: MessengerProvider;
  fetchUpdates(cursor: string | null): Promise<UpdateBatch>;
  sendMessage(message: OutgoingMessage): Promise<void>;
}

export const MESSENGER_ADAPTERS = Symbol('MESSENGER_ADAPTERS');
