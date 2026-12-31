import {
  Activity, BookOpen, ChartNoAxesColumn, Factory, Home, Printer, ShieldAlert, Table2, TrendingUp, Upload,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { describeFilterScope, evaluateDataset } from './analysis/cleaning'
import { fmtInt } from './analysis/format'
import { overallHealth, summarizeHealthByEquipment } from './analysis/health'
import { computePlantCircuitOverview } from './analysis/industrial'
import { BoilerHealthPanel } from './components/BoilerHealthPanel'
import { CleaningPanel } from './components/CleaningPanel'
import { DispersionPanel } from './components/DispersionPanel'
import { FilterCleanHub } from './components/FilterCleanHub'
import { GuidePanel, type RecipeId } from './components/GuidePanel'
import { OverviewPanel } from './components/OverviewPanel'
import { PlantOperationsPanel } from './components/PlantOperationsPanel'
import { QuickHelp } from './components/QuickHelp'
import { RecordsTable } from './components/RecordsTable'
import { RegressionPanel } from './components/RegressionPanel'
import { CARTOPEL_INFO, cleanModeLabel, DEFAULT_CLEANING, DEFAULT_FILTERS } from './config'
import { exportCleanedCsv, importUserFile, loadInitialDataset } from './data/loader'
import type { CleaningOptions, ColumnarDataset, Filters, NumericKey } from './types'

const TABS = [
  { id: 'resumen', label: 'Resumen', icon: Home },
  { id: 'operacion', label: 'Operación Planta', icon: Factory },
  { id: 'estado', label: 'Estado de calderas', icon: Activity },
  { id: 'depuracion', label: 'Depuración y outliers', icon: ShieldAlert },
  { id: 'dispersion', label: 'Dispersión y forma', icon: ChartNoAxesColumn },
  { id: 'estadisticas', label: 'Correlación y modelo', icon: TrendingUp },
  { id: 'registros', label: 'Registros', icon: Table2 },
  { id: 'guia', label: 'Guía y criterios', icon: BookOpen },
] as const

type TabId = (typeof TABS)[number]['id']

function tabFromHash(hash: string): TabId {
  const clean = hash.replace(/^#/, '').trim()
  return TABS.some(t => t.id === clean) ? (clean as TabId) : 'resumen'
}

export default function App() {
  const [initial, setInitial] = useState<ColumnarDataset | null>(null)
  const [dataset, setDataset] = useState<ColumnarDataset | null>(null)
  const [loadError, setLoadError] = useState('')
  const [uploadStatus, setUploadStatus] = useState({ active: false, message: '', error: false })
  const [tab, setTab] = useState<TabId>(() => tabFromHash(window.location.hash))
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS)
  const [cleaning, setCleaning] = useState<CleaningOptions>(DEFAULT_CLEANING)
  const [pair, setPair] = useState<[NumericKey, NumericKey]>(['conductivity', 'blowdowns'])
  const fileRef = useRef<HTMLInputElement>(null)
  const navRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const active = navRef.current?.querySelector<HTMLAnchorElement>('a[aria-current="page"]')
    active?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
  }, [tab])

  useEffect(() => {
    const controller = new AbortController()
    loadInitialDataset(controller.signal)
      .then(loaded => {
        if (controller.signal.aborted) return
        setInitial(loaded)
        setDataset(loaded)
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setLoadError(err instanceof Error ? err.message : 'No se pudo cargar la base de datos.')
        }
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const onHash = () => setTab(tabFromHash(window.location.hash))
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const navigate = (hash: string) => {
    const next = tabFromHash(hash)
    const normalized = `#${next}`
    if (window.location.hash !== normalized) window.history.pushState(null, '', normalized)
    setTab(next)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  const evaluation = useMemo(
    () => (dataset ? evaluateDataset(dataset, filters, cleaning) : null),
    [dataset, filters, cleaning],
  )

  const health = useMemo(
    () => (evaluation ? overallHealth(evaluation) : null),
    [evaluation],
  )

  const equipments = useMemo(
    () => (dataset && evaluation ? summarizeHealthByEquipment(dataset, evaluation, cleaning) : []),
    [dataset, evaluation, cleaning],
  )

  const circuitOverview = useMemo(
    () => (dataset ? computePlantCircuitOverview(dataset, filters, cleaning) : null),
    [dataset, filters, cleaning],
  )

  const scopeLabel = useMemo(
    () => (dataset ? describeFilterScope(filters, dataset.minYear, dataset.maxYear) : ''),
    [dataset, filters],
  )

  const updateFilters = (patch: Partial<Filters>) => setFilters(cur => ({ ...cur, ...patch }))
  const updateCleaning = (patch: Partial<CleaningOptions>) => setCleaning(cur => ({ ...cur, ...patch }))
  const resetFilters = () => setFilters(DEFAULT_FILTERS)

  const toggleEquipo = (name: string) => {
    setFilters(cur => ({
      ...cur,
      equipos: cur.equipos.includes(name) ? cur.equipos.filter(e => e !== name) : [...cur.equipos, name],
    }))
  }

  const handleExport = () => {
    if (!dataset || !evaluation) return
    exportCleanedCsv(dataset, evaluation.cleanIndices, cleaning, evaluation.boundsByVar, evaluation.dynamicStatus)
  }

  const handlePrint = () => {
    window.print()
  }

  const runRecipe = (recipe: RecipeId) => {
    if (recipe === 'industrial-audit') {
      setFilters(DEFAULT_FILTERS)
      setCleaning({ ...DEFAULT_CLEANING, dropImpossible: true, excludeStandby: true })
      navigate('#operacion')
    } else if (recipe === 'clean-impact') {
      setFilters(DEFAULT_FILTERS)
      setCleaning({
        dropEmptyMeta: true, dropImpossible: true, dropChemInconsistent: true,
        onlyNormalNotes: true, excludeStandby: true, outlierMode: 'tukey15',
      })
      navigate('#depuracion')
    } else if (recipe === 'year-2025') {
      setFilters({ ...DEFAULT_FILTERS, yearMin: 2025, yearMax: 2025 })
      setCleaning(DEFAULT_CLEANING)
      navigate('#estado')
    } else if (recipe === 'active-only') {
      setFilters(DEFAULT_FILTERS)
      setCleaning({ ...DEFAULT_CLEANING, excludeStandby: true })
      navigate('#estado')
    } else if (recipe === 'cond-blowdowns') {
      setFilters(DEFAULT_FILTERS)
      setCleaning(DEFAULT_CLEANING)
      setPair(['conductivity', 'blowdowns'])
      navigate('#estadisticas')
    } else if (recipe === 'alk-pm') {
      setFilters(DEFAULT_FILTERS)
      setCleaning({ ...DEFAULT_CLEANING, outlierMode: 'tukey15' })
      setPair(['alkP', 'alkM'])
      navigate('#estadisticas')
    }
  }

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploadStatus({ active: true, message: 'Procesando archivo…', error: false })
    try {
      const loaded = await importUserFile(file)
      setDataset(loaded)
      setFilters({ ...DEFAULT_FILTERS, destinos: loaded.destDict.includes('Calderas') ? ['Calderas'] : [] })
      setUploadStatus({ active: false, error: false, message: `Base actualizada: ${fmtInt(loaded.n)} registros cargados.` })
    } catch (err) {
      setUploadStatus({ active: false, error: true, message: err instanceof Error ? err.message : 'Error al leer el archivo.' })
    }
  }

  const logoSrc = `${import.meta.env.BASE_URL}assets/cartopel-logo.png`
  const logoWhiteSrc = `${import.meta.env.BASE_URL}assets/cartopel-logo-white.png`

  return <>
    <div className="corp-topbar">
      <div className="corp-topbar-inner">
        <span>{CARTOPEL_INFO.site} · {CARTOPEL_INFO.divisions}</span>
        <div className="corp-topbar-badges">
          <span className="corp-badge" title="Norma internacional de gestión de la calidad: procesos documentados, medición y mejora continua.">ISO 9001:2015</span>
          <span className="corp-badge" title="Business Alliance for Secure Commerce: certificación de seguridad en la cadena de suministro y exportaciones.">BASC V5-2017</span>
          <a href={CARTOPEL_INFO.website} target="_blank" rel="noreferrer">cartopel.com ↗</a>
        </div>
      </div>
    </div>

    <header className="app-header">
      <div className="header-inner">
        <a className="brand" href="#resumen" onClick={e => { e.preventDefault(); navigate('#resumen') }}>
          <img src={logoSrc} alt="Grupo CARTOPEL" className="brand-logo" />
          <span className="brand-divider" aria-hidden="true" />
          <span className="brand-text">
            <strong>Control de Calderas y Vapor</strong>
            <small>Ingeniería de Utilidades · Cuenca</small>
          </span>
        </a>
        <div className="header-actions">
          <input ref={fileRef} type="file" accept=".csv,.xlsx" hidden onChange={handleUpload} />
          <button type="button" className="button ghost small" onClick={handlePrint}>
            <Printer size={15} aria-hidden="true" /> Reporte PDF
          </button>
          {initial && dataset !== initial && (
            <button type="button" className="button ghost small" onClick={() => {
              setDataset(initial)
              setFilters(DEFAULT_FILTERS)
              setUploadStatus({ active: false, error: false, message: 'Base original restaurada.' })
            }}>Restaurar base</button>
          )}
          <button type="button" className="button ghost small import-btn" onClick={() => fileRef.current?.click()} disabled={uploadStatus.active}>
            <Upload size={15} aria-hidden="true" /> {uploadStatus.active ? 'Cargando…' : 'Cargar CSV / Excel'}
          </button>
        </div>
      </div>
    </header>

    <div className="subnav-bar">
      <nav ref={navRef} className="subnav" aria-label="Secciones del análisis">
        {TABS.map(({ id, label, icon: Icon }) => (
          <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}
            onClick={e => { e.preventDefault(); navigate(`#${id}`) }}>
            <Icon size={16} aria-hidden="true" />
            <span>{label}</span>
          </a>
        ))}
      </nav>
    </div>

    <main id="contenido" className="dashboard">
      <div className="print-report-header" aria-hidden="true">
        <img src={logoSrc} alt="Grupo CARTOPEL" />
        <div className="print-report-meta">
          <strong>Reporte Operativo y Estadístico de Calderas</strong><br />
          {CARTOPEL_INFO.site} · {CARTOPEL_INFO.certifications}<br />
          Emitido: {new Date().toLocaleDateString('es-EC')} · Filtro: {scopeLabel || 'General'}<br />
          Depuración: {cleanModeLabel(cleaning)}
        </div>
      </div>

      {uploadStatus.message && (
        <div className={`file-status${uploadStatus.error ? ' is-error' : ''}`} role={uploadStatus.error ? 'alert' : 'status'}>
          {uploadStatus.message}
        </div>
      )}

      {!dataset || !evaluation || !health || !circuitOverview ? (
        <div className="card loading-card" role={loadError ? 'alert' : 'status'}>
          {loadError || 'Cargando 111.543 registros fisicoquímicos de calderas…'}
        </div>
      ) : <>
        <FilterCleanHub
          dataset={dataset}
          filters={filters}
          cleaning={cleaning}
          report={evaluation.report}
          scopeLabel={scopeLabel}
          onUpdateFilters={updateFilters}
          onResetFilters={resetFilters}
          onUpdateCleaning={updateCleaning}
          onExportCsv={handleExport}
        />

        {tab === 'resumen' && (
          <OverviewPanel
            dataset={dataset}
            evaluation={evaluation}
            health={health}
            equipments={equipments}
            circuitOverview={circuitOverview}
            filters={filters}
            cleaning={cleaning}
            scopeLabel={scopeLabel}
            onSelectEquipo={name => { updateFilters({ equipos: [name] }); navigate('#estado') }}
            onFilterDestinos={destinos => updateFilters({ destinos, equipos: [] })}
            onQuickClean={() => updateCleaning({
              dropEmptyMeta: true, dropImpossible: true, dropChemInconsistent: true, onlyNormalNotes: true, excludeStandby: true, outlierMode: 'tukey15',
            })}
            onPrint={handlePrint}
            onNavigate={navigate}
          />
        )}

        {tab === 'operacion' && (
          <PlantOperationsPanel
            dataset={dataset}
            evaluation={evaluation}
            filters={filters}
            cleaning={cleaning}
            scopeLabel={scopeLabel}
            onNavigate={navigate}
          />
        )}

        {tab === 'estado' && (
          <BoilerHealthPanel
            dataset={dataset}
            evaluation={evaluation}
            cleaning={cleaning}
            scopeLabel={scopeLabel}
            onToggleEquipo={toggleEquipo}
            onNavigate={navigate}
          />
        )}

        {tab === 'depuracion' && (
          <CleaningPanel
            evaluation={evaluation}
            cleaning={cleaning}
            onUpdateCleaning={updateCleaning}
            onExportCsv={handleExport}
            onNavigate={navigate}
          />
        )}

        {tab === 'dispersion' && (
          <DispersionPanel
            dataset={dataset}
            evaluation={evaluation}
            cleaning={cleaning}
            scopeLabel={scopeLabel}
            xKey={pair[0]}
            yKey={pair[1]}
            onChangePair={(x, y) => setPair([x, y])}
            onNavigate={navigate}
          />
        )}

        {tab === 'estadisticas' && (
          <RegressionPanel
            dataset={dataset}
            evaluation={evaluation}
            filters={filters}
            cleaning={cleaning}
            scopeLabel={scopeLabel}
            xKey={pair[0]}
            yKey={pair[1]}
            onChangePair={(x, y) => setPair([x, y])}
            onApplyModel={(c, x, y) => { setCleaning(c); setPair([x, y]) }}
            onNavigate={navigate}
          />
        )}

        {tab === 'registros' && (
          <RecordsTable
            dataset={dataset}
            evaluation={evaluation}
            cleaning={cleaning}
            scopeLabel={scopeLabel}
            onExportCsv={handleExport}
          />
        )}

        {tab === 'guia' && (
          <GuidePanel onNavigate={navigate} onRunRecipe={runRecipe} />
        )}
      </>}
    </main>

    <QuickHelp tab={tab} onOpenGuide={() => navigate('#guia')} />

    <footer className="app-footer">
      <div>
        <div className="footer-brand">
          <img src={logoWhiteSrc} alt="Grupo CARTOPEL" className="footer-logo" />
          <div className="footer-meta">
            <strong>{CARTOPEL_INFO.legalName}</strong>
            <span>{CARTOPEL_INFO.address} · {CARTOPEL_INFO.site} · {CARTOPEL_INFO.certifications}</span>
            <span>{dataset ? `${dataset.source} · ${fmtInt(dataset.n)} registros (${dataset.minYear}–${dataset.maxYear})` : 'Análisis industrial de calderas y vapor'}</span>
          </div>
        </div>
        <div className="footer-links">
          <a href={CARTOPEL_INFO.website} target="_blank" rel="noreferrer">cartopel.com ↗</a>
          <a href="#resumen" onClick={e => { e.preventDefault(); navigate('#resumen') }}>Volver al inicio ↑</a>
        </div>
      </div>
    </footer>
  </>
}
