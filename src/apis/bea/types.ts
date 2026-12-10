/**
 * BEA types, interfaces, and reference data constants.
 *
 * Separated from sdk.ts for clarity. Re-exported via index.ts barrel.
 */

// ─── API Response Types ──────────────────────────────────────────────────

/** Individual data row from any BEA dataset. Fields vary by dataset. */
export interface BeaDataRow {
  LineDescription?: string;
  SeriesCode?: string;
  TimePeriod?: string;
  DataValue?: string;
  GeoName?: string;
  GeoFips?: string;
  InduDesc?: string;
  IndustrYDescription?: string;  // BEA's actual field name (capital Y) for GDPbyIndustry
  Industry?: string;
  Year?: string;
  Quarter?: string;
  [key: string]: unknown;
}

/** Raw BEA API JSON envelope — the single type assertion target for all responses.
 *  Used internally by SDK helpers to avoid scattered `as any` casts. */
export interface BeaRawResponse {
  BEAAPI?: {
    Request?: unknown;
    Results?: Record<string, unknown>;
    Error?: {
      APIErrorCode?: string;
      APIErrorDescription?: string;
      ErrorDetail?: unknown;
    };
  };
}

// ─── SDK Result Types ────────────────────────────────────────────────

/** Result from NIPA / NIUnderlyingDetail / FixedAssets (table-based national data). */
export interface BeaNationalGdpResult {
  table: string;
  frequency: string;
  dataRows: number;
  series: { description: string; observations: { period: string; value: number | null }[] }[];
}

/** Result from Regional dataset when requesting all states. */
export interface BeaStateGdpResult {
  year?: string;
  unit: string;
  states?: { name: string; gdpMillions: number }[];
  geoFips?: string;
  series?: { name: string; observations: { year: string; gdpMillions: number | null }[] }[];
}

/** Result from Regional dataset for personal income tables. */
export interface BeaPersonalIncomeResult {
  table: string;
  year: string;
  unit: string;
  states: { name: string; value: number }[];
}

/** Result from GDPbyIndustry / UnderlyingGDPbyIndustry datasets. */
export interface BeaIndustryGdpResult {
  tableId: string;
  industries: { industry: string; observations: { period: string; value: number | null }[] }[];
}

// ─── Meta-data Discovery Types ───────────────────────────────────────

/** BEA Dataset info from GetDatasetList. */
export interface BeaDatasetInfo {
  DatasetName: string;
  DatasetDescription: string;
}

/** BEA Parameter info from GetParameterList. */
export interface BeaParameterInfo {
  ParameterName: string;
  ParameterDataType: string;
  ParameterDescription: string;
  ParameterIsRequiredFlag: string;
  ParameterDefaultValue?: string;
  MultipleAcceptedFlag: string;
  AllValue?: string;
}

/** BEA Parameter value from GetParameterValues / GetParameterValuesFiltered. */
export interface BeaParamValue {
  Key: string;
  Desc: string;
}

// ─── Dataset-specific Result Types ───────────────────────────────────

/** Generic BEA result for datasets without specialized output (MNE, InputOutput). */
export interface BeaGenericResult {
  dataset: string;
  params: Record<string, string>;
  dataRows: number;
  data: BeaDataRow[];
  notes?: string[];
}

/** BEA ITA (International Transactions) result. */
export interface BeaItaResult {
  dataRows: number;
  series: {
    indicator: string;
    area: string;
    description: string;
    observations: { period: string; value: number | null }[];
  }[];
}

/** BEA IIP (International Investment Position) result. */
export interface BeaIipResult {
  dataRows: number;
  series: {
    investmentType: string;
    component: string;
    description: string;
    observations: { period: string; value: number | null }[];
  }[];
}

/** BEA IntlServTrade (International Services Trade) result. */
export interface BeaIntlServTradeResult {
  dataRows: number;
  series: {
    service: string;
    direction: string;
    area: string;
    description: string;
    observations: { period: string; value: number | null }[];
  }[];
}
