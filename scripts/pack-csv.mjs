import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const inputPath = process.argv[2] ?? 'c:/Users/USER/Documents/Codex/2026-11-26/new-chat-2/inputs/bdcalderas_depuradita.csv'
const outputPath = path.resolve(process.cwd(), 'public/data/calderas.json')

const NUM_COLS = [
  ['ph', 'PH'],
  ['conductivity', 'Conductividad'],
  ['alkP', 'Alcalinidad P'],
  ['alkM', 'Alcalinidad M'],
  ['alkOH', 'Alcalinidad OH'],
  ['hardness', 'Dureza total'],
  ['silica', 'Sílice'],
  ['molybdate', 'Molibdato'],
  ['iron', 'Hierro'],
  ['sulfite', 'Sulfito ppm'],
  ['blowdowns', 'Purgas'],
]

const MONTHS = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6,
  julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
}

function parseCsvSemicolon(text) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ';') {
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

function normalizeHeader(value) {
  return String(value ?? '').replace(/^\uFEFF/, '').trim().toLowerCase()
}

function parseDateInt(raw) {
  const t = String(raw ?? '').trim().toLowerCase()
  let m = t.match(/(\d{1,2})\s+de\s+([a-záéíóú]+)\s+de\s+(\d{4})/)
  if (m && MONTHS[m[2]]) {
    return Number(m[3]) * 10000 + MONTHS[m[2]] * 100 + Number(m[1])
  }
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (m) {
    return Number(m[3]) * 10000 + Number(m[2]) * 100 + Number(m[1])
  }
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) {
    return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3])
  }
  return 0
}

function parseEuropeanNumber(raw) {
  const t = String(raw ?? '').trim()
  if (!t) return null
  const low = t.toLowerCase()
  if (low === 'no disp' || low === 'no hay dato' || low === 'na' || low === 'n/a' || low === 'nd' || low === 's/d') {
    return null
  }
  const clean = t.replace(/\s+/g, '').replace(',', '.')
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(clean)) return null
  const value = Number(clean)
  return Number.isFinite(value) ? value : null
}

const rawText = fs.readFileSync(inputPath, 'utf8')
const rows = parseCsvSemicolon(rawText)
if (rows.length < 2) throw new Error('El CSV está vacío o no tiene datos.')

const headers = rows[0].map(normalizeHeader)
const findCol = (name) => headers.indexOf(normalizeHeader(name))

const idxDate = findCol('Fecha')
const idxDest = findCol('Destino de Agua')
const idxEq = findCol('Descripcion equipo')
const idxNota = findCol('Notas')
const idxYear = findCol('Año')
const numIndices = NUM_COLS.map(([, header]) => findCol(header))

if ([idxDate, idxDest, idxEq, idxNota, idxYear, ...numIndices].some(i => i === -1)) {
  throw new Error('Faltan columnas esperadas en el encabezado del CSV.')
}

const destDict = []
const destMap = new Map()
const eqDict = []
const eqMap = new Map()
const notaDict = []
const notaMap = new Map()

function intern(dict, map, raw) {
  const clean = String(raw ?? '').replace(/\s+/g, ' ').trim()
  if (!map.has(clean)) {
    map.set(clean, dict.length)
    dict.push(clean)
  }
  return map.get(clean)
}

const dataRows = rows.slice(1)
const n = dataRows.length
const dates = new Array(n)
const dest = new Array(n)
const eq = new Array(n)
const nota = new Array(n)
const year = new Array(n)

const cols = Object.fromEntries(NUM_COLS.map(([key]) => [key, []]))
const lastIdx = Object.fromEntries(NUM_COLS.map(([key]) => [key, 0]))

let badRowLengths = 0
for (let i = 0; i < n; i++) {
  const r = dataRows[i]
  if (r.length !== headers.length) badRowLengths++
  const dInt = parseDateInt(r[idxDate])
  dates[i] = dInt
  dest[i] = intern(destDict, destMap, r[idxDest])
  eq[i] = intern(eqDict, eqMap, r[idxEq])
  nota[i] = intern(notaDict, notaMap, r[idxNota])
  const parsedYear = Number(String(r[idxYear] ?? '').trim())
  year[i] = Number.isFinite(parsedYear) && parsedYear >= 1990 && parsedYear <= 2100
    ? parsedYear
    : dInt > 0 ? Math.floor(dInt / 10000) : 0

  for (let c = 0; c < NUM_COLS.length; c++) {
    const key = NUM_COLS[c][0]
    const value = parseEuropeanNumber(r[numIndices[c]])
    if (value !== null) {
      const delta = i - lastIdx[key]
      lastIdx[key] = i
      cols[key].push(delta, value)
    }
  }
}

const payload = {
  version: 1,
  encoding: 'delta-sparse-v1',
  source: path.basename(inputPath),
  n,
  badRowLengths,
  dict: { dest: destDict, eq: eqDict, nota: notaDict },
  dates,
  dest,
  eq,
  nota,
  year,
  cols,
}

fs.mkdirSync(path.dirname(outputPath), { recursive: true })
const jsonText = JSON.stringify(payload)
fs.writeFileSync(outputPath, jsonText, 'utf8')
const gzBytes = zlib.gzipSync(jsonText).length

console.log(`Packed ${n} rows (bad lengths: ${badRowLengths})`)
console.log(`Dicts -> dest: ${destDict.length}, eq: ${eqDict.length}, nota: ${notaDict.length}`)
console.log(`Output: ${outputPath}`)
console.log(`Size: ${(jsonText.length / 1024 / 1024).toFixed(2)} MB JSON | ${(gzBytes / 1024).toFixed(0)} KB gzip`)
