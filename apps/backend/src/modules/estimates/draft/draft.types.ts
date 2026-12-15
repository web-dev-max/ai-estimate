import { Prisma } from '../../../database/generated/prisma/client';
import type { PriceSource } from '../../pricing/interface';

export type DraftLineStatus =
  | 'priced'
  | 'no_price'
  | 'unmatched'
  | 'ambiguous'
  | 'needs_quantity'
  | 'needs_unit';

export interface DraftCandidate {
  serviceId: string;
  serviceName: string;
}

export interface DraftLine {
  serviceQuery: string;
  serviceId?: string;
  serviceCode?: string;
  serviceName?: string;
  unitId?: string;
  unitCode?: string;
  unitName?: string;
  requestedUnitName?: string | null;
  requestedUnitCode?: string | null;
  quantity: number | null;
  price?: string;
  currency?: string;
  source?: PriceSource;
  priceListItemId?: string;
  total?: string;
  matchScore?: number;
  candidates?: DraftCandidate[];
  confidence: number;
  status: DraftLineStatus;
}

export type QuestionCode =
  | 'missing_quantity'
  | 'needs_unit'
  | 'unmatched'
  | 'ambiguous'
  | 'no_price'
  | 'model';

export interface DraftQuestion {
  code: QuestionCode;
  itemIndex: number | null;
  text: string;
  candidates?: DraftCandidate[];
}

export interface EstimateDraft {
  lines: DraftLine[];
  questions: DraftQuestion[];
  pricedTotal: string;
  currency: string;
  hasGaps: boolean;
  regionCode: string | null;
  regionName: string | null;
}

export interface BuildDraftInput {
  text: string;
  userId: string;
  organizationId?: string | null;
  regionCode?: string | null;
  conversationId?: string | null;
  previousDraft?: EstimateDraft | null;
  previousText?: string | null;
}

export interface ConversationState {
  draft: EstimateDraft | null;
  regionCode: string | null;
  organizationId: string | null;
  lastUserText: string | null;
}

export type Numeric = string | number | Prisma.Decimal;

export interface CalculationLineInput {
  quantity: Numeric;
  unitPrice: Numeric;
  coefficient?: Numeric;
}

export interface CalculatedLine {
  quantity: string;
  unitPrice: string;
  coefficient: string;
  totalPrice: string;
}

export type DiscountInput =
  | { kind: 'percent'; value: Numeric }
  | { kind: 'amount'; value: Numeric };

export interface CalculateInput {
  works: CalculationLineInput[];
  materials?: CalculationLineInput[];
  discount?: DiscountInput | null;
}

export interface CalculationResult {
  works: CalculatedLine[];
  materials: CalculatedLine[];
  workTotal: string;
  materialTotal: string;
  discountTotal: string;
  grandTotal: string;
}

export type ItemSourceValue = 'system' | 'personal' | 'organization' | 'manual';

export type Decimalish = Prisma.Decimal | string | number;

export interface SerializedItemInput {
  id: string;
  estimateId: string;
  description: string;
  quantity: Decimalish;
  unitId: string;
  unitPrice: Decimalish;
  coefficient: Decimalish;
  totalPrice: Decimalish;
  source: string;
  position: number;
  serviceId?: string | null;
  materialId?: string | null;
  priceSourceDetail?: string | null;
  priceListItemId?: string | null;
  unit?: { id: string; code: string; name: string };
}

export interface SerializedEstimateInput {
  id: string;
  userId: string;
  organizationId: string | null;
  title: string;
  customerName: string | null;
  locationId: string | null;
  status: string;
  workTotal: Decimalish;
  materialTotal: Decimalish;
  discountTotal: Decimalish;
  grandTotal: Decimalish;
  discountKind?: string | null;
  discountValue?: Decimalish | null;
  currency: string;
  createdAt: Date;
  updatedAt: Date;
  items?: SerializedItemInput[];
  materials?: SerializedItemInput[];
  location?: { id: string; code: string; name: string } | null;
}

export type SerializedItem = Omit<
  SerializedItemInput,
  'quantity' | 'unitPrice' | 'coefficient' | 'totalPrice'
> & {
  quantity: string;
  unitPrice: string;
  coefficient: string;
  totalPrice: string;
};

/** На выходе items и materials всегда массивы — потребитель не проверяет undefined. */
export type SerializedEstimate = Omit<
  SerializedEstimateInput,
  | 'workTotal'
  | 'materialTotal'
  | 'discountTotal'
  | 'grandTotal'
  | 'discountValue'
  | 'items'
  | 'materials'
> & {
  workTotal: string;
  materialTotal: string;
  discountTotal: string;
  grandTotal: string;
  discountValue: string | null;
  items: SerializedItem[];
  materials: SerializedItem[];
};
