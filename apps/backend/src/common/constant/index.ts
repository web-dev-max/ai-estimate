import { Prisma } from "../../database/generated/prisma/client";
import { ConversationState } from "../../modules/estimates/draft.types";
import { CommandName } from "../../modules/messengers/messenger.types";

export const MAX_QUESTIONS = 5;
export const USER_AGENT = 'ai-smeta-backend/0.1';
export const ATTEMPT_TIMEOUT_MS = 12_000;
export const TOTAL_BUDGET_MS = 15_000;
export const MAX_TOKENS_CEILING = 16_000;
export const CACHE_TTL_MS = 60_000;
export const MATCH_THRESHOLD = 0.6;
export const AMBIGUITY_GAP = 0.08;
export const EMPTY_CONVERSATION_STATE: ConversationState = {
  draft: null,
  regionCode: null,
  organizationId: null,
  lastUserText: null,
};

export const HALF_UP = Prisma.Decimal.ROUND_HALF_UP;
export const MONEY_DP = 2;
export const QUANTITY_DP = 3;
export const COEFFICIENT_DP = 3;
/** Границы из schema.prisma: Decimal(14,2) и Decimal(14,3). */
export const MONEY_MAX = new Prisma.Decimal('999999999999.99');
export const QUANTITY_MAX = new Prisma.Decimal('99999999999.999');
export const COEFFICIENT_MIN = new Prisma.Decimal('0.001');
export const COEFFICIENT_MAX = new Prisma.Decimal('999.999');
export const ESTIMATE_INCLUDE = {
  items: { orderBy: { position: 'asc' as const }, include: { unit: true } },
  materials: { orderBy: { position: 'asc' as const }, include: { unit: true } },
  location: true,
};
export const HELP = [
  'Опишите работы текстом — например:',
  '«укладка плитки в санузле 12 м2 и поставить унитаз»',
  '',
  'Команды:',
  '/estimates — мои сметы',
  '/cancel — сбросить черновик',
  '/help — эта подсказка',
].join('\n');
export const COMMANDS = new Map<string, CommandName>([
  ['/start', 'start'],
  ['/help', 'help'],
  ['/estimates', 'estimates'],
  ['/cancel', 'cancel'],
]);
export const GREETING = /^(привет|здравствуй(те)?|добрый (день|вечер|утро)|hi|hello|хай|ку)[\s!.?]*$/i;
export const FAILURE_REPLY = 'Не удалось обработать сообщение. Попробуйте ещё раз.';
