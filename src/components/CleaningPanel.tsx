import { ArrowRight, Download, ShieldCheck, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { ANOMALY_BADGE, type EvaluationResult } from '../analysis/cleaning'
import { fmtDateInt, fmtInt, fmtNum, fmtPct, fmtStat } from '../analysis/format'
import { correlateArrays } from '../analysis/regression'
import { dispersion } from '../analysis/statistics'
import { cleanModeLabel, NUMERIC_KEYS, NUMERIC_META } from '../config'
import type { AnomalyKind, CleaningOptions, NumericKey } from '../types'
import { DataTable, SectionTitle } from './common'

interface CleaningPanelProps {
  evaluation: EvaluationResult
  cleaning: CleaningOptions
  onUpdateCleaning: (patch: Partial<CleaningOptions>) => void
  onExportCsv: () => void
  onNavigate: (hash: string) => void
}

export function CleaningPanel({
  evaluation, cleaning, onUpdateCleaning, onExportCsv, onNavigate,
}: CleaningPanelProps) {
  const [inspectVar, setInspectVar] = useState<NumericKey>('conductivity')
  const [pairX, setPairX] = useState<NumericKey>('alkP')
  const [pairY, setPairY] = useState<NumericKey>('alkM')
  const [kindFilter, setKindFilter] = useState<AnomalyKind | 'all'>('all')

  const { report, anomalies } = evaluation

  const compare = useMemo(() => {
    const rawCol = dispersion(evaluation.extractColumnRaw(inspectVar))
    const cleanCol = dispersion(evaluation.extractColumn(inspectVar))
    const rawPair = evaluation.extractPairRaw(pairX, pairY)
    const cleanPair = evaluation.extractPair(pairX, pairY)
    const rRaw = correlateArrays(rawPair.x, rawPair.y)
    const rClean = correlateArrays(cleanPair.x, cleanPair.y)
    return { rawCol, cleanCol, rRaw, rClean }
  }, [evaluation, inspectVar, pairX, pairY])

  const filteredAnomalies = useMemo(
    () => (kindFilter === 'all' ? anomalies : anomalies.filter(a => a.kind === kindFilter)),
    [anomalies, kindFilter],
  )

  const varRows = NUMERIC_KEYS.map(k => report.byVariable[k])

  return <section className="cleaning-section" aria-labelledby="cleaning-title">
    <SectionTitle
      id="cleaning-title"
      eyebrow="Depuración de datos y outliers"
      title="Calidad de la base e impacto de eliminar atípicos"
      description="Compara al instante los estadísticos crudos frente a los depurados y revisa cada error físico, inconsistencia química o outlier de Tukey."
      action={<button type="button" className="button small" onClick={onExportCsv}>
        <Download size={15} aria-hidden="true" /> Exportar CSV depurado
      </button>}
    />

    <div className="kpi-grid">
      <article className="card kpi">
        <div className="kpi-caption"><h2>Imposibles físicos</h2></div>
        <strong style={{ color: '#a52137' }}>{fmtInt(report.impossibleCells)}</strong>
        <p>pH fuera de [0,14], negativos o picos imposibles (ej. 800.160 ppm).</p>
      </article>
      <article className="card kpi">
        <div className="kpi-caption"><h2>Inconsistencia P &gt; M</h2></div>
        <strong style={{ color: '#8f3006' }}>{fmtInt(report.chemInconsistentRows)}</strong>
        <p>Filas donde Alcalinidad P supera a Alcalinidad M (error de laboratorio/tipeo).</p>
      </article>
      <article className="card kpi">
        <div className="kpi-caption"><h2>Atípicos Tukey 1,5×RIC</h2></div>
        <strong style={{ color: '#1d568d' }}>{fmtInt(report.outlier15Cells)}</strong>
        <p>{fmtInt(report.outlier30Cells)} son extremos severos (&gt; 3×RIC).</p>
      </article>
      <article className="card kpi">
        <div className="kpi-caption"><h2>Notas no «normal»</h2></div>
        <strong style={{ color: '#9c5a08' }}>{fmtInt(report.nonNormalNoteRows)}</strong>
        <p>Paradas programadas, stand-by, mantenimiento o limpiezas.</p>
      </article>
    </div>

    {/* Before vs After interactive comparator */}
    <article className="card compare-clean-card">
      <div className="card-inner-head">
        <div>
          <h3>Antes vs. después de depurar</h3>
          <p className="model-card-help">Modo actual: <strong>{cleanModeLabel(cleaning)}</strong></p>
        </div>
        <div className="inline-controls">
          <label className="compact-select">Variable
            <select value={inspectVar} onChange={e => setInspectVar(e.target.value as NumericKey)}>
              {NUMERIC_KEYS.map(k => <option key={k} value={k}>{NUMERIC_META[k].label}</option>)}
            </select>
          </label>
          <button type="button" className="button ghost small" onClick={() => onUpdateCleaning({
            dropEmptyMeta: false, dropImpossible: false, dropChemInconsistent: false, onlyNormalNotes: false, outlierMode: 'none',
          })}>
            <Trash2 size={14} aria-hidden="true" /> Ver crudo
          </button>
          <button type="button" className="button small" onClick={() => onUpdateCleaning({
            dropEmptyMeta: true, dropImpossible: true, dropChemInconsistent: true, onlyNormalNotes: true, outlierMode: 'tukey15',
          })}>
            <ShieldCheck size={14} aria-hidden="true" /> Limpieza recomendada
          </button>
        </div>
      </div>

      <DataTable
        label="Comparación de estadísticos antes y después de depurar"
        keyOfRow={r => r.metric}
        rows={[
          { metric: 'Registros válidos (n)', raw: fmtInt(compare.rawCol.n), clean: fmtInt(compare.cleanCol.n), note: 'NA nunca se rellena con 0' },
          { metric: 'Media aritmética (x̄)', raw: fmtStat(compare.rawCol.mean), clean: fmtStat(compare.cleanCol.mean), note: 'Muy sensible a outliers' },
          { metric: 'Mediana (Q₂)', raw: fmtStat(compare.rawCol.median), clean: fmtStat(compare.cleanCol.median), note: 'Robusta ante extremos' },
          { metric: 'Desviación estándar (s)', raw: fmtStat(compare.rawCol.stdDev), clean: fmtStat(compare.cleanCol.stdDev), note: 'Mide dispersión absoluta' },
          { metric: 'Coef. de variación (CV)', raw: fmtPct(compare.rawCol.cv), clean: fmtPct(compare.cleanCol.cv), note: 'Más bajo = más controlado' },
          { metric: 'Curtosis (exceso g₂)', raw: fmtStat(compare.rawCol.kurtosis), clean: fmtStat(compare.cleanCol.kurtosis), note: 'Colas pesadas inflan g₂' },
          { metric: 'Mínimo / Máximo', raw: `${fmtStat(compare.rawCol.min)} / ${fmtStat(compare.rawCol.max)}`, clean: `${fmtStat(compare.cleanCol.min)} / ${fmtStat(compare.cleanCol.max)}`, note: 'Rango real observado' },
        ]}
        columns={[
          { label: `Estadístico (${NUMERIC_META[inspectVar].shortLabel})`, render: r => <strong>{r.metric}</strong> },
          { label: 'Crudo (sin depurar)', render: r => r.raw, align: 'right' },
          { label: 'Depurado actual', render: r => <strong style={{ color: '#146c43' }}>{r.clean}</strong>, align: 'right' },
          { label: 'Interpretación', render: r => r.note },
        ]}
      />

      <div className="pair-impact-box">
        <div className="inline-controls">
          <strong>Impacto en correlación:</strong>
          <select value={pairX} onChange={e => setPairX(e.target.value as NumericKey)} aria-label="Variable X impacto">
            {NUMERIC_KEYS.map(k => <option key={k} value={k}>{NUMERIC_META[k].shortLabel}</option>)}
          </select>
          <span>↔</span>
          <select value={pairY} onChange={e => setPairY(e.target.value as NumericKey)} aria-label="Variable Y impacto">
            {NUMERIC_KEYS.map(k => <option key={k} value={k}>{NUMERIC_META[k].shortLabel}</option>)}
          </select>
        </div>
        <div className="pair-impact-readout">
          <span>Crudo: <strong>r = {compare.rRaw.ok ? fmtStat(compare.rRaw.r) : '—'}</strong> (R² = {compare.rRaw.ok ? fmtPct((compare.rRaw.r ?? 0) ** 2) : '—'})</span>
          <span>→</span>
          <span style={{ color: '#146c43' }}>Depurado: <strong>r = {compare.rClean.ok ? fmtStat(compare.rClean.r) : '—'}</strong> (R² = {compare.rClean.ok ? fmtPct((compare.rClean.r ?? 0) ** 2) : '—'})</span>
        </div>
      </div>
    </article>

    {/* Per-variable table */}
    <article className="card">
      <div className="card-inner-head">
        <h3>Resumen de faltantes y outliers por variable</h3>
        <span className="muted-tag">Evaluado sobre {fmtInt(report.afterRowRules)} filas</span>
      </div>
      <DataTable
        rows={varRows}
        keyOfRow={r => r.key}
        label="Conteo de valores válidos, faltantes, imposibles y outliers por variable"
        columns={[
          { label: 'Variable', render: r => <strong>{NUMERIC_META[r.key].label}</strong> },
          { label: 'Válidos', render: r => fmtInt(r.totalValid), align: 'right' },
          { label: 'Faltantes (NA)', render: r => fmtInt(r.missing), align: 'right' },
          { label: 'Imposibles', render: r => <span style={{ color: r.impossible ? '#a52137' : undefined, fontWeight: r.impossible ? 700 : 400 }}>{fmtInt(r.impossible)}</span>, align: 'right' },
          { label: 'Tukey 1,5×RIC', render: r => fmtInt(r.outlier15), align: 'right' },
          { label: 'Extremos 3×RIC', render: r => fmtInt(r.outlier30), align: 'right' },
          { label: 'P1–P99 fuera', render: r => fmtInt(r.outlierP1P99), align: 'right' },
          { label: 'Excluidos ahora', render: r => <strong>{fmtInt(r.activeRemoved)}</strong>, align: 'right' },
        ]}
      />
    </article>

    {/* Anomaly inspector */}
    <article className="card">
      <div className="card-inner-head">
        <div>
          <h3>Inspector de posibles atípicos y errores detectados</h3>
          <p className="model-card-help">Muestra priorizada ({fmtInt(filteredAnomalies.length)} de hasta 750 casos detallados; los conteos superiores reflejan la base filtrada completa).</p>
        </div>
        <div className="panel-tabs" role="group" aria-label="Filtrar tipo de anomalía">
          <button type="button" aria-pressed={kindFilter === 'all'} onClick={() => setKindFilter('all')}>Todos</button>
          <button type="button" aria-pressed={kindFilter === 'imposible'} onClick={() => setKindFilter('imposible')}>Imposibles</button>
          <button type="button" aria-pressed={kindFilter === 'quimica'} onClick={() => setKindFilter('quimica')}>P &gt; M</button>
          <button type="button" aria-pressed={kindFilter === 'outlier_extremo'} onClick={() => setKindFilter('outlier_extremo')}>3×RIC</button>
          <button type="button" aria-pressed={kindFilter === 'outlier_moderado'} onClick={() => setKindFilter('outlier_moderado')}>1,5×RIC</button>
        </div>
      </div>
      <DataTable
        rows={filteredAnomalies}
        keyOfRow={(a, i) => `${a.rowIndex}-${a.key}-${a.kind}-${i}`}
        label="Lista detallada de posibles atípicos y errores"
        paginate
        pageSize={12}
        columns={[
          { label: 'Tipo', render: a => <span className="status-pill" style={{ color: ANOMALY_BADGE[a.kind].color, background: ANOMALY_BADGE[a.kind].bg }}>{ANOMALY_BADGE[a.kind].label}</span> },
          { label: 'Fila CSV', render: a => fmtInt(a.csvRow), align: 'right' },
          { label: 'Fecha', render: a => fmtDateInt(a.date) },
          { label: 'Equipo', render: a => a.eq },
          { label: 'Variable', render: a => NUMERIC_META[a.key].shortLabel },
          { label: 'Valor', render: a => <strong>{fmtNum(a.value)}</strong>, align: 'right' },
          { label: 'Rango esperado', render: a => a.expected },
          { label: 'Motivo', render: a => a.reason },
        ]}
      />
    </article>

    <div className="next-action">
      <span className="next-hint">Continúa hacia los estadísticos con la base depurada</span>
      <div className="next-buttons">
        <button type="button" className="button ghost" onClick={() => onNavigate('#estado')}>← Estado de calderas</button>
        <button type="button" className="button" onClick={() => onNavigate('#dispersion')}>Dispersión, medias y forma <ArrowRight size={17} aria-hidden="true" /></button>
      </div>
    </div>
  </section>
}
