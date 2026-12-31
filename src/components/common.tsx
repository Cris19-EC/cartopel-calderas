import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { STATUS_META } from '../config'
import type { OperationalStatus } from '../types'

export function SectionTitle({
  id, eyebrow, title, description, action,
}: {
  id?: string
  eyebrow: string
  title: string
  description: string
  action?: ReactNode
}) {
  return <header className="section-head">
    <div>
      <span className="eyebrow">{eyebrow}</span>
      <h2 id={id}>{title}</h2>
      <p>{description}</p>
    </div>
    {action && <div className="section-action">{action}</div>}
  </header>
}

export function StatusBadge({ status }: { status: OperationalStatus }) {
  const meta = STATUS_META[status]
  return <span className="status-pill" style={{ color: meta.color, background: meta.bg }}>
    <i style={{ background: meta.color }} aria-hidden="true" />
    {meta.label}
  </span>
}

export function Details({ title, children, className = '', defaultOpen = false }: {
  title: string; children: ReactNode; className?: string; defaultOpen?: boolean
}) {
  return <details className={`disclosure ${className}`} open={defaultOpen}>
    <summary><span>{title}</span><ChevronDown size={16} aria-hidden="true" /></summary>
    <div className="disclosure-body">{children}</div>
  </details>
}

export function ChartConclusion({ children }: { children: ReactNode }) {
  return <p className="chart-conclusion"><strong>Lectura clave</strong>{children}</p>
}

export function Empty({ message = 'No hay registros que coincidan con estos filtros o reglas de depuración.' }: { message?: string }) {
  return <div className="empty-state"><p>{message}</p></div>
}

export interface TableColumn<T> {
  label: string
  render: (row: T) => ReactNode
  align?: 'left' | 'right'
  className?: string
}

export function DataTable<T>({
  rows, columns, keyOfRow, label, pageSize = 15, paginate = false,
}: {
  rows: T[]
  columns: TableColumn<T>[]
  keyOfRow: (row: T, index: number) => string
  label: string
  pageSize?: number
  paginate?: boolean
}) {
  const [page, setPage] = useState(0)
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize))
  const safePage = Math.min(page, totalPages - 1)
  const shown = paginate ? rows.slice(safePage * pageSize, (safePage + 1) * pageSize) : rows

  if (!rows.length) return <Empty message="Sin datos para mostrar en la tabla." />

  return <div className="table-wrap">
    <div className="table-scroll" tabIndex={0} role="region" aria-label={label}>
      <table className="data-table">
        <thead>
          <tr>
            {columns.map(col => (
              <th key={col.label} style={{ textAlign: col.align ?? 'left' }}>{col.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((row, idx) => (
            <tr key={keyOfRow(row, safePage * pageSize + idx)}>
              {columns.map(col => (
                <td key={col.label} style={{ textAlign: col.align ?? 'left' }} className={col.className}>
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {paginate && totalPages > 1 && <div className="table-pager">
      <span>Página {safePage + 1} de {totalPages} ({rows.length.toLocaleString('es-EC')} filas)</span>
      <div>
        <button type="button" className="button ghost small" disabled={safePage === 0}
          onClick={() => setPage(p => Math.max(0, p - 1))} aria-label="Página anterior">
          <ChevronLeft size={15} aria-hidden="true" /> Anterior
        </button>
        <button type="button" className="button ghost small" disabled={safePage >= totalPages - 1}
          onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} aria-label="Página siguiente">
          Siguiente <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
    </div>}
  </div>
}
