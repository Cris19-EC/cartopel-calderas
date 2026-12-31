import { NUMERIC_KEYS } from '../config'
import type { CleaningOptions, ColumnarDataset, NumericKey, VariableBounds } from '../types'
import { isCellExcluded } from '../data/loader'

export interface PearsonResult {
  ok: boolean
  n: number
  r: number | null
  covariance: number | null
  message?: string
}

export interface SamplePoint {
  rowIndex: number
  x: number
  y: number
  fitted: number
  residual: number
}

export interface SimpleFit {
  ok: true
  xKey: NumericKey
  yKey: NumericKey
  n: number
  xMean: number
  xScale: number
  yMean: number
  yScale: number
  intercept: number
  slope: number
  r: number
  rSquared: number
  adjustedR2: number
  covariance: number
  emc: number
  rmse: number
  loss: number
  baselineLoss: number
  aboveCount: number
  belowCount: number
  maxResidual: { rowIndex: number; x: number; y: number; fitted: number; residual: number }
  samplePoints: SamplePoint[]
  isSampled: boolean
}

export interface SimpleFitFailure {
  ok: false
  n: number
  message: string
}

export interface ValidationResult {
  ok: boolean
  folds: number
  n: number
  emc: number
  baselineEmc: number
  improvement: number
  message?: string
}

export function correlateArrays(xs: number[], ys: number[]): PearsonResult {
  const n = Math.min(xs.length, ys.length)
  if (n < 8) return { ok: false, n, r: null, covariance: null, message: 'Se requieren al menos 8 pares completos.' }
  let sx = 0
  let sy = 0
  for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i] }
  const mx = sx / n
  const my = sy / n
  let sxx = 0
  let syy = 0
  let sxy = 0
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx
    const dy = ys[i] - my
    sxx += dx * dx
    syy += dy * dy
    sxy += dx * dy
  }
  if (sxx <= 0 || syy <= 0) {
    return { ok: false, n, r: null, covariance: null, message: 'Se requiere variación en ambas variables.' }
  }
  const r = Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)))
  const covariance = sxy / (n - 1)
  return { ok: true, n, r, covariance }
}

export function pearsonDescription(r: number) {
  const mag = Math.abs(r)
  if (mag < 0.1) return 'Asociación lineal casi nula'
  const strength = mag < 0.3 ? 'débil' : mag < 0.7 ? 'moderada' : 'fuerte'
  return `Asociación lineal ${r > 0 ? 'positiva' : 'negativa'} ${strength}`
}

export interface MatrixCell {
  x: NumericKey
  y: NumericKey
  r: number | null
  n: number
}

export function correlationMatrix(
  dataset: ColumnarDataset,
  cleanIndices: Int32Array,
  cleaning: CleaningOptions,
  boundsByVar: Record<NumericKey, VariableBounds>,
): { keys: NumericKey[]; cells: MatrixCell[][] } {
  const p = NUMERIC_KEYS.length
  const total = cleanIndices.length
  const validFlags = NUMERIC_KEYS.map(key => {
    const arr = new Uint8Array(total)
    const b = boundsByVar[key]
    for (let i = 0; i < total; i++) {
      if (!isCellExcluded(dataset, cleanIndices[i], key, cleaning, b)) arr[i] = 1
    }
    return arr
  })

  const cells: MatrixCell[][] = Array.from({ length: p }, () => [])
  for (let a = 0; a < p; a++) {
    const kA = NUMERIC_KEYS[a]
    const colA = dataset.cols[kA]
    const okA = validFlags[a]
    for (let b = 0; b < p; b++) {
      const kB = NUMERIC_KEYS[b]
      if (a === b) {
        let count = 0
        for (let i = 0; i < total; i++) count += okA[i]
        cells[a][b] = { x: kA, y: kB, r: count >= 2 ? 1 : null, n: count }
        continue
      }
      if (b < a) {
        cells[a][b] = { x: kA, y: kB, r: cells[b][a].r, n: cells[b][a].n }
        continue
      }
      const colB = dataset.cols[kB]
      const okB = validFlags[b]
      let n = 0
      let sx = 0
      let sy = 0
      for (let i = 0; i < total; i++) {
        if (okA[i] && okB[i]) {
          n++
          sx += colA[cleanIndices[i]]
          sy += colB[cleanIndices[i]]
        }
      }
      if (n < 8) {
        cells[a][b] = { x: kA, y: kB, r: null, n }
        continue
      }
      const mx = sx / n
      const my = sy / n
      let sxx = 0
      let syy = 0
      let sxy = 0
      for (let i = 0; i < total; i++) {
        if (okA[i] && okB[i]) {
          const dx = colA[cleanIndices[i]] - mx
          const dy = colB[cleanIndices[i]] - my
          sxx += dx * dx
          syy += dy * dy
          sxy += dx * dy
        }
      }
      const r = sxx > 0 && syy > 0 ? Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy))) : null
      cells[a][b] = { x: kA, y: kB, r, n }
    }
  }
  return { keys: NUMERIC_KEYS, cells }
}

const MAX_PLOT_POINTS = 1000

export function fitSimpleRegression(
  xs: number[],
  ys: number[],
  rowIndices: number[],
  xKey: NumericKey,
  yKey: NumericKey,
): SimpleFit | SimpleFitFailure {
  if (xKey === yKey) return { ok: false, n: 0, message: 'Elige dos variables distintas.' }
  const n = xs.length
  if (n < 8) return { ok: false, n, message: 'Se requieren al menos 8 pares completos para ajustar la recta.' }
  let sx = 0
  let sy = 0
  for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i] }
  const xMean = sx / n
  const yMean = sy / n
  let sxx = 0
  let syy = 0
  let sxy = 0
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - xMean
    const dy = ys[i] - yMean
    sxx += dx * dx
    syy += dy * dy
    sxy += dx * dy
  }
  if (sxx <= 0 || syy <= 0) {
    return { ok: false, n, message: 'Ambas variables deben tener variación para calcular la regresión.' }
  }
  const slope = sxy / sxx
  const intercept = yMean - slope * xMean
  const r = Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)))
  const covariance = sxy / (n - 1)
  const xScale = Math.sqrt(sxx / n)
  const yScale = Math.sqrt(syy / n)

  let sse = 0
  let aboveCount = 0
  let belowCount = 0
  let maxRes = -1
  let maxResidual = { rowIndex: rowIndices[0], x: xs[0], y: ys[0], fitted: intercept + slope * xs[0], residual: 0 }

  for (let i = 0; i < n; i++) {
    const fitted = intercept + slope * xs[i]
    const residual = ys[i] - fitted
    sse += residual * residual
    if (residual > 0) aboveCount++
    else if (residual < 0) belowCount++
    const absR = Math.abs(residual)
    if (absR > maxRes) {
      maxRes = absR
      maxResidual = { rowIndex: rowIndices[i], x: xs[i], y: ys[i], fitted, residual }
    }
  }

  const rSquared = Math.max(0, Math.min(1, 1 - sse / syy))
  const adjustedR2 = 1 - ((1 - rSquared) * (n - 1)) / Math.max(1, n - 2)
  const emc = sse / n
  const rmse = Math.sqrt(emc)
  const loss = emc / 2
  const baselineLoss = (syy / n) / 2

  // Deterministic evenly spaced sample preserving max residual & extremes for fast SVG rendering
  const isSampled = n > MAX_PLOT_POINTS
  const samplePoints: SamplePoint[] = []
  if (!isSampled) {
    for (let i = 0; i < n; i++) {
      const fitted = intercept + slope * xs[i]
      samplePoints.push({ rowIndex: rowIndices[i], x: xs[i], y: ys[i], fitted, residual: ys[i] - fitted })
    }
  } else {
    const stride = n / MAX_PLOT_POINTS
    const used = new Set<number>()
    for (let s = 0; s < MAX_PLOT_POINTS; s++) {
      const i = Math.min(n - 1, Math.floor(s * stride))
      if (used.has(i)) continue
      used.add(i)
      const fitted = intercept + slope * xs[i]
      samplePoints.push({ rowIndex: rowIndices[i], x: xs[i], y: ys[i], fitted, residual: ys[i] - fitted })
    }
  }

  return {
    ok: true, xKey, yKey, n, xMean, xScale, yMean, yScale,
    intercept, slope, r, rSquared, adjustedR2, covariance,
    emc, rmse, loss, baselineLoss, aboveCount, belowCount, maxResidual, samplePoints, isSampled,
  }
}

export function lossAt(fit: SimpleFit, interceptDelta: number, slopeDelta: number) {
  const shift = interceptDelta + fit.xMean * slopeDelta
  const spread = fit.xScale * slopeDelta
  return fit.loss + 0.5 * shift * shift + 0.5 * spread * spread
}

export function validateSimpleRegression(xs: number[], ys: number[], folds = 5): ValidationResult {
  const n = xs.length
  if (n < folds * 5) {
    return {
      ok: false, folds, n, emc: 0, baselineEmc: 0, improvement: 0,
      message: 'Amplía el filtro para validar con al menos 25 pares completos.',
    }
  }
  let emc = 0
  let baselineEmc = 0
  for (let fold = 0; fold < folds; fold++) {
    let sx = 0
    let sy = 0
    let trN = 0
    for (let i = 0; i < n; i++) {
      if (i % folds === fold) continue
      sx += xs[i]
      sy += ys[i]
      trN++
    }
    const mx = sx / trN
    const my = sy / trN
    let sxx = 0
    let sxy = 0
    for (let i = 0; i < n; i++) {
      if (i % folds === fold) continue
      const dx = xs[i] - mx
      sxx += dx * dx
      sxy += dx * (ys[i] - my)
    }
    if (sxx <= 0) {
      return {
        ok: false, folds, n, emc: 0, baselineEmc: 0, improvement: 0,
        message: 'Una partición de validación no tuvo suficiente variación en X.',
      }
    }
    const b1 = sxy / sxx
    for (let i = fold; i < n; i += folds) {
      const est = my + b1 * (xs[i] - mx)
      const err = ys[i] - est
      const bErr = ys[i] - my
      emc += (err * err) / n
      baselineEmc += (bErr * bErr) / n
    }
  }
  const improvement = baselineEmc > 0 ? 1 - emc / baselineEmc : 0
  return { ok: true, folds, n, emc, baselineEmc, improvement }
}

export interface MultipleTerm {
  key: NumericKey
  coefficient: number
  beta: number
}

export interface MultipleFit {
  ok: true
  target: NumericKey
  n: number
  intercept: number
  terms: MultipleTerm[]
  rSquared: number
  adjustedR2: number
  emc: number
  rmse: number
  baselineEmc: number
}

export interface MultipleFitFailure {
  ok: false
  n: number
  message: string
}

function qrSolve(cols: number[][], target: number[]): number[] | null {
  const p = cols.length
  const n = target.length
  const Q: number[][] = []
  const R: number[][] = Array.from({ length: p }, () => Array<number>(p).fill(0))

  for (let j = 0; j < p; j++) {
    const work = cols[j].slice()
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < Q.length; i++) {
        const q = Q[i]
        let proj = 0
        for (let k = 0; k < n; k++) proj += q[k] * work[k]
        R[i][j] += proj
        for (let k = 0; k < n; k++) work[k] -= proj * q[k]
      }
    }
    let normSq = 0
    for (let k = 0; k < n; k++) normSq += work[k] * work[k]
    const norm = Math.sqrt(normSq)
    if (norm <= 1e-10 * Math.sqrt(n)) return null
    R[j][j] = norm
    const qj = new Array<number>(n)
    for (let k = 0; k < n; k++) qj[k] = work[k] / norm
    Q.push(qj)
  }

  const qty = Q.map(q => {
    let s = 0
    for (let k = 0; k < n; k++) s += q[k] * target[k]
    return s
  })

  for (let i = p - 1; i >= 0; i--) {
    for (let j = i + 1; j < p; j++) qty[i] -= R[i][j] * qty[j]
    qty[i] /= R[i][i]
  }
  return qty
}

export function fitMultipleRegression(
  dataset: ColumnarDataset,
  cleanIndices: Int32Array,
  cleaning: CleaningOptions,
  boundsByVar: Record<NumericKey, VariableBounds>,
  target: NumericKey,
  predictors: NumericKey[],
): MultipleFit | MultipleFitFailure {
  const uniquePreds = Array.from(new Set(predictors)).filter(k => k !== target)
  if (!uniquePreds.length) {
    return { ok: false, n: 0, message: 'Selecciona al menos una variable explicativa distinta del objetivo.' }
  }
  const allKeys = [target, ...uniquePreds]
  const validRows: number[] = []
  for (let i = 0; i < cleanIndices.length; i++) {
    const idx = cleanIndices[i]
    let ok = true
    for (let k = 0; k < allKeys.length; k++) {
      if (isCellExcluded(dataset, idx, allKeys[k], cleaning, boundsByVar[allKeys[k]])) { ok = false; break }
    }
    if (ok) validRows.push(idx)
  }

  const n = validRows.length
  const minN = Math.max(12, uniquePreds.length + 4)
  if (n < minN) {
    return { ok: false, n, message: `Se necesitan al menos ${minN} registros completos para ajustar este modelo múltiple.` }
  }

  const standardizeCol = (key: NumericKey) => {
    const col = dataset.cols[key]
    let sum = 0
    for (let i = 0; i < n; i++) sum += col[validRows[i]]
    const mean = sum / n
    let sq = 0
    for (let i = 0; i < n; i++) { const d = col[validRows[i]] - mean; sq += d * d }
    const scale = Math.sqrt(sq / n)
    if (!Number.isFinite(scale) || scale === 0) return null
    const norm = new Array<number>(n)
    for (let i = 0; i < n; i++) norm[i] = (col[validRows[i]] - mean) / scale
    return { mean, scale, norm }
  }

  const yStd = standardizeCol(target)
  if (!yStd) return { ok: false, n, message: 'La variable objetivo no tiene variación en estos filtros.' }
  const xStds = uniquePreds.map(standardizeCol)
  const constIdx = xStds.findIndex(s => !s)
  if (constIdx !== -1) {
    return { ok: false, n, message: `Una variable explicativa seleccionada no varía con estos filtros.` }
  }
  const features = xStds as NonNullable<(typeof xStds)[number]>[]
  const betas = qrSolve(features.map(f => f.norm), yStd.norm)
  if (!betas) {
    return { ok: false, n, message: 'Variables redundantes o colineales en esta selección. Quita alguna explicativa.' }
  }

  const terms: MultipleTerm[] = uniquePreds.map((key, i) => ({
    key,
    beta: betas[i],
    coefficient: betas[i] * (yStd.scale / features[i].scale),
  }))

  let intercept = yStd.mean
  for (let i = 0; i < terms.length; i++) intercept -= features[i].mean * terms[i].coefficient

  let sseNorm = 0
  for (let r = 0; r < n; r++) {
    let pred = 0
    for (let j = 0; j < betas.length; j++) pred += betas[j] * features[j].norm[r]
    const err = yStd.norm[r] - pred
    sseNorm += err * err
  }

  const rSquared = Math.max(0, Math.min(1, 1 - sseNorm / n))
  const adjustedR2 = 1 - ((1 - rSquared) * (n - 1)) / Math.max(1, n - terms.length - 1)
  const baselineEmc = yStd.scale * yStd.scale
  const emc = (sseNorm / n) * baselineEmc
  const rmse = Math.sqrt(emc)

  return { ok: true, target, n, intercept, terms, rSquared, adjustedR2, emc, rmse, baselineEmc }
}
