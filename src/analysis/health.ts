import { MONTH_NAMES, OPERATING_BANDS, STATUS_META } from '../config'
import { CODE_STATUS, evalValueStatus, isCellExcluded, STATUS_CODE } from '../data/loader'
import type { CleaningOptions, ColumnarDataset, NumericKey, OperationalStatus, SystemType } from '../types'
import type { EvaluationResult } from './cleaning'
import { dispersion, quantile } from './statistics'

export interface StatusCounts {
  total: number
  optimo: number
  normal: number
  alerta: number
  pesimo: number
  standby: number
  sin_dato: number
  avgScore: number | null
  goodPct: number
  badPct: number
}

export interface EquipmentHealth extends StatusCounts {
  name: string
  dest: string
  system: SystemType
  worstParam: NumericKey | null
  worstBadPct: number
}

export interface PeriodHealth extends StatusCounts {
  key: number
  label: string
}

export interface ParamHealth extends StatusCounts {
  key: NumericKey
  system: Exclude<SystemType, 'otro'>
  lowCount: number
  highCount: number
  q1: number | null
  median: number | null
  q3: number | null
  min: number | null
  max: number | null
  diagnosis: string
}

function emptyCounts(): StatusCounts {
  return { total: 0, optimo: 0, normal: 0, alerta: 0, pesimo: 0, standby: 0, sin_dato: 0, avgScore: null, goodPct: 0, badPct: 0 }
}

function finishCounts(counts: StatusCounts, scoreSum: number, scoreN: number): StatusCounts {
  const evaluated = counts.optimo + counts.normal + counts.alerta + counts.pesimo
  return {
    ...counts,
    avgScore: scoreN > 0 ? scoreSum / scoreN : null,
    goodPct: evaluated > 0 ? (counts.optimo + counts.normal) / evaluated : 0,
    badPct: evaluated > 0 ? counts.pesimo / evaluated : 0,
  }
}

export function overallHealth(evaluation: EvaluationResult): StatusCounts {
  const c = emptyCounts()
  let sSum = 0
  let sN = 0
  const { cleanIndices, dynamicStatus, dynamicScore } = evaluation
  for (let i = 0; i < cleanIndices.length; i++) {
    const st = CODE_STATUS[dynamicStatus[i]]
    c[st]++
    c.total++
    const sc = dynamicScore[i]
    if (Number.isFinite(sc)) { sSum += sc; sN++ }
  }
  return finishCounts(c, sSum, sN)
}

export function dominantSystem(dataset: ColumnarDataset, indices: Int32Array): Exclude<SystemType, 'otro'> {
  const counts: Record<SystemType, number> = { caldera: 0, alimentacion: 0, condensado: 0, otro: 0 }
  const step = indices.length > 5000 ? Math.floor(indices.length / 5000) : 1
  for (let i = 0; i < indices.length; i += step) {
    counts[dataset.destTypes[dataset.dest[indices[i]]]]++
  }
  if (counts.caldera >= counts.alimentacion && counts.caldera >= counts.condensado) return 'caldera'
  if (counts.alimentacion >= counts.condensado) return 'alimentacion'
  return 'condensado'
}

export function summarizeHealthByEquipment(
  dataset: ColumnarDataset,
  evaluation: EvaluationResult,
  cleaning: CleaningOptions,
): EquipmentHealth[] {
  const { cleanIndices, dynamicStatus, dynamicScore, boundsByVar } = evaluation
  const map = new Map<string, {
    name: string; dest: string; system: SystemType; c: StatusCounts; sSum: number; sN: number
    paramBad: Partial<Record<NumericKey, number>>; paramTot: Partial<Record<NumericKey, number>>
  }>()

  for (let i = 0; i < cleanIndices.length; i++) {
    const idx = cleanIndices[i]
    const name = dataset.eqDict[dataset.eq[idx]] || 'Sin nombre'
    const dest = dataset.destDict[dataset.dest[idx]] || 'Sin destino'
    const system = dataset.destTypes[dataset.dest[idx]]
    const key = `${dest}||${name}`
    let entry = map.get(key)
    if (!entry) {
      entry = { name, dest, system, c: emptyCounts(), sSum: 0, sN: 0, paramBad: {}, paramTot: {} }
      map.set(key, entry)
    }
    const st = CODE_STATUS[dynamicStatus[i]]
    entry.c[st]++
    entry.c.total++
    const sc = dynamicScore[i]
    if (Number.isFinite(sc)) { entry.sSum += sc; entry.sN++ }

    if (system !== 'otro' && st !== 'standby') {
      const bands = OPERATING_BANDS[system]
      for (const pk of Object.keys(bands) as NumericKey[]) {
        if (isCellExcluded(dataset, idx, pk, cleaning, boundsByVar[pk])) continue
        const pst = evalValueStatus(system, pk, dataset.cols[pk][idx])
        if (pst === 'sin_dato' || pst === 'standby') continue
        entry.paramTot[pk] = (entry.paramTot[pk] ?? 0) + 1
        if (pst === 'pesimo' || pst === 'alerta') entry.paramBad[pk] = (entry.paramBad[pk] ?? 0) + 1
      }
    }
  }

  return Array.from(map.values())
    .map(entry => {
      const done = finishCounts(entry.c, entry.sSum, entry.sN)
      let worstParam: NumericKey | null = null
      let worstBadPct = 0
      for (const [pk, tot] of Object.entries(entry.paramTot) as [NumericKey, number][]) {
        if (tot < 10) continue
        const pct = (entry.paramBad[pk] ?? 0) / tot
        if (pct > worstBadPct) { worstBadPct = pct; worstParam = pk }
      }
      return {
        ...done,
        name: entry.name, dest: entry.dest, system: entry.system,
        worstParam, worstBadPct,
      }
    })
    .sort((a, b) => b.total - a.total)
}

export function summarizeHealthByPeriod(
  dataset: ColumnarDataset,
  evaluation: EvaluationResult,
): { mode: 'year' | 'month'; year?: number; points: PeriodHealth[] } {
  const { cleanIndices, dynamicStatus, dynamicScore } = evaluation
  const distinctYears = new Set<number>()
  for (let i = 0; i < cleanIndices.length; i++) {
    const y = dataset.years[cleanIndices[i]]
    if (y >= 1990 && y <= 2100) distinctYears.add(y)
    if (distinctYears.size > 1) break
  }
  const singleYear = distinctYears.size === 1 ? Array.from(distinctYears)[0] : null
  const mode: 'year' | 'month' = singleYear !== null ? 'month' : 'year'

  const map = new Map<number, { c: StatusCounts; sSum: number; sN: number }>()
  for (let i = 0; i < cleanIndices.length; i++) {
    const idx = cleanIndices[i]
    const k = mode === 'month' ? dataset.months[idx] : dataset.years[idx]
    if (mode === 'month' && (k < 1 || k > 12)) continue
    if (mode === 'year' && (k < 1990 || k > 2100)) continue
    let entry = map.get(k)
    if (!entry) { entry = { c: emptyCounts(), sSum: 0, sN: 0 }; map.set(k, entry) }
    const st = CODE_STATUS[dynamicStatus[i]]
    entry.c[st]++
    entry.c.total++
    const sc = dynamicScore[i]
    if (Number.isFinite(sc)) { entry.sSum += sc; entry.sN++ }
  }

  const points = Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([key, entry]) => ({
      key,
      label: mode === 'month' ? MONTH_NAMES[key - 1] : String(key),
      ...finishCounts(entry.c, entry.sSum, entry.sN),
    }))

  return { mode, year: singleYear ?? undefined, points }
}

export function summarizeHealthByParam(
  dataset: ColumnarDataset,
  evaluation: EvaluationResult,
  cleaning: CleaningOptions,
): { system: Exclude<SystemType, 'otro'>; params: ParamHealth[] } {
  const { cleanIndices, dynamicStatus, boundsByVar } = evaluation
  const system = dominantSystem(dataset, cleanIndices)
  const bands = OPERATING_BANDS[system]
  const params: ParamHealth[] = []

  for (const key of Object.keys(bands) as NumericKey[]) {
    const band = bands[key]!
    const col = dataset.cols[key]
    const c = emptyCounts()
    let lowCount = 0
    let highCount = 0
    const vals: number[] = []
    let sSum = 0
    let sN = 0

    for (let i = 0; i < cleanIndices.length; i++) {
      const idx = cleanIndices[i]
      if (dataset.destTypes[dataset.dest[idx]] !== system) continue
      if (dynamicStatus[i] === 5) continue // Exclude standby from active parameter scoring
      if (isCellExcluded(dataset, idx, key, cleaning, boundsByVar[key])) continue
      const v = col[idx]
      if (!Number.isFinite(v)) continue
      const st: OperationalStatus = evalValueStatus(system, key, v)
      c[st]++
      c.total++
      vals.push(v)
      if (st === 'alerta' || st === 'pesimo') {
        if (v < band.normal[0]) lowCount++
        else if (v > band.normal[1]) highCount++
      }
      if (st !== 'sin_dato' && st !== 'standby') {
        sSum += STATUS_META[st].score
        sN++
      }
    }

    vals.sort((a, b) => a - b)
    const done = finishCounts(c, sSum, sN)
    let diagnosis = 'Sin mediciones suficientes en operación activa para este sistema.'
    if (done.total > 0) {
      if (done.goodPct >= 0.85) {
        diagnosis = `Nivel muy saludable (${Math.round(done.goodPct * 100)} % en rango óptimo/normal). ${band.whyOptimal}`
      } else if (done.goodPct >= 0.65) {
        const side = lowCount > highCount ? `predominan desvíos bajos (${band.whyLow})` : `predominan desvíos altos (${band.whyHigh})`
        diagnosis = `Control aceptable pero con margen de mejora: ${side}`
      } else {
        const side = lowCount > highCount
          ? `Frecuentemente por debajo del límite: ${band.whyLow} Acción: ${band.actionLow}`
          : `Frecuentemente por encima del límite: ${band.whyHigh} Acción: ${band.actionHigh}`
        diagnosis = `Atención prioritaria (${Math.round(done.badPct * 100)} % en estado pésimo). ${side}`
      }
    }

    params.push({
      key, system, ...done, lowCount, highCount,
      q1: quantile(vals, 0.25),
      median: quantile(vals, 0.5),
      q3: quantile(vals, 0.75),
      min: vals.length ? vals[0] : null,
      max: vals.length ? vals[vals.length - 1] : null,
      diagnosis,
    })
  }
  return { system, params }
}

export interface CriticalEvent {
  rowIndex: number
  csvRow: number
  date: number
  eq: string
  dest: string
  key: NumericKey
  value: number
  expected: string
  reason: string
}

export function findCriticalEvents(
  dataset: ColumnarDataset,
  evaluation: EvaluationResult,
  cleaning: CleaningOptions,
  limit = 150,
): CriticalEvent[] {
  const { cleanIndices, dynamicStatus, boundsByVar } = evaluation
  const events: CriticalEvent[] = []
  for (let i = 0; i < cleanIndices.length; i++) {
    if (dynamicStatus[i] !== 4) continue
    const idx = cleanIndices[i]
    const system = dataset.destTypes[dataset.dest[idx]]
    if (system === 'otro') continue
    const bands = OPERATING_BANDS[system]
    for (const key of Object.keys(bands) as NumericKey[]) {
      if (isCellExcluded(dataset, idx, key, cleaning, boundsByVar[key])) continue
      const v = dataset.cols[key][idx]
      if (evalValueStatus(system, key, v) !== 'pesimo') continue
      const b = bands[key]!
      const isLow = v < b.alert[0]
      events.push({
        rowIndex: idx,
        csvRow: idx + 2,
        date: dataset.dates[idx],
        eq: dataset.eqDict[dataset.eq[idx]] || 'Sin nombre',
        dest: dataset.destDict[dataset.dest[idx]] || '',
        key,
        value: v,
        expected: `${b.normal[0]}–${b.normal[1]}`,
        reason: isLow ? b.whyLow : b.whyHigh,
      })
      break
    }
    if (events.length >= limit) break
  }
  return events
}

export interface ManualCheckItem {
  key: NumericKey
  value: number
  status: OperationalStatus
  explanation: string
  action: string
}

export function evaluateManualReading(
  system: Exclude<SystemType, 'otro'>,
  readings: Partial<Record<NumericKey, number | ''>>,
): { overall: OperationalStatus; score: number | null; items: ManualCheckItem[] } {
  const bands = OPERATING_BANDS[system]
  const items: ManualCheckItem[] = []
  let worst = 0
  let sSum = 0
  let sN = 0

  for (const key of Object.keys(bands) as NumericKey[]) {
    const raw = readings[key]
    if (raw === '' || raw === undefined || !Number.isFinite(raw)) continue
    const val = Number(raw)
    const band = bands[key]!
    const st = evalValueStatus(system, key, val)
    const code = STATUS_CODE[st]
    if (code > worst) worst = code
    if (st !== 'sin_dato' && st !== 'standby') {
      sSum += STATUS_META[st].score
      sN++
    }
    const isLow = val < band.optimal[0]
    const explanation = st === 'optimo'
      ? band.whyOptimal
      : isLow ? band.whyLow : band.whyHigh
    const action = st === 'optimo'
      ? 'Mantener el régimen actual de purgas y dosificación química.'
      : isLow ? band.actionLow : band.actionHigh
    items.push({ key, value: val, status: st, explanation, action })
  }

  return {
    overall: CODE_STATUS[worst],
    score: sN > 0 ? sSum / sN : null,
    items,
  }
}

export interface EquipmentComparison {
  nameA: string
  nameB: string
  activeA: number
  standbyA: number
  goodPctA: number
  scoreA: number | null
  activeB: number
  standbyB: number
  goodPctB: number
  scoreB: number | null
  params: {
    key: NumericKey
    medianA: number | null; cvA: number | null; iqrA: number | null; nA: number
    medianB: number | null; cvB: number | null; iqrB: number | null; nB: number
  }[]
}

const COMPARE_KEYS: NumericKey[] = ['ph', 'conductivity', 'alkOH', 'alkM', 'hardness', 'silica', 'sulfite', 'blowdowns']

export function compareEquipments(
  dataset: ColumnarDataset,
  evaluation: EvaluationResult,
  cleaning: CleaningOptions,
  nameA: string,
  nameB: string,
): EquipmentComparison {
  const { cleanIndices, dynamicStatus, dynamicScore, boundsByVar } = evaluation
  const collect = (target: string) => {
    let active = 0
    let standby = 0
    let good = 0
    let evaluated = 0
    let sSum = 0
    let sN = 0
    const cols = Object.fromEntries(COMPARE_KEYS.map(k => [k, [] as number[]])) as Record<NumericKey, number[]>

    for (let i = 0; i < cleanIndices.length; i++) {
      const idx = cleanIndices[i]
      if (dataset.eqDict[dataset.eq[idx]] !== target) continue
      const st = CODE_STATUS[dynamicStatus[i]]
      if (st === 'standby') { standby++; continue }
      active++
      if (st === 'optimo' || st === 'normal') { good++; evaluated++ }
      else if (st === 'alerta' || st === 'pesimo') evaluated++
      const sc = dynamicScore[i]
      if (Number.isFinite(sc)) { sSum += sc; sN++ }
      for (const k of COMPARE_KEYS) {
        if (!isCellExcluded(dataset, idx, k, cleaning, boundsByVar[k])) cols[k].push(dataset.cols[k][idx])
      }
    }
    return { active, standby, goodPct: evaluated > 0 ? good / evaluated : 0, score: sN > 0 ? sSum / sN : null, cols }
  }

  const a = collect(nameA)
  const b = collect(nameB)
  const params = COMPARE_KEYS.map(key => {
    const da = dispersion(a.cols[key])
    const db = dispersion(b.cols[key])
    return {
      key,
      medianA: da.median, cvA: da.cv, iqrA: da.iqr, nA: da.n,
      medianB: db.median, cvB: db.cv, iqrB: db.iqr, nB: db.n,
    }
  })

  return {
    nameA, nameB,
    activeA: a.active, standbyA: a.standby, goodPctA: a.goodPct, scoreA: a.score,
    activeB: b.active, standbyB: b.standby, goodPctB: b.goodPct, scoreB: b.score,
    params,
  }
}

export interface VariablePeriodStat {
  label: string
  n: number
  q1: number | null
  median: number | null
  q3: number | null
}

export function variableByPeriod(
  dataset: ColumnarDataset,
  evaluation: EvaluationResult,
  cleaning: CleaningOptions,
  key: NumericKey,
): { mode: 'year' | 'month'; year?: number; points: VariablePeriodStat[] } {
  const { cleanIndices, boundsByVar } = evaluation
  const b = boundsByVar[key]
  const col = dataset.cols[key]

  const years = new Set<number>()
  for (let i = 0; i < cleanIndices.length; i++) {
    const y = dataset.years[cleanIndices[i]]
    if (y >= 1990 && y <= 2100) years.add(y)
    if (years.size > 1) break
  }
  const singleYear = years.size === 1 ? Array.from(years)[0] : null
  const mode: 'year' | 'month' = singleYear !== null ? 'month' : 'year'

  const buckets = new Map<number, number[]>()
  for (let i = 0; i < cleanIndices.length; i++) {
    const idx = cleanIndices[i]
    if (isCellExcluded(dataset, idx, key, cleaning, b)) continue
    const pk = mode === 'month' ? dataset.months[idx] : dataset.years[idx]
    if (mode === 'month' && (pk < 1 || pk > 12)) continue
    if (mode === 'year' && (pk < 1990 || pk > 2100)) continue
    let arr = buckets.get(pk)
    if (!arr) { arr = []; buckets.set(pk, arr) }
    arr.push(col[idx])
  }

  const points = Array.from(buckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([pk, arr]) => {
      arr.sort((a, b) => a - b)
      return {
        label: mode === 'month' ? MONTH_NAMES[pk - 1] : String(pk),
        n: arr.length,
        q1: quantile(arr, 0.25),
        median: quantile(arr, 0.5),
        q3: quantile(arr, 0.75),
      }
    })
  return { mode, year: singleYear ?? undefined, points }
}
