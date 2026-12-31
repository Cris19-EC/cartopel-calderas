import { scaleLinear } from 'd3-scale'
import { ArrowRight, FlaskConical } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { EvaluationResult } from '../analysis/cleaning'
import { fmtCoef, fmtCompact, fmtDateInt, fmtInt, fmtNum, fmtPct, fmtStat } from '../analysis/format'
import {
  correlateArrays, correlationMatrix, fitMultipleRegression, fitSimpleRegression, lossAt,
  pearsonDescription, validateSimpleRegression, type SimpleFit,
} from '../analysis/regression'
import { cleanModeLabel, explainRelationship, NUMERIC_KEYS, NUMERIC_META, QUICK_PAIRS } from '../config'
import type { CleaningOptions, ColumnarDataset, Filters, NumericKey } from '../types'
import { AssociationVisual } from './AssociationVisual'
import { BestModelCard } from './BestModelCard'
import { ChartConclusion, DataTable, Details, Empty, SectionTitle } from './common'
import { LossSurfacePlot } from './LossSurfacePlot'

interface RegressionPanelProps {
  dataset: ColumnarDataset
  evaluation: EvaluationResult
  filters: Filters
  cleaning: CleaningOptions
  scopeLabel: string
  xKey: NumericKey
  yKey: NumericKey
  onChangePair: (x: NumericKey, y: NumericKey) => void
  onApplyModel: (cleaning: CleaningOptions, x: NumericKey, y: NumericKey) => void
  onNavigate: (hash: string) => void
}

type RegTab = 'best' | 'matrix' | 'scatter' | 'cost'
const GRID_STEPS = 20
const MID = GRID_STEPS / 2
const STEPS = Array.from({ length: GRID_STEPS + 1 }, (_, i) => (i - MID) / MID)

function corrColor(r: number | null) {
  if (r === null) return '#f1f5f9'
  const mag = Math.min(1, Math.abs(r))
  if (r >= 0) return `rgba(27, 90, 138, ${0.12 + mag * 0.78})`
  return `rgba(165, 33, 55, ${0.12 + mag * 0.78})`
}

export function RegressionPanel({
  dataset, evaluation, filters, cleaning, scopeLabel, xKey, yKey, onChangePair, onApplyModel, onNavigate,
}: RegressionPanelProps) {
  const [tab, setTab] = useState<RegTab>('best')
  const [position, setPosition] = useState<[number, number]>([MID, MID])
  const [multiTarget, setMultiTarget] = useState<NumericKey>('alkOH')
  const [multiPreds, setMultiPreds] = useState<NumericKey[]>(['alkP', 'alkM'])

  const multiFit = useMemo(
    () => fitMultipleRegression(dataset, evaluation.cleanIndices, cleaning, evaluation.boundsByVar, multiTarget, multiPreds),
    [dataset, evaluation.cleanIndices, cleaning, evaluation.boundsByVar, multiTarget, multiPreds],
  )

  const toggleMultiPred = (k: NumericKey) => {
    setMultiPreds(cur => cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k])
  }

  const matrix = useMemo(
    () => correlationMatrix(dataset, evaluation.cleanIndices, cleaning, evaluation.boundsByVar),
    [dataset, evaluation.cleanIndices, cleaning, evaluation.boundsByVar],
  )

  const pairData = useMemo(() => evaluation.extractPair(xKey, yKey), [evaluation, xKey, yKey])
  const rawPairData = useMemo(() => evaluation.extractPairRaw(xKey, yKey), [evaluation, xKey, yKey])
  const pearson = useMemo(() => correlateArrays(pairData.x, pairData.y), [pairData])
  const rawPearson = useMemo(() => correlateArrays(rawPairData.x, rawPairData.y), [rawPairData])
  const fit = useMemo(() => fitSimpleRegression(pairData.x, pairData.y, pairData.rowIndices, xKey, yKey), [pairData, xKey, yKey])
  const validation = useMemo(() => (fit.ok ? validateSimpleRegression(pairData.x, pairData.y, 5) : null), [fit, pairData])
  const explanation = useMemo(() => explainRelationship(xKey, yKey, pearson.ok ? pearson.r : null), [xKey, yKey, pearson])

  const xMeta = NUMERIC_META[xKey]
  const yMeta = NUMERIC_META[yKey]

  const sweep = fit.ok ? { intercept: fit.yScale, slope: fit.yScale / Math.hypot(fit.xMean, fit.xScale) } : { intercept: 1, slope: 1 }
  const d0 = STEPS[position[0]] * sweep.intercept
  const d1 = STEPS[position[1]] * sweep.slope
  const trialIntercept = fit.ok ? fit.intercept + d0 : 0
  const trialSlope = fit.ok ? fit.slope + d1 : 0
  const trialEmc = fit.ok ? 2 * lossAt(fit, d0, d1) : 0
  const atMin = position[0] === MID && position[1] === MID

  const costGrid = useMemo(() => {
    if (!fit.ok) return []
    return STEPS.map(u => STEPS.map(v => ({
      u, v, loss: lossAt(fit, u * sweep.intercept, v * sweep.slope),
    })))
  }, [fit, sweep.intercept, sweep.slope])

  const changePair = (nx: NumericKey, ny: NumericKey) => {
    onChangePair(nx, ny)
    setPosition([MID, MID])
  }

  return <section className="reg-section" aria-labelledby="reg-title">
    <SectionTitle
      id="reg-title"
      eyebrow="Correlación, física química y regresión lineal"
      title="Cómo y por qué se relacionan las variables"
      description={`Matriz 11×11 de Pearson, explicación fisicoquímica de cada par, simulador de recta θ₀/θ₁, residuos y superficie de costo J = EMC / 2.`}
      action={
        <div className="inline-controls">
          <label className="compact-select">X (explicativa)
            <select value={xKey} onChange={e => changePair(e.target.value as NumericKey, yKey)}>
              {NUMERIC_KEYS.filter(k => k !== yKey).map(k => <option key={k} value={k}>{NUMERIC_META[k].shortLabel}</option>)}
            </select>
          </label>
          <label className="compact-select">Y (respuesta)
            <select value={yKey} onChange={e => changePair(xKey, e.target.value as NumericKey)}>
              {NUMERIC_KEYS.filter(k => k !== xKey).map(k => <option key={k} value={k}>{NUMERIC_META[k].shortLabel}</option>)}
            </select>
          </label>
        </div>
      }
    />

    <div className="quick-pair-bar" role="group" aria-label="Relaciones fisicoquímicas destacadas">
      <span>Atajos recomendados:</span>
      {QUICK_PAIRS.map(p => (
        <button key={p.label} type="button" className="button ghost small"
          aria-pressed={xKey === p.x && yKey === p.y}
          onClick={() => changePair(p.x, p.y)}>{p.label}</button>
      ))}
    </div>

    <div className="panel-tabs" role="group" aria-label="Vistas de regresión">
      <button type="button" aria-pressed={tab === 'best'} onClick={() => setTab('best')}>⭐ Mejor modelo recomendado</button>
      <button type="button" aria-pressed={tab === 'matrix'} onClick={() => setTab('matrix')}>Matriz y explicación</button>
      <button type="button" aria-pressed={tab === 'scatter'} onClick={() => setTab('scatter')}>Recta, simulador y residuos</button>
      <button type="button" aria-pressed={tab === 'cost'} onClick={() => setTab('cost')}>Costo 3D y validación</button>
    </div>

    {tab === 'best' && (
      <BestModelCard
        dataset={dataset}
        filters={filters}
        scopeLabel={scopeLabel}
        onApplyModel={(c, x, y) => {
          onApplyModel(c, x, y)
          setPosition([MID, MID])
          setTab('scatter')
        }}
      />
    )}

    {tab === 'matrix' && <>
      <AssociationVisual
        pearson={pearson} fit={fit} rawPearson={rawPearson}
        xLabel={xMeta.label} yLabel={yMeta.label} scopeLabel={scopeLabel}
      />

      <div className="reg-explain-grid">
        <article className="card chem-card">
          <div className="chem-head">
            <FlaskConical size={18} aria-hidden="true" />
            <div>
              <span className="eyebrow">Por qué se relacionan así</span>
              <h3>{explanation.title}</h3>
            </div>
          </div>
          <p>{explanation.mechanism}</p>
          {explanation.alignment && <p className="chem-alignment"><strong>Lectura en tus datos:</strong> {explanation.alignment}</p>}
          <p className="chem-caveat"><strong>Precaución técnica:</strong> {explanation.caveat}</p>
        </article>

        <article className="card model-card">
          <h3>Ecuación y métricas del ajuste</h3>
          {fit.ok ? <>
            <p className="model-equation-box">
              <strong>Ŷ = {fmtCoef(fit.intercept)} {fit.slope < 0 ? '−' : '+'} {fmtCoef(Math.abs(fit.slope))} × X</strong>
            </p>
            <dl className="eq-mini-grid">
              <div><dt>θ₀ · Intercepto</dt><dd>{fmtCoef(fit.intercept)} {yMeta.unit}</dd></div>
              <div><dt>θ₁ · Pendiente</dt><dd>{fmtCoef(fit.slope)} {yMeta.unit}/{xMeta.unit}</dd></div>
              <div><dt>Covarianza muestral</dt><dd>{fmtStat(fit.covariance)}</dd></div>
              <div><dt>EMC / RMSE</dt><dd>{fmtStat(fit.emc)} / {fmtStat(fit.rmse)} {yMeta.unit}</dd></div>
            </dl>
            <p className="model-sample">
              Por cada unidad adicional de <strong>{xMeta.shortLabel}</strong> ({xMeta.unit}), el modelo estima un cambio promedio de <strong>{fmtCoef(fit.slope)} {yMeta.unit}</strong> en <strong>{yMeta.shortLabel}</strong>.
            </p>
          </> : <Empty message={!fit.ok ? fit.message : ''} />}
        </article>
      </div>

      <article className="card model-card">
        <div className="card-inner-head">
          <div>
            <span className="eyebrow">Modelo multivariable (QR)</span>
            <h3>Regresión lineal múltiple</h3>
          </div>
          <div className="quick-picks">
            <button type="button" className="eq-pill" onClick={() => { setMultiTarget('alkOH'); setMultiPreds(['alkP', 'alkM']) }}>
              Alc. OH ~ P + M
            </button>
            <button type="button" className="eq-pill" onClick={() => { setMultiTarget('conductivity'); setMultiPreds(['alkM', 'silica', 'sulfite', 'blowdowns']) }}>
              Cond. ~ M + Sílice + Sulf. + Purgas
            </button>
          </div>
        </div>
        <div className="multi-controls">
          <label className="compact-select">Objetivo (Y)
            <select value={multiTarget} onChange={e => {
              const t = e.target.value as NumericKey
              setMultiTarget(t)
              setMultiPreds(cur => cur.filter(x => x !== t))
            }}>
              {NUMERIC_KEYS.map(k => <option key={k} value={k}>{NUMERIC_META[k].shortLabel}</option>)}
            </select>
          </label>
          <div className="eq-pills">
            {NUMERIC_KEYS.filter(k => k !== multiTarget).map(k => (
              <button key={k} type="button" className="eq-pill" aria-pressed={multiPreds.includes(k)} onClick={() => toggleMultiPred(k)}>
                {NUMERIC_META[k].shortLabel}
              </button>
            ))}
          </div>
        </div>
        {multiFit.ok ? <>
          <dl className="prediction-metrics">
            <div><dt>n completos</dt><dd>{fmtInt(multiFit.n)}</dd></div>
            <div><dt>R²</dt><dd>{fmtPct(multiFit.rSquared)}</dd></div>
            <div><dt>R² ajustado</dt><dd>{fmtStat(multiFit.adjustedR2)}</dd></div>
            <div><dt>RMSE ({NUMERIC_META[multiFit.target].unit})</dt><dd>{fmtNum(multiFit.rmse)}</dd></div>
          </dl>
          <DataTable
            label="Coeficientes de regresión múltiple"
            keyOfRow={r => r.label}
            rows={[
              { label: 'θ₀ · Intercepto', coef: fmtCoef(multiFit.intercept), beta: '—', unit: NUMERIC_META[multiFit.target].unit },
              ...multiFit.terms.map((t, i) => ({
                label: `θ${i + 1} · ${NUMERIC_META[t.key].shortLabel}`,
                coef: fmtCoef(t.coefficient),
                beta: fmtStat(t.beta),
                unit: `${NUMERIC_META[multiFit.target].unit}/${NUMERIC_META[t.key].unit}`,
              })),
            ]}
            columns={[
              { label: 'Término', render: r => <strong>{r.label}</strong> },
              { label: 'Coeficiente (θᵢ)', render: r => r.coef, align: 'right' },
              { label: 'Peso estandarizado (β)', render: r => r.beta, align: 'right' },
              { label: 'Unidad', render: r => r.unit },
            ]}
          />
        </> : <Empty message={multiFit.message} />}
      </article>

      <article className="card matrix-card">
        <div className="card-inner-head">
          <div>
            <h3>Matriz de correlación de Pearson (11×11)</h3>
            <p className="model-card-help">Haz clic en cualquier celda para analizar ese par en detalle y ver su explicación fisicoquímica.</p>
          </div>
        </div>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Matriz de correlación 11 por 11">
          <table className="corr-matrix">
            <thead>
              <tr>
                <th />
                {matrix.keys.map(k => <th key={k}>{NUMERIC_META[k].shortLabel}</th>)}
              </tr>
            </thead>
            <tbody>
              {matrix.keys.map((rowK, ri) => (
                <tr key={rowK}>
                  <th>{NUMERIC_META[rowK].shortLabel}</th>
                  {matrix.cells[ri].map(cell => {
                    const active = cell.x === yKey && cell.y === xKey || cell.x === xKey && cell.y === yKey
                    const dark = cell.r !== null && Math.abs(cell.r) >= 0.55
                    return <td key={`${cell.x}-${cell.y}`} style={{ background: corrColor(cell.r) }}
                      className={active && cell.x !== cell.y ? 'is-selected' : undefined}>
                      <button type="button" disabled={cell.x === cell.y || cell.r === null}
                        style={{ color: dark ? '#ffffff' : '#0f2942' }}
                        title={`${NUMERIC_META[cell.x].shortLabel} ↔ ${NUMERIC_META[cell.y].shortLabel}: r=${fmtStat(cell.r)} (n=${fmtInt(cell.n)})`}
                        onClick={() => changePair(cell.x, cell.y)}>
                        {cell.r === null ? '—' : cell.r.toFixed(2).replace('.', ',')}
                      </button>
                    </td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </>}

    {tab === 'scatter' && (fit.ok ? <>
      <fieldset className="card trial-controls">
        <legend>Simulador interactivo de la recta (θ₀ y θ₁)</legend>
        <div className="trial-layout">
          <div className="surface-controls">
            <label className="loss-slider">
              <span>θ₀ · Intercepto</span><output>{fmtCoef(trialIntercept)} {yMeta.unit}</output>
              <input type="range" min={0} max={GRID_STEPS} value={position[0]}
                onChange={e => setPosition([Number(e.target.value), position[1]])} />
            </label>
            <label className="loss-slider">
              <span>θ₁ · Pendiente</span><output>{fmtCoef(trialSlope)} {yMeta.unit}/{xMeta.unit}</output>
              <input type="range" min={0} max={GRID_STEPS} value={position[1]}
                onChange={e => setPosition([position[0], Number(e.target.value)])} />
            </label>
          </div>
          <div className="trial-summary">
            <p className="trial-equation">Ŷ = {fmtCoef(trialIntercept)} {trialSlope < 0 ? '−' : '+'} {fmtCoef(Math.abs(trialSlope))} × X</p>
            <div className="trial-result">
              <div>
                <span>EMC {atMin ? 'mínimo óptimo' : 'de prueba'}</span>
                <strong>{fmtStat(trialEmc)} ({yMeta.unit})²</strong>
              </div>
              <button type="button" className="button ghost small" disabled={atMin} onClick={() => setPosition([MID, MID])}>
                Volver al mínimo
              </button>
            </div>
          </div>
        </div>
      </fieldset>

      <div className="charts-grid">
        <ScatterPlot fit={fit} xLabel={`${xMeta.label} (${xMeta.unit})`} yLabel={`${yMeta.label} (${yMeta.unit})`}
          trial={atMin ? undefined : { intercept: trialIntercept, slope: trialSlope }} />
        <ResidualPlot dataset={dataset} fit={fit} yUnit={yMeta.unit}
          trial={atMin ? undefined : { intercept: trialIntercept, slope: trialSlope }} />
      </div>
    </> : <Empty message={!fit.ok ? fit.message : ''} />)}

    {tab === 'cost' && (fit.ok ? <>
      <article className="card cost-card">
        <div className="card-inner-head">
          <div>
            <h3>Superficie de costo 3D: J(θ₀, θ₁) = EMC / 2</h3>
            <p className="model-card-help">El punto rojo señala los parámetros óptimos que minimizan el error cuadrático medio.</p>
          </div>
        </div>
        <div className="surface-layout">
          <LossSurfacePlot grid={costGrid} lossUnit={`(${yMeta.unit})²`} selected={position} pick={setPosition} />
          <div className="surface-readings">
            <dl className="surface-axes">
              <div><dt>X · Intercepto θ₀ ({yMeta.unit})</dt><dd>Óptimo: {fmtCoef(fit.intercept)}</dd></div>
              <div><dt>Y · Pendiente θ₁ ({yMeta.unit}/{xMeta.unit})</dt><dd>Óptimo: {fmtCoef(fit.slope)}</dd></div>
              <div><dt>Z · Costo J = EMC / 2</dt><dd>Mínimo: {fmtStat(fit.loss)} ({yMeta.unit})²</dd></div>
            </dl>
            <div className="chart-readout">
              Punto actual: θ₀ = {fmtCoef(trialIntercept)} · θ₁ = {fmtCoef(trialSlope)} · EMC = {fmtStat(trialEmc)} ({yMeta.unit})²
            </div>
            <button type="button" className="button ghost small" onClick={() => setTab('scatter')}>Ver esta recta en la dispersión</button>
          </div>
        </div>
      </article>

      <div className="charts-grid">
        <LossCurve2D fit={fit} isIntercept index={position[0]} sweep={sweep.intercept} yUnit={yMeta.unit}
          onChange={v => setPosition([v, position[1]])} />
        <LossCurve2D fit={fit} isIntercept={false} index={position[1]} sweep={sweep.slope} yUnit={yMeta.unit} xUnit={xMeta.unit}
          onChange={v => setPosition([position[0], v])} />
      </div>

      <article className="card prediction-card">
        <h3>Validación cruzada (5 grupos) y conclusión integral</h3>
        {validation?.ok ? <dl className="prediction-metrics">
          <div><dt>EMC en validación</dt><dd>{fmtStat(validation.emc)} ({yMeta.unit})²</dd></div>
          <div><dt>RMSE de la recta</dt><dd>{fmtNum(Math.sqrt(validation.emc))} {yMeta.unit}</dd></div>
          <div><dt>RMSE de predecir la media</dt><dd>{fmtNum(Math.sqrt(validation.baselineEmc))} {yMeta.unit}</dd></div>
          <div><dt>Mejora vs. media</dt><dd style={{ color: validation.improvement > 0 ? '#146c43' : '#a52137' }}>{fmtPct(validation.improvement)}</dd></div>
        </dl> : <p className="model-sample">{validation?.message}</p>}

        <div className="chart-conclusion conclusion-box">
          <strong>Conclusión automática ({scopeLabel} · {cleanModeLabel(cleaning)})</strong>
          <ul className="conclusion-list">
            <li><strong>Muestra:</strong> {fmtInt(fit.n)} pares completos sin rellenar ausentes con 0.</li>
            <li><strong>Asociación:</strong> {pearsonDescription(fit.r)} (r = {fmtStat(fit.r)}, R² = {fmtPct(fit.rSquared)}).</li>
            <li><strong>Ajuste:</strong> Ŷ = {fmtCoef(fit.intercept)} {fit.slope < 0 ? '−' : '+'} {fmtCoef(Math.abs(fit.slope))}X (RMSE en muestra = {fmtNum(fit.rmse)} {yMeta.unit}).</li>
            <li><strong>Predicción real:</strong> {validation?.ok
              ? `fuera de muestra la recta ${validation.improvement >= 0 ? 'reduce' : 'aumenta'} el error cuadrático en ${fmtPct(Math.abs(validation.improvement))} frente a usar solo el promedio.`
              : 'requiere más registros para validar en 5 grupos.'}</li>
          </ul>
        </div>
      </article>
    </> : <Empty message={!fit.ok ? fit.message : ''} />)}

    <div className="next-action">
      <span className="next-hint">¿Quieres explorar o buscar filas individuales?</span>
      <div className="next-buttons">
        <button type="button" className="button ghost" onClick={() => onNavigate('#dispersion')}>← Dispersión y forma</button>
        <button type="button" className="button" onClick={() => onNavigate('#registros')}>Explorar tabla de registros <ArrowRight size={17} aria-hidden="true" /></button>
      </div>
    </div>
  </section>
}

function ScatterPlot({ fit, xLabel, yLabel, trial }: {
  fit: Extract<ReturnType<typeof fitSimpleRegression>, { ok: true }>
  xLabel: string; yLabel: string; trial?: { intercept: number; slope: number }
}) {
  const w = 600
  const h = 280
  const left = 68
  const right = 582
  const top = 16
  const bottom = 226

  const xs = fit.samplePoints.map(p => p.x)
  const ys = fit.samplePoints.map(p => p.y)
  const xMin = Math.min(...xs)
  const xMax = Math.max(...xs)
  const xPad = (xMax - xMin || 1) * 0.05
  const yLine0 = fit.intercept + fit.slope * xMin
  const yLine1 = fit.intercept + fit.slope * xMax
  const yPool = [...ys, yLine0, yLine1, fit.yMean]
  if (trial) yPool.push(trial.intercept + trial.slope * xMin, trial.intercept + trial.slope * xMax)
  const yMin = Math.min(...yPool)
  const yMax = Math.max(...yPool)
  const yPad = (yMax - yMin || 1) * 0.06
  const x = scaleLinear([xMin - xPad, xMax + xPad], [left, right]).nice(5)
  const y = scaleLinear([yMin - yPad, yMax + yPad], [bottom, top]).nice(5)

  return <figure className="card chart-card">
    <figcaption>
      <h3>Diagrama de dispersión y recta ajustada</h3>
      <p>{fit.isSampled ? `Estadísticos exactos sobre n = ${fmtInt(fit.n)}. Se grafican ${fmtInt(fit.samplePoints.length)} puntos representativos para agilidad.` : `${fmtInt(fit.n)} puntos visibles.`}</p>
    </figcaption>
    <svg className="data-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Dispersión con recta de regresión">
      {x.ticks(5).map(t => <g key={t}>
        <line className="chart-gridline" x1={x(t)} x2={x(t)} y1={top} y2={bottom} />
        <text className="axis-label" x={x(t)} y={bottom + 18} textAnchor="middle">{fmtCompact(t)}</text>
      </g>)}
      {y.ticks(5).map(t => <g key={t}>
        <line className="chart-gridline" x1={left} x2={right} y1={y(t)} y2={y(t)} />
        <text className="axis-label" x={left - 8} y={y(t) + 4} textAnchor="end">{fmtCompact(t)}</text>
      </g>)}
      <line className="model-mean" x1={left} x2={right} y1={y(fit.yMean)} y2={y(fit.yMean)} />
      {fit.samplePoints.map(p => (
        <circle key={p.rowIndex} cx={x(p.x)} cy={y(p.y)} r={2.5} fill="#1b5a8a" fillOpacity="0.45">
          <title>{`Fila ${p.rowIndex + 2}: X=${fmtNum(p.x)}, Y=${fmtNum(p.y)}`}</title>
        </circle>
      ))}
      <line className="model-fit" x1={x(xMin)} x2={x(xMax)} y1={y(yLine0)} y2={y(yLine1)} />
      {trial && <line className="model-trial-line" x1={x(xMin)} x2={x(xMax)}
        y1={y(trial.intercept + trial.slope * xMin)} y2={y(trial.intercept + trial.slope * xMax)} />}
      <text className="axis-title" x={(left + right) / 2} y={h - 10} textAnchor="middle">{xLabel}</text>
      <text className="axis-title" transform={`translate(16 ${(top + bottom) / 2}) rotate(-90)`} textAnchor="middle">{yLabel}</text>
    </svg>
    <ChartConclusion>
      La recta azul minimiza el EMC en {fmtStat(fit.emc)} ({fmtStat(fit.rSquared * 100)} % explicado por el modelo).
    </ChartConclusion>
  </figure>
}

function ResidualPlot({ dataset, fit, yUnit, trial }: {
  dataset: ColumnarDataset
  fit: Extract<ReturnType<typeof fitSimpleRegression>, { ok: true }>
  yUnit: string; trial?: { intercept: number; slope: number }
}) {
  const w = 600
  const h = 280
  const left = 68
  const right = 582
  const top = 16
  const bottom = 226

  const pts = fit.samplePoints.map(p => {
    const est = trial ? trial.intercept + trial.slope * p.x : p.fitted
    return { ...p, est, res: p.y - est }
  })
  const xs = pts.map(p => p.est)
  const ys = pts.map(p => p.res)
  const xMin = Math.min(...xs)
  const xMax = Math.max(...xs)
  const yMin = Math.min(0, ...ys)
  const yMax = Math.max(0, ...ys)
  const x = scaleLinear([xMin - (xMax - xMin || 1) * 0.05, xMax + (xMax - xMin || 1) * 0.05], [left, right]).nice(5)
  const y = scaleLinear([yMin - (yMax - yMin || 1) * 0.06, yMax + (yMax - yMin || 1) * 0.06], [bottom, top]).nice(5)

  return <figure className="card chart-card">
    <figcaption>
      <h3>Residuos (observado − estimado)</h3>
      <p>Puntos cerca de la línea 0 indican buen ajuste. {fmtInt(fit.aboveCount)} sobre la recta y {fmtInt(fit.belowCount)} debajo.</p>
    </figcaption>
    <svg className="data-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Gráfica de residuos">
      {x.ticks(5).map(t => <g key={t}>
        <line className="chart-gridline" x1={x(t)} x2={x(t)} y1={top} y2={bottom} />
        <text className="axis-label" x={x(t)} y={bottom + 18} textAnchor="middle">{fmtCompact(t)}</text>
      </g>)}
      {y.ticks(5).map(t => <g key={t}>
        <line className="chart-gridline" x1={left} x2={right} y1={y(t)} y2={y(t)} />
        <text className="axis-label" x={left - 8} y={y(t) + 4} textAnchor="end">{fmtCompact(t)}</text>
      </g>)}
      <line className="model-mean" x1={left} x2={right} y1={y(0)} y2={y(0)} />
      {pts.map(p => (
        <circle key={p.rowIndex} cx={x(p.est)} cy={y(p.res)} r={2.5} fill={p.res >= 0 ? '#187c65' : '#a52137'} fillOpacity="0.52">
          <title>{`Fila ${p.rowIndex + 2}: residuo=${fmtNum(p.res)} ${yUnit}`}</title>
        </circle>
      ))}
      <text className="axis-title" x={(left + right) / 2} y={h - 10} textAnchor="middle">Valor estimado ({yUnit})</text>
      <text className="axis-title" transform={`translate(16 ${(top + bottom) / 2}) rotate(-90)`} textAnchor="middle">Residuo ({yUnit})</text>
    </svg>
    <ChartConclusion>
      Mayor residuo absoluto en la muestra: {fmtNum(Math.abs(fit.maxResidual.residual))} {yUnit} (fila CSV {fmtInt(fit.maxResidual.rowIndex + 2)}, {dataset.eqDict[dataset.eq[fit.maxResidual.rowIndex]]}, {fmtDateInt(dataset.dates[fit.maxResidual.rowIndex])}).
    </ChartConclusion>
    <Details title="Ver muestra de residuos">
      <DataTable
        rows={pts.slice(0, 100)}
        keyOfRow={p => String(p.rowIndex)}
        label="Residuos del modelo"
        paginate
        pageSize={8}
        columns={[
          { label: 'Fila CSV', render: p => fmtInt(p.rowIndex + 2), align: 'right' },
          { label: 'Observado', render: p => fmtNum(p.y), align: 'right' },
          { label: 'Estimado', render: p => fmtNum(p.est), align: 'right' },
          { label: 'Residuo', render: p => fmtNum(p.res), align: 'right' },
        ]}
      />
    </Details>
  </figure>
}

function LossCurve2D({
  fit, isIntercept, index, sweep, yUnit, xUnit, onChange,
}: {
  fit: SimpleFit; isIntercept: boolean; index: number; sweep: number; yUnit: string; xUnit?: string; onChange: (v: number) => void
}) {
  const optimum = isIntercept ? fit.intercept : fit.slope
  const pts = STEPS.map((step, i) => {
    const delta = step * sweep
    return { i, coef: optimum + delta, loss: lossAt(fit, isIntercept ? delta : 0, isIntercept ? 0 : delta) }
  })
  const w = 560
  const h = 216
  const left = 68
  const right = 540
  const top = 16
  const bottom = 172
  const x = scaleLinear([Math.min(...pts.map(p => p.coef)), Math.max(...pts.map(p => p.coef))], [left, right])
  const y = scaleLinear([Math.min(...pts.map(p => p.loss)), Math.max(...pts.map(p => p.loss))], [bottom, top])
  const active = pts[index]
  const line = pts.map(p => `${x(p.coef)},${y(p.loss)}`).join(' ')
  const label = isIntercept ? `θ₀ · Intercepto (${yUnit})` : `θ₁ · Pendiente (${yUnit}/${xUnit ?? 'X'})`

  return <figure className="card chart-card">
    <figcaption>
      <h3>{isIntercept ? 'Curva de costo J(θ₀)' : 'Curva de costo J(θ₁)'}</h3>
      <p>Corte 2D manteniendo fijo el otro parámetro en su valor óptimo.</p>
    </figcaption>
    <svg className="data-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Curva de costo ${label}`}>
      {x.ticks(5).map(t => <g key={t}>
        <line className="chart-gridline" x1={x(t)} x2={x(t)} y1={top} y2={bottom} />
        <text className="axis-label" x={x(t)} y={bottom + 17} textAnchor="middle">{Math.abs(t) < 1 && t !== 0 ? fmtCoef(t) : fmtCompact(t)}</text>
      </g>)}
      {y.ticks(4).map(t => <g key={t}>
        <line className="chart-gridline" x1={left} x2={right} y1={y(t)} y2={y(t)} />
        <text className="axis-label" x={left - 8} y={y(t) + 4} textAnchor="end">{fmtCompact(t)}</text>
      </g>)}
      <line className="model-mean" x1={x(optimum)} x2={x(optimum)} y1={top} y2={bottom} />
      <polyline fill="none" stroke="#1b5a8a" strokeWidth="2.4" points={line} />
      <circle className="loss-optimum" cx={x(optimum)} cy={y(fit.loss)} r={5}><title>Mínimo óptimo</title></circle>
      <circle className="loss-selection" cx={x(active.coef)} cy={y(active.loss)} r={6.5} />
      <text className="axis-title" x={(left + right) / 2} y={h - 8} textAnchor="middle">{label}</text>
    </svg>
    <label className="loss-slider">
      <span>Ajustar {isIntercept ? 'θ₀' : 'θ₁'}: {fmtCoef(active.coef)} · J = {fmtStat(active.loss)} ({yUnit})²</span>
      <input type="range" min={0} max={GRID_STEPS} value={index} onChange={e => onChange(Number(e.target.value))} />
    </label>
  </figure>
}
