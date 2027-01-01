import { MONTH_NAMES, NUMERIC_KEYS, NUMERIC_META, STATUS_META } from '../config'
import { CODE_STATUS, computeDynamicRowStatus, isCellExcluded } from '../data/loader'
import type {
  AnomalyItem,
  CleaningOptions,
  CleaningReport,
  ColumnarDataset,
  Filters,
  NumericKey,
  VariableBounds,
  VariableCleaningCount,
} from '../types'
import { quantile } from './statistics'
import { fmtNum } from './format'

export interface EvaluationResult {
  filteredIndices: Int32Array
  cleanIndices: Int32Array
  /** Status code aligned 1-to-1 with cleanIndices (recomputed dynamically from cleaning rules). */
  dynamicStatus: Uint8Array
  /** Health score (0-100, NaN if sin_dato/standby) aligned 1-to-1 with cleanIndices. */
  dynamicScore: Float32Array
  boundsByVar: Record<NumericKey, VariableBounds>
  report: CleaningReport
  anomalies: AnomalyItem[]
  extractColumn: (key: NumericKey) => number[]
  extractColumnRaw: (key: NumericKey) => number[]
  extractPair: (xKey: NumericKey, yKey: NumericKey) => { x: number[]; y: number[]; rowIndices: number[] }
  extractPairRaw: (xKey: NumericKey, yKey: NumericKey) => { x: number[]; y: number[] }
}

const EMPTY_BOUNDS: VariableBounds = {
  q1: null, q3: null, iqr: null,
  tukey15Low: null, tukey15High: null,
  tukey30Low: null, tukey30High: null,
  p1: null, p99: null,
}

function parseIsoDateInt(iso: string): number | null {
  if (!iso) return null
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]) : null
}

export function filterRowIndices(dataset: ColumnarDataset, filters: Filters): Int32Array {
  const destAllowed = filters.destinos.length
    ? new Uint8Array(dataset.destDict.map(name => (filters.destinos.includes(name) ? 1 : 0)))
    : null
  const eqAllowed = filters.equipos.length
    ? new Uint8Array(dataset.eqDict.map(name => (filters.equipos.includes(name) ? 1 : 0)))
    : null
  let monthMask: Uint8Array | null = null
  if (filters.months.length) {
    monthMask = new Uint8Array(13)
    for (const m of filters.months) if (m >= 1 && m <= 12) monthMask[m] = 1
  }
  const hasNote = filters.noteSearch.trim().length > 0
  const noteNeedle = filters.noteSearch.trim().toLowerCase()
  const notaAllowed = hasNote
    ? new Uint8Array(dataset.notaDict.map(text => (text.toLowerCase().includes(noteNeedle) ? 1 : 0)))
    : null
  const yearSet = filters.years.length ? new Set(filters.years) : null
  const yMin = filters.yearMin === '' ? -Infinity : Number(filters.yearMin)
  const yMax = filters.yearMax === '' ? Infinity : Number(filters.yearMax)
  const dFrom = parseIsoDateInt(filters.dateFrom)
  const dTo = parseIsoDateInt(filters.dateTo)
  const rules = filters.varRules.map(rule => ({
    col: dataset.cols[rule.key],
    min: rule.min === '' ? null : Number(rule.min),
    max: rule.max === '' ? null : Number(rule.max),
    requirePresent: Boolean(rule.requirePresent || rule.min !== '' || rule.max !== ''),
  }))

  const out: number[] = []
  for (let i = 0; i < dataset.n; i++) {
    if (destAllowed && !destAllowed[dataset.dest[i]]) continue
    if (eqAllowed && !eqAllowed[dataset.eq[i]]) continue
    const y = dataset.years[i]
    if (yearSet) {
      if (!yearSet.has(y)) continue
    } else {
      if (yMin !== -Infinity && y < yMin) continue
      if (yMax !== Infinity && y > yMax) continue
    }
    if (monthMask && !monthMask[dataset.months[i]]) continue
    if (dFrom !== null || dTo !== null) {
      const d = dataset.dates[i]
      if (d <= 0) continue
      if (dFrom !== null && d < dFrom) continue
      if (dTo !== null && d > dTo) continue
    }
    if (notaAllowed && !notaAllowed[dataset.nota[i]]) continue
    if (rules.length) {
      let ok = true
      for (let r = 0; r < rules.length; r++) {
        const rule = rules[r]
        const v = rule.col[i]
        if (!Number.isFinite(v)) {
          if (rule.requirePresent) { ok = false; break }
          continue
        }
        if (rule.min !== null && v < rule.min) { ok = false; break }
        if (rule.max !== null && v > rule.max) { ok = false; break }
      }
      if (!ok) continue
    }
    out.push(i)
  }
  return Int32Array.from(out)
}

export function evaluateDataset(
  dataset: ColumnarDataset,
  filters: Filters,
  cleaning: CleaningOptions,
): EvaluationResult {
  const filteredIndices = filterRowIndices(dataset, filters)

  let emptyMetaRows = 0
  let chemInconsistentRows = 0
  let nonNormalNoteRows = 0
  let standbyRows = 0
  const preCleanList: number[] = []

  for (let i = 0; i < filteredIndices.length; i++) {
    const idx = filteredIndices[i]
    const isEmpty = dataset.emptyMeta[idx] === 1
    const isChem = dataset.chemInconsistent[idx] === 1
    const isNonNorm = dataset.isNormalNote[idx] === 0
    const isIdle = dataset.isStandby[idx] === 1
    if (isEmpty) emptyMetaRows++
    if (isChem) chemInconsistentRows++
    if (isNonNorm) nonNormalNoteRows++
    if (isIdle) standbyRows++
    if (cleaning.dropEmptyMeta && isEmpty) continue
    if (cleaning.dropChemInconsistent && isChem) continue
    if (cleaning.onlyNormalNotes && isNonNorm) continue
    if (cleaning.excludeStandby && isIdle) continue
    preCleanList.push(idx)
  }

  const boundsByVar = {} as Record<NumericKey, VariableBounds>
  for (let k = 0; k < NUMERIC_KEYS.length; k++) {
    const key = NUMERIC_KEYS[k]
    const bit = 1 << k
    const col = dataset.cols[key]
    const baseValues: number[] = []
    for (let i = 0; i < preCleanList.length; i++) {
      const idx = preCleanList[i]
      const v = col[idx]
      if (!Number.isFinite(v) || (dataset.impossibleMask[idx] & bit)) continue
      baseValues.push(v)
    }
    baseValues.sort((a, b) => a - b)
    if (baseValues.length >= 4) {
      const q1 = quantile(baseValues, 0.25)
      const q3 = quantile(baseValues, 0.75)
      const iqr = q1 !== null && q3 !== null ? q3 - q1 : null
      boundsByVar[key] = {
        q1, q3, iqr,
        tukey15Low: q1 !== null && iqr !== null && iqr > 0 ? q1 - 1.5 * iqr : null,
        tukey15High: q3 !== null && iqr !== null && iqr > 0 ? q3 + 1.5 * iqr : null,
        tukey30Low: q1 !== null && iqr !== null && iqr > 0 ? q1 - 3.0 * iqr : null,
        tukey30High: q3 !== null && iqr !== null && iqr > 0 ? q3 + 3.0 * iqr : null,
        p1: quantile(baseValues, 0.01),
        p99: quantile(baseValues, 0.99),
      }
    } else {
      boundsByVar[key] = EMPTY_BOUNDS
    }
  }

  // Compute dynamic row status and apply statusFilter dynamically
  const statusTarget = filters.statusFilter
  const cleanList: number[] = []
  const statusList: number[] = []
  const scoreList: number[] = []

  for (let i = 0; i < preCleanList.length; i++) {
    const idx = preCleanList[i]
    const st = computeDynamicRowStatus(dataset, idx, cleaning, boundsByVar)
    if (statusTarget && CODE_STATUS[st.code] !== statusTarget) continue
    cleanList.push(idx)
    statusList.push(st.code)
    scoreList.push(st.score)
  }

  const cleanIndices = Int32Array.from(cleanList)
  const dynamicStatus = Uint8Array.from(statusList)
  const dynamicScore = Float32Array.from(scoreList)

  const byVariable = {} as Record<NumericKey, VariableCleaningCount>
  let impossibleCells = 0
  let outlier15Cells = 0
  let outlier30Cells = 0
  let outlierP1P99Cells = 0

  for (let k = 0; k < NUMERIC_KEYS.length; k++) {
    const key = NUMERIC_KEYS[k]
    const bit = 1 << k
    const col = dataset.cols[key]
    const b = boundsByVar[key]
    let totalValid = 0
    let missing = 0
    let impossible = 0
    let out15 = 0
    let out30 = 0
    let outP = 0

    for (let i = 0; i < cleanIndices.length; i++) {
      const idx = cleanIndices[i]
      const v = col[idx]
      if (!Number.isFinite(v)) { missing++; continue }
      totalValid++
      if (dataset.impossibleMask[idx] & bit) { impossible++; continue }
      if (b.tukey15Low !== null && b.tukey15High !== null && (v < b.tukey15Low || v > b.tukey15High)) out15++
      if (b.tukey30Low !== null && b.tukey30High !== null && (v < b.tukey30Low || v > b.tukey30High)) out30++
      if (b.p1 !== null && b.p99 !== null && (v < b.p1 || v > b.p99)) outP++
    }

    const activeRemoved =
      (cleaning.dropImpossible ? impossible : 0) +
      (cleaning.outlierMode === 'tukey15' ? out15 : cleaning.outlierMode === 'tukey30' ? out30 : cleaning.outlierMode === 'p1p99' ? outP : 0)

    impossibleCells += impossible
    outlier15Cells += out15
    outlier30Cells += out30
    outlierP1P99Cells += outP

    byVariable[key] = {
      key, totalValid, missing, impossible,
      outlier15: out15, outlier30: out30, outlierP1P99: outP, activeRemoved,
    }
  }

  // Prioritized sample of anomalies/outliers (up to 750 entries)
  const impossibles: AnomalyItem[] = []
  const chemItems: AnomalyItem[] = []
  const extremes: AnomalyItem[] = []
  const moderates: AnomalyItem[] = []

  const MAX_IMP = 250
  const MAX_CHEM = 180
  const MAX_EXT = 200
  const MAX_MOD = 120

  for (let i = 0; i < cleanIndices.length; i++) {
    const idx = cleanIndices[i]
    const mask = dataset.impossibleMask[idx]
    const dest = dataset.destDict[dataset.dest[idx]] ?? ''
    const eq = dataset.eqDict[dataset.eq[idx]] ?? ''
    const note = dataset.notaDict[dataset.nota[idx]] ?? ''
    const date = dataset.dates[idx]

    if (mask && impossibles.length < MAX_IMP) {
      for (let k = 0; k < NUMERIC_KEYS.length; k++) {
        if (!(mask & (1 << k))) continue
        const key = NUMERIC_KEYS[k]
        const meta = NUMERIC_META[key]
        const v = dataset.cols[key][idx]
        impossibles.push({
          rowIndex: idx, csvRow: idx + 2, date, dest, eq, note,
          kind: 'imposible', key, value: v,
          expected: `${fmtNum(meta.physicalBounds[0])} a ${fmtNum(meta.physicalBounds[1])} ${meta.unit}`,
          reason: v < meta.physicalBounds[0] ? 'Valor negativo o bajo el mínimo físico' : 'Excede el límite físico posible (probable error de digitación)',
          severity: 1000,
        })
        if (impossibles.length >= MAX_IMP) break
      }
    }

    if (dataset.chemInconsistent[idx] && chemItems.length < MAX_CHEM) {
      const pVal = dataset.cols.alkP[idx]
      const mVal = dataset.cols.alkM[idx]
      chemItems.push({
        rowIndex: idx, csvRow: idx + 2, date, dest, eq, note,
        kind: 'quimica', key: 'alkP', value: pVal,
        expected: `P ≤ M (M = ${fmtNum(mVal)} ppm)`,
        reason: `Alcalinidad P (${fmtNum(pVal)}) supera a Alcalinidad M (${fmtNum(mVal)})`,
        severity: 800 + Math.abs(pVal - mVal),
      })
    }

    for (let k = 0; k < NUMERIC_KEYS.length; k++) {
      const key = NUMERIC_KEYS[k]
      if (mask & (1 << k)) continue
      const v = dataset.cols[key][idx]
      if (!Number.isFinite(v)) continue
      const b = boundsByVar[key]
      if (b.tukey30Low !== null && b.tukey30High !== null && (v < b.tukey30Low || v > b.tukey30High)) {
        if (extremes.length < MAX_EXT) {
          const dist = b.iqr && b.iqr > 0 ? Math.max(b.tukey30Low - v, v - b.tukey30High) / b.iqr : 0
          extremes.push({
            rowIndex: idx, csvRow: idx + 2, date, dest, eq, note,
            kind: 'outlier_extremo', key, value: v,
            expected: `${fmtNum(b.tukey30Low)} a ${fmtNum(b.tukey30High)} ${NUMERIC_META[key].unit}`,
            reason: 'Fuera de valla extrema Tukey (3,0 × RIC)',
            severity: 500 + dist,
          })
        }
      } else if (
        b.tukey15Low !== null && b.tukey15High !== null &&
        (v < b.tukey15Low || v > b.tukey15High) &&
        moderates.length < MAX_MOD
      ) {
        const dist = b.iqr && b.iqr > 0 ? Math.max(b.tukey15Low - v, v - b.tukey15High) / b.iqr : 0
        moderates.push({
          rowIndex: idx, csvRow: idx + 2, date, dest, eq, note,
          kind: 'outlier_moderado', key, value: v,
          expected: `${fmtNum(b.tukey15Low)} a ${fmtNum(b.tukey15High)} ${NUMERIC_META[key].unit}`,
          reason: 'Fuera de valla moderada Tukey (1,5 × RIC)',
          severity: 200 + dist,
        })
      }
    }
  }

  extremes.sort((a, b) => b.severity - a.severity)
  const anomalies = [...impossibles, ...chemItems, ...extremes, ...moderates]

  const extractColumn = (key: NumericKey) => {
    const col = dataset.cols[key]
    const b = boundsByVar[key]
    const vals: number[] = []
    for (let i = 0; i < cleanIndices.length; i++) {
      const idx = cleanIndices[i]
      if (!isCellExcluded(dataset, idx, key, cleaning, b)) vals.push(col[idx])
    }
    return vals
  }

  const extractColumnRaw = (key: NumericKey) => {
    const col = dataset.cols[key]
    const vals: number[] = []
    for (let i = 0; i < filteredIndices.length; i++) {
      const v = col[filteredIndices[i]]
      if (Number.isFinite(v)) vals.push(v)
    }
    return vals
  }

  const extractPair = (xKey: NumericKey, yKey: NumericKey) => {
    const cx = dataset.cols[xKey]
    const cy = dataset.cols[yKey]
    const bx = boundsByVar[xKey]
    const by = boundsByVar[yKey]
    const x: number[] = []
    const y: number[] = []
    const rowIndices: number[] = []
    for (let i = 0; i < cleanIndices.length; i++) {
      const idx = cleanIndices[i]
      if (isCellExcluded(dataset, idx, xKey, cleaning, bx)) continue
      if (isCellExcluded(dataset, idx, yKey, cleaning, by)) continue
      x.push(cx[idx])
      y.push(cy[idx])
      rowIndices.push(idx)
    }
    return { x, y, rowIndices }
  }

  const extractPairRaw = (xKey: NumericKey, yKey: NumericKey) => {
    const cx = dataset.cols[xKey]
    const cy = dataset.cols[yKey]
    const x: number[] = []
    const y: number[] = []
    for (let i = 0; i < filteredIndices.length; i++) {
      const idx = filteredIndices[i]
      const vx = cx[idx]
      const vy = cy[idx]
      if (Number.isFinite(vx) && Number.isFinite(vy)) { x.push(vx); y.push(vy) }
    }
    return { x, y }
  }

  const report: CleaningReport = {
    totalInDataset: dataset.n,
    afterFilters: filteredIndices.length,
    afterRowRules: cleanIndices.length,
    emptyMetaRows,
    chemInconsistentRows,
    nonNormalNoteRows,
    standbyRows,
    impossibleCells,
    outlier15Cells,
    outlier30Cells,
    outlierP1P99Cells,
    totalFlaggedAnomalies: impossibleCells + chemInconsistentRows + outlier15Cells,
    byVariable,
  }

  return {
    filteredIndices, cleanIndices, dynamicStatus, dynamicScore, boundsByVar, report, anomalies,
    extractColumn, extractColumnRaw, extractPair, extractPairRaw,
  }
}

export function describeFilterScope(filters: Filters, minYear: number, maxYear: number) {
  const parts: string[] = []
  if (!filters.destinos.length) parts.push('Toda la planta')
  else if (filters.destinos.length === 1) parts.push(filters.destinos[0])
  else parts.push(`${filters.destinos.length} destinos`)
  if (filters.equipos.length === 1) parts.push(filters.equipos[0])
  else if (filters.equipos.length > 1) parts.push(`${filters.equipos.length} equipos`)
  if (filters.years.length) {
    const ys = [...filters.years].sort((a, b) => a - b)
    parts.push(ys.length <= 4 ? ys.join(', ') : `${ys.length} años`)
  } else {
    const y0 = filters.yearMin === '' ? minYear : filters.yearMin
    const y1 = filters.yearMax === '' ? maxYear : filters.yearMax
    if (filters.yearMin !== '' || filters.yearMax !== '') parts.push(y0 === y1 ? `${y0}` : `${y0}–${y1}`)
  }
  if (filters.months.length) {
    const names = [...filters.months].sort((a, b) => a - b).map(m => MONTH_NAMES[m - 1])
    parts.push(names.length <= 4 ? names.join(', ') : `${names.length} meses`)
  }
  if (filters.dateFrom || filters.dateTo) parts.push(`${filters.dateFrom || '…'} a ${filters.dateTo || '…'}`)
  if (filters.statusFilter) parts.push(`estado: ${STATUS_META[filters.statusFilter].label}`)
  if (filters.noteSearch.trim()) parts.push(`nota: "${filters.noteSearch.trim()}"`)
  if (filters.varRules.length) parts.push(`${filters.varRules.length} regla${filters.varRules.length > 1 ? 's' : ''} de variable`)
  return parts.join(' · ')
}

export const ANOMALY_BADGE: Record<AnomalyItem['kind'], { label: string; color: string; bg: string }> = {
  imposible: { label: 'Imposible físico', color: '#a52137', bg: '#fce7eb' },
  quimica: { label: 'Inconsistencia P > M', color: '#8f3006', bg: '#fdece4' },
  outlier_extremo: { label: 'Extremo (3×RIC)', color: '#9c5a08', bg: '#fef2dc' },
  outlier_moderado: { label: 'Atípico (1,5×RIC)', color: '#1d568d', bg: '#e6f0fb' },
}
