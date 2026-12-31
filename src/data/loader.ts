import { detectSystemType, NUMERIC_INDEX, NUMERIC_KEYS, NUMERIC_META, OPERATING_BANDS, STATUS_META } from '../config'
import { fmtDateInt } from '../analysis/format'
import type { CleaningOptions, ColumnarDataset, NumericKey, OperationalStatus, SystemType, VariableBounds } from '../types'

interface PackedPayload {
  version: number
  source: string
  n: number
  dict: { dest: string[]; eq: string[]; nota: string[] }
  dates: number[]
  dest: number[]
  eq: number[]
  nota: number[]
  year: number[]
  cols: Record<NumericKey, number[]>
}

export const STATUS_CODE: Record<OperationalStatus, number> = {
  sin_dato: 0,
  optimo: 1,
  normal: 2,
  alerta: 3,
  pesimo: 4,
  standby: 5,
}

export const CODE_STATUS: OperationalStatus[] = ['sin_dato', 'optimo', 'normal', 'alerta', 'pesimo', 'standby']

export function evalValueStatus(system: SystemType, key: NumericKey, value: number): OperationalStatus {
  if (!Number.isFinite(value)) return 'sin_dato'
  if (system === 'otro') return 'sin_dato'
  const band = OPERATING_BANDS[system][key]
  if (!band) return 'sin_dato'
  if (value >= band.optimal[0] && value <= band.optimal[1]) return 'optimo'
  if (value >= band.normal[0] && value <= band.normal[1]) return 'normal'
  if (value >= band.alert[0] && value <= band.alert[1]) return 'alerta'
  return 'pesimo'
}

export function isValueImpossible(key: NumericKey, value: number): boolean {
  if (!Number.isFinite(value)) return false
  const [min, max] = NUMERIC_META[key].physicalBounds
  return value < min || value > max
}

export function computeDynamicRowStatus(
  dataset: ColumnarDataset,
  rowIndex: number,
  cleaning: CleaningOptions,
  boundsByVar: Record<NumericKey, VariableBounds>,
): { code: number; status: OperationalStatus; score: number } {
  const sys = dataset.destTypes[dataset.dest[rowIndex]] ?? 'otro'
  if (sys === 'otro') return { code: 0, status: 'sin_dato', score: NaN }

  const hasImpossible = dataset.impossibleMask[rowIndex] !== 0
  if (dataset.isStandby[rowIndex] === 1 && (cleaning.dropImpossible || !hasImpossible)) {
    return { code: 5, status: 'standby', score: NaN }
  }

  const bands = OPERATING_BANDS[sys]
  let worst = 0
  let scoreSum = 0
  let scoreCount = 0

  for (const key of Object.keys(bands) as NumericKey[]) {
    if (isCellExcluded(dataset, rowIndex, key, cleaning, boundsByVar[key])) continue
    const v = dataset.cols[key][rowIndex]
    const st = evalValueStatus(sys, key, v)
    if (st === 'sin_dato' || st === 'standby') continue
    const code = STATUS_CODE[st]
    if (code > worst) worst = code
    scoreSum += STATUS_META[st].score
    scoreCount++
  }

  return {
    code: worst,
    status: CODE_STATUS[worst],
    score: scoreCount > 0 ? scoreSum / scoreCount : NaN,
  }
}

function finalizeDataset(
  source: string,
  n: number,
  destDict: string[],
  eqDict: string[],
  notaDict: string[],
  dates: Int32Array,
  years: Int16Array,
  dest: Uint8Array,
  eq: Uint16Array,
  nota: Uint16Array,
  cols: Record<NumericKey, Float64Array>,
): ColumnarDataset {
  const destTypes = destDict.map(detectSystemType)
  const months = new Uint8Array(n)
  const impossibleMask = new Uint16Array(n)
  const chemInconsistent = new Uint8Array(n)
  const emptyMeta = new Uint8Array(n)
  const isNormalNote = new Uint8Array(n)
  const isStandby = new Uint8Array(n)
  const rowStatus = new Uint8Array(n)
  const rowScore = new Float32Array(n)

  const normalFlags = notaDict.map(text => {
    const low = text.trim().toLowerCase()
    return low === '' || low === 'normal' || low === '0' ? 1 : 0
  })

  const yearSet = new Set<number>()
  const eqByDestSets = new Map<string, Set<string>>()
  for (const d of destDict) eqByDestSets.set(d, new Set())

  let minYear = 9999
  let maxYear = 0

  for (let i = 0; i < n; i++) {
    const dInt = dates[i]
    months[i] = dInt >= 19000101 ? Math.floor((dInt % 10000) / 100) : 0
    const dName = destDict[dest[i]] ?? ''
    const eName = eqDict[eq[i]] ?? ''
    const y = years[i]
    const sys = destTypes[dest[i]] ?? 'otro'

    if (!dName || !eName || y < 1990 || y > 2100) emptyMeta[i] = 1
    if (y >= 1990 && y <= 2100) {
      yearSet.add(y)
      if (y < minYear) minYear = y
      if (y > maxYear) maxYear = y
    }
    if (eName) eqByDestSets.get(dName)?.add(eName)
    isNormalNote[i] = normalFlags[nota[i]] ?? 1

    const hasChem = Number.isFinite(cols.alkM[i]) || Number.isFinite(cols.alkP[i]) || Number.isFinite(cols.sulfite[i])
    const cond = cols.conductivity[i]
    const purg = cols.blowdowns[i]
    const standby = sys === 'caldera' && !hasChem && (!Number.isFinite(cond) || (cond >= 0 && cond < 200)) && (!Number.isFinite(purg) || purg === 0)
    isStandby[i] = standby ? 1 : 0

    let mask = 0
    let worst = 0
    let scoreSum = 0
    let scoreCount = 0

    for (let k = 0; k < NUMERIC_KEYS.length; k++) {
      const key = NUMERIC_KEYS[k]
      const v = cols[key][i]
      if (!Number.isFinite(v)) continue
      if (isValueImpossible(key, v)) {
        mask |= (1 << k)
        continue
      }
      if (!standby) {
        const st = evalValueStatus(sys, key, v)
        if (st !== 'sin_dato' && st !== 'standby') {
          const code = STATUS_CODE[st]
          if (code > worst) worst = code
          scoreSum += STATUS_META[st].score
          scoreCount++
        }
      }
    }
    impossibleMask[i] = mask

    const pVal = cols.alkP[i]
    const mVal = cols.alkM[i]
    const pBit = 1 << NUMERIC_INDEX.alkP
    const mBit = 1 << NUMERIC_INDEX.alkM
    if (Number.isFinite(pVal) && Number.isFinite(mVal) && !(mask & pBit) && !(mask & mBit) && pVal > mVal) {
      chemInconsistent[i] = 1
    }

    if (standby) {
      rowStatus[i] = 5
      rowScore[i] = NaN
    } else {
      rowStatus[i] = worst
      rowScore[i] = scoreCount > 0 ? scoreSum / scoreCount : NaN
    }
  }

  const availableYears = Array.from(yearSet).sort((a, b) => a - b)
  const equiposByDestino: Record<string, string[]> = {}
  for (const [dName, set] of eqByDestSets.entries()) {
    equiposByDestino[dName] = Array.from(set).sort((a, b) => a.localeCompare(b, 'es-EC'))
  }

  const fingerprint = `${source}-${n}-${availableYears[0] ?? 0}-${availableYears.at(-1) ?? 0}`

  return {
    source,
    n,
    fingerprint,
    destDict,
    destTypes,
    eqDict,
    notaDict,
    dates,
    years,
    months,
    dest,
    eq,
    nota,
    cols,
    impossibleMask,
    chemInconsistent,
    emptyMeta,
    isNormalNote,
    isStandby,
    rowStatus,
    rowScore,
    availableYears,
    equiposByDestino,
    minYear: minYear === 9999 ? 2010 : minYear,
    maxYear: maxYear === 0 ? 2025 : maxYear,
  }
}

export async function loadInitialDataset(signal?: AbortSignal): Promise<ColumnarDataset> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/calderas.json`, { signal })
  if (!response.ok) throw new Error('No se pudo cargar la base inicial de calderas.')
  const payload = (await response.json()) as PackedPayload
  const n = payload.n
  const dates = Int32Array.from(payload.dates)
  const years = Int16Array.from(payload.year)
  const dest = Uint8Array.from(payload.dest)
  const eq = Uint16Array.from(payload.eq)
  const nota = Uint16Array.from(payload.nota)

  const cols = {} as Record<NumericKey, Float64Array>
  for (const key of NUMERIC_KEYS) {
    const arr = new Float64Array(n)
    arr.fill(NaN)
    const pairs = payload.cols[key] ?? []
    let cursor = 0
    for (let i = 0; i < pairs.length; i += 2) {
      cursor += pairs[i]
      if (cursor >= 0 && cursor < n) arr[cursor] = pairs[i + 1]
    }
    cols[key] = arr
  }

  return finalizeDataset(
    payload.source, n, payload.dict.dest, payload.dict.eq, payload.dict.nota,
    dates, years, dest, eq, nota, cols,
  )
}

const MONTHS: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6,
  julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
}

function parseCsvLine(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQ = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQ) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (ch === '"') inQ = false
      else field += ch
    } else if (ch === '"') {
      inQ = true
    } else if (ch === delimiter) {
      row.push(field)
      field = ''
    } else if (ch === '\r') {
      continue
    } else if (ch === '\n') {
      row.push(field)
      if (row.length > 1 || row[0].trim() !== '') rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    if (row.length > 1 || row[0].trim() !== '') rows.push(row)
  }
  return rows
}

function parseDateInt(raw: unknown): number {
  const t = String(raw ?? '').trim().toLowerCase()
  let m = t.match(/(\d{1,2})\s+de\s+([a-záéíóú]+)\s+de\s+(\d{4})/)
  if (m && MONTHS[m[2]]) return Number(m[3]) * 10000 + MONTHS[m[2]] * 100 + Number(m[1])
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (m) return Number(m[3]) * 10000 + Number(m[2]) * 100 + Number(m[1])
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3])
  return 0
}

function parseAnyNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN
  const t = String(raw ?? '').trim()
  if (!t) return NaN
  const low = t.toLowerCase()
  if (low === 'no disp' || low === 'no hay dato' || low === 'na' || low === 'n/a' || low === 'nd' || low === 's/d') return NaN
  const clean = t.replace(/\s+/g, '').replace(',', '.')
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(clean)) return NaN
  const v = Number(clean)
  return Number.isFinite(v) ? v : NaN
}

function buildFromMatrix(rows: unknown[][], source: string): ColumnarDataset {
  if (rows.length < 2) throw new Error('El archivo no contiene filas de datos.')
  const norm = (v: unknown) => String(v ?? '').replace(/^\uFEFF/, '').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase()
  const headers = rows[0].map(norm)
  const find = (names: string[]) => headers.findIndex(h => names.some(name => h === norm(name)))

  const idxDate = find(['fecha', 'date'])
  const idxDest = find(['destino de agua', 'destino', 'sistema'])
  const idxEq = find(['descripcion equipo', 'equipo', 'caldera'])
  const idxNota = find(['notas', 'nota', 'observaciones'])
  const idxYear = find(['año', 'ano', 'year'])
  if (idxDest === -1 || idxEq === -1) {
    throw new Error('Faltan columnas obligatorias: «Destino de Agua» y «Descripcion equipo».')
  }
  const numIdx = NUMERIC_KEYS.map(k => find([NUMERIC_META[k].csvHeader, NUMERIC_META[k].shortLabel, k]))

  const destDict: string[] = []
  const destMap = new Map<string, number>()
  const eqDict: string[] = []
  const eqMap = new Map<string, number>()
  const notaDict: string[] = []
  const notaMap = new Map<string, number>()
  const intern = (dict: string[], map: Map<string, number>, raw: unknown) => {
    const clean = String(raw ?? '').replace(/\s+/g, ' ').trim()
    if (!map.has(clean)) { map.set(clean, dict.length); dict.push(clean) }
    return map.get(clean)!
  }

  const dataRows = rows.slice(1)
  const n = dataRows.length
  const dates = new Int32Array(n)
  const years = new Int16Array(n)
  const dest = new Uint8Array(n)
  const eq = new Uint16Array(n)
  const nota = new Uint16Array(n)
  const cols = {} as Record<NumericKey, Float64Array>
  for (const k of NUMERIC_KEYS) {
    cols[k] = new Float64Array(n)
    cols[k].fill(NaN)
  }

  for (let i = 0; i < n; i++) {
    const r = dataRows[i]
    const dInt = idxDate >= 0 ? parseDateInt(r[idxDate]) : 0
    dates[i] = dInt
    dest[i] = intern(destDict, destMap, r[idxDest])
    eq[i] = intern(eqDict, eqMap, r[idxEq])
    nota[i] = idxNota >= 0 ? intern(notaDict, notaMap, r[idxNota]) : intern(notaDict, notaMap, '')
    const y = idxYear >= 0 ? Number(String(r[idxYear] ?? '').trim()) : NaN
    years[i] = Number.isFinite(y) && y >= 1990 && y <= 2100 ? y : dInt > 0 ? Math.floor(dInt / 10000) : 0
    for (let k = 0; k < NUMERIC_KEYS.length; k++) {
      if (numIdx[k] >= 0) cols[NUMERIC_KEYS[k]][i] = parseAnyNumber(r[numIdx[k]])
    }
  }

  return finalizeDataset(source, n, destDict, eqDict, notaDict, dates, years, dest, eq, nota, cols)
}

export async function importUserFile(file: File): Promise<ColumnarDataset> {
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.csv')) {
    const text = await file.text()
    const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
    const delimiter = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ';' : ','
    const matrix = parseCsvLine(text, delimiter)
    return buildFromMatrix(matrix, file.name)
  }
  if (lower.endsWith('.xlsx')) {
    const { default: readExcel } = await import('read-excel-file')
    const matrix = await readExcel(file)
    return buildFromMatrix(matrix, file.name)
  }
  throw new Error('Selecciona un archivo .csv o .xlsx.')
}

export function isCellExcluded(
  dataset: ColumnarDataset,
  rowIndex: number,
  key: NumericKey,
  cleaning: CleaningOptions,
  bounds: VariableBounds | undefined,
): boolean {
  const value = dataset.cols[key][rowIndex]
  if (!Number.isFinite(value)) return true
  const bit = 1 << NUMERIC_INDEX[key]
  if (cleaning.dropImpossible && (dataset.impossibleMask[rowIndex] & bit)) return true
  if (cleaning.dropChemInconsistent && dataset.chemInconsistent[rowIndex] && (key === 'alkP' || key === 'alkM' || key === 'alkOH')) {
    return true
  }
  if (!bounds || cleaning.outlierMode === 'none') return false
  if (cleaning.outlierMode === 'tukey15' && bounds.tukey15Low !== null && bounds.tukey15High !== null) {
    return value < bounds.tukey15Low || value > bounds.tukey15High
  }
  if (cleaning.outlierMode === 'tukey30' && bounds.tukey30Low !== null && bounds.tukey30High !== null) {
    return value < bounds.tukey30Low || value > bounds.tukey30High
  }
  if (cleaning.outlierMode === 'p1p99' && bounds.p1 !== null && bounds.p99 !== null) {
    return value < bounds.p1 || value > bounds.p99
  }
  return false
}

export function exportCleanedCsv(
  dataset: ColumnarDataset,
  indices: Int32Array,
  cleaning: CleaningOptions,
  boundsByVar: Record<NumericKey, VariableBounds>,
  dynamicStatus?: Uint8Array,
) {
  const header = ['Fecha', 'Año', 'Destino de Agua', 'Descripcion equipo', 'Estado', ...NUMERIC_KEYS.map(k => NUMERIC_META[k].csvHeader), 'Notas'].join(';')
  const lines = [header]
  const esc = (s: string) => (/[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i]
    const code = dynamicStatus ? dynamicStatus[i] : dataset.rowStatus[idx]
    const vals = NUMERIC_KEYS.map(key => {
      if (isCellExcluded(dataset, idx, key, cleaning, boundsByVar[key])) return ''
      return String(dataset.cols[key][idx]).replace('.', ',')
    })
    lines.push([
      fmtDateInt(dataset.dates[idx]),
      dataset.years[idx] || '',
      esc(dataset.destDict[dataset.dest[idx]] ?? ''),
      esc(dataset.eqDict[dataset.eq[idx]] ?? ''),
      STATUS_META[CODE_STATUS[code] ?? 'sin_dato'].label,
      ...vals,
      esc(dataset.notaDict[dataset.nota[idx]] ?? ''),
    ].join(';'))
  }

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `calderas_depurado_${indices.length}_filas.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
