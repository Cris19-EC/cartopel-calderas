import {
  Activity, AlertTriangle, ArrowRight, Droplets, Factory, Gauge, ShieldCheck, Wrench,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  buildOperationalPlaybook,
  computeCondensateMonitor,
  computeCyclesOfConcentration,
  computeSpcControl,
  type FeedReferenceMode,
  type SpcPoint,
} from '../analysis/industrial'
import { fmtInt, fmtNum, fmtPct, fmtStat } from '../analysis/format'
import type { EvaluationResult } from '../analysis/cleaning'
import { NUMERIC_META } from '../config'
import type { CleaningOptions, ColumnarDataset, Filters, NumericKey } from '../types'
import { DataTable, Empty, SectionTitle } from './common'

type OpSubTab = 'coc' | 'condensados' | 'spc'

interface PlantOperationsPanelProps {
  dataset: ColumnarDataset
  evaluation: EvaluationResult
  filters: Filters
  cleaning: CleaningOptions
  scopeLabel: string
  onNavigate: (hash: string) => void
}

const FEED_MODES: { value: FeedReferenceMode; label: string }[] = [
  { value: 'auto', label: 'Automático por tren (Fontana → Desaerador · Resto → TQ Pulmón / Make UP)' },
  { value: 'tq_pulmon', label: 'TQ Pulmón' },
  { value: 'tq_makeup', label: 'TQ Make UP' },
  { value: 'desaerador', label: 'Desaerador (Fontana)' },
  { value: 'h2o_filtrada', label: 'H2O filtrada' },
]

const SPC_PARAMS: NumericKey[] = [
  'ph', 'conductivity', 'alkOH', 'alkM', 'hardness', 'silica', 'sulfite', 'iron', 'blowdowns',
]

export function PlantOperationsPanel({
  dataset, evaluation, filters, cleaning, scopeLabel, onNavigate,
}: PlantOperationsPanelProps) {
  const [subTab, setSubTab] = useState<OpSubTab>('coc')
  const [feedMode, setFeedMode] = useState<FeedReferenceMode>('auto')
  const [spcEquipo, setSpcEquipo] = useState<string>('ALL')
  const [spcKey, setSpcKey] = useState<NumericKey>('conductivity')
  const [hoverPoint, setHoverPoint] = useState<SpcPoint | null>(null)

  // Savings calculator state
  const [steamTonsDay, setSteamTonsDay] = useState<number>(120)
  const [fuelUsdGal, setFuelUsdGal] = useState<number>(2.4)
  const [targetCoC, setTargetCoC] = useState<number>(12)
  const [customCurCoC, setCustomCurCoC] = useState<number | ''>('')

  const coc = useMemo(
    () => computeCyclesOfConcentration(dataset, filters, cleaning, feedMode),
    [dataset, filters, cleaning, feedMode],
  )

  const condensates = useMemo(
    () => computeCondensateMonitor(dataset, filters, cleaning),
    [dataset, filters, cleaning],
  )

  const availableSpcEquipos = useMemo(() => {
    const set = new Set<string>()
    for (let i = 0; i < evaluation.cleanIndices.length; i++) {
      const idx = evaluation.cleanIndices[i]
      const name = dataset.eqDict[dataset.eq[idx]]
      if (name) set.add(name)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es-EC'))
  }, [dataset, evaluation])

  useEffect(() => {
    if (spcEquipo !== 'ALL' && !availableSpcEquipos.includes(spcEquipo)) {
      setSpcEquipo('ALL')
    }
  }, [availableSpcEquipos, spcEquipo])

  const spc = useMemo(
    () => computeSpcControl(dataset, evaluation, cleaning, spcEquipo, spcKey),
    [dataset, evaluation, cleaning, spcEquipo, spcKey],
  )

  useEffect(() => {
    setHoverPoint(null)
  }, [spcEquipo, spcKey, scopeLabel])

  const playbook = useMemo(
    () => buildOperationalPlaybook(dataset, evaluation, coc, condensates),
    [dataset, evaluation, coc, condensates],
  )

  const effectiveCurCoC = customCurCoC === '' ? (coc.medianCoC ?? 8) : Number(customCurCoC)
  const savings = useMemo(() => {
    const cCur = Math.max(1.5, Number.isFinite(effectiveCurCoC) ? effectiveCurCoC : 8)
    const cTgt = Math.max(cCur, Number.isFinite(targetCoC) ? targetCoC : 12)
    const steam = Math.max(0, Number.isFinite(steamTonsDay) ? steamTonsDay : 0)
    const price = Math.max(0, Number.isFinite(fuelUsdGal) ? fuelUsdGal : 0)
    const curBdPct = 100 / (cCur - 1)
    const tgtBdPct = 100 / (cTgt - 1)
    const steamAnnual = steam * 365
    const waterSavedM3 = Math.max(0, steamAnnual * (1 / (cCur - 1) - 1 / (cTgt - 1)))
    // ~115 kcal/kg sensible heat diff (175°C sat vs 60°C feed) / (36,000 kcal/gal * 0.82 eff) ≈ 3.9 gal/m³
    const fuelSavedGal = waterSavedM3 * 3.9
    const usdSaved = fuelSavedGal * price
    return { cCur, cTgt, curBdPct, tgtBdPct, waterSavedM3, fuelSavedGal, usdSaved }
  }, [effectiveCurCoC, targetCoC, steamTonsDay, fuelUsdGal])

  const highCondLineCount = condensates.lines.filter(l => l.riskLevel === 'contaminado').length

  return <section className="operacion-section" aria-labelledby="operacion-title">
    <SectionTitle
      id="operacion-title"
      eyebrow="Ingeniería de Utilidades · Grupo CARTOPEL Cuenca"
      title="Operación de Planta: CoC, Condensados y Control SPC"
      description={`Herramientas prácticas para supervisores y operadores en ${scopeLabel}. Evalúa eficiencia de purgas, recuperación de condensados Cartopel/Ondutec, estabilidad estadística X̄ ± 3σ y protocolos de turno ISO 9001:2015.`}
    />

    <div className="ind-subtabs" role="group" aria-label="Herramientas de operación industrial">
      <button type="button" aria-pressed={subTab === 'coc'} onClick={() => setSubTab('coc')}>
        <Gauge size={15} aria-hidden="true" /> Ciclos de Concentración y Ahorro
      </button>
      <button type="button" aria-pressed={subTab === 'condensados'} onClick={() => setSubTab('condensados')}>
        <Droplets size={15} aria-hidden="true" /> Retorno de Condensados (Cartopel / Ondutec)
      </button>
      <button type="button" aria-pressed={subTab === 'spc'} onClick={() => setSubTab('spc')}>
        <Activity size={15} aria-hidden="true" /> Control SPC (X̄ ± 3σ) y Protocolos SOP
      </button>
    </div>

    {subTab === 'coc' && <>
      <div className="card" style={{ padding: '12px 15px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
        <label className="compact-select">
          <span>Agua de alimentación de referencia:</span>
          <select value={feedMode} onChange={e => setFeedMode(e.target.value as FeedReferenceMode)}>
            {FEED_MODES.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </label>
        <span className="muted-tag">{fmtInt(coc.matchedPairs)} pares diarios emparejados</span>
      </div>

      <div className="kpi-grid">
        <article className="card kpi">
          <div className="kpi-caption"><span className="icon-tile mint"><Gauge size={17} aria-hidden="true" /></span><h2>Mediana CoC de planta</h2></div>
          <strong>{coc.medianCoC !== null ? `${fmtNum(coc.medianCoC)}×` : '—'}</strong>
          <p>Meta industrial recomendada: 6× a 15× (media: {coc.meanCoC !== null ? `${fmtNum(coc.meanCoC)}×` : '—'}).</p>
        </article>
        <article className="card kpi">
          <div className="kpi-caption"><span className="icon-tile kraft"><Droplets size={17} aria-hidden="true" /></span><h2>% Purga estimado</h2></div>
          <strong>{coc.estBlowdownPct !== null ? `${fmtNum(coc.estBlowdownPct)} %` : '—'}</strong>
          <p>Balance de masa: 100 / (CoC − 1) sobre vapor generado.</p>
        </article>
        <article className="card kpi">
          <div className="kpi-caption"><span className="icon-tile sky"><Factory size={17} aria-hidden="true" /></span><h2>Operación en sobrepurga</h2></div>
          <strong>{fmtPct(coc.matchedPairs > 0 ? coc.pctLowCoC : null)}</strong>
          <p>Pares con CoC &lt; 6× · Óptimo (6–15×): {fmtPct(coc.matchedPairs > 0 ? coc.pctOptCoC : null)}.</p>
        </article>
        <article className="card kpi">
          <div className="kpi-caption"><span className="icon-tile sun"><AlertTriangle size={17} aria-hidden="true" /></span><h2>Ahorro anual potencial</h2></div>
          <strong>US$ {fmtInt(savings.usdSaved)}</strong>
          <p>Subiendo de {fmtNum(savings.cCur)}× a {fmtNum(savings.cTgt)}× ({fmtInt(savings.waterSavedM3)} m³/año).</p>
        </article>
      </div>

      {coc.matchedPairs === 0 ? (
        <article className="card"><Empty message="No hay pares diarios coincidentes entre Calderas y el punto de alimentación en este filtro temporal. Prueba ampliar el rango de años o cambiar el punto de alimentación." /></article>
      ) : (
        <div className="coc-grid">
          <article className="card chart-card">
            <figcaption>
              <h3>Ciclos de Concentración (CoC) por caldera</h3>
              <p>Barra verde: operación balanceada (6×–15×). Debajo de 6× hay sobrepurga térmica; encima de 15× revise sílice y espumamiento.</p>
            </figcaption>
            <CoCBarChart rows={coc.byBoiler} />
            <DataTable
              label="Resumen de CoC por caldera"
              keyOfRow={r => r.equipo}
              rows={coc.byBoiler}
              columns={[
                { label: 'Caldera', render: r => <strong>{r.equipo}</strong> },
                { label: 'Pares', render: r => fmtInt(r.n), align: 'right' },
                { label: 'CoC Med.', render: r => <strong>{fmtNum(r.medianCoC)}×</strong>, align: 'right' },
                { label: 'RIC (P25–P75)', render: r => `${fmtNum(r.p25)}–${fmtNum(r.p75)}`, align: 'right' },
                { label: '% Purga est.', render: r => `${fmtNum(r.estBlowdownPct)} %`, align: 'right' },
                { label: 'Estado', render: r => <span className={`risk-badge is-${r.status}`}>{r.status === 'sobrepurga' ? 'Sobrepurga' : r.status === 'optimo' ? 'Óptimo' : 'Alto CoC'}</span> },
              ]}
            />
          </article>

          <div style={{ display: 'grid', gap: '14px' }}>
            <div className="savings-box">
              <div>
                <span className="eyebrow">Simulador económico de planta</span>
                <h3 style={{ fontSize: '17px', color: 'var(--forest-h1)', marginTop: '2px' }}>Calculadora de Ahorro en Purgas</h3>
              </div>
              <div className="savings-inputs">
                <label>
                  <span>Generación de vapor (t/día)</span>
                  <input type="number" min={1} step={5} value={steamTonsDay}
                    onChange={e => setSteamTonsDay(Number(e.target.value))} />
                </label>
                <label>
                  <span>Combustible (USD / gal)</span>
                  <input type="number" min={0} step={0.1} value={fuelUsdGal}
                    onChange={e => setFuelUsdGal(Number(e.target.value))} />
                </label>
                <label>
                  <span>CoC actual (auto: {coc.medianCoC ? fmtNum(coc.medianCoC) : '8'}×)</span>
                  <input type="number" min={1.5} max={50} step={0.5}
                    placeholder={coc.medianCoC ? coc.medianCoC.toFixed(1) : '8'}
                    value={customCurCoC}
                    onChange={e => setCustomCurCoC(e.target.value === '' ? '' : Number(e.target.value))} />
                </label>
                <label>
                  <span>CoC objetivo (meta)</span>
                  <input type="number" min={2} max={40} step={0.5} value={targetCoC}
                    onChange={e => setTargetCoC(Number(e.target.value))} />
                </label>
              </div>
              <div className="savings-results">
                <div>
                  <span>Agua ahorrada</span>
                  <strong>{fmtInt(savings.waterSavedM3)}</strong>
                  <small>m³ / año</small>
                </div>
                <div>
                  <span>Combustible</span>
                  <strong>{fmtInt(savings.fuelSavedGal)}</strong>
                  <small>gal / año</small>
                </div>
                <div>
                  <span>Ahorro anual</span>
                  <strong>US$ {fmtInt(savings.usdSaved)}</strong>
                  <small>{fmtNum(savings.curBdPct)}% → {fmtNum(savings.tgtBdPct)}% purga</small>
                </div>
              </div>
              <p className="savings-note">
                <strong>Fórmula transparente:</strong> ΔAgua = Vapor anual × [1/(CoCₐ−1) − 1/(CoCₒ−1)]. Energía térmica estimada en <strong>3,9 gal combustible/m³ de purga</strong> (calor sensible ~115 kcal/kg entre agua saturada y alimentación a 60 °C, eficiencia caldera 82 %, sin recuperador flash). Valores referenciales; valide con sílice máxima admisible.
              </p>
            </div>

            <article className="card chart-card">
              <figcaption>
                <h3>Evolución {coc.periodMode === 'month' ? `mensual (${coc.periodYear})` : 'anual'} de CoC</h3>
                <p>Mediana de ciclos de concentración en el tiempo con franja objetivo 6×–15×.</p>
              </figcaption>
              <CoCTrendChart points={coc.series} />
            </article>
          </div>
        </div>
      )}
    </>}

    {subTab === 'condensados' && <>
      <div className="kpi-grid">
        <article className="card kpi">
          <div className="kpi-caption"><span className="icon-tile mint"><Droplets size={17} aria-hidden="true" /></span><h2>Pureza recuperable</h2></div>
          <strong>{fmtPct(condensates.condN > 0 ? condensates.purityPct : null)}</strong>
          <p>Lecturas con conductividad ≤ 60 µS/cm y dureza ≤ 1 ppm.</p>
        </article>
        <article className="card kpi">
          <div className="kpi-caption"><span className="icon-tile sky"><ShieldCheck size={17} aria-hidden="true" /></span><h2>Líneas limpias</h2></div>
          <strong>{condensates.cleanLines} / {condensates.totalLines}</strong>
          <p>{highCondLineCount} {highCondLineCount === 1 ? 'línea crítica' : 'líneas críticas'} con arrastre recurrente.</p>
        </article>
        <article className="card kpi">
          <div className="kpi-caption"><span className="icon-tile rose"><AlertTriangle size={17} aria-hidden="true" /></span><h2>Arrastre &gt; 120 µS/cm</h2></div>
          <strong>{fmtInt(condensates.over120)}</strong>
          <p>Eventos severos de contaminación o cruce de muestreo.</p>
        </article>
        <article className="card kpi">
          <div className="kpi-caption"><span className="icon-tile sun"><Wrench size={17} aria-hidden="true" /></span><h2>Alertas ácidas / Fe</h2></div>
          <strong>{fmtInt(condensates.acidOrIronAlerts)}</strong>
          <p>Lecturas con pH &lt; 7,5 o hierro &gt; 0,10 ppm.</p>
        </article>
      </div>

      {condensates.group1Anomaly.detected && (
        <div className="anomaly-banner" role="alert">
          <div>
            <h4><AlertTriangle size={17} aria-hidden="true" /> Auditoría de calidad detectada en 1ER. GRUPO</h4>
            <p>
              Se encontraron <strong>{fmtInt(condensates.group1Anomaly.count)}</strong> registros en <code>1ER. GRUPO</code>
              ({condensates.group1Anomaly.years[0]}–{condensates.group1Anomaly.years.at(-1)}) con conductividad promedio de{' '}
              <strong>{fmtNum(condensates.group1Anomaly.avgCond)} µS/cm</strong> (&gt; 120 µS/cm) y <strong>alcalinidad M registrada</strong>,
              firma típica de agua de caldera interna (no condensado puro).
              {condensates.group1Anomaly.clean2025Count > 0 && (
                <> En 2025 ({fmtInt(condensates.group1Anomaly.clean2025Count)} lecturas) volvió a mediana limpia de <strong>{fmtNum(condensates.group1Anomaly.clean2025Median)} µS/cm</strong>.</>
              )}
              {' '}Verifique en laboratorio si corresponde a un desvío/arrastre real o a etiquetas desplazadas en el registro histórico.
            </p>
          </div>
          <span className="risk-badge is-vigilar">Revisar trazabilidad</span>
        </div>
      )}

      <div className="charts-grid">
        <article className="card chart-card">
          <figcaption>
            <h3>Pureza de retorno por grupo secador / línea</h3>
            <p>Porcentaje de lecturas aptas para recuperar directamente al desaerador (conductividad ≤ 60 µS/cm, dureza ≤ 1 ppm).</p>
          </figcaption>
          <CondensateBarChart lines={condensates.lines} />
        </article>
        <article className="card overview-card">
          <div className="overview-title">
            <h3>Tabla semáforo de recuperación</h3>
            <span className="muted-tag">{fmtInt(condensates.totalRows)} filas en condensados</span>
          </div>
          <DataTable
            label="Estado de líneas de condensado Cartopel y Ondutec"
            keyOfRow={r => r.line}
            rows={condensates.lines}
            columns={[
              { label: 'Línea / Grupo', render: r => <strong>{r.line}</strong> },
              { label: 'n Cond.', render: r => fmtInt(r.condN), align: 'right' },
              { label: 'Med. µS/cm', render: r => fmtNum(r.medianCond), align: 'right' },
              { label: '% Pureza', render: r => <strong>{fmtPct(r.condN > 0 ? r.purityPct : null)}</strong>, align: 'right' },
              { label: '> 120', render: r => fmtInt(r.over120), align: 'right' },
              { label: 'pH Med.', render: r => fmtNum(r.medianPh), align: 'right' },
              { label: 'Fe > 0,1', render: r => r.ironN > 0 ? `${r.ironHits}/${r.ironN}` : '—', align: 'right' },
              { label: 'Decisión', render: r => <span className={`risk-badge is-${r.riskLevel}`}>{r.decision}</span> },
            ]}
          />
        </article>
      </div>
    </>}

    {subTab === 'spc' && <>
      <article className="card spc-chart-card">
        <div className="spc-toolbar">
          <div>
            <span className="eyebrow">Control Estadístico de Procesos · Carta X̄ ± 3σ</span>
            <h3>Estabilidad temporal y capacidad frente a norma ASME / ABMA</h3>
          </div>
          <div className="inline-controls">
            <label className="compact-select">
              <span>Equipo:</span>
              <select value={spcEquipo} onChange={e => setSpcEquipo(e.target.value)}>
                <option value="ALL">Todos los equipos activos</option>
                {availableSpcEquipos.map(eq => <option key={eq} value={eq}>{eq}</option>)}
              </select>
            </label>
            <label className="compact-select">
              <span>Parámetro:</span>
              <select value={spcKey} onChange={e => setSpcKey(e.target.value as NumericKey)}>
                {SPC_PARAMS.map(k => <option key={k} value={k}>{NUMERIC_META[k].label}</option>)}
              </select>
            </label>
          </div>
        </div>

        <div className="spc-kpi-row">
          <div>
            <span>Media (X̄) · s ({fmtInt(spc.n)} lect.)</span>
            <strong>{spc.mean !== null ? `${fmtStat(spc.mean)} ± ${fmtStat(spc.sd)}` : '—'}</strong>
          </div>
          <div>
            <span>Límites de control (X̄ ± 3s)</span>
            <strong>{spc.lcl !== null && spc.ucl !== null ? `${fmtNum(spc.lcl)} – ${fmtNum(spc.ucl)}` : '—'}</strong>
          </div>
          <div>
            <span>Cp {spc.isOneSided ? '(unilateral LSE)' : '(bilateral)'}</span>
            <strong>{spc.isOneSided ? 'N/A (0 ideal)' : spc.cp !== null ? fmtNum(spc.cp) : '—'}</strong>
          </div>
          <div>
            <span>Cpk vs. norma Normal</span>
            <strong>
              {spc.cpk !== null ? fmtNum(spc.cpk) : '—'}{' '}
              <span className={`risk-badge is-${spc.capability}`}>
                {spc.capability === 'capaz' ? 'Capaz' : spc.capability === 'marginal' ? 'Marginal' : spc.capability === 'incapaz' ? 'Incapaz' : 'Sin spec'}
              </span>
            </strong>
          </div>
          <div>
            <span>Alertas de deriva</span>
            <strong>{spc.outControlPoints} fuera ±3s · {spc.driftDetected ? `Racha ${spc.maxRunSameSide}` : 'Sin racha ≥7'}</strong>
          </div>
        </div>

        {spc.points.length < 2 ? (
          <Empty message="Se necesitan al menos 2 periodos con 3 lecturas válidas cada uno para trazar la carta SPC." />
        ) : <>
          <SpcChart spc={spc} onHover={setHoverPoint} />
          <div className="spc-legend">
            <span><i style={{ background: '#095540' }} /> Media X̄</span>
            <span><i style={{ background: '#9a5b0c' }} /> ±2s (advertencia)</span>
            <span><i style={{ background: '#a82433' }} /> ±3s (LSC / LIC control)</span>
            <span><i className="dot" style={{ background: '#a82433' }} /> Fuera de control ±3s</span>
            <span><i className="dot" style={{ background: '#9a5b0c' }} /> Fuera de spec ASME</span>
            {spc.lie !== null && spc.lse !== null && <span>Banda verde: Normal ASME ({fmtNum(spc.lie)}–{fmtNum(spc.lse)} {NUMERIC_META[spcKey].unit})</span>}
          </div>
          {hoverPoint && (
            <div className="chart-readout">
              <strong>{hoverPoint.label}</strong> · n = {fmtInt(hoverPoint.n)} · media = <strong>{fmtNum(hoverPoint.mean)} {NUMERIC_META[spcKey].unit}</strong> · rango [{fmtNum(hoverPoint.min)} – {fmtNum(hoverPoint.max)}]
              {hoverPoint.outControl ? ' · ⚠ Fuera de control ±3s' : hoverPoint.outSpec ? ' · ⚠ Fuera de banda Normal ASME' : ' · ✓ Bajo control'}
            </div>
          )}
        </>}
      </article>

      <div className="param-head-row">
        <h3>Protocolos de Acción Correctiva (SOP de Turno)</h3>
        <span className="muted-tag">Ordenados por evidencia real en la selección actual</span>
      </div>
      <div className="sop-grid">
        {playbook.map(item => (
          <article key={item.id} className={`sop-card prio-${item.priority.toLowerCase()}`}>
            <div className="sop-head">
              <h4>{item.title}</h4>
              <span className={`risk-badge ${item.priority === 'Alta' ? 'is-contaminado' : item.priority === 'Media' ? 'is-vigilar' : 'is-limpio'}`}>
                Prioridad {item.priority}
              </span>
            </div>
            <p><strong>Evidencia:</strong> {item.evidence}</p>
            {item.equipos.length > 0 && (
              <div className="sop-chips">
                {item.equipos.map(eq => <span key={eq}>{eq}</span>)}
              </div>
            )}
            <p><strong>Causa probable:</strong> {item.rootCause}</p>
            <p><strong>Acción de turno:</strong> {item.action}</p>
            <small><strong>Verificación ISO 9001:</strong> {item.isoCheck}</small>
          </article>
        ))}
      </div>
    </>}

    <div className="next-action">
      <span className="next-hint">Complementa el análisis operativo con la salud individual y modelos estadísticos</span>
      <div className="next-buttons">
        <button type="button" className="button ghost" onClick={() => onNavigate('#estado')}>Estado de calderas</button>
        <button type="button" className="button" onClick={() => onNavigate('#estadisticas')}>Correlación y modelo <ArrowRight size={17} aria-hidden="true" /></button>
      </div>
    </div>
  </section>
}

function CoCBarChart({ rows }: { rows: ReturnType<typeof computeCyclesOfConcentration>['byBoiler'] }) {
  const shown = rows.slice(0, 10)
  const w = 640
  const rowH = 34
  const padL = 160
  const padR = 112
  const padT = 22
  const padB = 26
  const h = padT + shown.length * rowH + padB
  const maxVal = Math.max(20, ...shown.map(r => Math.max(r.medianCoC, r.p75))) * 1.08
  const plotW = w - padL - padR
  const xOf = (v: number) => padL + (Math.min(Math.max(0, v), maxVal) / maxVal) * plotW

  return <svg className="data-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Ciclos de concentración por caldera">
    <rect x={xOf(6)} y={padT} width={Math.max(0, xOf(15) - xOf(6))} height={shown.length * rowH} fill="#e3f4ec" opacity="0.8" />
    {[0, 6, 12, 15, 20, Math.round(maxVal)].filter((v, i, a) => v <= maxVal && a.indexOf(v) === i).map(tick => (
      <g key={tick}>
        <line x1={xOf(tick)} x2={xOf(tick)} y1={padT} y2={h - padB} className="chart-gridline" />
        <text x={xOf(tick)} y={h - 8} textAnchor="middle" className="axis-label">{tick}×</text>
      </g>
    ))}
    <text x={(xOf(6) + xOf(15)) / 2} y={14} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#095540">Meta 6×–15×</text>
    {shown.map((r, i) => {
      const y = padT + i * rowH + 8
      const color = r.status === 'sobrepurga' ? '#1a5c7a' : r.status === 'optimo' ? '#095540' : '#a82433'
      return <g key={r.equipo}>
        <text x={padL - 8} y={y + 13} textAnchor="end" className="chart-parish">{r.equipo.length > 22 ? `${r.equipo.slice(0, 21)}…` : r.equipo}</text>
        <rect x={padL} y={y} width={Math.max(2, xOf(r.medianCoC) - padL)} height={18} rx={4} fill={color} opacity="0.9" />
        <line x1={xOf(r.p25)} x2={xOf(r.p75)} y1={y + 9} y2={y + 9} stroke="#0d2b22" strokeWidth="2" />
        <text x={w - padR + 8} y={y + 13} className="axis-label" fontWeight="700">{fmtNum(r.medianCoC)}× · {fmtNum(r.estBlowdownPct)}%</text>
      </g>
    })}
  </svg>
}

function CoCTrendChart({ points }: { points: ReturnType<typeof computeCyclesOfConcentration>['series'] }) {
  if (points.length < 2) return <Empty message="Se requieren al menos 2 periodos para trazar la tendencia de CoC." />
  const w = 520
  const h = 215
  const padL = 44
  const padR = 16
  const padT = 18
  const padB = 34
  const plotW = w - padL - padR
  const plotH = h - padT - padB
  const maxY = Math.max(18, ...points.map(p => p.medianCoC)) * 1.12
  const xOf = (i: number) => padL + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW)
  const yOf = (v: number) => padT + plotH - (v / maxY) * plotH
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.medianCoC).toFixed(1)}`).join(' ')
  const stride = Math.max(1, Math.ceil(points.length / 8))

  return <svg className="data-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Tendencia temporal de CoC">
    <rect x={padL} y={yOf(Math.min(15, maxY))} width={plotW} height={Math.max(0, yOf(6) - yOf(Math.min(15, maxY)))} fill="#e3f4ec" opacity="0.7" />
    {[0, 6, 12, 15, Math.round(maxY)].filter((v, i, a) => v <= maxY && a.indexOf(v) === i).map(t => (
      <g key={t}>
        <line x1={padL} x2={w - padR} y1={yOf(t)} y2={yOf(t)} className="chart-gridline" />
        <text x={padL - 6} y={yOf(t) + 4} textAnchor="end" className="axis-label">{t}×</text>
      </g>
    ))}
    <path d={line} fill="none" stroke="#095540" strokeWidth="2.4" />
    {points.map((p, i) => (
      <g key={p.key}>
        <circle cx={xOf(i)} cy={yOf(p.medianCoC)} r={3.8} fill={p.medianCoC < 6 ? '#1a5c7a' : p.medianCoC <= 15 ? '#095540' : '#a82433'} stroke="#fff" strokeWidth="1.2">
          <title>{p.label}: {fmtNum(p.medianCoC)}× (purga est. {fmtNum(p.estBlowdownPct)} %, n={p.n})</title>
        </circle>
        {(i % stride === 0 || i === points.length - 1) && (
          <text x={xOf(i)} y={h - 10} textAnchor="middle" className="axis-label">{p.label}</text>
        )}
      </g>
    ))}
  </svg>
}

function CondensateBarChart({ lines }: { lines: ReturnType<typeof computeCondensateMonitor>['lines'] }) {
  const shown = lines.filter(l => l.condN > 0).slice(0, 15)
  if (!shown.length) return <Empty message="Sin mediciones de conductividad en condensados para este filtro." />
  const w = 600
  const rowH = 29
  const padL = 190
  const padR = 62
  const padT = 18
  const padB = 24
  const h = padT + shown.length * rowH + padB
  const plotW = w - padL - padR
  const xOf = (pct: number) => padL + Math.max(0, Math.min(1, pct)) * plotW

  return <svg className="data-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Pureza de retorno de condensados por línea">
    {[0, 0.25, 0.5, 0.75, 1].map(t => (
      <g key={t}>
        <line x1={xOf(t)} x2={xOf(t)} y1={padT} y2={h - padB} className="chart-gridline" />
        <text x={xOf(t)} y={h - 6} textAnchor="middle" className="axis-label">{Math.round(t * 100)}%</text>
      </g>
    ))}
    {shown.map((l, i) => {
      const y = padT + i * rowH + 6
      const color = l.riskLevel === 'limpio' ? '#095540' : l.riskLevel === 'vigilar' ? '#9a5b0c' : '#a82433'
      return <g key={l.line}>
        <text x={padL - 8} y={y + 12} textAnchor="end" className="chart-parish">{l.line.length > 26 ? `${l.line.slice(0, 25)}…` : l.line}</text>
        <rect x={padL} y={y} width={plotW} height={15} rx={3} fill="#edf2ef" />
        <rect x={padL} y={y} width={Math.max(2, xOf(l.purityPct) - padL)} height={15} rx={3} fill={color} />
        <text x={w - padR + 7} y={y + 12} className="axis-label" fontWeight="700">{(l.purityPct * 100).toFixed(1).replace('.', ',')}%</text>
      </g>
    })}
  </svg>
}

function SpcChart({ spc, onHover }: { spc: ReturnType<typeof computeSpcControl>; onHover: (pt: SpcPoint | null) => void }) {
  const w = 880
  const h = 290
  const padL = 56
  const padR = 24
  const padT = 22
  const padB = 42
  const plotW = w - padL - padR
  const plotH = h - padT - padB
  const pts = spc.points

  const ys: number[] = pts.map(p => p.mean)
  if (spc.lcl !== null) ys.push(spc.lcl)
  if (spc.ucl !== null) ys.push(spc.ucl)
  if (spc.lie !== null) ys.push(spc.lie)
  if (spc.lse !== null) ys.push(spc.lse)
  const rawMin = Math.min(...ys)
  const rawMax = Math.max(...ys)
  const span = Math.max(1e-6, rawMax - rawMin)
  const yMin = rawMin - span * 0.08
  const yMax = rawMax + span * 0.08

  const xOf = (i: number) => padL + (pts.length === 1 ? plotW / 2 : (i / (pts.length - 1)) * plotW)
  const yOf = (v: number) => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.mean).toFixed(1)}`).join(' ')
  const stride = Math.max(1, Math.ceil(pts.length / 10))
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(t => yMin + (yMax - yMin) * t)

  return <svg className="data-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Carta de control SPC para ${NUMERIC_META[spc.key].label}`}>
    {spc.lie !== null && spc.lse !== null && (
      <rect x={padL} y={Math.max(padT, yOf(spc.lse))} width={plotW}
        height={Math.max(0, Math.min(padT + plotH, yOf(spc.lie)) - Math.max(padT, yOf(spc.lse)))}
        fill="#e3f4ec" opacity="0.65" />
    )}
    {yTicks.map((tv, idx) => (
      <g key={idx}>
        <line x1={padL} x2={w - padR} y1={yOf(tv)} y2={yOf(tv)} className="chart-gridline" />
        <text x={padL - 8} y={yOf(tv) + 4} textAnchor="end" className="axis-label">{fmtNum(tv)}</text>
      </g>
    ))}
    {spc.ucl !== null && <line x1={padL} x2={w - padR} y1={yOf(spc.ucl)} y2={yOf(spc.ucl)} stroke="#a82433" strokeWidth="1.5" strokeDasharray="6 4" />}
    {spc.lcl !== null && <line x1={padL} x2={w - padR} y1={yOf(spc.lcl)} y2={yOf(spc.lcl)} stroke="#a82433" strokeWidth="1.5" strokeDasharray="6 4" />}
    {spc.uwl !== null && <line x1={padL} x2={w - padR} y1={yOf(spc.uwl)} y2={yOf(spc.uwl)} stroke="#9a5b0c" strokeWidth="1.1" strokeDasharray="3 4" opacity="0.8" />}
    {spc.lwl !== null && <line x1={padL} x2={w - padR} y1={yOf(spc.lwl)} y2={yOf(spc.lwl)} stroke="#9a5b0c" strokeWidth="1.1" strokeDasharray="3 4" opacity="0.8" />}
    {spc.mean !== null && <line x1={padL} x2={w - padR} y1={yOf(spc.mean)} y2={yOf(spc.mean)} stroke="#095540" strokeWidth="2" />}
    <path d={line} fill="none" stroke="#0d2b22" strokeWidth="1.8" />
    {pts.map((p, i) => {
      const fill = p.outControl ? '#a82433' : p.outSpec ? '#9a5b0c' : '#095540'
      const r = p.outControl || p.outSpec ? 4.8 : 3.2
      return <g key={p.bucketKey} onMouseEnter={() => onHover(p)} onFocus={() => onHover(p)}>
        <circle cx={xOf(i)} cy={yOf(p.mean)} r={r} fill={fill} stroke="#fff" strokeWidth="1.1" style={{ cursor: 'pointer' }}>
          <title>{p.label}: {fmtNum(p.mean)} {NUMERIC_META[spc.key].unit} (n={p.n})</title>
        </circle>
        {(i % stride === 0 || i === pts.length - 1) && (
          <text x={xOf(i)} y={h - 14} textAnchor="middle" className="axis-label">{p.label}</text>
        )}
      </g>
    })}
  </svg>
}
