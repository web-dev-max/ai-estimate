export interface CatalogEntry {
  serviceId: string;
  serviceCode: string;
  serviceName: string;
  unitId: string;
  unitCode: string;
  unitName: string;
  phrases: string[];
}

export interface MatchedService {
  status: 'matched';
  serviceId: string;
  serviceCode: string;
  serviceName: string;
  unitId: string;
  unitCode: string;
  unitName: string;
  requestedUnitName: string | null;
  score: number;
  unitMismatch: boolean;
}

export type MatchOutcome =
  | MatchedService
  | {
      status: 'ambiguous';
      candidates: Array<{ serviceId: string; serviceName: string; score: number }>;
    }
  | { status: 'not_found' };

export interface CatalogCache {
  entries: CatalogEntry[];
  unitNameByCode: Map<string, string>;
  loadedAt: number;
}
