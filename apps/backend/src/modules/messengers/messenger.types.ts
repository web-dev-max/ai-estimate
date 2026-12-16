export type MessengerProvider = 'max' | 'telegram';

export type MessengerChatType = 'dialog' | 'chat' | 'channel';

export interface IncomingMessage {
  provider: MessengerProvider;
  updateId: string;
  externalUserId: string;
  chatId: string;
  chatType: MessengerChatType;
  text: string;
  username?: string | null;
}

export interface OutgoingMessage {
  chatId: string;
  chatType: MessengerChatType;
  /** В диалоге MAX отвечает по user_id собеседника, а не по chat_id. */
  peerUserId: string;
  text: string;
}

export interface UpdateBatch {
  messages: IncomingMessage[];
  nextCursor: string | null;
}

export interface MessageTarget {
  chatId: string;
  chatType: MessengerChatType;
  peerUserId: string;
}

export interface OutgoingMessage extends MessageTarget {
  text: string;
}

export interface MessengerAdapter {
  readonly provider: MessengerProvider;
  fetchUpdates(cursor: string | null): Promise<UpdateBatch>;
  sendMessage(message: OutgoingMessage): Promise<void>;
  sendTyping?(target: MessageTarget): Promise<void>;
}

export const MESSENGER_ADAPTERS = Symbol('MESSENGER_ADAPTERS');

export type CommandName = 'start' | 'help' | 'estimates' | 'cancel';

export type MessengerIntent =
  | { kind: 'command'; name: CommandName }
  | { kind: 'summary' }
  | { kind: 'estimate'; text: string }
  | { kind: 'smalltalk' }
  | { kind: 'price'; work: string; price: string; unitCode?: string }
  | { kind: 'region'; query: string };
