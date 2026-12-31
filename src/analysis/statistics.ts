export function sorted(values: number[] | Float64Array) {
  const copy = Array.from(values)
  copy.sort((a, b) => a - b)
  return copy
}

export function quantile(ordered: number[], p: number): number | null {
  if (!ordered.length) return null
  const index = (ordered.length - 1) * p
  const before = Math.floor(index)
  const after = Math.ceil(index)
  return ordered[before] + (ordered[after] - ordered[before]) * (index - before)
}

export interface DispersionStats {
  n: number
  min: number | null
  max: number | null
  range: number | null
  mean: number | null
  median: number | null
  q1: number | null
  q3: number | null
  iqr: number | null
  variance: number | null
  stdDev: number | null
  cv: number | null
  pearsonSkewness: number | null
  skewness: number | null
  kurtosis: number | null
}

export function dispersion(values: number[] | Float64Array): DispersionStats {
  const ordered = sorted(values)
  const n = ordered.length
  const empty: DispersionStats = {
    n, min: null, max: null, range: null, mean: null, median: null,
    q1: null, q3: null, iqr: null, variance: null, stdDev: null, cv: null,
    pearsonSkewness: null, skewness: null, kurtosis: null,
  }
  if (!n) return empty
  const min = ordered[0]
  const max = ordered[n - 1]
  const range = max - min
  let sum = 0
  for (let i = 0; i < n; i++) sum += ordered[i]
  const mean = sum / n
  const q1 = quantile(ordered, 0.25)
  const median = quantile(ordered, 0.5)
  const q3 = quantile(ordered, 0.75)
  const iqr = q1 === null || q3 === null ? null : q3 - q1
  if (n < 2) return { ...empty, min, max, range, mean, median, q1, q3, iqr }
  let sqSum = 0
  for (let i = 0; i < n; i++) {
    const d = ordered[i] - mean
    sqSum += d * d
  }
  const variance = sqSum / (n - 1)
  const stdDev = Math.sqrt(variance)
  const cv = mean > 0 ? stdDev / mean : null
  const pearsonSkewness = stdDev > 0 && median !== null ? (3 * (mean - median)) / stdDev : null
  let skewness: number | null = null
  let kurtosis: number | null = null
  if (stdDev > 0) {
    let m3 = 0
    let m4 = 0
    for (let i = 0; i < n; i++) {
      const z = (ordered[i] - mean) / stdDev
      const z2 = z * z
      m3 += z2 * z
      m4 += z2 * z2
    }
    skewness = m3 / n
    kurtosis = m4 / n - 3
  }
  return { n, min, max, range, mean, median, q1, q3, iqr, variance, stdDev, cv, pearsonSkewness, skewness, kurtosis }
}

export interface HistogramBin {
  low: number
  high: number
  count: number
}

export interface Histogram {
  bins: HistogramBin[]
  overflow: { low: number; count: number } | null
  underflow: { high: number; count: number } | null
  width: number
}

// Clases de Sturges (acotadas entre 6 y 12 para lectura limpia) sobre [P1, P99] cuando hay colas extremas.
export function histogram(values: number[] | Float64Array, preSorted?: number[]): Histogram {
  const ordered = preSorted ?? sorted(values)
  const n = ordered.length
  if (!n) return { bins: [], overflow: null, underflow: null, width: 0 }
  const min = ordered[0]
  const max = ordered[n - 1]
  const k = Math.min(12, Math.max(4, Math.ceil(1 + 3.322 * Math.log10(n))))
  const p01 = quantile(ordered, 0.01) ?? min
  const p98 = quantile(ordered, 0.98) ?? max
  const useUnder = n >= 40 && p01 > min && max > p01 && (ordered[Math.floor(n * 0.05)] - min) > 2 * (p98 - p01)
  const useOver = n >= 40 && p98 < max && p98 > min
  const lower = useUnder ? p01 : min
  const upper = useOver ? p98 : max
  const span = upper - lower
  const width = span > 0 ? span / k : 1
  const bins: HistogramBin[] = Array.from({ length: span > 0 ? k : 1 }, (_, i) => ({
    low: lower + i * width,
    high: span > 0 ? lower + (i + 1) * width : upper,
    count: 0,
  }))
  let underCount = 0
  let overCount = 0
  for (let i = 0; i < n; i++) {
    const v = ordered[i]
    if (useUnder && v < lower) { underCount++; continue }
    if (useOver && v > upper) { overCount++; continue }
    const idx = span > 0 ? Math.min(bins.length - 1, Math.floor((v - lower) / width)) : 0
    bins[idx].count++
  }
  return {
    bins,
    underflow: useUnder && underCount > 0 ? { high: lower, count: underCount } : null,
    overflow: useOver && overCount > 0 ? { low: upper, count: overCount } : null,
    width,
  }
}

export type ExactMode =
  | { kind: 'none' }
  | { kind: 'single'; value: number; count: number }
  | { kind: 'multi'; values: number[]; count: number }

export interface CentralTendency {
  n: number
  mean: number | null
  median: number | null
  geometricMean: number | null
  harmonicMean: number | null
  zeroCount: number
  negativeCount: number
  exactMode: ExactMode
  modalClass: HistogramBin | null
  groupedMode: number | null
}

export function centralTendency(values: number[] | Float64Array): CentralTendency {
  const ordered = sorted(values)
  const n = ordered.length
  if (!n) {
    return {
      n: 0, mean: null, median: null, geometricMean: null, harmonicMean: null,
      zeroCount: 0, negativeCount: 0, exactMode: { kind: 'none' }, modalClass: null, groupedMode: null,
    }
  }
  let sum = 0
  let zeroCount = 0
  let negativeCount = 0
  let logSum = 0
  let invSum = 0
  for (let i = 0; i < n; i++) {
    const v = ordered[i]
    sum += v
    if (v === 0) zeroCount++
    else if (v < 0) negativeCount++
    else {
      logSum += Math.log(v)
      invSum += 1 / v
    }
  }
  const mean = sum / n
  const median = quantile(ordered, 0.5)
  const allPositive = zeroCount === 0 && negativeCount === 0
  const geometricMean = allPositive ? Math.exp(logSum / n) : null
  const harmonicMean = allPositive && invSum > 0 ? n / invSum : null

  // Exact mode via sorted run-length scan (O(n) memory!)
  let topCount = 0
  let winners: number[] = []
  let i = 0
  while (i < n) {
    let j = i + 1
    while (j < n && ordered[j] === ordered[i]) j++
    const run = j - i
    if (run > topCount) {
      topCount = run
      winners = [ordered[i]]
    } else if (run === topCount) {
      winners.push(ordered[i])
    }
    i = j
  }
  const exactMode: ExactMode = topCount < 2
    ? { kind: 'none' }
    : winners.length === 1
      ? { kind: 'single', value: winners[0], count: topCount }
      : { kind: 'multi', values: winners.slice(0, 4), count: topCount }

  const { bins } = histogram(ordered, ordered)
  let modalClass: HistogramBin | null = null
  let groupedMode: number | null = null
  if (bins.length) {
    let best = 0
    for (let idx = 1; idx < bins.length; idx++) {
      if (bins[idx].count > bins[best].count) best = idx
    }
    modalClass = bins[best]
    const d1 = bins[best].count - (bins[best - 1]?.count ?? 0)
    const d2 = bins[best].count - (bins[best + 1]?.count ?? 0)
    const w = modalClass.high - modalClass.low
    groupedMode = d1 + d2 > 0 ? modalClass.low + (d1 / (d1 + d2)) * w : modalClass.low + w / 2
  }
  return { n, mean, median, geometricMean, harmonicMean, zeroCount, negativeCount, exactMode, modalClass, groupedMode }
}

export interface BoxStats {
  n: number
  min: number | null
  max: number | null
  q1: number | null
  median: number | null
  q3: number | null
  iqr: number | null
  mean: number | null
  whiskerLow: number | null
  whiskerHigh: number | null
  fenceLow: number | null
  fenceHigh: number | null
  outlierCount: number
  sampleOutliers: number[]
}

export function boxSummary(values: number[] | Float64Array): BoxStats {
  const ordered = sorted(values)
  const n = ordered.length
  if (!n) {
    return {
      n: 0, min: null, max: null, q1: null, median: null, q3: null, iqr: null,
      mean: null, whiskerLow: null, whiskerHigh: null, fenceLow: null, fenceHigh: null,
      outlierCount: 0, sampleOutliers: [],
    }
  }
  let sum = 0
  for (let i = 0; i < n; i++) sum += ordered[i]
  const mean = sum / n
  const min = ordered[0]
  const max = ordered[n - 1]
  const q1 = quantile(ordered, 0.25)
  const median = quantile(ordered, 0.5)
  const q3 = quantile(ordered, 0.75)
  const iqr = q1 === null || q3 === null ? null : q3 - q1
  if (n < 4 || q1 === null || q3 === null || iqr === null || iqr <= 0) {
    return {
      n, min, max, q1, median, q3, iqr, mean,
      whiskerLow: min, whiskerHigh: max, fenceLow: min, fenceHigh: max,
      outlierCount: 0, sampleOutliers: [],
    }
  }
  const fenceLow = q1 - 1.5 * iqr
  const fenceHigh = q3 + 1.5 * iqr
  let whiskerLow = max
  let whiskerHigh = min
  let outlierCount = 0
  const lowOut: number[] = []
  const highOut: number[] = []
  for (let i = 0; i < n; i++) {
    const v = ordered[i]
    if (v < fenceLow) {
      outlierCount++
      if (lowOut.length < 10) lowOut.push(v)
    } else if (v > fenceHigh) {
      outlierCount++
      highOut.push(v)
      if (highOut.length > 10) highOut.shift()
    } else {
      if (v < whiskerLow) whiskerLow = v
      if (v > whiskerHigh) whiskerHigh = v
    }
  }
  if (whiskerLow > whiskerHigh) { whiskerLow = min; whiskerHigh = max }
  return {
    n, min, max, q1, median, q3, iqr, mean,
    whiskerLow, whiskerHigh, fenceLow, fenceHigh, outlierCount,
    sampleOutliers: [...lowOut, ...highOut],
  }
}

export function skewLabel(as: number | null) {
  if (as === null || !Number.isFinite(as)) return 'Sin dato'
  if (Math.abs(as) < 0.15) return 'Aproximadamente simétrica'
  return as > 0 ? 'Asimetría positiva (cola derecha)' : 'Asimetría negativa (cola izquierda)'
}

export function kurtosisLabel(k: number | null) {
  if (k === null || !Number.isFinite(k)) return 'Sin dato'
  if (Math.abs(k) < 0.3) return 'Mesocúrtica (normal)'
  return k > 0 ? 'Leptocúrtica (concentrada)' : 'Platicúrtica (aplanada)'
}

export function cvLevel(cv: number | null) {
  if (cv === null || !Number.isFinite(cv)) return 'Sin dato'
  if (cv < 0.15) return 'Baja (controlada)'
  if (cv < 0.30) return 'Moderada'
  if (cv < 0.60) return 'Alta'
  return 'Muy alta'
}
