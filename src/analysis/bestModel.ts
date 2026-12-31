import { DEFAULT_CLEANING, NUMERIC_KEYS } from '../config'
import type { CleaningOptions, ColumnarDataset, Filters, NumericKey } from '../types'
import { evaluateDataset } from './cleaning'
import {
  correlationMatrix,
  fitMultipleRegression,
  fitSimpleRegression,
  pearsonDescription,
  validateSimpleRegression,
  type MultipleFit,
  type SimpleFit,
} from './regression'

export interface CleaningPreset {
  id: string
  label: string
  short: string
  options: CleaningOptions
}

export const CLEANING_PRESETS: CleaningPreset[] = [
  {
    id: 'crudo',
    label: 'Base cruda (solo sin filas vacías)',
    short: 'Crudo',
    options: {
      dropEmptyMeta: true,
      dropImpossible: false,
      dropChemInconsistent: false,
      onlyNormalNotes: false,
      excludeStandby: false,
      outlierMode: 'none',
    },
  },
  {
    id: 'sin_imposibles',
    label: 'Sin errores imposibles físicos',
    short: 'Sin imposibles',
    options: DEFAULT_CLEANING,
  },
  {
    id: 'sin_pm',
    label: 'Sin imposibles + sin Alc. P > M',
    short: 'Sin P > M',
    options: {
      ...DEFAULT_CLEANING,
      dropChemInconsistent: true,
    },
  },
  {
    id: 'sin_standby',
    label: 'Sin imposibles + sin P > M + sin reposo',
    short: 'Sin reposo',
    options: {
      ...DEFAULT_CLEANING,
      dropChemInconsistent: true,
      excludeStandby: true,
    },
  },
  {
    id: 'tukey15',
    label: 'Sin imposibles + sin atípicos Tukey 1,5×RIC',
    short: 'Tukey 1,5×RIC',
    options: {
      ...DEFAULT_CLEANING,
      outlierMode: 'tukey15',
    },
  },
  {
    id: 'completa',
    label: 'Limpieza completa (sin P > M, sin reposo, nota normal y Tukey 1,5×RIC)',
    short: 'Limpieza completa',
    options: {
      dropEmptyMeta: true,
      dropImpossible: true,
      dropChemInconsistent: true,
      onlyNormalNotes: true,
      excludeStandby: true,
      outlierMode: 'tukey15',
    },
  },
]

export interface RankedModelEntry {
  x: NumericKey
  y: NumericKey
  preset: CleaningPreset
  r: number
  rSquared: number
  n: number
  strength: string
  byFormula: boolean
}

export interface PresetCurvePoint {
  preset: CleaningPreset
  r: number | null
  rSquared: number | null
  n: number
  isBest: boolean
}

export interface StandbyTrap {
  x: NumericKey
  y: NumericKey
  r2Before: number
  r2After: number
  drop: number
  nBefore: number
  nAfter: number
}

export interface MultiUpgrade {
  addedPredictor: NumericKey
  simpleAdjR2: number
  multiAdjR2: number
  gain: number
  fit: MultipleFit
}

export interface BestModelDetail extends RankedModelEntry {
  fit: SimpleFit
  cvR2: number | null
  cvEmc: number | null
  cvBaselineEmc: number | null
}

export interface BestModelAnalysis {
  scopeOk: boolean
  best: BestModelDetail | null
  top: RankedModelEntry[]
  presetCurve: PresetCurvePoint[]
  traps: StandbyTrap[]
  multi: MultiUpgrade | null
}

const MIN_PAIR_N = 100

function isFormulaPair(a: NumericKey, b: NumericKey): boolean {
  return (a === 'alkOH' && (b === 'alkP' || b === 'alkM')) || (b === 'alkOH' && (a === 'alkP' || a === 'alkM'))
}

function orientPair(a: NumericKey, b: NumericKey): [NumericKey, NumericKey] {
  if ((a === 'alkP' && b === 'alkM') || (a === 'alkM' && b === 'alkP')) {
    return ['alkP', 'alkM']
  }
  const idxA = NUMERIC_KEYS.indexOf(a)
  const idxB = NUMERIC_KEYS.indexOf(b)
  return idxA <= idxB ? [a, b] : [b, a]
}

function pairId(a: NumericKey, b: NumericKey): string {
  const [x, y] = orientPair(a, b)
  return `${x}__${y}`
}

export function rankBestModels(dataset: ColumnarDataset, filters: Filters): BestModelAnalysis {
  const bestByPair = new Map<string, RankedModelEntry>()
  const curveByPair = new Map<string, Map<string, { r: number | null; rSquared: number | null; n: number }>>()
  const evalByPreset = new Map<string, ReturnType<typeof evaluateDataset>>()

  for (const preset of CLEANING_PRESETS) {
    const ev = evaluateDataset(dataset, filters, preset.options)
    evalByPreset.set(preset.id, ev)
    const mat = correlationMatrix(dataset, ev.cleanIndices, preset.options, ev.boundsByVar)
    const p = mat.keys.length
    for (let i = 0; i < p; i++) {
      for (let j = i + 1; j < p; j++) {
        const cell = mat.cells[i][j]
        const [x, y] = orientPair(cell.x, cell.y)
        const id = `${x}__${y}`
        const r = cell.r
        const rSquared = r !== null && Number.isFinite(r) ? r * r : null

        let pMap = curveByPair.get(id)
        if (!pMap) {
          pMap = new Map()
          curveByPair.set(id, pMap)
        }
        pMap.set(preset.id, { r, rSquared, n: cell.n })

        if (cell.n < MIN_PAIR_N || r === null || rSquared === null) continue
        const existing = bestByPair.get(id)
        if (!existing || rSquared > existing.rSquared) {
          bestByPair.set(id, {
            x,
            y,
            preset,
            r,
            rSquared,
            n: cell.n,
            strength: pearsonDescription(r),
            byFormula: isFormulaPair(x, y),
          })
        }
      }
    }
  }

  const allRanked = Array.from(bestByPair.values()).sort((a, b) => b.rSquared - a.rSquared)
  const nonFormula = allRanked.filter(e => !e.byFormula)
  const winner = nonFormula[0] ?? allRanked[0] ?? null

  if (!winner) {
    return { scopeOk: false, best: null, top: [], presetCurve: [], traps: [], multi: null }
  }

  // Keep winner first if non-formula beat formula, otherwise sort top 5 by R²
  const top: RankedModelEntry[] = allRanked.slice(0, 5)
  if (!top.some(e => e.x === winner.x && e.y === winner.y)) {
    top[top.length - 1] = winner
  }
  top.sort((a, b) => {
    if (a.x === winner.x && a.y === winner.y) return -1
    if (b.x === winner.x && b.y === winner.y) return 1
    return b.rSquared - a.rSquared
  })

  const bestEval = evalByPreset.get(winner.preset.id)!
  const pairData = bestEval.extractPair(winner.x, winner.y)
  const fit = fitSimpleRegression(pairData.x, pairData.y, pairData.rowIndices, winner.x, winner.y)
  if (!fit.ok) {
    return { scopeOk: false, best: null, top, presetCurve: [], traps: [], multi: null }
  }

  const cv = validateSimpleRegression(pairData.x, pairData.y, 5)
  const best: BestModelDetail = {
    ...winner,
    r: fit.r,
    rSquared: fit.rSquared,
    n: fit.n,
    fit,
    cvR2: cv.ok ? cv.improvement : null,
    cvEmc: cv.ok ? cv.emc : null,
    cvBaselineEmc: cv.ok ? cv.baselineEmc : null,
  }

  const winCurveMap = curveByPair.get(pairId(winner.x, winner.y))
  const presetCurve: PresetCurvePoint[] = CLEANING_PRESETS.map(preset => {
    const pt = winCurveMap?.get(preset.id)
    return {
      preset,
      r: pt?.r ?? null,
      rSquared: pt?.rSquared ?? null,
      n: pt?.n ?? 0,
      isBest: preset.id === winner.preset.id,
    }
  })

  // Detect pairs whose R² drops >= 15 percentage points when excluding standby boilers
  const traps: StandbyTrap[] = []
  for (const [id, pMap] of curveByPair.entries()) {
    const before = pMap.get('sin_pm')
    const after = pMap.get('sin_standby')
    if (!before || !after) continue
    if (before.n < MIN_PAIR_N || after.n < MIN_PAIR_N) continue
    if (before.rSquared === null || after.rSquared === null) continue
    const drop = before.rSquared - after.rSquared
    if (drop >= 0.15) {
      const [x, y] = id.split('__') as [NumericKey, NumericKey]
      traps.push({
        x,
        y,
        r2Before: before.rSquared,
        r2After: after.rSquared,
        drop,
        nBefore: before.n,
        nAfter: after.n,
      })
    }
  }
  traps.sort((a, b) => b.drop - a.drop)

  // Test adding a 2nd predictor to best.y on the winning preset
  let bestMulti: MultiUpgrade | null = null
  for (const candidate of NUMERIC_KEYS) {
    if (candidate === winner.x || candidate === winner.y) continue
    // Skip alkOH as extra predictor for alkP/alkM because OH ≈ 2P - M is redundant by definition
    if (winner.x === 'alkP' && winner.y === 'alkM' && candidate === 'alkOH') continue
    const mFit = fitMultipleRegression(
      dataset,
      bestEval.cleanIndices,
      winner.preset.options,
      bestEval.boundsByVar,
      winner.y,
      [winner.x, candidate],
    )
    if (!mFit.ok || mFit.n < MIN_PAIR_N) continue
    const gain = mFit.adjustedR2 - fit.adjustedR2
    if (gain >= 0.01 && (!bestMulti || mFit.adjustedR2 > bestMulti.multiAdjR2)) {
      bestMulti = {
        addedPredictor: candidate,
        simpleAdjR2: fit.adjustedR2,
        multiAdjR2: mFit.adjustedR2,
        gain,
        fit: mFit,
      }
    }
  }

  return {
    scopeOk: true,
    best,
    top,
    presetCurve,
    traps,
    multi: bestMulti,
  }
}
