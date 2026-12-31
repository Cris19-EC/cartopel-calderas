import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Printer,
  RotateCcw,
  ShieldAlert,
  TrendingUp,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { EvaluationResult } from '../analysis/cleaning'
import { fmtInt, fmtNum, fmtPct } from '../analysis/format'
import { buildExecutiveReport } from '../analysis/reportEngine'
import { CARTOPEL_INFO, DEFAULT_CLEANING } from '../config'
import type { CleaningOptions, ColumnarDataset, Filters } from '../types'
import { Empty } from './common'

interface ReportPreviewModalProps {
  open: boolean
  onClose: () => void
  dataset: ColumnarDataset
  evaluation: EvaluationResult
  filters: Filters
  cleaning: CleaningOptions
  scopeLabel: string
  logoSrc: string
  onUpdateFilters: (patch: Partial<Filters>) => void
  onUpdateCleaning: (patch: Partial<CleaningOptions>) => void
  onResetFilters: () => void
}

const QUICK_CLEAN_MODES: { id: string; label: string; options: CleaningOptions }[] = [
  { id: 'sin_imposibles', label: 'Sin imposibles', options: DEFAULT_CLEANING },
  {
    id: 'tukey15',
    label: 'Sin outliers 1,5×RIC',
    options: { ...DEFAULT_CLEANING, outlierMode: 'tukey15' },
  },
  {
    id: 'sin_reposo_pm',
    label: 'Sin reposo + Sin P > M',
    options: { ...DEFAULT_CLEANING, dropChemInconsistent: true, excludeStandby: true },
  },
  {
    id: 'completa',
    label: 'Limpieza completa',
    options: {
      dropEmptyMeta: true,
      dropImpossible: true,
      dropChemInconsistent: true,
      onlyNormalNotes: true,
      excludeStandby: true,
      outlierMode: 'tukey15',
    },
  },
  {
    id: 'crudo',
    label: 'Base cruda',
    options: {
      dropEmptyMeta: true,
      dropImpossible: false,
      dropChemInconsistent: false,
      onlyNormalNotes: false,
      excludeStandby: false,
      outlierMode: 'none',
    },
  },
]

function detectQuickCleanId(c: CleaningOptions): string {
  for (const m of QUICK_CLEAN_MODES) {
    const o = m.options
    if (
      c.dropEmptyMeta === o.dropEmptyMeta &&
      c.dropImpossible === o.dropImpossible &&
      c.dropChemInconsistent === o.dropChemInconsistent &&
      c.onlyNormalNotes === o.onlyNormalNotes &&
      c.excludeStandby === o.excludeStandby &&
      c.outlierMode === o.outlierMode
    ) return m.id
  }
  return 'custom'
}

function detectSystemValue(filters: Filters): string {
  if (filters.destinos.length === 0) return 'ALL'
  if (filters.destinos.length === 1) return filters.destinos[0]
  return 'CUSTOM'
}

export function ReportPreviewModal({
  open,
  onClose,
  dataset,
  evaluation,
  filters,
  cleaning,
  scopeLabel,
  logoSrc,
  onUpdateFilters,
  onUpdateCleaning,
  onResetFilters,
}: ReportPreviewModalProps) {
  const [author, setAuthor] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!open) {
      document.body.classList.remove('report-modal-open')
      return
    }
    document.body.classList.add('report-modal-open')
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.classList.remove('report-modal-open')
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  const report = useMemo(
    () => (open ? buildExecutiveReport(dataset, evaluation, filters, cleaning, scopeLabel) : null),
    [open, dataset, evaluation, filters, cleaning, scopeLabel],
  )

  const availableEquipos = useMemo(() => {
    const set = new Set<string>()
    const dests = filters.destinos.length ? filters.destinos : dataset.destDict.filter(Boolean)
    for (const d of dests) {
      for (const eq of dataset.equiposByDestino[d] ?? []) set.add(eq)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es-EC'))
  }, [dataset, filters.destinos])

  if (!open || !report) return null

  const sysValue = detectSystemValue(filters)
  const eqValue = filters.equipos.length === 0 ? 'ALL' : filters.equipos.length === 1 ? filters.equipos[0] : 'CUSTOM'
  const yearValue =
    filters.yearMin === '' && filters.yearMax === ''
      ? 'ALL'
      : filters.yearMin === filters.yearMax
        ? String(filters.yearMin)
        : 'CUSTOM'
  const cleanValue = detectQuickCleanId(cleaning)
  const hasActiveSegment =
    filters.destinos.length !== 1 ||
    filters.destinos[0] !== 'Calderas' ||
    filters.equipos.length > 0 ||
    filters.yearMin !== '' ||
    filters.yearMax !== '' ||
    filters.months.length > 0 ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo) ||
    Boolean(filters.statusFilter) ||
    Boolean(filters.noteSearch) ||
    filters.varRules.length > 0

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(author.trim() ? `${report.plainText}\n\nElaborado por: ${author.trim()}` : report.plainText)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2400)
    } catch {
      setCopied(false)
    }
  }

  const handlePrint = () => {
    window.print()
  }

  return (
    <div
      className="report-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Vista previa del Reporte Ejecutivo CARTOPEL"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="report-modal-shell">
        <header className="report-modal-toolbar">
          <div className="report-toolbar-top">
            <div className="report-toolbar-title">
              <FileText size={18} aria-hidden="true" />
              <div>
                <strong>Vista previa · Reporte Ejecutivo CARTOPEL</strong>
                <span>{fmtInt(report.scope.activeEvalRows)} lecturas evaluadas · Cambia los filtros para regenerar al instante</span>
              </div>
            </div>
            <div className="report-toolbar-actions">
              <button type="button" className="button ghost small" onClick={handleCopy}>
                {copied ? <><Check size={14} aria-hidden="true" /> Copiado</> : <><Copy size={14} aria-hidden="true" /> Copiar texto</>}
              </button>
              <button type="button" className="button small" onClick={handlePrint}>
                <Printer size={14} aria-hidden="true" /> Imprimir / Guardar PDF
              </button>
              <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar vista previa del reporte">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="report-toolbar-filters">
            <label>
              <span>Sistema</span>
              <select
                value={sysValue}
                onChange={e => {
                  const val = e.target.value
                  if (val === 'ALL') onUpdateFilters({ destinos: [], equipos: [] })
                  else if (val !== 'CUSTOM') onUpdateFilters({ destinos: [val], equipos: [] })
                }}
              >
                <option value="ALL">Toda la planta</option>
                {dataset.destDict.filter(Boolean).map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
                {sysValue === 'CUSTOM' && <option value="CUSTOM">Selección múltiple</option>}
              </select>
            </label>

            <label>
              <span>Equipo</span>
              <select
                value={eqValue}
                onChange={e => {
                  const val = e.target.value
                  if (val === 'ALL') onUpdateFilters({ equipos: [] })
                  else if (val !== 'CUSTOM') onUpdateFilters({ equipos: [val] })
                }}
              >
                <option value="ALL">Todos los equipos</option>
                {availableEquipos.map(eq => <option key={eq} value={eq}>{eq}</option>)}
                {eqValue === 'CUSTOM' && <option value="CUSTOM">{filters.equipos.length} equipos</option>}
              </select>
            </label>

            <label>
              <span>Año</span>
              <select
                value={yearValue}
                onChange={e => {
                  const val = e.target.value
                  if (val === 'ALL') onUpdateFilters({ yearMin: '', yearMax: '' })
                  else if (val !== 'CUSTOM') {
                    const y = Number(val)
                    onUpdateFilters({ yearMin: y, yearMax: y })
                  }
                }}
              >
                <option value="ALL">Todos ({dataset.minYear}–{dataset.maxYear})</option>
                {[...dataset.availableYears].reverse().map(y => (
                  <option key={y} value={String(y)}>{y}</option>
                ))}
                {yearValue === 'CUSTOM' && (
                  <option value="CUSTOM">{filters.yearMin || dataset.minYear}–{filters.yearMax || dataset.maxYear}</option>
                )}
              </select>
            </label>

            <label>
              <span>Depuración</span>
              <select
                value={cleanValue}
                onChange={e => {
                  const found = QUICK_CLEAN_MODES.find(m => m.id === e.target.value)
                  if (found) onUpdateCleaning(found.options)
                }}
              >
                {QUICK_CLEAN_MODES.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                {cleanValue === 'custom' && <option value="custom">Personalizada</option>}
              </select>
            </label>

            <label className="report-author-field">
              <span>Elaborado por (opcional)</span>
              <input
                type="text"
                placeholder="Ej. Turno mañana / Ing. Planta"
                value={author}
                onChange={e => setAuthor(e.target.value)}
              />
            </label>

            {hasActiveSegment && (
              <button type="button" className="button ghost small report-reset-btn" onClick={onResetFilters}>
                <RotateCcw size={13} aria-hidden="true" /> Restablecer
              </button>
            )}
          </div>
        </header>

        <div className="report-paper-scroll">
          <article className="report-paper" aria-label="Hoja del reporte ejecutivo">
            <header className="rp-header">
              <div className="rp-brand">
                <img src={logoSrc} alt="Grupo CARTOPEL" />
                <div>
                  <strong>{CARTOPEL_INFO.legalName}</strong>
                  <span>{CARTOPEL_INFO.site} · {CARTOPEL_INFO.certifications}</span>
                </div>
              </div>
              <div className="rp-meta">
                <span className="rp-doc-tag">REPORTE EJECUTIVO</span>
                <div><strong>Emitido:</strong> {report.generatedAt}</div>
                <div><strong>Alcance:</strong> {report.scope.scopeLabel}</div>
                <div><strong>Periodo real:</strong> {report.scope.dateSpanLabel}</div>
                <div><strong>Depuración:</strong> {report.scope.cleanLabel}</div>
                {author.trim() && <div><strong>Elaborado por:</strong> {author.trim()}</div>}
              </div>
            </header>

            {!report.scope.hasRows || report.scope.activeEvalRows === 0 ? (
              <section className="rp-section">
                <Empty message="No hay registros activos evaluables con esta combinación de filtros. Prueba restablecer o ampliar el año/equipo." />
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: '10px' }}>
                  <button type="button" className="button small" onClick={onResetFilters}>
                    <RotateCcw size={14} aria-hidden="true" /> Restablecer filtros a Calderas
                  </button>
                </div>
              </section>
            ) : <>
              <section className="rp-section">
                <div className="rp-verdict-head">
                  <div>
                    <span className="rp-sec-num">1. Dictamen Ejecutivo General</span>
                    <h2>Resumen de desempeño · {report.scope.systemLabel}</h2>
                  </div>
                  <div className={`rp-score-badge is-${report.overall.statusKey}`}>
                    <strong>{report.overall.integralScore !== null ? `${fmtNum(report.overall.integralScore)} / 100` : '—'}</strong>
                    <span>{report.overall.statusLabel}</span>
                  </div>
                </div>
                <p className="rp-verdict-text">{report.verdict}</p>

                <div className="rp-kpi-strip">
                  <div><span>Lecturas activas</span><strong>{fmtInt(report.scope.activeEvalRows)}</strong></div>
                  <div><span>Óptimo + Normal</span><strong>{fmtPct(report.overall.goodPct)}</strong></div>
                  <div><span>En Pésimo</span><strong>{fmtPct(report.overall.badPct)}</strong></div>
                  <div>
                    <span>{report.overall.medianCoC !== null ? 'CoC / Purga est.' : report.overall.condensatePurityPct !== null ? 'Pureza cond.' : 'Índice ASME'}</span>
                    <strong>
                      {report.overall.medianCoC !== null
                        ? `${fmtNum(report.overall.medianCoC)}× · ${fmtNum(report.overall.estBlowdownPct)} %`
                        : report.overall.condensatePurityPct !== null
                          ? fmtPct(report.overall.condensatePurityPct)
                          : report.overall.asmeScore !== null ? `${fmtNum(report.overall.asmeScore)}/100` : '—'}
                    </strong>
                  </div>
                  <div><span>Atípicos / imposibles</span><strong>{fmtInt(report.overall.anomaliesCount)}</strong></div>
                </div>
              </section>

              <section className="rp-section">
                <div className="rp-sec-head">
                  <span className="rp-sec-num">2. Evaluación Comparativa</span>
                  <h2>{report.spotlight.mode === 'single' ? 'Fortalezas y puntos a corregir del equipo' : '¿Cuál es mejor y qué equipo requiere cambios primero?'}</h2>
                </div>

                {report.spotlight.mode === 'comparison' && (
                  <div className="rp-spotlight-grid">
                    <div className="rp-spot-card is-best">
                      <div className="rp-spot-top">
                        <span className="rp-spot-label"><Award size={15} aria-hidden="true" /> Mejor desempeño</span>
                        <strong>{fmtNum(report.spotlight.best.integralScore)} / 100</strong>
                      </div>
                      <h3>{report.spotlight.best.name}</h3>
                      <ul>
                        {report.spotlight.bestReasons.map(r => <li key={r}>{r}</li>)}
                      </ul>
                    </div>

                    <div className="rp-spot-card is-priority">
                      <div className="rp-spot-top">
                        <span className="rp-spot-label"><AlertTriangle size={15} aria-hidden="true" /> Prioridad de intervención</span>
                        <strong>{fmtNum(report.spotlight.priority.integralScore)} / 100</strong>
                      </div>
                      <h3>{report.spotlight.priority.name}</h3>
                      <ul>
                        {report.spotlight.priorityReasons.map(r => <li key={r}>{r}</li>)}
                      </ul>
                    </div>
                  </div>
                )}

                {report.spotlight.mode === 'single' && (
                  <div className="rp-spotlight-grid">
                    <div className="rp-spot-card is-best">
                      <div className="rp-spot-top">
                        <span className="rp-spot-label"><CheckCircle2 size={15} aria-hidden="true" /> Fortalezas detectadas</span>
                        <strong>{fmtNum(report.spotlight.equipment.integralScore)} / 100</strong>
                      </div>
                      <h3>{report.spotlight.equipment.name}</h3>
                      <ul>
                        {report.spotlight.strengths.map(r => <li key={r}>{r}</li>)}
                      </ul>
                    </div>

                    <div className="rp-spot-card is-priority">
                      <div className="rp-spot-top">
                        <span className="rp-spot-label"><ShieldAlert size={15} aria-hidden="true" /> Qué debemos ajustar</span>
                        <strong>{report.spotlight.equipment.grade}</strong>
                      </div>
                      <h3>Foco operativo</h3>
                      <ul>
                        {report.spotlight.adjustments.map(r => <li key={r}>{r}</li>)}
                      </ul>
                    </div>
                  </div>
                )}

                {report.equipmentRanking.length > 0 && (
                  <div className="rp-table-wrap">
                    <table className="rp-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Equipo</th>
                          <th>Índice integral</th>
                          <th style={{ textAlign: 'right' }}>% Norma</th>
                          <th style={{ textAlign: 'right' }}>CV prom.</th>
                          <th>Eficiencia / Pureza</th>
                          <th>Parámetro crítico</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.equipmentRanking.slice(0, 14).map((eq, idx) => (
                          <tr key={`${eq.dest}-${eq.name}`}>
                            <td>{idx + 1}</td>
                            <td><strong>{eq.name}</strong><small className="rp-subcell">{eq.dest}</small></td>
                            <td>
                              <div className="rp-score-bar-cell">
                                <div className="rp-mini-track">
                                  <div
                                    className={`rp-mini-fill is-${eq.grade.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')}`}
                                    style={{ width: `${eq.integralScore}%` }}
                                  />
                                </div>
                                <strong>{fmtNum(eq.integralScore)}</strong>
                              </div>
                            </td>
                            <td style={{ textAlign: 'right' }}>{fmtPct(eq.goodPct)}</td>
                            <td style={{ textAlign: 'right' }}>{eq.avgCvPct !== null ? `${fmtNum(eq.avgCvPct)} %` : '—'}</td>
                            <td>{eq.efficiencyText}</td>
                            <td>
                              {eq.worstParam && eq.worstParam.failPct >= 0.03
                                ? `${eq.worstParam.label} (${fmtPct(eq.worstParam.failPct)} ${eq.worstParam.direction === 'alto' ? '↑' : '↓'})`
                                : 'En control'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="rp-footnote">
                  <strong>Metodología del Índice Integral (0–100):</strong> pondera cumplimiento ASME/ABMA (45 %), severidad química promedio (25 %), estabilidad estadística CV (15 %) y eficiencia CoC/pureza (15 %), renormalizando si falta alguna métrica.
                </p>
              </section>

              <section className="rp-section">
                <div className="rp-sec-head">
                  <span className="rp-sec-num">3. Plan de Acción y Justificación</span>
                  <h2>¿Por qué y qué debemos cambiar?</h2>
                </div>
                {report.recommendations.length === 0 ? (
                  <p className="rp-ok-box">
                    <CheckCircle2 size={16} aria-hidden="true" />
                    No se detectaron desvíos críticos ni oportunidades urgentes de cambio en la segmentación actual. Continúe el monitoreo rutinario.
                  </p>
                ) : (
                  <div className="rp-rec-list">
                    {report.recommendations.map((rec, idx) => (
                      <div key={rec.id} className={`rp-rec-item prio-${rec.priority.toLowerCase()}`}>
                        <div className="rp-rec-head">
                          <h4>{idx + 1}. {rec.title}</h4>
                          <span className={`risk-badge ${rec.priority === 'Alta' ? 'is-contaminado' : rec.priority === 'Media' ? 'is-vigilar' : 'is-optimo'}`}>
                            {rec.priority === 'Oportunidad' ? 'Oportunidad de ahorro' : `Prioridad ${rec.priority}`}
                          </span>
                        </div>
                        <p><strong>Evidencia:</strong> {rec.evidence}</p>
                        <p><strong>Por qué cambiarlo:</strong> {rec.whyChange}</p>
                        <p><strong>Acción recomendada:</strong> {rec.action}</p>
                        {rec.targets.length > 0 && (
                          <div className="rp-rec-targets">
                            <span>Foco:</span>
                            {rec.targets.map(t => <em key={t}>{t}</em>)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rp-section">
                <div className="rp-sec-head">
                  <span className="rp-sec-num">4. Precauciones y Respaldo Estadístico</span>
                  <h2>Cosas a tener en cuenta y modelo matemático del segmento</h2>
                </div>
                <div className="rp-cons-grid">
                  {report.considerations.map(item => (
                    <div key={item.id} className="rp-cons-card">
                      <div className="rp-cons-head">
                        <h4>
                          {item.id === 'cons-model' && <TrendingUp size={14} aria-hidden="true" />}
                          {item.title}
                        </h4>
                        <span className="rp-cons-badge">{item.badge}</span>
                      </div>
                      {item.equation && <div className="rp-cons-eq">{item.equation}</div>}
                      <p>{item.body}</p>
                    </div>
                  ))}
                </div>
              </section>
            </>}

            <footer className="rp-footer">
              <div className="rp-sign-grid">
                <div className="rp-sign-box">
                  <div className="rp-sign-line" />
                  <strong>{author.trim() || 'Elaborado por'}</strong>
                  <span>Control de Calidad / Operación de Turno</span>
                </div>
                <div className="rp-sign-box">
                  <div className="rp-sign-line" />
                  <strong>Ingeniería de Utilidades</strong>
                  <span>{CARTOPEL_INFO.brand} · {CARTOPEL_INFO.site}</span>
                </div>
              </div>
              <p className="rp-source-line">
                Fuente: {dataset.source} ({fmtInt(dataset.n)} registros, {dataset.minYear}–{dataset.maxYear}) · Referencias ASME / ABMA · Documento generado automáticamente desde el panel interactivo.
              </p>
            </footer>
          </article>
        </div>
      </div>
    </div>
  )
}
