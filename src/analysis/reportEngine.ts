import {
  CARTOPEL_INFO,
  cleanModeLabel,
  explainRelationship,
  NUMERIC_INDEX,
  NUMERIC_KEYS,
  NUMERIC_META,
  OPERATING_BANDS,
  SYSTEM_LABELS,
} from '../config'
import { STATUS_META } from '../config'
import { CODE_STATUS, evalValueStatus, isCellExcluded, STATUS_CODE } from '../data/loader'
import type { CleaningOptions, ColumnarDataset, Filters, NumericKey, OperationalStatus, SystemType } from '../types'
import type { EvaluationResult } from './cleaning'
import { fmtCoef, fmtDateInt, fmtInt, fmtNum, fmtPct, fmtStat } from './format'
import { dominantSystem, overallHealth, summarizeHealthByParam, summarizeHealthByPeriod } from './health'
import { computeCondensateMonitor, computeCyclesOfConcentration } from './industrial'
import { correlationMatrix, fitSimpleRegression } from './regression'
import { dispersion } from './statistics'

export interface ParamBrief {
  key: NumericKey
  label: string
  unit: string
  goodPct: number
  failPct: number
  median: number | null
  cv: number | null
  n: number
  direction: 'alto' | 'bajo' | 'en_rango'
  normalRange: string
}

export interface EquipmentRankItem {
  name: string
  dest: string
  system: SystemType
  totalRows: number
  evaluatedRows: number
  standbyRows: number
  goodPct: number
  badPct: number
  asmeScore: number | null
  avgCvPct: number | null
  stabilityScore: number | null
  efficiencyScore: number | null
  efficiencyText: string
  integralScore: number
  grade: 'Sobresaliente' | 'Estable' | 'Vigilancia' | 'Crítico'
  bestParam: ParamBrief | null
  worstParam: ParamBrief | null
  whySummary: string
}

export interface SpotlightComparison {
  mode: 'comparison'
  best: EquipmentRankItem
  bestReasons: string[]
  priority: EquipmentRankItem
  priorityReasons: string[]
}

export interface SpotlightSingle {
  mode: 'single'
  equipment: EquipmentRankItem
  strengths: string[]
  adjustments: string[]
}

export interface SpotlightEmpty {
  mode: 'empty'
}

export interface ReportRecommendation {
  id: string
  priority: 'Alta' | 'Media' | 'Oportunidad'
  title: string
  evidence: string
  whyChange: string
  action: string
  targets: string[]
}

export interface ReportConsideration {
  id: string
  title: string
  badge: string
  body: string
  equation?: string
}

export interface ExecutiveReport {
  generatedAt: string
  scope: {
    scopeLabel: string
    cleanLabel: string
    system: Exclude<SystemType, 'otro'>
    systemLabel: string
    totalDatasetRows: number
    filteredRows: number
    activeEvalRows: number
    standbyRows: number
    dateSpanLabel: string
    hasRows: boolean
    focusVars: NumericKey[]
    focusVarsLabel: string
  }
  overall: {
    statusLabel: string
    statusKey: 'optimo' | 'normal' | 'alerta' | 'pesimo'
    integralScore: number | null
    goodPct: number
    badPct: number
    asmeScore: number | null
    medianCoC: number | null
    estBlowdownPct: number | null
    condensatePurityPct: number | null
    anomaliesCount: number
  }
  verdict: string
  equipmentRanking: EquipmentRankItem[]
  spotlight: SpotlightComparison | SpotlightSingle | SpotlightEmpty
  recommendations: ReportRecommendation[]
  considerations: ReportConsideration[]
  plainText: string
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

function gradeOf(score: number): EquipmentRankItem['grade'] {
  if (score >= 86) return 'Sobresaliente'
  if (score >= 74) return 'Estable'
  if (score >= 58) return 'Vigilancia'
  return 'Crítico'
}

function isFormulaPair(a: NumericKey, b: NumericKey): boolean {
  return (a === 'alkOH' && (b === 'alkP' || b === 'alkM')) || (b === 'alkOH' && (a === 'alkP' || a === 'alkM'))
}

function orientPair(a: NumericKey, b: NumericKey): [NumericKey, NumericKey] {
  if ((a === 'alkP' && b === 'alkM') || (a === 'alkM' && b === 'alkP')) return ['alkP', 'alkM']
  return NUMERIC_KEYS.indexOf(a) <= NUMERIC_KEYS.indexOf(b) ? [a, b] : [b, a]
}

export function buildExecutiveReport(
  dataset: ColumnarDataset,
  evaluation: EvaluationResult,
  filters: Filters,
  cleaning: CleaningOptions,
  scopeLabel: string,
  focusVars: NumericKey[] = [],
): ExecutiveReport {
  const generatedAt = new Date().toLocaleDateString('es-EC', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
  const cleanLabel = cleanModeLabel(cleaning)
  const { cleanIndices, dynamicStatus, dynamicScore, boundsByVar, report } = evaluation
  const health = overallHealth(evaluation)
  const system = dominantSystem(dataset, cleanIndices)
  const hasFocus = focusVars.length > 0
  const focusSet = new Set<NumericKey>(focusVars)
  const focusVarsLabel = hasFocus ? focusVars.map(k => NUMERIC_META[k].shortLabel).join(', ') : 'Todas las variables'
  const systemBandKeys = Object.keys(OPERATING_BANDS[system]) as NumericKey[]
  const focusedSystemBandKeys = hasFocus ? systemBandKeys.filter(k => focusSet.has(k)) : systemBandKeys
  const focusHasAsmeBand = !hasFocus || focusedSystemBandKeys.length > 0

  let globalGood = 0
  let globalBad = 0
  let globalEval = 0
  let globalScoreSum = 0
  let globalScoreN = 0

  // Date span from actual filtered rows
  let minDate = 99999999
  let maxDate = 0
  for (let i = 0; i < cleanIndices.length; i++) {
    const dt = dataset.dates[cleanIndices[i]]
    if (dt >= 19000101) {
      if (dt < minDate) minDate = dt
      if (dt > maxDate) maxDate = dt
    }
  }
  const dateSpanLabel = minDate <= maxDate && maxDate > 0
    ? `${fmtDateInt(minDate)} al ${fmtDateInt(maxDate)}`
    : 'Sin fechas válidas'

  // Determine whether current scope covers boilers / condensates
  const hasBoilerDest = !filters.destinos.length || filters.destinos.some(d => d.toLowerCase().includes('caldera') && !d.toLowerCase().includes('alimenta'))
  const hasCondDest = !filters.destinos.length || filters.destinos.some(d => d.toLowerCase().includes('condensado'))

  const coc = hasBoilerDest ? computeCyclesOfConcentration(dataset, filters, cleaning, 'auto') : null
  const condensates = hasCondDest ? computeCondensateMonitor(dataset, filters, cleaning) : null

  const cocByEq = new Map<string, NonNullable<typeof coc>['byBoiler'][number]>()
  if (coc) for (const b of coc.byBoiler) cocByEq.set(b.equipo, b)

  const condByEq = new Map<string, NonNullable<typeof condensates>['lines'][number]>()
  if (condensates) for (const l of condensates.lines) condByEq.set(l.line, l)

  // Group rows by equipment for multicriteria ranking
  type EqBucket = {
    name: string
    dest: string
    system: SystemType
    totalRows: number
    standbyRows: number
    evaluatedRows: number
    goodRows: number
    badRows: number
    scoreSum: number
    scoreN: number
    feedApt: number
    feedEval: number
    paramStats: Partial<Record<NumericKey, { tot: number; good: number; bad: number; lowBad: number; highBad: number; vals: number[] }>>
  }

  const eqMap = new Map<string, EqBucket>()
  for (let i = 0; i < cleanIndices.length; i++) {
    const idx = cleanIndices[i]
    const name = dataset.eqDict[dataset.eq[idx]] || 'Sin nombre'
    const dest = dataset.destDict[dataset.dest[idx]] || 'Sin destino'
    const sys = dataset.destTypes[dataset.dest[idx]]
    const key = `${dest}||${name}`
    let bucket = eqMap.get(key)
    if (!bucket) {
      bucket = {
        name, dest, system: sys,
        totalRows: 0, standbyRows: 0, evaluatedRows: 0,
        goodRows: 0, badRows: 0, scoreSum: 0, scoreN: 0,
        feedApt: 0, feedEval: 0, paramStats: {},
      }
      eqMap.set(key, bucket)
    }
    bucket.totalRows++
    const baseSt = CODE_STATUS[dynamicStatus[i]]
    if (baseSt === 'standby') {
      bucket.standbyRows++
      continue
    }

    let rowSt: OperationalStatus = baseSt
    let rowSc = dynamicScore[i]
    if (hasFocus && sys !== 'otro') {
      const bands = OPERATING_BANDS[sys]
      const eqFocusBandKeys = (Object.keys(bands) as NumericKey[]).filter(k => focusSet.has(k))
      if (eqFocusBandKeys.length > 0) {
        let worstCode = 0
        let sSum = 0
        let sCount = 0
        for (const pk of eqFocusBandKeys) {
          if (isCellExcluded(dataset, idx, pk, cleaning, boundsByVar[pk])) continue
          const v = dataset.cols[pk][idx]
          if (!Number.isFinite(v)) continue
          const pst = evalValueStatus(sys, pk, v)
          if (pst === 'sin_dato' || pst === 'standby') continue
          const code = STATUS_CODE[pst]
          if (code > worstCode) worstCode = code
          sSum += STATUS_META[pst].score
          sCount++
        }
        rowSt = CODE_STATUS[worstCode]
        rowSc = sCount > 0 ? sSum / sCount : NaN
      }
    }

    if (rowSt === 'optimo' || rowSt === 'normal') { bucket.goodRows++; bucket.evaluatedRows++; globalGood++; globalEval++ }
    else if (rowSt === 'alerta') { bucket.evaluatedRows++; globalEval++ }
    else if (rowSt === 'pesimo') { bucket.badRows++; bucket.evaluatedRows++; globalBad++; globalEval++ }

    if (Number.isFinite(rowSc)) {
      bucket.scoreSum += rowSc
      bucket.scoreN++
      globalScoreSum += rowSc
      globalScoreN++
    }

    if (sys === 'alimentacion') {
      const h = dataset.cols.hardness[idx]
      const c = dataset.cols.conductivity[idx]
      const mask = dataset.impossibleMask[idx]
      const okH = Number.isFinite(h) && !(mask & (1 << NUMERIC_INDEX.hardness))
      const okC = Number.isFinite(c) && !(mask & (1 << NUMERIC_INDEX.conductivity))
      if (okH || okC) {
        bucket.feedEval++
        if ((!okH || h <= 1) && (!okC || c <= 250)) bucket.feedApt++
      }
    }

    if (sys !== 'otro') {
      const bands = OPERATING_BANDS[sys]
      const iterKeys = hasFocus
        ? (Object.keys(bands) as NumericKey[]).filter(pk => focusSet.has(pk))
        : (Object.keys(bands) as NumericKey[])
      for (const pk of iterKeys) {
        if (isCellExcluded(dataset, idx, pk, cleaning, boundsByVar[pk])) continue
        const v = dataset.cols[pk][idx]
        if (!Number.isFinite(v)) continue
        const pst = evalValueStatus(sys, pk, v)
        if (pst === 'sin_dato' || pst === 'standby') continue
        let ps = bucket.paramStats[pk]
        if (!ps) { ps = { tot: 0, good: 0, bad: 0, lowBad: 0, highBad: 0, vals: [] }; bucket.paramStats[pk] = ps }
        ps.tot++
        ps.vals.push(v)
        const b = bands[pk]!
        if (pst === 'optimo' || pst === 'normal') ps.good++
        else {
          ps.bad++
          if (v < b.normal[0]) ps.lowBad++
          else if (v > b.normal[1]) ps.highBad++
        }
      }
    }
  }

  const allBuckets = Array.from(eqMap.values()).filter(b => b.evaluatedRows > 0)
  const minEval = allBuckets.some(b => b.evaluatedRows >= 10) ? 10 : 1

  const equipmentRanking: EquipmentRankItem[] = allBuckets
    .filter(b => b.evaluatedRows >= minEval)
    .map(b => {
      const goodPct = b.evaluatedRows > 0 ? b.goodRows / b.evaluatedRows : 0
      const badPct = b.evaluatedRows > 0 ? b.badRows / b.evaluatedRows : 0
      const asmeScore = b.scoreN > 0 ? b.scoreSum / b.scoreN : null

      const paramBriefs: ParamBrief[] = []
      const cvList: number[] = []
      if (b.system !== 'otro') {
        const bands = OPERATING_BANDS[b.system]
        for (const [pk, ps] of Object.entries(b.paramStats) as [NumericKey, NonNullable<EqBucket['paramStats'][NumericKey]>][]) {
          if (ps.tot < 3) continue
          const d = dispersion(ps.vals)
          if (d.n >= 8 && d.cv !== null && Number.isFinite(d.cv)) cvList.push(d.cv * 100)
          const band = bands[pk]!
          const dir: ParamBrief['direction'] = ps.bad === 0 ? 'en_rango' : ps.highBad >= ps.lowBad ? 'alto' : 'bajo'
          paramBriefs.push({
            key: pk,
            label: NUMERIC_META[pk].shortLabel,
            unit: NUMERIC_META[pk].unit,
            goodPct: ps.good / ps.tot,
            failPct: ps.bad / ps.tot,
            median: d.median,
            cv: d.cv,
            n: ps.tot,
            direction: dir,
            normalRange: `${fmtNum(band.normal[0])}–${fmtNum(band.normal[1])} ${NUMERIC_META[pk].unit}`,
          })
        }
      }

      const avgCvPct = cvList.length ? cvList.reduce((a, c) => a + c, 0) / cvList.length : null
      const stabilityScore = avgCvPct !== null ? clamp(100 - ((avgCvPct - 10) / 50) * 80, 20, 100) : null

      let efficiencyScore: number | null = null
      let efficiencyText = '—'
      if (b.system === 'caldera') {
        const cEntry = cocByEq.get(b.name)
        if (cEntry && cEntry.n >= 5) {
          const med = cEntry.medianCoC
          if (med >= 6 && med <= 15) efficiencyScore = 100
          else if (med < 6) efficiencyScore = Math.max(25, 100 - (6 - med) * 18)
          else efficiencyScore = Math.max(25, 100 - (med - 15) * 4)
          efficiencyText = `CoC ${fmtNum(med)}× (purga ~${fmtNum(cEntry.estBlowdownPct)} %)`
        }
      } else if (b.system === 'condensado') {
        const kEntry = condByEq.get(b.name)
        if (kEntry && kEntry.condN >= 5) {
          efficiencyScore = kEntry.purityPct * 100
          efficiencyText = `Pureza ${fmtPct(kEntry.purityPct)}`
        }
      } else if (b.system === 'alimentacion' && b.feedEval >= 5) {
        const aptPct = b.feedApt / b.feedEval
        efficiencyScore = aptPct * 100
        efficiencyText = `Aptitud ${fmtPct(aptPct)}`
      }

      // Weighted composite score (renormalizing over available metrics)
      const parts: { val: number; w: number }[] = [{ val: goodPct * 100, w: 45 }]
      if (asmeScore !== null) parts.push({ val: asmeScore, w: 25 })
      if (stabilityScore !== null) parts.push({ val: stabilityScore, w: 15 })
      if (efficiencyScore !== null) parts.push({ val: efficiencyScore, w: 15 })
      const wTot = parts.reduce((s, p) => s + p.w, 0)
      const integralScore = clamp(parts.reduce((s, p) => s + p.val * p.w, 0) / wTot, 0, 100)

      const bestParam = [...paramBriefs].sort((a, c) => (c.goodPct - a.goodPct) || ((a.cv ?? 9) - (c.cv ?? 9)))[0] ?? null
      const worstParam = [...paramBriefs].sort((a, c) => (c.failPct - a.failPct) || ((c.cv ?? 0) - (a.cv ?? 0)))[0] ?? null

      const whySummary = worstParam && worstParam.failPct >= 0.05
        ? `Mayor desvío en ${worstParam.label} (${fmtPct(worstParam.failPct)} fuera de norma, ${worstParam.direction === 'alto' ? 'por exceso' : 'por defecto'}).`
        : bestParam
          ? `Control sólido liderado por ${bestParam.label} (${fmtPct(bestParam.goodPct)} en norma).`
          : `Cumplimiento general de ${fmtPct(goodPct)} en lecturas activas.`

      return {
        name: b.name,
        dest: b.dest,
        system: b.system,
        totalRows: b.totalRows,
        evaluatedRows: b.evaluatedRows,
        standbyRows: b.standbyRows,
        goodPct,
        badPct,
        asmeScore,
        avgCvPct,
        stabilityScore,
        efficiencyScore,
        efficiencyText,
        integralScore,
        grade: gradeOf(integralScore),
        bestParam,
        worstParam,
        whySummary,
      }
    })
    .sort((a, b) => (b.integralScore - a.integralScore) || (b.goodPct - a.goodPct) || (b.evaluatedRows - a.evaluatedRows))

  const evaluatedTotal = hasFocus && focusHasAsmeBand ? globalEval : (health.optimo + health.normal + health.alerta + health.pesimo)
  const overallGoodPct = hasFocus && focusHasAsmeBand
    ? (globalEval > 0 ? globalGood / globalEval : 0)
    : health.goodPct
  const overallBadPct = hasFocus && focusHasAsmeBand
    ? (globalEval > 0 ? globalBad / globalEval : 0)
    : health.badPct
  const overallAsmeScore = hasFocus && focusHasAsmeBand
    ? (globalScoreN > 0 ? globalScoreSum / globalScoreN : null)
    : health.avgScore

  // Overall composite score
  const avgIntegral = equipmentRanking.length
    ? equipmentRanking.reduce((s, e) => s + e.integralScore * e.evaluatedRows, 0) /
      Math.max(1, equipmentRanking.reduce((s, e) => s + e.evaluatedRows, 0))
    : null

  let statusKey: ExecutiveReport['overall']['statusKey'] = 'optimo'
  let statusLabel = 'Desempeño Óptimo'
  if (avgIntegral === null) { statusKey = 'alerta'; statusLabel = 'Sin datos evaluables' }
  else if (avgIntegral >= 85 && overallBadPct <= 0.05) { statusKey = 'optimo'; statusLabel = 'Desempeño Óptimo' }
  else if (avgIntegral >= 72 && overallBadPct <= 0.12) { statusKey = 'normal'; statusLabel = 'Operación Estable' }
  else if (avgIntegral >= 58) { statusKey = 'alerta'; statusLabel = 'Requiere Vigilancia' }
  else { statusKey = 'pesimo'; statusLabel = 'Intervención Prioritaria' }

  // Spotlight: comparison (>=2 equipments) vs single equipment diagnostic
  let spotlight: ExecutiveReport['spotlight'] = { mode: 'empty' }
  if (equipmentRanking.length >= 2) {
    const best = equipmentRanking[0]
    const priority = equipmentRanking[equipmentRanking.length - 1]
    const bestReasons = [
      `Alcanza ${fmtPct(best.goodPct)} de lecturas activas dentro de norma Óptimo/Normal (puntaje ASME ${best.asmeScore !== null ? fmtNum(best.asmeScore) : '—'}/100).`,
      best.bestParam
        ? `Destaca en ${best.bestParam.label}: ${fmtPct(best.bestParam.goodPct)} en rango seguro (mediana ${fmtNum(best.bestParam.median)} ${best.bestParam.unit}).`
        : `Mantiene un índice integral de ${fmtNum(best.integralScore)}/100 en ${fmtInt(best.evaluatedRows)} lecturas.`,
      best.efficiencyScore !== null
        ? `Eficiencia destacada: ${best.efficiencyText}${best.avgCvPct !== null ? ` y variabilidad promedio CV de ${fmtNum(best.avgCvPct)} %.` : '.'}`
        : best.avgCvPct !== null
          ? `Estabilidad estadística con CV promedio de ${fmtNum(best.avgCvPct)} %.`
          : `Mayor regularidad operativa frente a los demás equipos de este filtro.`,
    ]
    const priorityReasons = [
      `Índice integral más bajo del segmento (${fmtNum(priority.integralScore)}/100), con ${fmtPct(priority.badPct)} en nivel Pésimo (${fmtPct(priority.goodPct)} en norma).`,
      priority.worstParam && priority.worstParam.failPct > 0
        ? `Principal falla en ${priority.worstParam.label}: ${fmtPct(priority.worstParam.failPct)} fuera de banda (${priority.worstParam.direction === 'alto' ? 'valores altos' : 'valores bajos'}, mediana ${fmtNum(priority.worstParam.median)} vs. ${priority.worstParam.normalRange}).`
        : `Mayor proporción de alertas operativas frente al resto del grupo seleccionado.`,
      priority.efficiencyScore !== null && priority.efficiencyScore < 85
        ? `Impacto operativo en eficiencia/pureza: ${priority.efficiencyText}.`
        : priority.avgCvPct !== null
          ? `Variabilidad promedio de ${fmtNum(priority.avgCvPct)} % indica necesidad de ajustar control de turno.`
          : `Conviene auditar su régimen de dosificación y muestreo en campo.`,
    ]
    spotlight = { mode: 'comparison', best, bestReasons, priority, priorityReasons }
  } else if (equipmentRanking.length === 1) {
    const eq = equipmentRanking[0]
    const strengths = [
      `Índice integral de ${fmtNum(eq.integralScore)}/100 (${eq.grade}) sobre ${fmtInt(eq.evaluatedRows)} lecturas activas.`,
      eq.bestParam
        ? `Fortaleza en ${eq.bestParam.label}: ${fmtPct(eq.bestParam.goodPct)} dentro de norma (mediana ${fmtNum(eq.bestParam.median)} ${eq.bestParam.unit}).`
        : `Cumplimiento global Óptimo + Normal de ${fmtPct(eq.goodPct)}.`,
      eq.efficiencyScore !== null
        ? `Desempeño operativo registrado: ${eq.efficiencyText}.`
        : eq.avgCvPct !== null
          ? `CV promedio de ${fmtNum(eq.avgCvPct)} % en sus variables medidas.`
          : `Sin pérdidas severas por eficiencia en la selección actual.`,
    ]
    const adjustments = [
      eq.worstParam && eq.worstParam.failPct >= 0.03
        ? `Priorizar ${eq.worstParam.label}: ${fmtPct(eq.worstParam.failPct)} fuera de rango (${eq.worstParam.direction === 'alto' ? 'exceso' : 'déficit'}, mediana ${fmtNum(eq.worstParam.median)} frente a ${eq.worstParam.normalRange}).`
        : `Mantener vigilancia preventiva: no hay un parámetro con fallas recurrentes críticas (> 3 %).`,
      eq.badPct > 0.05
        ? `Reducir el ${fmtPct(eq.badPct)} de lecturas en estado Pésimo reforzando verificación en cada cambio de turno.`
        : `Continuar seguimiento con cartas SPC X̄ ± 3σ para detectar derivas tempranas.`,
      eq.standbyRows > 0
        ? `Nota operativa: registra ${fmtInt(eq.standbyRows)} filas en reposo/stand-by separadas para no distorsionar su calificación.`
        : `No presenta registros clasificados en reposo/stand-by dentro de este filtro.`,
    ]
    spotlight = { mode: 'single', equipment: eq, strengths, adjustments }
  }

  // Recommendations: why and what to change
  const recommendations: ReportRecommendation[] = []
  const paramSummary = summarizeHealthByParam(dataset, evaluation, cleaning)
  const weakParams = paramSummary.params
    .filter(p => (!hasFocus || focusSet.has(p.key)) && p.total >= 5 && (p.goodPct < 0.88 || p.pesimo > 0))
    .sort((a, b) => (a.goodPct - b.goodPct) || (b.pesimo - a.pesimo))
    .slice(0, 3)

  for (const p of weakParams) {
    const band = OPERATING_BANDS[p.system][p.key]
    if (!band) continue
    const isHigh = p.highCount >= p.lowCount
    const failPct = 1 - p.goodPct
    const affectedEqs = equipmentRanking
      .filter(e => e.system === p.system && e.worstParam?.key === p.key)
      .slice(0, 3)
      .map(e => e.name)

    recommendations.push({
      id: `rec-param-${p.key}`,
      priority: p.badPct >= 0.08 || p.goodPct < 0.7 ? 'Alta' : 'Media',
      title: `Corregir ${NUMERIC_META[p.key].label} (${isHigh ? 'valores altos' : 'valores bajos'})`,
      evidence: `${fmtPct(failPct)} fuera de norma (${fmtPct(p.badPct)} pésimo, n = ${fmtInt(p.total)}). Mediana actual: ${fmtNum(p.median)} ${NUMERIC_META[p.key].unit} [Q₁–Q₃: ${fmtNum(p.q1)}–${fmtNum(p.q3)}] frente a banda Normal ${fmtNum(band.normal[0])}–${fmtNum(band.normal[1])}.`,
      whyChange: isHigh ? band.whyHigh : band.whyLow,
      action: isHigh ? band.actionHigh : band.actionLow,
      targets: affectedEqs.length ? affectedEqs : [SYSTEM_LABELS[p.system]],
    })
  }

  const allowCocRec = !hasFocus || focusSet.has('conductivity') || focusSet.has('blowdowns')
  if (allowCocRec && coc && coc.matchedPairs >= 10 && coc.medianCoC !== null) {
    const lowBoilers = coc.byBoiler.filter(b => b.status === 'sobrepurga')
    const highBoilers = coc.byBoiler.filter(b => b.status === 'sobreconcentrado')
    if (lowBoilers.length > 0 || coc.medianCoC < 10) {
      const cCur = Math.max(1.5, coc.medianCoC)
      const cTgt = 12
      const waterSaved = Math.max(0, 120 * 365 * (1 / (cCur - 1) - 1 / (cTgt - 1)))
      const usdSaved = waterSaved * 3.9 * 2.4
      recommendations.push({
        id: 'rec-coc-low',
        priority: lowBoilers.length > 0 ? 'Alta' : 'Oportunidad',
        title: 'Optimizar purgas para reducir pérdida de agua y combustible',
        evidence: `CoC mediano de planta: ${fmtNum(coc.medianCoC)}× (purga estimada ${fmtNum(coc.estBlowdownPct)} %, ${fmtInt(coc.matchedPairs)} pares). ${lowBoilers.length ? `Sobrepurga en: ${lowBoilers.map(b => `${b.equipo} (${fmtNum(b.medianCoC)}×)`).join(', ')}.` : ''}`,
        whyChange: `Operar con ciclos bajos obliga a botar agua tratada y caliente innecesariamente. Subir de ${fmtNum(cCur)}× a 12× (escenario ref. 120 t/día vapor, US$ 2,40/gal) ahorraría ~${fmtInt(waterSaved)} m³/año (~US$ ${fmtInt(usdSaved)}/año).`,
        action: 'Reducir gradualmente la frecuencia de purgas en calderas con CoC < 6× y controlar con conductividad en línea y límite máximo de sílice.',
        targets: lowBoilers.length ? lowBoilers.map(b => b.equipo).slice(0, 3) : ['Calderas activas'],
      })
    }
    if (highBoilers.length > 0) {
      recommendations.push({
        id: 'rec-coc-high',
        priority: 'Media',
        title: 'Controlar sobreconcentración (CoC > 15×)',
        evidence: `${highBoilers.map(b => `${b.equipo} (${fmtNum(b.medianCoC)}×)`).join(', ')} ${highBoilers.length === 1 ? 'supera' : 'superan'} los 15 ciclos medianos.`,
        whyChange: 'Concentrar en exceso las sales eleva el riesgo de incrustación de sílice, espumamiento y arrastre de humedad al vapor (carryover).',
        action: 'Incrementar purgas continuas/intermitentes en los equipos señalados y confirmar dureza/sílice de salida.',
        targets: highBoilers.map(b => b.equipo).slice(0, 3),
      })
    }
  }

  const allowCondRec = !hasFocus || focusSet.has('conductivity') || focusSet.has('ph') || focusSet.has('hardness') || focusSet.has('iron')
  if (allowCondRec && condensates && condensates.condN >= 10 && (condensates.over120 > 0 || condensates.cleanLines < condensates.totalLines)) {
    const dirtyLines = condensates.lines.filter(l => l.riskLevel !== 'limpio')
    const g1 = condensates.group1Anomaly
    recommendations.push({
      id: 'rec-condensates',
      priority: condensates.over120 > 50 ? 'Alta' : 'Media',
      title: 'Asegurar pureza del retorno de condensados Cartopel / Ondutec',
      evidence: `Pureza recuperable: ${fmtPct(condensates.purityPct)} · ${fmtInt(condensates.over120)} eventos > 120 µS/cm (${dirtyLines.length} de ${condensates.totalLines} líneas en vigilancia o críticas).${g1.detected ? ` Alerta en 1ER. GRUPO: ${fmtInt(g1.count)} lecturas (${g1.years[0]}–${g1.years.at(-1)}) con alcalinidad M registrada.` : ''}`,
      whyChange: 'El condensado contaminado ingresa sales, dureza u óxidos directo al desaerador y acelera el desgaste y consumo químico en las calderas.',
      action: 'Auditar trampas/intercambiadores de los grupos afectados, descartar etiquetas cruzadas en laboratorio y desviar a drenaje cualquier pico > 120 µS/cm.',
      targets: dirtyLines.slice(0, 3).map(l => l.line),
    })
  }

  if (report.impossibleCells > 0 || report.chemInconsistentRows > 0) {
    recommendations.push({
      id: 'rec-data-quality',
      priority: cleaning.dropImpossible ? 'Oportunidad' : 'Alta',
      title: 'Validar digitación en laboratorio (evitar errores de origen)',
      evidence: `En este filtro existen ${fmtInt(report.impossibleCells)} celdas físicamente imposibles y ${fmtInt(report.chemInconsistentRows)} filas con Alcalinidad P > M.`,
      whyChange: 'Un solo error de digitación (ej. pH = 19 o −1, o P > M) distorsiona medias, correlaciones y alertas operativas si no se depura.',
      action: 'Activar reglas de validación al ingresar datos en laboratorio (0 ≤ pH ≤ 14, P ≤ M, sin valores negativos) y marcar explícitamente el estado Operando / Stand-by.',
      targets: ['Laboratorio químico', 'Bitácora de turno'],
    })
  }

  const prioRank: Record<ReportRecommendation['priority'], number> = { Alta: 0, Media: 1, Oportunidad: 2 }
  recommendations.sort((a, b) => prioRank[a.priority] - prioRank[b.priority])
  const topRecommendations = recommendations.slice(0, 6)

  // Considerations: trend, standby, dispersion/outliers, best linear model in current segment
  const considerations: ReportConsideration[] = []

  // 1. Temporal trend
  const periodData = summarizeHealthByPeriod(dataset, evaluation)
  const validPeriods = periodData.points.filter(p => (p.optimo + p.normal + p.alerta + p.pesimo) >= 5)
  if (validPeriods.length >= 2) {
    const mid = Math.floor(validPeriods.length / 2)
    const firstAvg = validPeriods.slice(0, mid).reduce((s, p) => s + p.goodPct, 0) / Math.max(1, mid)
    const secondAvg = validPeriods.slice(mid).reduce((s, p) => s + p.goodPct, 0) / Math.max(1, validPeriods.length - mid)
    const deltaPts = (secondAvg - firstAvg) * 100
    const bestPeriod = [...validPeriods].sort((a, b) => b.goodPct - a.goodPct)[0]
    const worstPeriod = [...validPeriods].sort((a, b) => a.goodPct - b.goodPct)[0]
    const dirText = deltaPts >= 3 ? 'tendencia de mejora' : deltaPts <= -3 ? 'tendencia a la baja' : 'comportamiento estable'
    considerations.push({
      id: 'cons-trend',
      title: 'Evolución temporal del segmento',
      badge: deltaPts >= 3 ? `+${fmtNum(deltaPts)} pts` : deltaPts <= -3 ? `${fmtNum(deltaPts)} pts` : 'Estable',
      body: `Al comparar la primera vs. segunda mitad (${periodData.mode === 'month' ? `meses de ${periodData.year}` : 'años analizados'}), se observa ${dirText} (${fmtPct(firstAvg)} → ${fmtPct(secondAvg)} en norma). Mejor periodo: ${bestPeriod.label} (${fmtPct(bestPeriod.goodPct)}); más bajo: ${worstPeriod.label} (${fmtPct(worstPeriod.goodPct)}).`,
    })
  } else {
    considerations.push({
      id: 'cons-trend',
      title: 'Cobertura temporal limitada',
      badge: '1 periodo',
      body: `El filtro actual concentra datos en un solo periodo (${dateSpanLabel}). Amplía el rango de años o meses si deseas evaluar si la planta mejora o empeora con el tiempo.`,
    })
  }

  // 2. Stand-by separation
  considerations.push({
    id: 'cons-standby',
    title: 'Separación de equipos en Reposo / Stand-by',
    badge: `${fmtInt(report.standbyRows)} filas`,
    body: report.standbyRows > 0
      ? `Se detectaron ${fmtInt(report.standbyRows)} registros en reposo/stand-by en este segmento (${cleaning.excludeStandby ? 'excluidos del cálculo' : 'separados del semáforo para no inflar falsos «Pésimo»'}). Recuerda que los ceros de calderas apagadas pueden inflar artificialmente correlaciones como Conductividad ↔ Purgas.`
      : 'No hay registros en reposo/stand-by dentro del filtro actual: todas las lecturas evaluadas reflejan operación activa o puntos de agua continuos.',
  })

  // 3. Dispersion & extreme kurtosis
  const highDisp: { key: NumericKey; cv: number; g2: number | null }[] = []
  const dispKeys = hasFocus ? focusVars : NUMERIC_KEYS
  for (const k of dispKeys) {
    const vals = evaluation.extractColumn(k)
    if (vals.length < 15) continue
    const d = dispersion(vals)
    if (d.cv !== null && d.cv * 100 >= 30) {
      highDisp.push({ key: k, cv: d.cv * 100, g2: d.kurtosis })
    }
  }
  highDisp.sort((a, b) => b.cv - a.cv)
  considerations.push({
    id: 'cons-dispersion',
    title: hasFocus ? 'Variabilidad (CV) de variables enfocadas' : 'Variabilidad (CV) y picos extremos (g₂)',
    badge: highDisp.length ? `${highDisp.length} variables` : 'Controlada',
    body: highDisp.length
      ? `Las variables más dispersas en este filtro son ${highDisp.slice(0, 2).map(v => `${NUMERIC_META[v.key].shortLabel} (CV ${fmtNum(v.cv)} %${v.g2 !== null ? `, g₂ ${fmtNum(v.g2)}` : ''})`).join(' y ')}. Con alta dispersión o colas pesadas (g₂ > 3 sin ajuste), el promedio simple puede engañar: prioriza la mediana y vigila cartas SPC ±3σ.`
      : 'Las variables analizadas con muestra suficiente presentan dispersión controlada (CV < 30 %), por lo que el promedio y la mediana resultan consistentes.',
  })

  if (hasFocus && !focusHasAsmeBand) {
    considerations.push({
      id: 'cons-noband',
      title: 'Enfoque sin banda química ASME propia',
      badge: focusVarsLabel,
      body: `Las variables enfocadas (${focusVarsLabel}) no tienen límite químico ASME/ABMA individual en este sistema. El puntaje de cumplimiento usa como respaldo el estado general de la fila, mientras que la dispersión y el modelo matemático se calculan específicamente con tu enfoque.`,
    })
  }

  // 4. Best linear model in current segment
  const mat = correlationMatrix(dataset, cleanIndices, cleaning, boundsByVar)
  let bestCell: { x: NumericKey; y: NumericKey; r: number; n: number } | null = null
  for (let i = 0; i < mat.keys.length; i++) {
    for (let j = i + 1; j < mat.keys.length; j++) {
      const c = mat.cells[i][j]
      if (c.r === null || c.n < 30) continue
      if (focusVars.length >= 2) {
        if (!focusSet.has(c.x) || !focusSet.has(c.y)) continue
      } else if (focusVars.length === 1) {
        if (c.x !== focusVars[0] && c.y !== focusVars[0]) continue
        if (isFormulaPair(c.x, c.y)) continue
      } else if (isFormulaPair(c.x, c.y)) {
        continue
      }
      if (!bestCell || c.r * c.r > bestCell.r * bestCell.r) {
        const [x, y] = orientPair(c.x, c.y)
        bestCell = { x, y, r: c.r, n: c.n }
      }
    }
  }
  if (bestCell) {
    const pairData = evaluation.extractPair(bestCell.x, bestCell.y)
    const fit = fitSimpleRegression(pairData.x, pairData.y, pairData.rowIndices, bestCell.x, bestCell.y)
    if (fit.ok) {
      const xm = NUMERIC_META[bestCell.x]
      const ym = NUMERIC_META[bestCell.y]
      const eqText = `${ym.shortLabel} = ${fmtCoef(fit.intercept)} ${fit.slope < 0 ? '−' : '+'} ${fmtCoef(Math.abs(fit.slope))} × ${xm.shortLabel}`
      considerations.push({
        id: 'cons-model',
        title: 'Mejor modelo matemático en este filtro',
        badge: `R² ${fmtPct(fit.rSquared)}`,
        equation: eqText,
        body: `Con los filtros actuales (${fmtInt(fit.n)} lecturas), r = ${fmtStat(fit.r)} y RMSE = ${fmtNum(fit.rmse)} ${ym.unit}. ${explainRelationship(bestCell.x, bestCell.y, fit.r).mechanism} Recuerda que correlación no implica causalidad.`,
      })
    }
  }

  // Executive verdict paragraph
  let verdict = 'No hay suficientes registros evaluables en la segmentación seleccionada. Amplía el rango de años o cambia el filtro de destino/equipo.'
  if (cleanIndices.length > 0 && evaluatedTotal > 0 && avgIntegral !== null) {
    const spotText = spotlight.mode === 'comparison'
      ? ` El equipo con mejor desempeño integral es ${spotlight.best.name} (${fmtNum(spotlight.best.integralScore)}/100), mientras que ${spotlight.priority.name} (${fmtNum(spotlight.priority.integralScore)}/100) requiere atención prioritaria.`
      : spotlight.mode === 'single'
        ? ` El equipo analizado (${spotlight.equipment.name}) obtiene un índice integral de ${fmtNum(spotlight.equipment.integralScore)}/100 (${spotlight.equipment.grade}).`
        : ''
    const topRecText = topRecommendations.length
      ? ` La acción principal sugerida es: ${topRecommendations[0].title}.`
      : ' Los parámetros evaluados se mantienen estables dentro de los márgenes recomendados.'
    const focusNote = hasFocus ? ` · enfoque: ${focusVarsLabel}` : ''
    verdict = `En el segmento "${scopeLabel}" (${dateSpanLabel}, ${cleanLabel}${focusNote}) se evaluaron ${fmtInt(evaluatedTotal)} lecturas activas con ${fmtPct(overallGoodPct)} en rango Óptimo/Normal y un índice integral de ${fmtNum(avgIntegral)}/100 (${statusLabel}).${spotText}${topRecText}`
  }

  // Plain-text version for clipboard copy
  const textLines: string[] = [
    `${CARTOPEL_INFO.brand} · Reporte Ejecutivo de Calderas y Vapor`,
    `${CARTOPEL_INFO.site} · ${CARTOPEL_INFO.certifications}`,
    `Emitido: ${generatedAt} | Alcance: ${scopeLabel} (${dateSpanLabel})`,
    `Depuración: ${cleanLabel}${hasFocus ? ` | Variables enfocadas: ${focusVarsLabel}` : ''}`,
    `Lecturas activas evaluadas: ${fmtInt(evaluatedTotal)} | Reposo/Stand-by: ${fmtInt(health.standby)}`,
    `Índice Integral: ${avgIntegral !== null ? `${fmtNum(avgIntegral)}/100 (${statusLabel})` : '—'} | Óptimo+Normal: ${fmtPct(evaluatedTotal ? overallGoodPct : null)}`,
    '',
    `DICTAMEN: ${verdict}`,
  ]
  if (spotlight.mode === 'comparison') {
    textLines.push('', `MEJOR EQUIPO: ${spotlight.best.name} (${fmtNum(spotlight.best.integralScore)}/100)`)
    textLines.push(`PRIORIDAD DE CAMBIO: ${spotlight.priority.name} (${fmtNum(spotlight.priority.integralScore)}/100) — ${spotlight.priority.whySummary}`)
  }
  if (topRecommendations.length) {
    textLines.push('', 'PLAN DE ACCIÓN PRIORITARIO:')
    topRecommendations.forEach((r, i) => {
      textLines.push(`${i + 1}. [${r.priority}] ${r.title}: ${r.action}`)
    })
  }
  textLines.push('', 'COSAS A TENER EN CUENTA:')
  considerations.forEach(c => {
    textLines.push(`- ${c.title}: ${c.equation ? `${c.equation} — ` : ''}${c.body}`)
  })

  return {
    generatedAt,
    scope: {
      scopeLabel,
      cleanLabel,
      system,
      systemLabel: SYSTEM_LABELS[system],
      totalDatasetRows: dataset.n,
      filteredRows: report.afterRowRules,
      activeEvalRows: evaluatedTotal,
      standbyRows: health.standby,
      dateSpanLabel,
      hasRows: cleanIndices.length > 0,
      focusVars,
      focusVarsLabel,
    },
    overall: {
      statusLabel,
      statusKey,
      integralScore: avgIntegral,
      goodPct: overallGoodPct,
      badPct: overallBadPct,
      asmeScore: overallAsmeScore,
      medianCoC: coc?.medianCoC ?? null,
      estBlowdownPct: coc?.estBlowdownPct ?? null,
      condensatePurityPct: condensates && condensates.condN > 0 ? condensates.purityPct : null,
      anomaliesCount: report.totalFlaggedAnomalies,
    },
    verdict,
    equipmentRanking,
    spotlight,
    recommendations: topRecommendations,
    considerations,
    plainText: textLines.join('\n'),
  }
}
