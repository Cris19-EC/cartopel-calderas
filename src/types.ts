export type NumericKey =
  | 'ph'
  | 'conductivity'
  | 'alkP'
  | 'alkM'
  | 'alkOH'
  | 'hardness'
  | 'silica'
  | 'molybdate'
  | 'iron'
  | 'sulfite'
  | 'blowdowns'

export type SystemType = 'caldera' | 'alimentacion' | 'condensado' | 'otro'

export type OperationalStatus = 'optimo' | 'normal' | 'alerta' | 'pesimo' | 'standby' | 'sin_dato'

export type OutlierMode = 'none' | 'tukey15' | 'tukey30' | 'p1p99'

export interface CleaningOptions {
  dropEmptyMeta: boolean
  dropImpossible: boolean
  dropChemInconsistent: boolean
  onlyNormalNotes: boolean
  excludeStandby: boolean
  outlierMode: OutlierMode
}

export interface VariableRule {
  id: string
  key: NumericKey
  min: number | ''
  max: number | ''
  requirePresent?: boolean
}

export interface Filters {
  destinos: string[]
  equipos: string[]
  years: number[]
  yearMin: number | ''
  yearMax: number | ''
  months: number[]
  dateFrom: string
  dateTo: string
  statusFilter: OperationalStatus | ''
  noteSearch: string
  varRules: VariableRule[]
}

export interface NumericMeta {
  key: NumericKey
  label: string
  shortLabel: string
  csvHeader: string
  unit: string
  physicalBounds: [number, number]
  summary: string
}

export interface OperatingBand {
  optimal: [number, number]
  normal: [number, number]
  alert: [number, number]
  source: string
  whyOptimal: string
  whyLow: string
  whyHigh: string
  actionLow: string
  actionHigh: string
}

export interface ColumnarDataset {
  source: string
  n: number
  fingerprint: string
  destDict: string[]
  destTypes: SystemType[]
  eqDict: string[]
  notaDict: string[]
  dates: Int32Array
  years: Int16Array
  months: Uint8Array
  dest: Uint8Array
  eq: Uint16Array
  nota: Uint16Array
  cols: Record<NumericKey, Float64Array>
  /** Bitmask of physically impossible values per row (bit index = NUMERIC_KEYS index). */
  impossibleMask: Uint16Array
  /** 1 if both alkP and alkM are present (non-impossible) and alkP > alkM. */
  chemInconsistent: Uint8Array
  /** 1 if row has empty destino or empty equipo or invalid year. */
  emptyMeta: Uint8Array
  /** 1 if note is 'normal' (case-insensitive) or blank. */
  isNormalNote: Uint8Array
  /** 1 if boiler row appears to be in standby/idle (no alk/sulfite, cond absent or <200, purgas 0/absent). */
  isStandby: Uint8Array
  /** Precomputed row status (0=sin_dato, 1=optimo, 2=normal, 3=alerta, 4=pesimo, 5=standby). */
  rowStatus: Uint8Array
  /** Precomputed row health score (0-100, NaN if sin_dato/standby). */
  rowScore: Float32Array
  /** Years available in sorted ascending order. */
  availableYears: number[]
  /** Equipos grouped by destino name. */
  equiposByDestino: Record<string, string[]>
  minYear: number
  maxYear: number
}

export type AnomalyKind = 'imposible' | 'quimica' | 'outlier_extremo' | 'outlier_moderado'

export interface AnomalyItem {
  rowIndex: number
  csvRow: number
  date: number
  dest: string
  eq: string
  note: string
  kind: AnomalyKind
  key: NumericKey
  value: number
  expected: string
  reason: string
  severity: number
}

export interface VariableBounds {
  q1: number | null
  q3: number | null
  iqr: number | null
  tukey15Low: number | null
  tukey15High: number | null
  tukey30Low: number | null
  tukey30High: number | null
  p1: number | null
  p99: number | null
}

export interface VariableCleaningCount {
  key: NumericKey
  totalValid: number
  missing: number
  impossible: number
  outlier15: number
  outlier30: number
  outlierP1P99: number
  activeRemoved: number
}

export interface CleaningReport {
  totalInDataset: number
  afterFilters: number
  afterRowRules: number
  emptyMetaRows: number
  chemInconsistentRows: number
  nonNormalNoteRows: number
  standbyRows: number
  impossibleCells: number
  outlier15Cells: number
  outlier30Cells: number
  outlierP1P99Cells: number
  totalFlaggedAnomalies: number
  byVariable: Record<NumericKey, VariableCleaningCount>
}
