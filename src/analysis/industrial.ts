import { MONTH_NAMES, NUMERIC_INDEX, NUMERIC_META, OPERATING_BANDS, STATUS_META } from '../config'
import { CODE_STATUS, evalValueStatus, isCellExcluded } from '../data/loader'
import type { CleaningOptions, ColumnarDataset, Filters, NumericKey, SystemType } from '../types'
import type { EvaluationResult } from './cleaning'
import { quantile } from './statistics'

export type FeedReferenceMode = 'auto' | 'tq_pulmon' | 'tq_makeup' | 'desaerador' | 'h2o_filtrada'

export interface CircuitSummary {
  alimentacion: {
    total: number
    evaluated: number
    goodPct: number
    medianCond: number | null
    hardnessHits: number
    condN: number
  }
  caldera: {
    total: number
    active: number
    standby: number
    evaluated: number
    goodPct: number
    avgScore: number | null
    medianCond: number | null
  }
  condensado: {
    total: number
    condN: number
    purityPct: number
    over120: number
    medianPh: number | null
  }
}

export interface BoilerCoCSummary {
  equipo: string
  n: number
  medianCoC: number
  meanCoC: number
  p25: number
  p75: number
  estBlowdownPct: number
  lowCount: number
  optCount: number
  highCount: number
  avgBoilerCond: number
  avgFeedCond: number
  avgPurgas: number | null
  status: 'sobrepurga' | 'optimo' | 'sobreconcentrado'
}

export interface CoCTimePoint {
  key: number
  label: string
  n: number
  medianCoC: number
  estBlowdownPct: number
}

export interface CoCResult {
  feedMode: FeedReferenceMode
  matchedPairs: number
  medianCoC: number | null
  meanCoC: number | null
  estBlowdownPct: number | null
  pctLowCoC: number
  pctOptCoC: number
  pctHighCoC: number
  byBoiler: BoilerCoCSummary[]
  periodMode: 'year' | 'month'
  periodYear?: number
  series: CoCTimePoint[]
}

export interface CondensateLineSummary {
  line: string
  n: number
  condN: number
  medianCond: number | null
  meanCond: number | null
  p95Cond: number | null
  over60: number
  over120: number
  purityPct: number
  medianPh: number | null
  acidCount: number
  hardnessHits: number
  ironHits: number
  ironN: number
  riskLevel: 'limpio' | 'vigilar' | 'contaminado'
  decision: string
}

export interface Group1AnomalyReport {
  detected: boolean
  count: number
  years: number[]
  avgCond: number | null
  clean2025Count: number
  clean2025Median: number | null
}

export interface CondensateMonitorResult {
  totalRows: number
  condN: number
  purityPct: number
  cleanLines: number
  totalLines: number
  over120: number
  acidOrIronAlerts: number
  lines: CondensateLineSummary[]
  group1Anomaly: Group1AnomalyReport
}

export interface SpcPoint {
  bucketKey: string
  label: string
  n: number
  mean: number
  min: number
  max: number
  outControl: boolean
  outSpec: boolean
}

export interface SpcResult {
  system: Exclude<SystemType, 'otro'>
  equipo: string
  key: NumericKey
  n: number
  mean: number | null
  sd: number | null
  ucl: number | null
  lcl: number | null
  uwl: number | null
  lwl: number | null
  lie: number | null
  lse: number | null
  isOneSided: boolean
  cp: number | null
  cpk: number | null
  capability: 'capaz' | 'marginal' | 'incapaz' | 'sin_spec'
  outControlPoints: number
  outSpecPoints: number
  maxRunSameSide: number
  driftDetected: boolean
  points: SpcPoint[]
  bucketKind: 'month' | 'half_month'
}

export interface PlaybookItem {
  id: string
  priority: 'Alta' | 'Media' | 'Preventiva'
  title: string
  evidence: string
  equipos: string[]
  rootCause: string
  action: string
  isoCheck: string
}

function parseIsoDateInt(iso: string): number | null {
  if (!iso) return null
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]) : null
}

function matchesContextFilters(dataset: ColumnarDataset, i: number, filters: Filters, cleaning: CleaningOptions, notaAllowed: Uint8Array | null, monthMask: Uint8Array | null, yearSet: Set<number> | null, dFrom: number | null, dTo: number | null): boolean {
  if (cleaning.dropEmptyMeta && dataset.emptyMeta[i] === 1) return false
  if (cleaning.dropChemInconsistent && dataset.chemInconsistent[i] === 1) return false
  if (cleaning.onlyNormalNotes && dataset.isNormalNote[i] === 0) return false
  const y = dataset.years[i]
  if (yearSet) {
    if (!yearSet.has(y)) return false
  } else {
    if (filters.yearMin !== '' && y < Number(filters.yearMin)) return false
    if (filters.yearMax !== '' && y > Number(filters.yearMax)) return false
  }
  if (monthMask && !monthMask[dataset.months[i]]) return false
  if (dFrom !== null || dTo !== null) {
    const d = dataset.dates[i]
    if (d <= 0) return false
    if (dFrom !== null && d < dFrom) return false
    if (dTo !== null && d > dTo) return false
  }
  if (notaAllowed && !notaAllowed[dataset.nota[i]]) return false
  return true
}

function buildTempMasks(dataset: ColumnarDataset, filters: Filters) {
  const yearSet = filters.years.length ? new Set(filters.years) : null
  let monthMask: Uint8Array | null = null
  if (filters.months.length) {
    monthMask = new Uint8Array(13)
    for (const m of filters.months) if (m >= 1 && m <= 12) monthMask[m] = 1
  }
  const hasNote = filters.noteSearch.trim().length > 0
  const needle = filters.noteSearch.trim().toLowerCase()
  const notaAllowed = hasNote
    ? new Uint8Array(dataset.notaDict.map(t => (t.toLowerCase().includes(needle) ? 1 : 0)))
    : null
  const dFrom = parseIsoDateInt(filters.dateFrom)
  const dTo = parseIsoDateInt(filters.dateTo)
  return { monthMask, yearSet, notaAllowed, dFrom, dTo }
}

function arrayMean(arr: number[]): number {
  let s = 0
  for (let i = 0; i < arr.length; i++) s += arr[i]
  return arr.length ? s / arr.length : NaN
}

function sampleSd(arr: number[], mean: number): number {
  if (arr.length < 2) return 0
  let s = 0
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - mean
    s += d * d
  }
  return Math.sqrt(s / (arr.length - 1))
}

export function computePlantCircuitOverview(
  dataset: ColumnarDataset,
  filters: Filters,
  cleaning: CleaningOptions,
): CircuitSummary {
  const { monthMask, yearSet, notaAllowed, dFrom, dTo } = buildTempMasks(dataset, filters)
  const condBit = 1 << NUMERIC_INDEX.conductivity
  const phBit = 1 << NUMERIC_INDEX.ph
  const hardBit = 1 << NUMERIC_INDEX.hardness

  let aTotal = 0, aEval = 0, aGood = 0, aHardHits = 0
  const aConds: number[] = []

  let cTotal = 0, cActive = 0, cStandby = 0, cEval = 0, cGood = 0, cScoreSum = 0, cScoreN = 0
  const cConds: number[] = []

  let kTotal = 0, kPure = 0, kOver120 = 0
  const kPhs: number[] = []
  let kCondN = 0

  for (let i = 0; i < dataset.n; i++) {
    if (!matchesContextFilters(dataset, i, filters, cleaning, notaAllowed, monthMask, yearSet, dFrom, dTo)) continue
    const sys = dataset.destTypes[dataset.dest[i]]
    const mask = dataset.impossibleMask[i]
    const cond = dataset.cols.conductivity[i]
    const ph = dataset.cols.ph[i]
    const hard = dataset.cols.hardness[i]
    const hasValidCond = Number.isFinite(cond) && !(cleaning.dropImpossible && (mask & condBit))
    const hasValidPh = Number.isFinite(ph) && !(cleaning.dropImpossible && (mask & phBit))
    const hasValidHard = Number.isFinite(hard) && !(cleaning.dropImpossible && (mask & hardBit))

    if (sys === 'alimentacion') {
      aTotal++
      if (hasValidCond) aConds.push(cond)
      if (hasValidHard && hard > 1) aHardHits++
      const st = CODE_STATUS[dataset.rowStatus[i]]
      if (st === 'optimo' || st === 'normal') { aGood++; aEval++ }
      else if (st === 'alerta' || st === 'pesimo') aEval++
    } else if (sys === 'caldera') {
      cTotal++
      if (dataset.isStandby[i] === 1) {
        cStandby++
        continue
      }
      cActive++
      if (hasValidCond) cConds.push(cond)
      const st = CODE_STATUS[dataset.rowStatus[i]]
      if (st === 'optimo' || st === 'normal') { cGood++; cEval++ }
      else if (st === 'alerta' || st === 'pesimo') cEval++
      const sc = dataset.rowScore[i]
      if (Number.isFinite(sc)) { cScoreSum += sc; cScoreN++ }
    } else if (sys === 'condensado') {
      kTotal++
      if (hasValidCond) {
        kCondN++
        if (cond <= 60) kPure++
        if (cond > 120) kOver120++
      }
      if (hasValidPh) kPhs.push(ph)
    }
  }

  aConds.sort((a, b) => a - b)
  cConds.sort((a, b) => a - b)
  kPhs.sort((a, b) => a - b)

  return {
    alimentacion: {
      total: aTotal,
      evaluated: aEval,
      goodPct: aEval > 0 ? aGood / aEval : 0,
      medianCond: quantile(aConds, 0.5),
      hardnessHits: aHardHits,
      condN: aConds.length,
    },
    caldera: {
      total: cTotal,
      active: cActive,
      standby: cStandby,
      evaluated: cEval,
      goodPct: cEval > 0 ? cGood / cEval : 0,
      avgScore: cScoreN > 0 ? cScoreSum / cScoreN : null,
      medianCond: quantile(cConds, 0.5),
    },
    condensado: {
      total: kTotal,
      condN: kCondN,
      purityPct: kCondN > 0 ? kPure / kCondN : 0,
      over120: kOver120,
      medianPh: quantile(kPhs, 0.5),
    },
  }
}

function classifyFeedPoint(eqName: string): 'desaerador' | 'tq_pulmon' | 'tq_makeup' | 'h2o_filtrada' | null {
  const low = eqName.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase()
  if (low.includes('desaerador')) return 'desaerador'
  if (low.includes('pulmon')) return 'tq_pulmon'
  if (low.includes('make up') || low.includes('makeup')) return 'tq_makeup'
  if (low.includes('filtrada')) return 'h2o_filtrada'
  return null
}

export function computeCyclesOfConcentration(
  dataset: ColumnarDataset,
  filters: Filters,
  cleaning: CleaningOptions,
  feedMode: FeedReferenceMode = 'auto',
): CoCResult {
  const { monthMask, yearSet, notaAllowed, dFrom, dTo } = buildTempMasks(dataset, filters)
  const condBit = 1 << NUMERIC_INDEX.conductivity
  const purBit = 1 << NUMERIC_INDEX.blowdowns
  const eqFilter = filters.equipos.length ? new Set(filters.equipos) : null

  // Collect daily averages for each feed reference point
  const feedByDate = {
    desaerador: new Map<number, [number, number]>(),
    tq_pulmon: new Map<number, [number, number]>(),
    tq_makeup: new Map<number, [number, number]>(),
    h2o_filtrada: new Map<number, [number, number]>(),
  }

  const addFeed = (map: Map<number, [number, number]>, dt: number, val: number) => {
    const cur = map.get(dt)
    if (cur) { cur[0] += val; cur[1] += 1 }
    else map.set(dt, [val, 1])
  }

  for (let i = 0; i < dataset.n; i++) {
    if (dataset.destTypes[dataset.dest[i]] !== 'alimentacion') continue
    if (!matchesContextFilters(dataset, i, filters, cleaning, notaAllowed, monthMask, yearSet, dFrom, dTo)) continue
    const dt = dataset.dates[i]
    if (dt < 19000101) continue
    const cond = dataset.cols.conductivity[i]
    if (!Number.isFinite(cond) || (dataset.impossibleMask[i] & condBit)) continue
    if (cond < 5 || cond > 1500) continue
    const pt = classifyFeedPoint(dataset.eqDict[dataset.eq[i]] ?? '')
    if (pt) addFeed(feedByDate[pt], dt, cond)
  }

  const pickFeed = (dt: number, eqName: string): number | null => {
    const getAvg = (pt: 'desaerador' | 'tq_pulmon' | 'tq_makeup' | 'h2o_filtrada') => {
      const entry = feedByDate[pt].get(dt)
      return entry ? entry[0] / entry[1] : null
    }
    if (feedMode !== 'auto') return getAvg(feedMode)
    const isFontana = eqName.toLowerCase().includes('fontana')
    if (isFontana) return getAvg('desaerador') ?? getAvg('tq_pulmon') ?? getAvg('tq_makeup')
    return getAvg('tq_pulmon') ?? getAvg('tq_makeup') ?? getAvg('desaerador')
  }

  const allCoCs: number[] = []
  let lowTot = 0, optTot = 0, highTot = 0

  const byBoilerMap = new Map<string, {
    cocs: number[]; low: number; opt: number; high: number
    bCondSum: number; fCondSum: number; purSum: number; purN: number
  }>()

  const distinctYears = new Set<number>()
  const rawPairs: { year: number; month: number; coc: number }[] = []

  for (let i = 0; i < dataset.n; i++) {
    if (dataset.destTypes[dataset.dest[i]] !== 'caldera') continue
    if (dataset.isStandby[i] === 1) continue
    if (!matchesContextFilters(dataset, i, filters, cleaning, notaAllowed, monthMask, yearSet, dFrom, dTo)) continue
    const eqName = dataset.eqDict[dataset.eq[i]] || 'Sin nombre'
    if (eqFilter && !eqFilter.has(eqName)) continue
    if (filters.varRules.length) {
      let ok = true
      for (let r = 0; r < filters.varRules.length; r++) {
        const rule = filters.varRules[r]
        const v = dataset.cols[rule.key][i]
        const req = Boolean(rule.requirePresent || rule.min !== '' || rule.max !== '')
        if (!Number.isFinite(v)) { if (req) { ok = false; break } continue }
        if (rule.min !== '' && v < Number(rule.min)) { ok = false; break }
        if (rule.max !== '' && v > Number(rule.max)) { ok = false; break }
      }
      if (!ok) continue
    }
    const dt = dataset.dates[i]
    if (dt < 19000101) continue
    const bCond = dataset.cols.conductivity[i]
    if (!Number.isFinite(bCond) || (dataset.impossibleMask[i] & condBit) || bCond < 200) continue
    const fCond = pickFeed(dt, eqName)
    if (fCond === null || fCond < 5 || fCond > 1500) continue
    const coc = bCond / fCond
    if (coc < 1 || coc > 60) continue

    allCoCs.push(coc)
    if (coc < 6) lowTot++
    else if (coc <= 15) optTot++
    else highTot++

    let b = byBoilerMap.get(eqName)
    if (!b) {
      b = { cocs: [], low: 0, opt: 0, high: 0, bCondSum: 0, fCondSum: 0, purSum: 0, purN: 0 }
      byBoilerMap.set(eqName, b)
    }
    b.cocs.push(coc)
    if (coc < 6) b.low++
    else if (coc <= 15) b.opt++
    else b.high++
    b.bCondSum += bCond
    b.fCondSum += fCond
    const pur = dataset.cols.blowdowns[i]
    if (Number.isFinite(pur) && !(dataset.impossibleMask[i] & purBit)) {
      b.purSum += pur
      b.purN++
    }

    const y = dataset.years[i]
    const m = dataset.months[i]
    if (y >= 1990 && y <= 2100) distinctYears.add(y)
    rawPairs.push({ year: y, month: m, coc })
  }

  allCoCs.sort((a, b) => a - b)
  const medCoC = quantile(allCoCs, 0.5)
  const meanCoC = allCoCs.length ? arrayMean(allCoCs) : null
  const estBlowdownPct = medCoC !== null && medCoC > 1 ? 100 / (medCoC - 1) : null

  const byBoiler: BoilerCoCSummary[] = Array.from(byBoilerMap.entries())
    .map(([equipo, b]) => {
      b.cocs.sort((a, c) => a - c)
      const med = quantile(b.cocs, 0.5) ?? 0
      const mean = arrayMean(b.cocs)
      const p25 = quantile(b.cocs, 0.25) ?? med
      const p75 = quantile(b.cocs, 0.75) ?? med
      const bdPct = med > 1 ? 100 / (med - 1) : 100
      const status: BoilerCoCSummary['status'] = med < 6 ? 'sobrepurga' : med <= 15 ? 'optimo' : 'sobreconcentrado'
      return {
        equipo,
        n: b.cocs.length,
        medianCoC: med,
        meanCoC: mean,
        p25,
        p75,
        estBlowdownPct: bdPct,
        lowCount: b.low,
        optCount: b.opt,
        highCount: b.high,
        avgBoilerCond: b.bCondSum / b.cocs.length,
        avgFeedCond: b.fCondSum / b.cocs.length,
        avgPurgas: b.purN > 0 ? b.purSum / b.purN : null,
        status,
      }
    })
    .sort((a, b) => b.n - a.n)

  const singleYear = distinctYears.size === 1 ? Array.from(distinctYears)[0] : null
  const periodMode: 'year' | 'month' = singleYear !== null ? 'month' : 'year'
  const periodBuckets = new Map<number, number[]>()
  for (const p of rawPairs) {
    const k = periodMode === 'month' ? p.month : p.year
    if (periodMode === 'month' && (k < 1 || k > 12)) continue
    if (periodMode === 'year' && (k < 1990 || k > 2100)) continue
    let arr = periodBuckets.get(k)
    if (!arr) { arr = []; periodBuckets.set(k, arr) }
    arr.push(p.coc)
  }

  const series: CoCTimePoint[] = Array.from(periodBuckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([key, arr]) => {
      arr.sort((a, b) => a - b)
      const med = quantile(arr, 0.5) ?? 0
      return {
        key,
        label: periodMode === 'month' ? MONTH_NAMES[key - 1] : String(key),
        n: arr.length,
        medianCoC: med,
        estBlowdownPct: med > 1 ? 100 / (med - 1) : 100,
      }
    })

  const tot = allCoCs.length
  return {
    feedMode,
    matchedPairs: tot,
    medianCoC: medCoC,
    meanCoC,
    estBlowdownPct,
    pctLowCoC: tot > 0 ? lowTot / tot : 0,
    pctOptCoC: tot > 0 ? optTot / tot : 0,
    pctHighCoC: tot > 0 ? highTot / tot : 0,
    byBoiler,
    periodMode,
    periodYear: singleYear ?? undefined,
    series,
  }
}

export function computeCondensateMonitor(
  dataset: ColumnarDataset,
  filters: Filters,
  cleaning: CleaningOptions,
): CondensateMonitorResult {
  const { monthMask, yearSet, notaAllowed, dFrom, dTo } = buildTempMasks(dataset, filters)
  const condBit = 1 << NUMERIC_INDEX.conductivity
  const phBit = 1 << NUMERIC_INDEX.ph
  const hardBit = 1 << NUMERIC_INDEX.hardness
  const ironBit = 1 << NUMERIC_INDEX.iron

  const map = new Map<string, {
    n: number; conds: number[]; phs: number[]; over60: number; over120: number
    pure: number; evalPure: number; acid: number; hardHits: number; ironHits: number; ironN: number
  }>()

  let totRows = 0, totCondN = 0, totPure = 0, totOver120 = 0, totAlerts = 0
  let g1Count = 0, g1CondSum = 0
  const g1Years = new Set<number>()
  const g12025Conds: number[] = []

  for (let i = 0; i < dataset.n; i++) {
    if (dataset.destTypes[dataset.dest[i]] !== 'condensado') continue
    if (!matchesContextFilters(dataset, i, filters, cleaning, notaAllowed, monthMask, yearSet, dFrom, dTo)) continue
    const line = dataset.eqDict[dataset.eq[i]] || 'Sin línea'
    const mask = dataset.impossibleMask[i]
    const cond = dataset.cols.conductivity[i]
    const ph = dataset.cols.ph[i]
    const hard = dataset.cols.hardness[i]
    const iron = dataset.cols.iron[i]
    const alkM = dataset.cols.alkM[i]

    let entry = map.get(line)
    if (!entry) {
      entry = { n: 0, conds: [], phs: [], over60: 0, over120: 0, pure: 0, evalPure: 0, acid: 0, hardHits: 0, ironHits: 0, ironN: 0 }
      map.set(line, entry)
    }
    entry.n++
    totRows++

    const okCond = Number.isFinite(cond) && !(mask & condBit)
    const okPh = Number.isFinite(ph) && !(mask & phBit)
    const okHard = Number.isFinite(hard) && !(mask & hardBit)
    const okIron = Number.isFinite(iron) && !(mask & ironBit)

    if (okCond) {
      entry.conds.push(cond)
      totCondN++
      if (cond > 60) entry.over60++
      if (cond > 120) { entry.over120++; totOver120++ }
      entry.evalPure++
      const isPure = cond <= 60 && (!okHard || hard <= 1)
      if (isPure) { entry.pure++; totPure++ }
    }
    if (okPh) {
      entry.phs.push(ph)
      if (ph < 7.5) { entry.acid++; totAlerts++ }
    }
    if (okHard && hard > 0.5) entry.hardHits++
    if (okIron) {
      entry.ironN++
      if (iron > 0.1) { entry.ironHits++; totAlerts++ }
    }

    if (line === '1ER. GRUPO') {
      if (okCond && cond > 120 && Number.isFinite(alkM)) {
        g1Count++
        g1CondSum += cond
        const y = dataset.years[i]
        if (y >= 1990 && y <= 2100) g1Years.add(y)
      }
      if (dataset.years[i] === 2025 && okCond) g12025Conds.push(cond)
    }
  }

  g12025Conds.sort((a, b) => a - b)

  const lines: CondensateLineSummary[] = Array.from(map.entries())
    .map(([line, e]) => {
      e.conds.sort((a, b) => a - b)
      e.phs.sort((a, b) => a - b)
      const purityPct = e.evalPure > 0 ? e.pure / e.evalPure : 0
      const over120Rate = e.conds.length > 0 ? e.over120 / e.conds.length : 0
      const ironRate = e.ironN > 0 ? e.ironHits / e.ironN : 0
      let riskLevel: CondensateLineSummary['riskLevel'] = 'limpio'
      let decision = 'Recuperar al desaerador'
      if (over120Rate >= 0.08 || purityPct < 0.85) {
        riskLevel = 'contaminado'
        decision = 'Desviar a drenaje / auditar'
      } else if (over120Rate >= 0.015 || purityPct < 0.96 || ironRate >= 0.08) {
        riskLevel = 'vigilar'
        decision = 'Vigilar trampas y arrastre'
      }
      return {
        line,
        n: e.n,
        condN: e.conds.length,
        medianCond: quantile(e.conds, 0.5),
        meanCond: e.conds.length ? arrayMean(e.conds) : null,
        p95Cond: quantile(e.conds, 0.95),
        over60: e.over60,
        over120: e.over120,
        purityPct,
        medianPh: quantile(e.phs, 0.5),
        acidCount: e.acid,
        hardnessHits: e.hardHits,
        ironHits: e.ironHits,
        ironN: e.ironN,
        riskLevel,
        decision,
      }
    })
    .sort((a, b) => b.n - a.n)

  const cleanLines = lines.filter(l => l.riskLevel === 'limpio').length

  return {
    totalRows: totRows,
    condN: totCondN,
    purityPct: totCondN > 0 ? totPure / totCondN : 0,
    cleanLines,
    totalLines: lines.length,
    over120: totOver120,
    acidOrIronAlerts: totAlerts,
    lines,
    group1Anomaly: {
      detected: g1Count > 0,
      count: g1Count,
      years: Array.from(g1Years).sort((a, b) => a - b),
      avgCond: g1Count > 0 ? g1CondSum / g1Count : null,
      clean2025Count: g12025Conds.length,
      clean2025Median: quantile(g12025Conds, 0.5),
    },
  }
}

export function computeSpcControl(
  dataset: ColumnarDataset,
  evaluation: EvaluationResult,
  cleaning: CleaningOptions,
  equipo: string,
  key: NumericKey,
): SpcResult {
  const { cleanIndices, boundsByVar } = evaluation
  const col = dataset.cols[key]
  const b = boundsByVar[key]

  const rows: { dt: number; y: number; m: number; val: number; sys: SystemType }[] = []
  const sysCounts: Record<SystemType, number> = { caldera: 0, alimentacion: 0, condensado: 0, otro: 0 }

  for (let i = 0; i < cleanIndices.length; i++) {
    const idx = cleanIndices[i]
    const eqName = dataset.eqDict[dataset.eq[idx]] || 'Sin nombre'
    if (equipo !== 'ALL' && eqName !== equipo) continue
    const sys = dataset.destTypes[dataset.dest[idx]]
    if (sys === 'caldera' && dataset.isStandby[idx] === 1) continue
    if (isCellExcluded(dataset, idx, key, cleaning, b)) continue
    const v = col[idx]
    if (!Number.isFinite(v)) continue
    rows.push({ dt: dataset.dates[idx], y: dataset.years[idx], m: dataset.months[idx], val: v, sys })
    sysCounts[sys]++
  }

  let system: Exclude<SystemType, 'otro'> = 'caldera'
  if (sysCounts.caldera >= sysCounts.alimentacion && sysCounts.caldera >= sysCounts.condensado) system = 'caldera'
  else if (sysCounts.alimentacion >= sysCounts.condensado) system = 'alimentacion'
  else system = 'condensado'

  const band = OPERATING_BANDS[system][key]
  const lie = band ? band.normal[0] : null
  const lse = band ? band.normal[1] : null
  const isOneSided = lie === 0

  if (rows.length < 3) {
    return {
      system, equipo, key, n: rows.length,
      mean: null, sd: null, ucl: null, lcl: null, uwl: null, lwl: null,
      lie, lse, isOneSided, cp: null, cpk: null, capability: 'sin_spec',
      outControlPoints: 0, outSpecPoints: 0, maxRunSameSide: 0, driftDetected: false,
      points: [], bucketKind: 'month',
    }
  }

  const allVals = rows.map(r => r.val)
  const mean = arrayMean(allVals)
  const sd = sampleSd(allVals, mean)
  const ucl = mean + 3 * sd
  const lcl = Math.max(0, mean - 3 * sd)
  const uwl = mean + 2 * sd
  const lwl = Math.max(0, mean - 2 * sd)

  let cp: number | null = null
  let cpk: number | null = null
  let capability: SpcResult['capability'] = 'sin_spec'
  if (band && lie !== null && lse !== null && sd > 0) {
    if (isOneSided) {
      cp = null
      cpk = (lse - mean) / (3 * sd)
    } else {
      cp = (lse - lie) / (6 * sd)
      cpk = Math.min((lse - mean) / (3 * sd), (mean - lie) / (3 * sd))
    }
    capability = cpk >= 1.33 ? 'capaz' : cpk >= 1.0 ? 'marginal' : 'incapaz'
  }

  const distinctMonths = new Set<string>()
  for (const r of rows) if (r.y >= 1990 && r.m >= 1 && r.m <= 12) distinctMonths.add(`${r.y}-${r.m}`)
  const bucketKind: 'month' | 'half_month' = distinctMonths.size <= 6 ? 'half_month' : 'month'

  const buckets = new Map<string, { sortKey: number; label: string; vals: number[] }>()
  for (const r of rows) {
    if (r.y < 1990 || r.m < 1 || r.m > 12) continue
    const day = r.dt >= 19000101 ? r.dt % 100 : 1
    const half = day <= 15 ? 1 : 2
    const bKey = bucketKind === 'half_month' ? `${r.y}-${String(r.m).padStart(2, '0')}-Q${half}` : `${r.y}-${String(r.m).padStart(2, '0')}`
    const sortKey = bucketKind === 'half_month' ? r.y * 1000 + r.m * 10 + half : r.y * 100 + r.m
    const label = bucketKind === 'half_month' ? `${MONTH_NAMES[r.m - 1]} Q${half}` : `${MONTH_NAMES[r.m - 1]} ${String(r.y).slice(-2)}`
    let entry = buckets.get(bKey)
    if (!entry) { entry = { sortKey, label, vals: [] }; buckets.set(bKey, entry) }
    entry.vals.push(r.val)
  }

  const points: SpcPoint[] = Array.from(buckets.entries())
    .filter(([, e]) => e.vals.length >= 3)
    .sort((a, b) => a[1].sortKey - b[1].sortKey)
    .map(([bucketKey, e]) => {
      const m = arrayMean(e.vals)
      let min = e.vals[0]
      let max = e.vals[0]
      for (let i = 1; i < e.vals.length; i++) {
        if (e.vals[i] < min) min = e.vals[i]
        if (e.vals[i] > max) max = e.vals[i]
      }
      const outControl = m > ucl || m < lcl
      const outSpec = band !== undefined && lie !== null && lse !== null && (m < lie || m > lse)
      return { bucketKey, label: e.label, n: e.vals.length, mean: m, min, max, outControl, outSpec }
    })

  // Detect consecutive run of >= 7 points on same side of center line (Western Electric / Nelson rule)
  let maxRun = 0
  let curRun = 0
  let lastSign = 0
  let outControlPoints = 0
  let outSpecPoints = 0
  for (const pt of points) {
    if (pt.outControl) outControlPoints++
    if (pt.outSpec) outSpecPoints++
    const sign = pt.mean > mean ? 1 : pt.mean < mean ? -1 : 0
    if (sign !== 0 && sign === lastSign) {
      curRun++
    } else {
      curRun = sign === 0 ? 0 : 1
      lastSign = sign
    }
    if (curRun > maxRun) maxRun = curRun
  }

  return {
    system, equipo, key, n: rows.length,
    mean, sd, ucl, lcl, uwl, lwl, lie, lse, isOneSided,
    cp, cpk, capability,
    outControlPoints, outSpecPoints,
    maxRunSameSide: maxRun,
    driftDetected: maxRun >= 7,
    points, bucketKind,
  }
}

export function buildOperationalPlaybook(
  dataset: ColumnarDataset,
  evaluation: EvaluationResult,
  coc: CoCResult,
  condensates: CondensateMonitorResult,
): PlaybookItem[] {
  const { cleanIndices, dynamicStatus } = evaluation
  const hardEq = new Map<string, number>()
  const o2Eq = new Map<string, number>()
  const alkEq = new Map<string, number>()
  const condHighEq = new Map<string, number>()

  let hardTot = 0, o2Tot = 0, alkTot = 0, condHighTot = 0
  const bump = (map: Map<string, number>, eq: string) => map.set(eq, (map.get(eq) ?? 0) + 1)

  for (let i = 0; i < cleanIndices.length; i++) {
    const idx = cleanIndices[i]
    const sys = dataset.destTypes[dataset.dest[idx]]
    if (sys === 'caldera' && dynamicStatus[i] === 5) continue
    const eq = dataset.eqDict[dataset.eq[idx]] || 'Sin equipo'
    const mask = dataset.impossibleMask[idx]

    const h = dataset.cols.hardness[idx]
    if (Number.isFinite(h) && !(mask & (1 << NUMERIC_INDEX.hardness))) {
      const lim = sys === 'caldera' ? 5 : 1
      if (h > lim) { hardTot++; bump(hardEq, eq) }
    }
    const sul = dataset.cols.sulfite[idx]
    const fe = dataset.cols.iron[idx]
    if (
      (sys === 'caldera' && Number.isFinite(sul) && !(mask & (1 << NUMERIC_INDEX.sulfite)) && sul < 20) ||
      (Number.isFinite(fe) && !(mask & (1 << NUMERIC_INDEX.iron)) && fe > (sys === 'caldera' ? 0.3 : 0.1))
    ) {
      o2Tot++; bump(o2Eq, eq)
    }
    const oh = dataset.cols.alkOH[idx]
    const sil = dataset.cols.silica[idx]
    if (sys === 'caldera' && (
      (Number.isFinite(oh) && !(mask & (1 << NUMERIC_INDEX.alkOH)) && (oh < 60 || oh > 400)) ||
      (Number.isFinite(sil) && !(mask & (1 << NUMERIC_INDEX.silica)) && sil > 110)
    )) {
      alkTot++; bump(alkEq, eq)
    }
    const c = dataset.cols.conductivity[idx]
    if (sys === 'caldera' && Number.isFinite(c) && !(mask & (1 << NUMERIC_INDEX.conductivity)) && c > 2500) {
      condHighTot++; bump(condHighEq, eq)
    }
  }

  const topNames = (map: Map<string, number>) =>
    Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k)

  const lowCoCBoilers = coc.byBoiler.filter(b => b.status === 'sobrepurga').map(b => `${b.equipo} (${b.medianCoC.toFixed(1)}×)`)
  const highCondLines = condensates.lines.filter(l => l.riskLevel !== 'limpio').slice(0, 3).map(l => l.line)

  const items: PlaybookItem[] = [
    {
      id: 'sop-hardness',
      priority: hardTot > 20 ? 'Alta' : hardTot > 0 ? 'Media' : 'Preventiva',
      title: 'Regeneración de ablandadores y control de dureza',
      evidence: `${hardTot.toLocaleString('es-EC')} lecturas sobre límite (> 5 ppm en caldera o > 1 ppm en alimentación).`,
      equipos: topNames(hardEq),
      rootCause: 'Agotamiento de resina en ablandadores, regeneración incompleta con salmuera o bypass de agua cruda.',
      action: 'Ejecutar regeneración inmediata del tren de ablandamiento, confirmar dureza < 0,5 ppm a la salida y realizar purga de fondo para retirar lodos.',
      isoCheck: 'Registrar fecha/hora de regeneración y dureza de verificación en bitácora de turno (ISO 9001:2015).',
    },
    {
      id: 'sop-oxygen',
      priority: o2Tot > 40 ? 'Alta' : o2Tot > 0 ? 'Media' : 'Preventiva',
      title: 'Control de desaerador y secuestro de oxígeno (Sulfito / Fe)',
      evidence: `${o2Tot.toLocaleString('es-EC')} eventos de sulfito bajo (< 20 ppm) o hierro elevado.`,
      equipos: topNames(o2Eq),
      rootCause: 'Baja temperatura o venteo deficiente en el desaerador, infiltración de aire o bomba dosificadora de sulfito subdimensionada.',
      action: 'Verificar temperatura de salida del desaerador (102–105 °C), revisar trampa/válvula de venteo y ajustar bomba dosificadora para sostener 30–60 ppm de sulfito.',
      isoCheck: 'Confirmar residual de sulfito y tendencia de hierro en la siguiente ronda química.',
    },
    {
      id: 'sop-blowdown',
      priority: lowCoCBoilers.length > 0 || condHighTot > 30 ? 'Alta' : 'Media',
      title: 'Optimización de ciclos de concentración (CoC) y purgas',
      evidence: `${lowCoCBoilers.length ? `Sobrepurga detectada en: ${lowCoCBoilers.join(', ')}. ` : ''}${condHighTot.toLocaleString('es-EC')} lecturas > 2.500 µS/cm.`,
      equipos: lowCoCBoilers.length ? lowCoCBoilers : topNames(condHighEq),
      rootCause: 'Régimen fijo de purgas manuales no ajustado a la carga de vapor ni a la conductividad real del agua de alimentación.',
      action: 'Reducir purgas en calderas con CoC < 6× y subir purgas de superficie cuando conductividad > 2.000 µS/cm. Meta operativa: 6×–15× según sílice y presión.',
      isoCheck: 'Auditar volumen de make-up vs. vapor generado para validar ahorro energético y de agua.',
    },
    {
      id: 'sop-condensate',
      priority: condensates.over120 > 50 ? 'Alta' : condensates.over120 > 0 ? 'Media' : 'Preventiva',
      title: 'Recuperación y desvío de condensados Cartopel / Ondutec',
      evidence: `${condensates.over120.toLocaleString('es-EC')} eventos con conductividad > 120 µS/cm (${(condensates.purityPct * 100).toFixed(1).replace('.', ',')} % pureza recuperable).`,
      equipos: highCondLines.length ? highCondLines : ['Sin líneas críticas'],
      rootCause: 'Arrastre de agua de caldera (carryover), fugas en intercambiadores/serpentines de grupos secadores o muestreo cruzado con agua interna.',
      action: 'Confirmar si la lectura > 120 µS/cm corresponde a fuga real o error de etiqueta; si se confirma contaminación, desviar temporalmente ese grupo para proteger el desaerador.',
      isoCheck: 'Verificar que 1ER. GRUPO y líneas secadoras mantengan conductividad < 30–60 µS/cm antes de reconectar retorno.',
    },
    {
      id: 'sop-alk-silica',
      priority: alkTot > 40 ? 'Media' : 'Preventiva',
      title: 'Balance cáustico (Alc. OH) y límite de sílice',
      evidence: `${alkTot.toLocaleString('es-EC')} lecturas con Alc. OH fuera de 60–400 ppm o sílice > 110 ppm.`,
      equipos: topNames(alkEq),
      rootCause: 'Desbalance en dosificación de alcalinizante o cambio estacional de sílice en agua filtrada de reposición.',
      action: 'Mantener relación OH / Sílice adecuada para conservar sílice soluble (ideal < 80 ppm) y vigilar que siempre se cumpla M ≥ P.',
      isoCheck: 'Cruzar titulación P y M en laboratorio para descartar errores de transcripción.',
    },
  ]

  const rank: Record<PlaybookItem['priority'], number> = { Alta: 0, Media: 1, Preventiva: 2 }
  return items.sort((a, b) => rank[a.priority] - rank[b.priority])
}

export function checkValueStatusLabel(system: SystemType, key: NumericKey, value: number) {
  const st = evalValueStatus(system, key, value)
  return { st, label: STATUS_META[st].label, meta: NUMERIC_META[key] }
}
