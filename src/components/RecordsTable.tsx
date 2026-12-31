import { ChevronLeft, ChevronRight, Download, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { EvaluationResult } from '../analysis/cleaning'
import { fmtDateInt, fmtInt, fmtNum } from '../analysis/format'
import { NUMERIC_META } from '../config'
import { CODE_STATUS, isCellExcluded } from '../data/loader'
import type { CleaningOptions, ColumnarDataset, NumericKey } from '../types'
import { Empty, SectionTitle, StatusBadge } from './common'

const SHOW_COLS: NumericKey[] = ['ph', 'conductivity', 'alkP', 'alkM', 'alkOH', 'hardness', 'silica', 'sulfite', 'iron', 'blowdowns']

export function RecordsTable({
  dataset, evaluation, cleaning, scopeLabel, onExportCsv,
}: {
  dataset: ColumnarDataset
  evaluation: EvaluationResult
  cleaning: CleaningOptions
  scopeLabel: string
  onExportCsv: () => void
}) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const pageSize = 25

  const filteredPositions = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out: number[] = []
    for (let pos = 0; pos < evaluation.cleanIndices.length; pos++) {
      if (!q) { out.push(pos); continue }
      const idx = evaluation.cleanIndices[pos]
      const eq = (dataset.eqDict[dataset.eq[idx]] ?? '').toLowerCase()
      const dest = (dataset.destDict[dataset.dest[idx]] ?? '').toLowerCase()
      const nota = (dataset.notaDict[dataset.nota[idx]] ?? '').toLowerCase()
      const d = fmtDateInt(dataset.dates[idx])
      if (eq.includes(q) || dest.includes(q) || nota.includes(q) || d.includes(q) || String(idx + 2) === q) {
        out.push(pos)
      }
    }
    return Int32Array.from(out)
  }, [dataset, evaluation.cleanIndices, query])

  const totalPages = Math.max(1, Math.ceil(filteredPositions.length / pageSize))
  const safePage = Math.min(page, totalPages - 1)
  const slice = Array.from(filteredPositions.slice(safePage * pageSize, (safePage + 1) * pageSize))

  return <section className="records-section" aria-labelledby="records-title">
    <SectionTitle
      id="records-title"
      eyebrow="Exploración fila por fila"
      title={`Registros (${fmtInt(filteredPositions.length)} visibles)`}
      description={`Alcance: ${scopeLabel}. Las celdas tachadas/rojas indican valores excluidos por la regla de depuración activa.`}
      action={<button type="button" className="button small" onClick={onExportCsv}>
        <Download size={15} aria-hidden="true" /> Exportar CSV depurado
      </button>}
    />

    <article className="card records-card">
      <div className="records-toolbar">
        <label className="search-box">
          <Search size={15} aria-hidden="true" />
          <input type="search" placeholder="Buscar equipo, fecha, nota o N° fila CSV…"
            value={query} onChange={e => { setQuery(e.target.value); setPage(0) }} />
        </label>
        <span className="muted-tag">Página {safePage + 1} de {fmtInt(totalPages)}</span>
      </div>

      {!slice.length ? <Empty /> : <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabla de registros de calderas">
        <table className="data-table records-table">
          <thead>
            <tr>
              <th>Fila</th>
              <th>Fecha</th>
              <th>Equipo</th>
              <th>Estado</th>
              {SHOW_COLS.map(k => <th key={k} style={{ textAlign: 'right' }}>{NUMERIC_META[k].shortLabel}</th>)}
              <th>Nota</th>
            </tr>
          </thead>
          <tbody>
            {slice.map(pos => {
              const idx = evaluation.cleanIndices[pos]
              const st = CODE_STATUS[evaluation.dynamicStatus[pos]]
              return <tr key={idx}>
                <td className="num-muted">{idx + 2}</td>
                <td className="nowrap">{fmtDateInt(dataset.dates[idx])}</td>
                <td className="nowrap"><strong>{dataset.eqDict[dataset.eq[idx]]}</strong></td>
                <td><StatusBadge status={st} /></td>
                {SHOW_COLS.map(key => {
                  const val = dataset.cols[key][idx]
                  const excluded = Number.isFinite(val) && isCellExcluded(dataset, idx, key, cleaning, evaluation.boundsByVar[key])
                  return <td key={key} style={{ textAlign: 'right' }} className={excluded ? 'cell-excluded' : undefined}
                    title={excluded ? 'Valor excluido por depuración/outlier activo' : undefined}>
                    {Number.isFinite(val) ? fmtNum(val) : '—'}
                  </td>
                })}
                <td className="note-cell">{dataset.notaDict[dataset.nota[idx]] || '—'}</td>
              </tr>
            })}
          </tbody>
        </table>
      </div>}

      {totalPages > 1 && <div className="table-pager">
        <span>Mostrando {fmtInt(safePage * pageSize + 1)}–{fmtInt(Math.min(filteredPositions.length, (safePage + 1) * pageSize))} de {fmtInt(filteredPositions.length)}</span>
        <div>
          <button type="button" className="button ghost small" disabled={safePage === 0}
            onClick={() => setPage(p => Math.max(0, p - 1))}>
            <ChevronLeft size={15} aria-hidden="true" /> Anterior
          </button>
          <button type="button" className="button ghost small" disabled={safePage >= totalPages - 1}
            onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}>
            Siguiente <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>
      </div>}
    </article>
  </section>
}
