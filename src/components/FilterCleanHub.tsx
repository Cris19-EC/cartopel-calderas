import { Calendar, Download, Filter, Plus, RotateCcw, ShieldCheck, SlidersHorizontal, X } from 'lucide-react'
import { useState } from 'react'
import { fmtInt } from '../analysis/format'
import { cleanModeLabel, DEFAULT_CLEANING, DEFAULT_FILTERS, MONTH_NAMES, NUMERIC_KEYS, NUMERIC_META, STATUS_META } from '../config'
import type { CleaningOptions, CleaningReport, ColumnarDataset, Filters, NumericKey, OperationalStatus, OutlierMode, VariableRule } from '../types'

interface FilterCleanHubProps {
  dataset: ColumnarDataset
  filters: Filters
  cleaning: CleaningOptions
  report: CleaningReport
  scopeLabel: string
  onUpdateFilters: (patch: Partial<Filters>) => void
  onResetFilters: () => void
  onUpdateCleaning: (patch: Partial<CleaningOptions>) => void
  onExportCsv: () => void
}

const OUTLIER_MODES: { id: OutlierMode; label: string; hint: string }[] = [
  { id: 'none', label: 'Sin recorte Tukey', hint: 'Conserva atípicos estadísticos' },
  { id: 'tukey15', label: 'Sin outliers 1,5×RIC', hint: 'Elimina atípicos moderados y extremos' },
  { id: 'tukey30', label: 'Sin extremos 3×RIC', hint: 'Solo quita valores muy extremos' },
  { id: 'p1p99', label: 'Recorte P1–P99', hint: 'Conserva el 98 % central' },
]

export function FilterCleanHub({
  dataset,
  filters,
  cleaning,
  report,
  scopeLabel,
  onUpdateFilters,
  onResetFilters,
  onUpdateCleaning,
  onExportCsv,
}: FilterCleanHubProps) {
  const [expanded, setExpanded] = useState(false)
  const [ruleKey, setRuleKey] = useState<NumericKey>('conductivity')
  const [ruleMin, setRuleMin] = useState('')
  const [ruleMax, setRuleMax] = useState('')
  const [ruleRequire, setRuleRequire] = useState(true)

  const validDestinos = dataset.destDict.filter(Boolean)
  const availableEquipos = filters.destinos.length
    ? Array.from(new Set(filters.destinos.flatMap(d => dataset.equiposByDestino[d] ?? []))).sort((a, b) => a.localeCompare(b, 'es-EC'))
    : Array.from(new Set(Object.values(dataset.equiposByDestino).flat())).sort((a, b) => a.localeCompare(b, 'es-EC'))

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

  const applyPresetRaw = () => onUpdateCleaning({
    dropEmptyMeta: false, dropImpossible: false, dropChemInconsistent: false, onlyNormalNotes: false, excludeStandby: false, outlierMode: 'none',
  })

  const applyPresetRecommended = () => onUpdateCleaning({
    dropEmptyMeta: true, dropImpossible: true, dropChemInconsistent: true, onlyNormalNotes: true, excludeStandby: true, outlierMode: 'tukey15',
  })

  const isDefaultFilters =
    filters.destinos.length === 1 && filters.destinos[0] === 'Calderas' &&
    !filters.equipos.length && !filters.years.length && filters.yearMin === '' && filters.yearMax === '' &&
    !filters.months.length && !filters.dateFrom && !filters.dateTo &&
    !filters.statusFilter && !filters.noteSearch.trim() && !filters.varRules.length

  const activeFilterCount =
    filters.equipos.length +
    (filters.years.length ? filters.years.length : (filters.yearMin !== '' || filters.yearMax !== '' ? 1 : 0)) +
    (filters.months.length ? 1 : 0) +
    (filters.dateFrom || filters.dateTo ? 1 : 0) +
    (filters.statusFilter ? 1 : 0) +
    (filters.noteSearch.trim() ? 1 : 0) +
    filters.varRules.length

  const totalRemovedCells =
    (cleaning.dropImpossible ? report.impossibleCells : 0) +
    (cleaning.outlierMode === 'tukey15' ? report.outlier15Cells
      : cleaning.outlierMode === 'tukey30' ? report.outlier30Cells
        : cleaning.outlierMode === 'p1p99' ? report.outlierP1P99Cells : 0)

  const formatRule = (r: VariableRule) => {
    const label = NUMERIC_META[r.key].shortLabel
    if (r.min !== '' && r.max !== '') return `${label}: ${r.min} a ${r.max}`
    if (r.min !== '') return `${label} ≥ ${r.min}`
    if (r.max !== '') return `${label} ≤ ${r.max}`
    return `${label}: con dato`
  }

  return <section className="card control-hub" aria-label="Segmentación y depuración de la base">
    <div className="hub-top">
      <div className="dest-pills" role="group" aria-label="Sistema o destino del agua">
        <button type="button" className="dest-pill" aria-pressed={!filters.destinos.length}
          onClick={() => onUpdateFilters({ destinos: [], equipos: [] })}>
          Toda la planta
        </button>
        {validDestinos.map(dest => (
          <button key={dest} type="button" className="dest-pill" aria-pressed={filters.destinos.includes(dest)}
            onClick={() => toggleDestino(dest)}>
            {dest === 'Alimentacion Caldera FONTANA' ? 'Alim. FONTANA'
              : dest === 'Alimentacion Calderas' ? 'Alim. Calderas'
                : dest === 'Condensados Cartopel/Ondutec' ? 'Condensados' : dest}
          </button>
        ))}
      </div>
      <div className="hub-stats">
        <span className="result-count"><strong>{fmtInt(report.afterRowRules)}</strong> de {fmtInt(dataset.n)} filas</span>
        <button type="button" className={`button small ${expanded ? '' : 'ghost'}`} aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>
          <Filter size={14} aria-hidden="true" />
          {expanded ? 'Ocultar segmentación' : `Segmentar${activeFilterCount ? ` (${activeFilterCount})` : ''}`}
        </button>
        <button type="button" className="button ghost small" onClick={onExportCsv} title="Descargar CSV filtrado y depurado">
          <Download size={14} aria-hidden="true" /> Exportar CSV
        </button>
      </div>
    </div>

    <div className="clean-strip" role="group" aria-label="Controles de depuración y eliminación de outliers">
      <span className="clean-strip-label"><ShieldCheck size={15} aria-hidden="true" /> Depuración:</span>
      <div className="clean-buttons">
        <button type="button" className="clean-pill"
          aria-pressed={!cleaning.dropImpossible && !cleaning.dropEmptyMeta && !cleaning.dropChemInconsistent && !cleaning.onlyNormalNotes && !cleaning.excludeStandby && cleaning.outlierMode === 'none'}
          onClick={applyPresetRaw}>
          Crudo
        </button>
        <button type="button" className="clean-pill"
          aria-pressed={cleaning.dropImpossible && cleaning.outlierMode === 'none' && !cleaning.dropChemInconsistent && !cleaning.onlyNormalNotes && !cleaning.excludeStandby}
          onClick={() => onUpdateCleaning(DEFAULT_CLEANING)}>
          Sin imposibles ({fmtInt(report.impossibleCells)})
        </button>
        {OUTLIER_MODES.slice(1).map(mode => (
          <button key={mode.id} type="button" className="clean-pill" title={mode.hint}
            aria-pressed={cleaning.outlierMode === mode.id}
            onClick={() => onUpdateCleaning({ outlierMode: cleaning.outlierMode === mode.id ? 'none' : mode.id, dropImpossible: true })}>
            {mode.label}
          </button>
        ))}
        <button type="button" className="clean-pill is-recommended" onClick={applyPresetRecommended}
          title="Aplica: sin vacíos, sin imposibles, sin P > M, solo nota normal, sin stand-by y recorte Tukey 1,5×RIC">
          Limpieza completa
        </button>
      </div>
      <div className="clean-toggles">
        <label><input type="checkbox" checked={cleaning.excludeStandby}
          onChange={e => onUpdateCleaning({ excludeStandby: e.target.checked })} />
          Excluir reposo / stand-by ({fmtInt(report.standbyRows)})
        </label>
        <label><input type="checkbox" checked={cleaning.dropChemInconsistent}
          onChange={e => onUpdateCleaning({ dropChemInconsistent: e.target.checked })} />
          Quitar Alc. P &gt; M ({fmtInt(report.chemInconsistentRows)})
        </label>
        <label><input type="checkbox" checked={cleaning.onlyNormalNotes}
          onChange={e => onUpdateCleaning({ onlyNormalNotes: e.target.checked })} />
          Solo nota «normal»
        </label>
        <label><input type="checkbox" checked={cleaning.dropImpossible}
          onChange={e => onUpdateCleaning({ dropImpossible: e.target.checked })} />
          Sin imposibles
        </label>
      </div>
    </div>

    <div className="hub-context">
      <span><strong>Alcance:</strong> {scopeLabel}</span>
      <span><strong>Reglas activas:</strong> {cleanModeLabel(cleaning)}{totalRemovedCells > 0 ? ` · ${fmtInt(totalRemovedCells)} celdas excluidas` : ''}</span>
      {!isDefaultFilters && <button type="button" className="text-button" onClick={onResetFilters}>
        <RotateCcw size={13} aria-hidden="true" /> Restaurar filtros
      </button>}
    </div>

    {/* Active variable rule & month chips always visible when applied */}
    {(filters.years.length > 0 || filters.months.length > 0 || filters.varRules.length > 0 || filters.dateFrom || filters.dateTo || filters.statusFilter || filters.equipos.length > 0) && (
      <div className="active-chip-row" aria-label="Segmentaciones activas">
        {filters.equipos.map(name => (
          <button key={`eq-${name}`} type="button" className="seg-chip" onClick={() => toggleEquipo(name)}>
            {name} <X size={12} aria-hidden="true" />
          </button>
        ))}
        {filters.years.map(y => (
          <button key={`y-${y}`} type="button" className="seg-chip" onClick={() => toggleYear(y)}>
            Año {y} <X size={12} aria-hidden="true" />
          </button>
        ))}
        {filters.months.map(m => (
          <button key={`m-${m}`} type="button" className="seg-chip" onClick={() => toggleMonth(m)}>
            {MONTH_NAMES[m - 1]} <X size={12} aria-hidden="true" />
          </button>
        ))}
        {(filters.dateFrom || filters.dateTo) && (
          <button type="button" className="seg-chip" onClick={() => onUpdateFilters({ dateFrom: '', dateTo: '' })}>
            Fechas: {filters.dateFrom || 'inicio'} → {filters.dateTo || 'fin'} <X size={12} aria-hidden="true" />
          </button>
        )}
        {filters.statusFilter && (
          <button type="button" className="seg-chip" onClick={() => onUpdateFilters({ statusFilter: '' })}>
            Estado: {STATUS_META[filters.statusFilter].label} <X size={12} aria-hidden="true" />
          </button>
        )}
        {filters.varRules.map(rule => (
          <button key={rule.id} type="button" className="seg-chip is-var" onClick={() => removeRule(rule.id)}>
            {formatRule(rule)} <X size={12} aria-hidden="true" />
          </button>
        ))}
      </div>
    )}

    {expanded && <div className="hub-drawer">
      <div className="seg-section">
        <div className="seg-head"><Calendar size={14} aria-hidden="true" /> <strong>Segmentación temporal (años, meses y fechas)</strong></div>
        <div className="seg-time-grid">
          <fieldset>
            <legend>Años ({filters.years.length ? `${filters.years.length} elegidos` : 'todos o rango'})</legend>
            <div className="quick-picks">
              {[
                { label: 'Todos', min: '' as const, max: '' as const },
                { label: '2025', min: 2025, max: 2025 },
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
            <div className="eq-pills year-pills-multi">
              {dataset.availableYears.map(y => (
                <button key={y} type="button" className="eq-pill"
                  aria-pressed={filters.years.includes(y)} onClick={() => toggleYear(y)}>
                  {y}
                </button>
              ))}
            </div>
            <div className="year-inputs">
              <label>Desde
                <select value={filters.yearMin} onChange={e => onUpdateFilters({ years: [], yearMin: e.target.value ? Number(e.target.value) : '' })}>
                  <option value="">Inicio ({dataset.minYear})</option>
                  {dataset.availableYears.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
              </label>
              <label>Hasta
                <select value={filters.yearMax} onChange={e => onUpdateFilters({ years: [], yearMax: e.target.value ? Number(e.target.value) : '' })}>
                  <option value="">Fin ({dataset.maxYear})</option>
                  {dataset.availableYears.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend>Meses ({filters.months.length ? `${filters.months.length} elegidos` : 'todos'})</legend>
            <div className="month-grid">
              {MONTH_NAMES.map((name, i) => (
                <button key={name} type="button" className="eq-pill month-pill"
                  aria-pressed={filters.months.includes(i + 1)} onClick={() => toggleMonth(i + 1)}>
                  {name}
                </button>
              ))}
            </div>
            <div className="quick-picks">
              <button type="button" className="text-button" onClick={() => onUpdateFilters({ months: [1, 2, 3, 4, 5, 6] })}>1er sem.</button>
              <button type="button" className="text-button" onClick={() => onUpdateFilters({ months: [7, 8, 9, 10, 11, 12] })}>2do sem.</button>
              <button type="button" className="text-button" onClick={() => onUpdateFilters({ months: [] })}>Todos</button>
            </div>
          </fieldset>

          <fieldset>
            <legend>Rango exacto de fechas</legend>
            <div className="year-inputs">
              <label>Fecha desde
                <input type="date" value={filters.dateFrom} onChange={e => onUpdateFilters({ dateFrom: e.target.value })} />
              </label>
              <label>Fecha hasta
                <input type="date" value={filters.dateTo} onChange={e => onUpdateFilters({ dateTo: e.target.value })} />
              </label>
            </div>
          </fieldset>
        </div>
      </div>

      <div className="drawer-grid">
        <fieldset className="drawer-wide">
          <legend><SlidersHorizontal size={13} aria-hidden="true" /> Equipos ({filters.equipos.length ? `${filters.equipos.length} elegidos` : 'todos'})</legend>
          <div className="eq-pills">
            {availableEquipos.map(name => (
              <button key={name} type="button" className="eq-pill" aria-pressed={filters.equipos.includes(name)}
                onClick={() => toggleEquipo(name)}>{name}</button>
            ))}
          </div>
          {filters.equipos.length > 0 && <button type="button" className="text-button" onClick={() => onUpdateFilters({ equipos: [] })}>Ver todos los equipos</button>}
        </fieldset>

        <fieldset>
          <legend>Estado operativo de la fila</legend>
          <select value={filters.statusFilter} onChange={e => onUpdateFilters({ statusFilter: e.target.value as OperationalStatus | '' })}>
            <option value="">Todos los estados</option>
            {(['optimo', 'normal', 'alerta', 'pesimo', 'standby', 'sin_dato'] as OperationalStatus[]).map(st => (
              <option key={st} value={st}>{STATUS_META[st].label}</option>
            ))}
          </select>
        </fieldset>

        <fieldset>
          <legend>Buscar en notas</legend>
          <input type="text" placeholder="Ej: parada, stand by, purga…" value={filters.noteSearch}
            onChange={e => onUpdateFilters({ noteSearch: e.target.value })} />
        </fieldset>

        <fieldset className="drawer-wide var-rule-builder">
          <legend>Segmentar por rangos de variables (ej: solo Conductividad ≥ 1000 o pH entre 10,5 y 11,8)</legend>
          <div className="var-rule-row">
            <select value={ruleKey} onChange={e => setRuleKey(e.target.value as NumericKey)} aria-label="Variable a segmentar">
              {NUMERIC_KEYS.map(k => <option key={k} value={k}>{NUMERIC_META[k].label} ({NUMERIC_META[k].unit})</option>)}
            </select>
            <input type="number" step="any" placeholder="Mínimo" value={ruleMin} onChange={e => setRuleMin(e.target.value)} aria-label="Valor mínimo" />
            <input type="number" step="any" placeholder="Máximo" value={ruleMax} onChange={e => setRuleMax(e.target.value)} aria-label="Valor máximo" />
            <label className="rule-check"><input type="checkbox" checked={ruleRequire} onChange={e => setRuleRequire(e.target.checked)} /> Con dato</label>
            <button type="button" className="button small" onClick={addVariableRule}>
              <Plus size={14} aria-hidden="true" /> Añadir regla
            </button>
          </div>
        </fieldset>
      </div>

      <div className="drawer-footer">
        <button type="button" className="button ghost small" onClick={() => onUpdateFilters({ ...DEFAULT_FILTERS })}>Restaurar solo Calderas</button>
        <button type="button" className="button ghost small" onClick={() => onUpdateFilters({ ...DEFAULT_FILTERS, destinos: [] })}>Ver toda la planta (111k)</button>
      </div>
    </div>}
  </section>
}
