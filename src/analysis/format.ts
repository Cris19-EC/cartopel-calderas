const intFmt = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 0 })
const dec2Fmt = new Intl.NumberFormat('es-EC', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
const dec4Fmt = new Intl.NumberFormat('es-EC', { minimumFractionDigits: 0, maximumFractionDigits: 4 })
const statFmt = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 3 })
const pctFmt = new Intl.NumberFormat('es-EC', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })
const compactFmt = new Intl.NumberFormat('es-EC', { notation: 'compact', maximumFractionDigits: 1 })

export function fmtInt(value: number | null | undefined) {
  return value === null || value === undefined || !Number.isFinite(value) ? '—' : intFmt.format(value)
}

export function fmtNum(value: number | null | undefined) {
  return value === null || value === undefined || !Number.isFinite(value) ? '—' : dec2Fmt.format(value)
}

export function fmtCoef(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  if (value !== 0 && (Math.abs(value) < 0.0001 || Math.abs(value) >= 1e7)) return value.toExponential(2).replace('.', ',')
  return dec4Fmt.format(value)
}

export function fmtStat(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  if (value !== 0 && (Math.abs(value) < 0.001 || Math.abs(value) >= 1e7)) return value.toExponential(2).replace('.', ',')
  return statFmt.format(value)
}

export function fmtPct(value: number | null | undefined) {
  return value === null || value === undefined || !Number.isFinite(value) ? '—' : pctFmt.format(value)
}

export function fmtCompact(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  if (Math.abs(value) < 1000) return statFmt.format(value)
  return compactFmt.format(value)
}

export function fmtDateInt(dateInt: number) {
  if (!dateInt || dateInt < 19000101) return 'Sin fecha'
  const y = Math.floor(dateInt / 10000)
  const m = Math.floor((dateInt % 10000) / 100)
  const d = dateInt % 100
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`
}

export const esCollator = new Intl.Collator('es-EC', { numeric: true, sensitivity: 'base' })
