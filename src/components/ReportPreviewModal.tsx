import {
  AlertTriangle,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Filter,
  FlaskConical,
  Layers,
  Plus,
  Printer,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { EvaluationResult } from '../analysis/cleaning'
import { fmtInt, fmtNum, fmtPct } from '../analysis/format'
import { buildExecutiveReport } from '../analysis/reportEngine'
import {
  CARTOPEL_INFO,
  DEFAULT_CLEANING,
  MONTH_NAMES,
  NUMERIC_KEYS,
  NUMERIC_META,
  STATUS_META,
} from '../config'
import type {
  CleaningOptions,
  ColumnarDataset,
  Filters,
  NumericKey,
  OperationalStatus,
  OutlierMode,
  VariableRule,
} from '../types'
import { Empty } from './common'

type ConfigTab = 'equipos' | 'tiempo' | 'variables' | 'limpieza'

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

const OUTLIER_MODES: { id: OutlierMode; label: string }[] = [
  { id: 'none', label: 'Sin recorte Tukey' },
  { id: 'tukey15', label: 'Tukey 1,5×RIC' },
  { id: 'tukey30', label: 'Extremos 3×RIC' },
  { id: 'p1p99', label: 'Recorte P1–P99' },
]

function destShortLabel(dest: string): string {
  if (dest === 'Alimentacion Caldera FONTANA') return 'Alim. FONTANA'
  if (dest === 'Alimentacion Calderas') return 'Alim. Calderas'
  if (dest === 'Condensados Cartopel/Ondutec') return 'Condensados'
  return dest
}

function formatRule(r: VariableRule): string {
  const label = NUMERIC_META[r.key].shortLabel
  if (r.min !== '' && r.max !== '') return `${label}: ${r.min} a ${r.max}`
  if (r.min !== '') return `${label} ≥ ${r.min}`
  if (r.max !== '') return `${label} ≤ ${r.max}`
  return `${label}: con dato`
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
  const [configOpen, setConfigOpen] = useState(false)
  const [cfgTab, setCfgTab] = useState<ConfigTab>('equipos')
  const [focusVars, setFocusVars] = useState<NumericKey[]>([])

  // Local variable-rule creator
  const [ruleKey, setRuleKey] = useState<NumericKey>('conductivity')
  const [ruleMin, setRuleMin] = useState('')
  const [ruleMax, setRuleMax] = useState('')
  const [ruleRequire, setRuleRequire] = useState(true)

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
    () => (open ? buildExecutiveReport(dataset, evaluation, filters, cleaning, scopeLabel, focusVars) : null),
    [open, dataset, evaluation, filters, cleaning, scopeLabel, focusVars],
  )

  const validDestinos = useMemo(() => dataset.destDict.filter(Boolean), [dataset])
  const availableEquipos = useMemo(() => {
    const dests = filters.destinos.length ? filters.destinos : validDestinos
    const set = new Set<string>()
    for (const d of dests) {
      for (const eq of dataset.equiposByDestino[d] ?? []) set.add(eq)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es-EC'))
  }, [dataset, filters.destinos, validDestinos])

  if (!open || !report) return null

  const toggleDestino = (name: string) => {
    const next = filters.destinos.includes(name)
      ? filters.destinos.filter(d => d !== name)
      : [...filters.destinos, name]
    onUpdateFilters({ destinos: next, equipos: [] })
  }

  const toggleEquipo = (name: string) => {
    const next = filters.equipos.includes(name)
      ? filters.equipos.filter(e => e !== name)
      : [...filters.equipos, name]
    onUpdateFilters({ equipos: next })
  }

  const toggleYear = (y: number) => {
    const next = filters.years.includes(y)
      ? filters.years.filter(x => x !== y)
      : [...filters.years, y].sort((a, b) => a - b)
    onUpdateFilters({ years: next, yearMin: '', yearMax: '', dateFrom: '', dateTo: '' })
  }

  const toggleMonth = (m: number) => {
    const next = filters.months.includes(m)
      ? filters.months.filter(x => x !== m)
      : [...filters.months, m].sort((a, b) => a - b)
    onUpdateFilters({ months: next })
  }

  const toggleFocusVar = (k: NumericKey) => {
    setFocusVars(cur => cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k])
  }

  const addVariableRule = () => {
    const parsedMin = ruleMin.trim() === '' ? '' : Number(ruleMin.replace(',', '.'))
    const parsedMax = ruleMax.trim() === '' ? '' : Number(ruleMax.replace(',', '.'))
    if (parsedMin === '' && parsedMax === '' && !ruleRequire) return
    if ((parsedMin !== '' && !Number.isFinite(parsedMin)) || (parsedMax !== '' && !Number.isFinite(parsedMax))) return
    const next: VariableRule = {
      id: `${ruleKey}-${Date.now()}`,
      key: ruleKey,
      min: parsedMin,
      max: parsedMax,
      requirePresent: ruleRequire,
    }
    onUpdateFilters({ varRules: [...filters.varRules, next] })
    setRuleMin('')
    setRuleMax('')
  }

  const removeRule = (id: string) => {
    onUpdateFilters({ varRules: filters.varRules.filter(r => r.id !== id) })
  }

  const handleResetAll = () => {
    setFocusVars([])
    onResetFilters()
  }

  const isDefaultDest = filters.destinos.length === 1 && filters.destinos[0] === 'Calderas'
  const activeCount =
    (isDefaultDest ? 0 : 1) +
    filters.equipos.length +
    (filters.years.length ? filters.years.length : (filters.yearMin !== '' || filters.yearMax !== '' ? 1 : 0)) +
    filters.months.length +
    (filters.dateFrom || filters.dateTo ? 1 : 0) +
    (filters.statusFilter ? 1 : 0) +
    (filters.noteSearch.trim() ? 1 : 0) +
    filters.varRules.length +
    focusVars.length

  const isRaw =
    !cleaning.dropEmptyMeta && !cleaning.dropImpossible && !cleaning.dropChemInconsistent &&
    !cleaning.onlyNormalNotes && !cleaning.excludeStandby && cleaning.outlierMode === 'none'
  const isSinImp =
    cleaning.dropEmptyMeta && cleaning.dropImpossible && !cleaning.dropChemInconsistent &&
    !cleaning.onlyNormalNotes && !cleaning.excludeStandby && cleaning.outlierMode === 'none'
  const isFullClean =
    cleaning.dropEmptyMeta && cleaning.dropImpossible && cleaning.dropChemInconsistent &&
    cleaning.onlyNormalNotes && cleaning.excludeStandby && cleaning.outlierMode === 'tukey15'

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
                <span>{fmtInt(report.scope.activeEvalRows)} lecturas activas · {fmtInt(report.scope.filteredRows)} filas en vista</span>
              </div>
            </div>
            <div className="report-toolbar-actions">
              <button
                type="button"
                className={`button small ${configOpen ? '' : 'ghost'}`}
                aria-expanded={configOpen}
                onClick={() => setConfigOpen(v => !v)}
              >
                <Filter size={14} aria-hidden="true" />
                {configOpen ? 'Ocultar filtros' : `Configurar filtros${activeCount ? ` (${activeCount})` : ''}`}
              </button>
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

          <div className="report-chip-strip">
            <div className="active-chip-row report-active-chips">
              {!isDefaultDest && (
                <button type="button" className="seg-chip" onClick={() => onUpdateFilters({ destinos: ['Calderas'], equipos: [] })}>
                  {filters.destinos.length === 0 ? 'Toda la planta' : filters.destinos.map(destShortLabel).join(', ')} <X size={11} aria-hidden="true" />
                </button>
              )}
              {filters.equipos.map(eq => (
                <button key={`eq-${eq}`} type="button" className="seg-chip" onClick={() => toggleEquipo(eq)}>
                  {eq} <X size={11} aria-hidden="true" />
                </button>
              ))}
              {filters.years.map(y => (
                <button key={`y-${y}`} type="button" className="seg-chip" onClick={() => toggleYear(y)}>
                  {y} <X size={11} aria-hidden="true" />
                </button>
              ))}
              {!filters.years.length && (filters.yearMin !== '' || filters.yearMax !== '') && (
                <button type="button" className="seg-chip" onClick={() => onUpdateFilters({ yearMin: '', yearMax: '' })}>
                  {filters.yearMin || dataset.minYear}–{filters.yearMax || dataset.maxYear} <X size={11} aria-hidden="true" />
                </button>
              )}
              {filters.months.map(m => (
                <button key={`m-${m}`} type="button" className="seg-chip" onClick={() => toggleMonth(m)}>
                  {MONTH_NAMES[m - 1]} <X size={11} aria-hidden="true" />
                </button>
              ))}
              {(filters.dateFrom || filters.dateTo) && (
                <button type="button" className="seg-chip" onClick={() => onUpdateFilters({ dateFrom: '', dateTo: '' })}>
                  {filters.dateFrom || 'inicio'} → {filters.dateTo || 'fin'} <X size={11} aria-hidden="true" />
                </button>
              )}
              {filters.statusFilter && (
                <button type="button" className="seg-chip" onClick={() => onUpdateFilters({ statusFilter: '' })}>
                  Estado: {STATUS_META[filters.statusFilter].label} <X size={11} aria-hidden="true" />
                </button>
              )}
              {filters.noteSearch.trim() && (
                <button type="button" className="seg-chip" onClick={() => onUpdateFilters({ noteSearch: '' })}>
                  Nota: «{filters.noteSearch.trim()}» <X size={11} aria-hidden="true" />
                </button>
              )}
              {filters.varRules.map(rule => (
                <button key={rule.id} type="button" className="seg-chip is-var" onClick={() => removeRule(rule.id)}>
                  {formatRule(rule)} <X size={11} aria-hidden="true" />
                </button>
              ))}
              {focusVars.map(k => (
                <button key={`fv-${k}`} type="button" className="seg-chip is-focus" onClick={() => toggleFocusVar(k)}>
                  Enfoque: {NUMERIC_META[k].shortLabel} <X size={11} aria-hidden="true" />
                </button>
              ))}
              {activeCount === 0 && (
                <span className="report-scope-inline">Alcance base: <strong>Calderas</strong> (todos los años y variables)</span>
              )}
            </div>

            <div className="report-strip-right">
              <input
                type="text"
                className="report-author-input"
                placeholder="Elaborado por (opcional)"
                aria-label="Elaborado por (opcional)"
                value={author}
                onChange={e => setAuthor(e.target.value)}
              />
              {activeCount > 0 && (
                <button type="button" className="text-button report-reset-link" onClick={handleResetAll}>
                  <RotateCcw size={12} aria-hidden="true" /> Restablecer todo
                </button>
              )}
            </div>
          </div>

          {configOpen && (
            <div className="report-cfg-drawer" aria-label="Configurador avanzado del reporte">
              <div className="report-cfg-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={cfgTab === 'equipos'} onClick={() => setCfgTab('equipos')}>
                  <Layers size={13} aria-hidden="true" /> Sistemas y calderas
                  {filters.equipos.length > 0 && <span className="cfg-count">{filters.equipos.length}</span>}
                </button>
                <button type="button" role="tab" aria-selected={cfgTab === 'tiempo'} onClick={() => setCfgTab('tiempo')}>
                  <Calendar size={13} aria-hidden="true" /> Años, meses y fechas
                  {(filters.years.length > 0 || filters.yearMin !== '' || filters.yearMax !== '' || filters.months.length > 0 || filters.dateFrom || filters.dateTo) && (
                    <span className="cfg-count">•</span>
                  )}
                </button>
                <button type="button" role="tab" aria-selected={cfgTab === 'variables'} onClick={() => setCfgTab('variables')}>
                  <FlaskConical size={13} aria-hidden="true" /> Variables
                  {(focusVars.length + filters.varRules.length > 0) && (
                    <span className="cfg-count">{focusVars.length + filters.varRules.length}</span>
                  )}
                </button>
                <button type="button" role="tab" aria-selected={cfgTab === 'limpieza'} onClick={() => setCfgTab('limpieza')}>
                  <ShieldCheck size={13} aria-hidden="true" /> Limpieza y estado
                </button>
              </div>

              <div className="report-cfg-body">
                {cfgTab === 'equipos' && (
                  <div className="report-cfg-stack">
                    <div>
                      <span className="cfg-label">Sistemas / Destinos del agua (puedes elegir varios)</span>
                      <div className="eq-pills">
                        <button type="button" className="eq-pill" aria-pressed={!filters.destinos.length}
                          onClick={() => onUpdateFilters({ destinos: [], equipos: [] })}>
                          Toda la planta
                        </button>
                        {validDestinos.map(dest => (
                          <button key={dest} type="button" className="eq-pill"
                            aria-pressed={filters.destinos.includes(dest)}
                            onClick={() => toggleDestino(dest)}>
                            {destShortLabel(dest)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="cfg-label-row">
                        <span className="cfg-label">Equipos / Calderas ({filters.equipos.length ? `${filters.equipos.length} elegidos` : 'todos'})</span>
                        {filters.equipos.length > 0 && (
                          <button type="button" className="text-button" onClick={() => onUpdateFilters({ equipos: [] })}>
                            Ver todos
                          </button>
                        )}
                      </div>
                      <div className="eq-pills">
                        {availableEquipos.map(name => (
                          <button key={name} type="button" className="eq-pill"
                            aria-pressed={filters.equipos.includes(name)}
                            onClick={() => toggleEquipo(name)}>
                            {name}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {cfgTab === 'tiempo' && (
                  <div className="report-time-grid">
                    <div className="report-cfg-stack">
                      <span className="cfg-label">Años (elige 1 o varios, incluso no consecutivos)</span>
                      <div className="quick-picks">
                        {[
                          { label: 'Todos', min: '' as const, max: '' as const },
                          { label: 'Solo 2025', min: 2025, max: 2025 },
                          { label: '2023–2025', min: 2023, max: 2025 },
                          { label: '2021–2025', min: 2021, max: 2025 },
                          { label: '2010–2020', min: 2010, max: 2020 },
                        ].map(p => (
                          <button key={p.label} type="button" className="eq-pill"
                            aria-pressed={!filters.years.length && filters.yearMin === p.min && filters.yearMax === p.max}
                            onClick={() => onUpdateFilters({ years: [], yearMin: p.min, yearMax: p.max, dateFrom: '', dateTo: '' })}>
                            {p.label}
                          </button>
                        ))}
                      </div>
                      <div className="report-year-grid">
                        {dataset.availableYears.map(y => (
                          <button key={y} type="button" className="eq-pill"
                            aria-pressed={filters.years.includes(y)}
                            onClick={() => toggleYear(y)}>
                            {y}
                          </button>
                        ))}
                      </div>
                      <div className="year-inputs">
                        <label>Desde año
                          <select value={filters.yearMin} onChange={e => onUpdateFilters({ years: [], yearMin: e.target.value ? Number(e.target.value) : '' })}>
                            <option value="">Inicio ({dataset.minYear})</option>
                            {dataset.availableYears.map(y => <option key={y} value={y}>{y}</option>)}
                          </select>
                        </label>
                        <label>Hasta año
                          <select value={filters.yearMax} onChange={e => onUpdateFilters({ years: [], yearMax: e.target.value ? Number(e.target.value) : '' })}>
                            <option value="">Fin ({dataset.maxYear})</option>
                            {dataset.availableYears.map(y => <option key={y} value={y}>{y}</option>)}
                          </select>
                        </label>
                      </div>
                    </div>

                    <div className="report-cfg-stack">
                      <span className="cfg-label">Meses ({filters.months.length ? `${filters.months.length} elegidos` : 'todos'})</span>
                      <div className="month-grid">
                        {MONTH_NAMES.map((name, i) => (
                          <button key={name} type="button" className="eq-pill month-pill"
                            aria-pressed={filters.months.includes(i + 1)}
                            onClick={() => toggleMonth(i + 1)}>
                            {name}
                          </button>
                        ))}
                      </div>
                      <div className="quick-picks">
                        <button type="button" className="text-button" onClick={() => onUpdateFilters({ months: [1, 2, 3, 4, 5, 6] })}>1er sem.</button>
                        <button type="button" className="text-button" onClick={() => onUpdateFilters({ months: [7, 8, 9, 10, 11, 12] })}>2do sem.</button>
                        <button type="button" className="text-button" onClick={() => onUpdateFilters({ months: [] })}>Todos</button>
                      </div>
                      <span className="cfg-label" style={{ marginTop: '4px' }}>Rango exacto de fechas</span>
                      <div className="year-inputs">
                        <label>Fecha desde
                          <input type="date" value={filters.dateFrom} onChange={e => onUpdateFilters({ dateFrom: e.target.value })} />
                        </label>
                        <label>Fecha hasta
                          <input type="date" value={filters.dateTo} onChange={e => onUpdateFilters({ dateTo: e.target.value })} />
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {cfgTab === 'variables' && (
                  <div className="report-cfg-stack">
                    <div>
                      <div className="cfg-label-row">
                        <span className="cfg-label">A) Enfocar el análisis del reporte en variables específicas ({focusVars.length ? `${focusVars.length} elegidas` : 'todas'})</span>
                        {focusVars.length > 0 && (
                          <button type="button" className="text-button" onClick={() => setFocusVars([])}>
                            Analizar todas
                          </button>
                        )}
                      </div>
                      <div className="report-var-grid">
                        {NUMERIC_KEYS.map(k => (
                          <button key={k} type="button" className="eq-pill"
                            aria-pressed={focusVars.includes(k)}
                            onClick={() => toggleFocusVar(k)}>
                            {NUMERIC_META[k].shortLabel}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="report-rule-box">
                      <span className="cfg-label">B) Filtrar filas por valor mínimo o máximo de una variable</span>
                      <div className="var-rule-row">
                        <select value={ruleKey} onChange={e => setRuleKey(e.target.value as NumericKey)} aria-label="Variable a filtrar">
                          {NUMERIC_KEYS.map(k => <option key={k} value={k}>{NUMERIC_META[k].label} ({NUMERIC_META[k].unit})</option>)}
                        </select>
                        <input type="number" step="any" placeholder="Mínimo" value={ruleMin} onChange={e => setRuleMin(e.target.value)} aria-label="Valor mínimo" />
                        <input type="number" step="any" placeholder="Máximo" value={ruleMax} onChange={e => setRuleMax(e.target.value)} aria-label="Valor máximo" />
                        <label className="rule-check"><input type="checkbox" checked={ruleRequire} onChange={e => setRuleRequire(e.target.checked)} /> Con dato</label>
                        <button type="button" className="button small" onClick={addVariableRule}>
                          <Plus size={14} aria-hidden="true" /> Añadir regla
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {cfgTab === 'limpieza' && (
                  <div className="report-cfg-stack">
                    <div>
                      <span className="cfg-label">Depuración y recorte de atípicos</span>
                      <div className="clean-buttons" style={{ marginTop: '5px' }}>
                        <button type="button" className="clean-pill" aria-pressed={isRaw}
                          onClick={() => onUpdateCleaning({
                            dropEmptyMeta: false, dropImpossible: false, dropChemInconsistent: false,
                            onlyNormalNotes: false, excludeStandby: false, outlierMode: 'none',
                          })}>
                          Crudo
                        </button>
                        <button type="button" className="clean-pill" aria-pressed={isSinImp}
                          onClick={() => onUpdateCleaning(DEFAULT_CLEANING)}>
                          Sin imposibles
                        </button>
                        {OUTLIER_MODES.slice(1).map(m => (
                          <button key={m.id} type="button" className="clean-pill"
                            aria-pressed={cleaning.outlierMode === m.id}
                            onClick={() => onUpdateCleaning({ outlierMode: cleaning.outlierMode === m.id ? 'none' : m.id, dropImpossible: true })}>
                            {m.label}
                          </button>
                        ))}
                        <button type="button" className="clean-pill is-recommended" aria-pressed={isFullClean}
                          onClick={() => onUpdateCleaning({
                            dropEmptyMeta: true, dropImpossible: true, dropChemInconsistent: true,
                            onlyNormalNotes: true, excludeStandby: true, outlierMode: 'tukey15',
                          })}>
                          Limpieza completa
                        </button>
                      </div>
                    </div>

                    <div className="report-checks-row">
                      <label><input type="checkbox" checked={cleaning.excludeStandby}
                        onChange={e => onUpdateCleaning({ excludeStandby: e.target.checked })} /> Excluir reposo / stand-by</label>
                      <label><input type="checkbox" checked={cleaning.dropChemInconsistent}
                        onChange={e => onUpdateCleaning({ dropChemInconsistent: e.target.checked })} /> Quitar Alc. P &gt; M</label>
                      <label><input type="checkbox" checked={cleaning.onlyNormalNotes}
                        onChange={e => onUpdateCleaning({ onlyNormalNotes: e.target.checked })} /> Solo nota «normal»</label>
                      <label><input type="checkbox" checked={cleaning.dropImpossible}
                        onChange={e => onUpdateCleaning({ dropImpossible: e.target.checked })} /> Sin imposibles</label>
                    </div>

                    <div className="year-inputs">
                      <label>Estado operativo de la fila
                        <select value={filters.statusFilter} onChange={e => onUpdateFilters({ statusFilter: e.target.value as OperationalStatus | '' })}>
                          <option value="">Todos los estados</option>
                          {(['optimo', 'normal', 'alerta', 'pesimo', 'standby', 'sin_dato'] as OperationalStatus[]).map(st => (
                            <option key={st} value={st}>{STATUS_META[st].label}</option>
                          ))}
                        </select>
                      </label>
                      <label>Buscar en notas
                        <input type="text" placeholder="Ej: parada, stand by, purga…"
                          value={filters.noteSearch} onChange={e => onUpdateFilters({ noteSearch: e.target.value })} />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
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
                {report.scope.focusVars.length > 0 && (
                  <div><strong>Variables enfocadas:</strong> {report.scope.focusVarsLabel}</div>
                )}
                {author.trim() && <div><strong>Elaborado por:</strong> {author.trim()}</div>}
              </div>
            </header>

            {!report.scope.hasRows || report.scope.activeEvalRows === 0 ? (
              <section className="rp-section">
                <Empty message="No hay registros activos evaluables con esta combinación de filtros. Prueba restablecer o ampliar el año/equipo/variables." />
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: '10px' }}>
                  <button type="button" className="button small" onClick={handleResetAll}>
                    <RotateCcw size={14} aria-hidden="true" /> Restablecer todos los filtros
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
