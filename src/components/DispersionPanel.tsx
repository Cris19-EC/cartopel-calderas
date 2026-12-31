import { scaleLinear } from 'd3-scale'
import { ArrowRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { EvaluationResult } from '../analysis/cleaning'
import { fmtCompact, fmtInt, fmtNum, fmtPct, fmtStat } from '../analysis/format'
import { dominantSystem, variableByPeriod } from '../analysis/health'
import {
  boxSummary, centralTendency, cvLevel, dispersion, histogram, kurtosisLabel, quantile, skewLabel, sorted,
  type BoxStats, type CentralTendency, type DispersionStats, type ExactMode, type Histogram,
} from '../analysis/statistics'
import { equipmentColor, NUMERIC_KEYS, NUMERIC_META, OPERATING_BANDS } from '../config'
import { isCellExcluded } from '../data/loader'
import type { CleaningOptions, ColumnarDataset, NumericKey } from '../types'
import { ChartConclusion, DataTable, Details, Empty, SectionTitle } from './common'

interface DispersionPanelProps {
  dataset: ColumnarDataset
  evaluation: EvaluationResult
  cleaning: CleaningOptions
  scopeLabel: string
  xKey: NumericKey
  yKey: NumericKey
  onChangePair: (x: NumericKey, y: NumericKey) => void
  onNavigate: (hash: string) => void
}

type SubTab = 'dispersion' | 'central' | 'percentiles'

interface VarSummary {
  shortRole: string
  role: string
  key: NumericKey
  label: string
  unit: string
  stats: DispersionStats
  central: CentralTendency
  hist: Histogram
  ordered: number[]
}

function formatMode(mode: ExactMode, unit: string) {
  if (mode.kind === 'none') return 'Sin moda exacta (valores únicos)'
  if (mode.kind === 'single') return `${fmtStat(mode.value)} ${unit} (${fmtInt(mode.count)} veces)`
  return `${mode.values.slice(0, 2).map(v => fmtStat(v)).join(' · ')} (${fmtInt(mode.count)} c/u · multimodal)`
}

function DispersionCard({ item }: { item: VarSummary }) {
  const { stats, unit } = item
  const highCv = stats.cv !== null && stats.cv >= 0.6
  return <article className="card dispersion-card">
    <div className="dispersion-card-head">
      <div>
        <span className="eyebrow">{item.role}</span>
        <h3>{item.label} ({unit})</h3>
      </div>
      <span className="dispersion-badge">n = {fmtInt(stats.n)}</span>
    </div>
    <dl className="dispersion-metrics">
      <div>
        <dt>Rango</dt>
        <dd>{fmtStat(stats.range)} {unit}</dd>
        <small>Mín {fmtCompact(stats.min)} · Máx {fmtCompact(stats.max)}</small>
      </div>
      <div>
        <dt>Varianza muestral (s²)</dt>
        <dd>{fmtStat(stats.variance)}</dd>
        <small>({unit})²</small>
      </div>
      <div>
        <dt>Desviación estándar (s)</dt>
        <dd>{fmtStat(stats.stdDev)} {unit}</dd>
        <small>Media {fmtStat(stats.mean)} {unit}</small>
      </div>
      <div>
        <dt>Coeficiente de variación (CV)</dt>
        <dd>{fmtPct(stats.cv)}</dd>
        <span className="dispersion-cv-tag" data-high={highCv}>{cvLevel(stats.cv)}</span>
      </div>
    </dl>
    <p className="model-sample">
      {stats.cv === null
        ? 'CV no definido cuando la media es 0 o no hay suficientes datos válidos.'
        : stats.cv < 0.15
          ? `Variabilidad muy controlada (CV = ${fmtPct(stats.cv)} < 15 %): los datos son muy homogéneos alrededor de la media.`
          : stats.cv < 0.30
            ? `Variabilidad moderada (CV = ${fmtPct(stats.cv)}): existe estabilidad operativa aceptable con algunos desvíos.`
            : `Dispersión alta (CV = ${fmtPct(stats.cv)}): revisa si conviene desagregar por equipo/año o eliminar outliers.`}
    </p>
  </article>
}

function CentralShapeCard({ item }: { item: VarSummary }) {
  const { central, stats, unit } = item
  const gap = central.mean !== null && central.median !== null && central.median > 0 ? central.mean / central.median : null
  const missingNote = central.zeroCount > 0 || central.negativeCount > 0
    ? `No definida (${central.zeroCount} ceros / ${central.negativeCount} neg.)`
    : 'Requiere xᵢ > 0'

  return <article className="card dispersion-card">
    <div className="dispersion-card-head">
      <div>
        <span className="eyebrow">{item.role}</span>
        <h3>{item.label} ({unit})</h3>
      </div>
      <span className="dispersion-badge">n = {fmtInt(stats.n)}</span>
    </div>
    <dl className="dispersion-metrics">
      <div>
        <dt>Media aritmética (x̄)</dt>
        <dd>{fmtStat(central.mean)} {unit}</dd>
        <small>Sensible a valores extremos</small>
      </div>
      <div>
        <dt>Mediana (Q₂)</dt>
        <dd>{fmtStat(central.median)} {unit}</dd>
        <small>Centro robusto (50 % debajo)</small>
      </div>
      <div>
        <dt>Media geométrica (G)</dt>
        <dd>{central.geometricMean !== null ? `${fmtStat(central.geometricMean)} ${unit}` : 'No aplica'}</dd>
        <small>{central.geometricMean !== null ? 'Escala multiplicativa' : missingNote}</small>
      </div>
      <div>
        <dt>Media armónica (H)</dt>
        <dd>{central.harmonicMean !== null ? `${fmtStat(central.harmonicMean)} ${unit}` : 'No aplica'}</dd>
        <small>{central.harmonicMean !== null ? 'Razones y tasas (H ≤ G ≤ x̄)' : missingNote}</small>
      </div>
      <div className="metric-wide">
        <dt>Clase modal / Moda</dt>
        <dd>{central.modalClass ? `${fmtCompact(central.modalClass.low)}–${fmtCompact(central.modalClass.high)} ${unit}` : '—'}</dd>
        <small>{formatMode(central.exactMode, unit)}{central.groupedMode !== null ? ` · Agrupada (Czuber): ${fmtStat(central.groupedMode)} ${unit}` : ''}</small>
      </div>
    </dl>
    <div className="shape-strip">
      <div>
        <span className="shape-label">Asimetría de Pearson (Aₛ)</span>
        <strong>{fmtStat(stats.pearsonSkewness)}</strong>
        <span className="shape-tag">{skewLabel(stats.pearsonSkewness)}</span>
      </div>
      <div>
        <span className="shape-label">Curtosis (exceso g₂ sin ajuste)</span>
        <strong>{fmtStat(stats.kurtosis)}</strong>
        <span className="shape-tag">{kurtosisLabel(stats.kurtosis)}</span>
      </div>
    </div>
    <p className="model-sample">
      {gap !== null && gap > 1.15
        ? `La media (${fmtStat(central.mean)} ${unit}) supera claramente a la mediana (${fmtStat(central.median)} ${unit}) por efecto de valores altos en la cola derecha.`
        : gap !== null && gap < 0.85
          ? `La media (${fmtStat(central.mean)} ${unit}) queda debajo de la mediana (${fmtStat(central.median)} ${unit}) por efecto de valores bajos en la cola izquierda.`
          : `La media (${fmtStat(central.mean)} ${unit}) y la mediana (${fmtStat(central.median)} ${unit}) están cercanas en esta selección.`}
    </p>
  </article>
}

function CvComparisonChart({ x, y, scopeLabel }: { x: VarSummary; y: VarSummary; scopeLabel: string }) {
  const x0 = 148
  const x1 = 480
  const span = x1 - x0
  const xCv = x.stats.cv ?? 0
  const yCv = y.stats.cv ?? 0
  const maxCv = Math.max(0.4, xCv * 1.18, yCv * 1.18)
  const barW = (value: number) => Math.max(2, (value / maxCv) * span)
  const higher = xCv === yCv ? null : xCv > yCv ? x : y

  const drawnRefs: number[] = []
  let lastPx = -Infinity
  for (const ref of [0.15, 0.30, 0.60]) {
    const px = x0 + (ref / maxCv) * span
    if (px <= x1 && px - lastPx >= 44) { drawnRefs.push(ref); lastPx = px }
  }

  return <figure className="card chart-card">
    <figcaption>
      <h3>Homogeneidad y control: Coeficiente de variación (CV)</h3>
      <p>Medida adimensional para comparar dispersión entre distintas unidades. Más cerca de 0 % = más controlado.</p>
    </figcaption>
    <svg className="dispersion-chart" viewBox="0 0 560 222" role="img" aria-label="Comparación del coeficiente de variación">
      {drawnRefs.map(ref => {
        const rx = x0 + (ref / maxCv) * span
        return <g key={ref}>
          <line x1={rx} x2={rx} y1={28} y2={164} stroke="#b5c6dc" strokeDasharray="4 3" strokeWidth="1.2" />
          <text x={rx} y={20} fontSize="11" textAnchor="middle" fill="#4b5e74">{Math.round(ref * 100)} %</text>
        </g>
      })}
      <line x1={x0} x2={x0} y1={28} y2={164} stroke="#8498b1" strokeWidth="1.2" />
      {[
        { item: x, y: 46, cv: xCv, color: '#1b5a8a' },
        { item: y, y: 110, cv: yCv, color: '#a52137' },
      ].map(({ item, y: by, cv, color }) => {
        const w = barW(cv)
        return <g key={item.shortRole}>
          <text x={x0 - 10} y={by + 15} textAnchor="end" fontSize="12" fontWeight="700" fill="#0f2942">
            {item.shortRole} · {NUMERIC_META[item.key].shortLabel}
          </text>
          <text x={x0 - 10} y={by + 30} textAnchor="end" fontSize="10.5" fill="#4b5e74">({item.unit})</text>
          <rect x={x0} y={by + 3} width={w} height={30} rx={6} fill={color} />
          <text x={x0 + w + 8} y={by + 23} fontSize="12" fontWeight="750" fill="#0f2942">{fmtPct(item.stats.cv)}</text>
        </g>
      })}
      <text x={24} y={200} fontSize="10.5" fill="#4b5e74">
        Referencia: &lt; 15 % muy controlada · 15–30 % moderada · 30–60 % alta · &gt; 60 % heterogénea
      </text>
    </svg>
    <ChartConclusion>
      En <strong>{scopeLabel}</strong>, {higher
        ? `«${NUMERIC_META[higher.key].shortLabel}» presenta mayor variabilidad relativa (${fmtPct(higher.stats.cv)}).`
        : 'ambas variables tienen la misma dispersión relativa.'}
    </ChartConclusion>
  </figure>
}

function RangeSpreadTrack({ x, y }: { x: VarSummary; y: VarSummary }) {
  const x0 = 24
  const x1 = 536
  const w = x1 - x0
  const tracks = [
    { item: x, cy: 56, color: '#1b5a8a' },
    { item: y, cy: 142, color: '#a52137' },
  ]
  return <figure className="card chart-card">
    <figcaption>
      <h3>Pista de dispersión: Rango, Media ± 1 DE y Mediana</h3>
      <p>Cada barra se normaliza entre mínimo y máximo para visualizar cuánto se separan media y mediana por extremos.</p>
    </figcaption>
    <svg className="dispersion-chart" viewBox="0 0 560 214" role="img" aria-label="Pista de rango y media más o menos 1 desviación estándar">
      {tracks.map(({ item, cy, color }) => {
        const { stats, unit } = item
        const span = stats.range ?? 0
        const ok = span > 0 && stats.min !== null && stats.max !== null && stats.mean !== null && stats.stdDev !== null && stats.median !== null
        const pos = (v: number) => x0 + ((v - stats.min!) / span) * w
        const bLow = ok ? pos(Math.max(stats.min!, stats.mean! - stats.stdDev!)) : x0
        const bHigh = ok ? pos(Math.min(stats.max!, stats.mean! + stats.stdDev!)) : x0
        return <g key={item.shortRole}>
          <text x={x0} y={cy - 25} fontSize="12" fontWeight="700" fill="#0f2942">{item.shortRole} · {NUMERIC_META[item.key].shortLabel} ({unit})</text>
          {ok && <text x={x1} y={cy - 25} fontSize="11" fontWeight="650" textAnchor="end" fill="#0f2942">Media: {fmtCompact(stats.mean)} (±{fmtCompact(stats.stdDev)})</text>}
          <rect x={x0} y={cy - 3} width={w} height={6} rx={3} fill="#dce5f1" />
          {ok && <>
            <rect x={bLow} y={cy - 11} width={Math.max(4, bHigh - bLow)} height={22} rx={4} fill={color} fillOpacity="0.2" stroke={color} strokeOpacity="0.65" />
            <line x1={pos(stats.mean!)} x2={pos(stats.mean!)} y1={cy - 15} y2={cy + 15} stroke="#0f2942" strokeWidth="2.6" />
            <polygon points={`${pos(stats.median!)},${cy - 6} ${pos(stats.median!) + 6},${cy} ${pos(stats.median!)},${cy + 6} ${pos(stats.median!) - 6},${cy}`} fill="#a52137" stroke="#fff" strokeWidth="1.2" />
            <text x={x0} y={cy + 26} fontSize="10.5" fill="#4c6075">Mín: {fmtCompact(stats.min)}</text>
            <text x={(x0 + x1) / 2} y={cy + 26} fontSize="10.5" fontWeight="700" textAnchor="middle" fill="#a52137">Mediana: {fmtCompact(stats.median)}</text>
            <text x={x1} y={cy + 26} fontSize="10.5" textAnchor="end" fill="#4c6075">Máx: {fmtCompact(stats.max)}</text>
          </>}
        </g>
      })}
      <g transform="translate(24 199)" fontSize="10.5" fill="#4c6075">
        <rect x="0" y="-6" width="14" height="5" rx="2" fill="#dce5f1" /><text x="19" y="0">Rango</text>
        <rect x="74" y="-9" width="14" height="10" rx="2" fill="#1b5a8a" fillOpacity="0.22" stroke="#1b5a8a" /><text x="93" y="0">Media ± 1 DE</text>
        <line x1="184" x2="184" y1="-10" y2="2" stroke="#0f2942" strokeWidth="2.6" /><text x="191" y="0">Media</text>
        <polygon points="244,-9 249,-4 244,1 239,-4" fill="#a52137" /><text x="255" y="0">Mediana</text>
      </g>
    </svg>
    <ChartConclusion>Cuando los extremos estiran el rango hacia arriba, la banda ± 1 DE se ensancha y la media se desplaza a la derecha de la mediana.</ChartConclusion>
  </figure>
}

function TemporalMedianChart({
  dataset, evaluation, cleaning, field,
}: {
  dataset: ColumnarDataset; evaluation: EvaluationResult; cleaning: CleaningOptions; field: NumericKey
}) {
  const series = useMemo(() => variableByPeriod(dataset, evaluation, cleaning, field), [dataset, evaluation, cleaning, field])
  const pts = series.points.filter(p => p.median !== null && p.q1 !== null && p.q3 !== null)
  if (pts.length < 2) return <Empty message="Amplía el rango de años o meses para ver la serie temporal." />
  const meta = NUMERIC_META[field]
  const w = 560
  const h = 214
  const left = 54
  const right = 540
  const top = 18
  const bottom = 174
  const minY = Math.min(...pts.map(p => p.q1!))
  const maxY = Math.max(...pts.map(p => p.q3!), minY + 1)
  const x = scaleLinear([0, pts.length - 1], [left, right])
  const y = scaleLinear([minY, maxY], [bottom, top]).nice(4)
  const medLine = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(p.median!)}`).join(' ')
  const areaPath =
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(p.q3!)}`).join(' ') + ' ' +
    [...pts].reverse().map((p, i) => `L ${x(pts.length - 1 - i)} ${y(p.q1!)}`).join(' ') + ' Z'

  return <figure className="card chart-card">
    <figcaption>
      <h3>{series.mode === 'month' ? `Serie mensual (${series.year}): ${meta.shortLabel}` : `Serie anual: ${meta.shortLabel}`}</h3>
      <p>Línea central = Mediana; banda sombreada = 50 % central (Q₁–Q₃).</p>
    </figcaption>
    <svg className="dispersion-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Serie temporal de ${meta.label}`}>
      {y.ticks(4).map(t => <g key={t}>
        <line className="chart-gridline" x1={left} x2={right} y1={y(t)} y2={y(t)} />
        <text className="axis-label" x={left - 8} y={y(t) + 4} textAnchor="end">{fmtCompact(t)}</text>
      </g>)}
      <path d={areaPath} fill="#1b5a8a" fillOpacity="0.16" />
      <path d={medLine} fill="none" stroke="#1b5a8a" strokeWidth="2.4" />
      {pts.map((p, i) => <g key={p.label}>
        <circle cx={x(i)} cy={y(p.median!)} r="3.4" fill="#0f2942">
          <title>{`${p.label} (n=${fmtInt(p.n)}): Q1=${fmtNum(p.q1)}, Mediana=${fmtNum(p.median)}, Q3=${fmtNum(p.q3)}`}</title>
        </circle>
        {(series.mode === 'month' || i === 0 || i === pts.length - 1 || (i % Math.max(1, Math.ceil(pts.length / 7)) === 0 && i < pts.length - 2)) && (
          <text className="axis-label" x={x(i)} y={bottom + 18} textAnchor="middle">{p.label}</text>
        )}
      </g>)}
    </svg>
    <ChartConclusion>
      La mediana de {meta.shortLabel} oscila entre {fmtCompact(Math.min(...pts.map(p => p.median!)))} y {fmtCompact(Math.max(...pts.map(p => p.median!)))} {meta.unit} en el periodo visible.
    </ChartConclusion>
  </figure>
}

function ShapeHistogram({ item, color, optBand }: { item: VarSummary; color: string; optBand?: [number, number] }) {
  const { hist, central, stats, label, unit } = item
  const x0 = 40
  const x1 = 532
  const yTop = 26
  const yBase = 166
  const hasUnder = Boolean(hist.underflow && hist.underflow.count > 0)
  const hasOver = Boolean(hist.overflow && hist.overflow.count > 0)
  const totalSlots = hist.bins.length + (hasUnder ? 1 : 0) + (hasOver ? 1 : 0)
  const slotW = totalSlots > 0 ? (x1 - x0) / totalSlots : 1
  const mainOffset = hasUnder ? slotW : 0
  const maxCount = Math.max(1, ...hist.bins.map(b => b.count), hist.overflow?.count ?? 0, hist.underflow?.count ?? 0)
  const mainSpan = hist.bins.length ? hist.bins[hist.bins.length - 1].high - hist.bins[0].low : 1
  const mainLeft = hist.bins[0]?.low ?? 0
  const mainW = hist.bins.length * slotW
  const posInMain = (v: number | null) =>
    v !== null && mainSpan > 0 && v >= mainLeft && v <= mainLeft + mainSpan ? x0 + mainOffset + ((v - mainLeft) / mainSpan) * mainW : null

  const meanX = posInMain(central.mean)
  const medianX = posInMain(central.median)
  const optStart = optBand ? Math.max(x0 + mainOffset, Math.min(x0 + mainOffset + mainW, x0 + mainOffset + ((optBand[0] - mainLeft) / mainSpan) * mainW)) : null
  const optEnd = optBand ? Math.max(x0 + mainOffset, Math.min(x0 + mainOffset + mainW, x0 + mainOffset + ((optBand[1] - mainLeft) / mainSpan) * mainW)) : null

  const shapeNote = stats.pearsonSkewness === null
    ? 'Sin variación suficiente para evaluar simetría.'
    : Math.abs(stats.pearsonSkewness) < 0.15
      ? 'Distribución bastante equilibrada: media y mediana coinciden casi por completo.'
      : stats.pearsonSkewness > 0
        ? 'Mayor concentración en valores bajos con cola derecha que eleva la media.'
        : 'Mayor concentración en valores altos con cola izquierda que empuja la media hacia abajo.'

  return <figure className="card chart-card">
    <figcaption>
      <h3>Histograma y forma: {label}</h3>
      <p>Clases de Sturges{hasOver || hasUnder ? ' sobre el rango central (colas agrupadas aparte)' : ''}{optBand ? ' con banda óptima sombreada.' : '.'}</p>
    </figcaption>
    <svg className="shape-hist" viewBox="0 0 560 226" role="img" aria-label={`Histograma de ${label}`}>
      {optStart !== null && optEnd !== null && optEnd > optStart && (
        <rect x={optStart} y={yTop - 6} width={optEnd - optStart} height={yBase - yTop + 6} fill="#146c43" fillOpacity="0.10" />
      )}
      <line x1={x0} x2={x1} y1={yBase} y2={yBase} stroke="#8498b1" strokeWidth="1.2" />
      {hasUnder && hist.underflow && (() => {
        const bx = x0 + 2
        const bw = Math.max(4, slotW - 4)
        const bh = (hist.underflow.count / maxCount) * (yBase - yTop)
        return <g>
          <rect x={bx} y={yBase - bh} width={bw} height={bh} rx={3} fill="#b56e17" fillOpacity="0.82">
            <title>{`< ${fmtCompact(hist.underflow.high)} ${unit}: ${fmtInt(hist.underflow.count)}`}</title>
          </rect>
          <text x={bx + bw / 2} y={yBase + 15} textAnchor="middle" fontSize="8.5" fill="#854b08">&lt;{fmtCompact(hist.underflow.high)}</text>
        </g>
      })()}
      {hist.bins.map((bin, i) => {
        const bx = x0 + mainOffset + i * slotW + 2
        const bw = Math.max(4, slotW - 4)
        const bh = (bin.count / maxCount) * (yBase - yTop)
        return <g key={i}>
          <rect x={bx} y={yBase - bh} width={bw} height={bh} rx={3} fill={color} fillOpacity="0.82">
            <title>{`${fmtCompact(bin.low)}–${fmtCompact(bin.high)} ${unit}: ${fmtInt(bin.count)} filas`}</title>
          </rect>
          {(i === 0 || i === hist.bins.length - 1 || i === Math.floor(hist.bins.length / 2)) && (
            <text x={bx + bw / 2} y={yBase + 15} textAnchor="middle" fontSize="9.5" fill="#4b5e74">{fmtCompact(bin.low)}</text>
          )}
        </g>
      })}
      {hasOver && hist.overflow && (() => {
        const bx = x0 + mainOffset + hist.bins.length * slotW + 2
        const bw = Math.max(4, slotW - 4)
        const bh = (hist.overflow.count / maxCount) * (yBase - yTop)
        return <g>
          <rect x={bx} y={yBase - bh} width={bw} height={bh} rx={3} fill="#b56e17" fillOpacity="0.82">
            <title>{`> ${fmtCompact(hist.overflow.low)} ${unit}: ${fmtInt(hist.overflow.count)}`}</title>
          </rect>
          <text x={bx + bw / 2} y={yBase + 15} textAnchor="middle" fontSize="8.5" fill="#854b08">&gt;{fmtCompact(hist.overflow.low)}</text>
        </g>
      })()}
      {medianX !== null && <line x1={medianX} x2={medianX} y1={yTop - 6} y2={yBase} stroke="#a52137" strokeWidth="2.2" strokeDasharray="4 3" />}
      {meanX !== null && <line x1={meanX} x2={meanX} y1={yTop - 6} y2={yBase} stroke="#0f2942" strokeWidth="2.2" />}
      <g transform="translate(40 206)" fontSize="10.5" fill="#4b5e74">
        <line x1="0" x2="16" y1="-4" y2="-4" stroke="#a52137" strokeWidth="2.2" strokeDasharray="4 3" />
        <text x="21" y="0">Mediana ({fmtCompact(central.median)})</text>
        <line x1="162" x2="178" y1="-4" y2="-4" stroke="#0f2942" strokeWidth="2.2" />
        <text x="183" y="0">Media ({fmtCompact(central.mean)})</text>
        {optBand && <>
          <rect x="315" y="-9" width="12" height="9" rx="2" fill="#146c43" fillOpacity="0.22" stroke="#146c43" strokeOpacity="0.6" />
          <text x="332" y="0">Banda óptima</text>
        </>}
      </g>
    </svg>
    <ChartConclusion>
      <strong>{skewLabel(stats.pearsonSkewness)} · {kurtosisLabel(stats.kurtosis)}.</strong> {shapeNote}
    </ChartConclusion>
  </figure>
}

function EquipmentBoxplot({
  dataset, evaluation, cleaning, field,
}: {
  dataset: ColumnarDataset; evaluation: EvaluationResult; cleaning: CleaningOptions; field: NumericKey
}) {
  const groups = useMemo(() => {
    const map = new Map<string, number[]>()
    const b = evaluation.boundsByVar[field]
    for (let i = 0; i < evaluation.cleanIndices.length; i++) {
      const idx = evaluation.cleanIndices[i]
      if (isCellExcluded(dataset, idx, field, cleaning, b)) continue
      const eqName = dataset.eqDict[dataset.eq[idx]] || 'Sin nombre'
      let arr = map.get(eqName)
      if (!arr) { arr = []; map.set(eqName, arr) }
      arr.push(dataset.cols[field][idx])
    }
    return Array.from(map.entries())
      .filter(([, vals]) => vals.length >= 4)
      .map(([name, vals]): { name: string; box: BoxStats } => ({ name, box: boxSummary(vals) }))
      .sort((a, b) => b.box.n - a.box.n)
      .slice(0, 12)
  }, [dataset, evaluation, cleaning, field])

  if (!groups.length) return <Empty message="No hay suficientes registros por equipo para dibujar cajas." />
  const meta = NUMERIC_META[field]
  const width = 620
  const left = 132
  const right = 596
  const base = 26 + groups.length * 32
  const minVal = Math.min(...groups.map(g => g.box.whiskerLow ?? 0))
  const maxVal = Math.max(...groups.map(g => g.box.whiskerHigh ?? 1), minVal + 1)
  const scale = scaleLinear([minVal, maxVal], [left, right]).nice(5)
  const mostControlled = [...groups].filter(g => g.box.iqr !== null).sort((a, b) => (a.box.iqr ?? Infinity) - (b.box.iqr ?? Infinity))[0]

  return <figure className="card chart-card">
    <figcaption>
      <h3>Diagrama de cajas por equipo: {meta.label}</h3>
      <p>La caja reúne el 50 % central (RIC = Q₃ − Q₁); caja más estrecha indica mayor estabilidad operativa.</p>
    </figcaption>
    <div className="chart-scroll">
      <svg className="data-chart" viewBox={`0 0 ${width} ${base + 40}`} role="img" aria-label={`Boxplot de ${meta.label} por equipo`}>
        {scale.ticks(5).map(tick => (
          <g key={tick}>
            <line className="chart-gridline" x1={scale(tick)} x2={scale(tick)} y1={14} y2={base} />
            <text x={scale(tick)} y={base + 16} className="axis-label" textAnchor="middle">{fmtCompact(tick)}</text>
          </g>
        ))}
        {groups.map(({ name, box }, i) => {
          const y = 26 + i * 32
          const color = equipmentColor(name)
          const wl = Math.max(minVal, Math.min(maxVal, box.whiskerLow ?? minVal))
          const wh = Math.max(minVal, Math.min(maxVal, box.whiskerHigh ?? maxVal))
          const q1 = Math.max(minVal, Math.min(maxVal, box.q1 ?? wl))
          const q3 = Math.max(minVal, Math.min(maxVal, box.q3 ?? wh))
          const med = Math.max(minVal, Math.min(maxVal, box.median ?? q1))
          return <g key={name}>
            <text x={14} y={y + 4} className="chart-parish">{name.length > 18 ? name.slice(0, 17) + '…' : name}</text>
            <line x1={scale(wl)} x2={scale(wh)} y1={y} y2={y} stroke={color} strokeWidth={1.6} />
            <line x1={scale(wl)} x2={scale(wl)} y1={y - 5} y2={y + 5} stroke={color} />
            <line x1={scale(wh)} x2={scale(wh)} y1={y - 5} y2={y + 5} stroke={color} />
            <rect x={scale(q1)} y={y - 8} width={Math.max(2, scale(q3) - scale(q1))} height={16} rx={2}
              fill={color} fillOpacity={0.24} stroke={color} strokeWidth={1.4} />
            <line x1={scale(med)} x2={scale(med)} y1={y - 8} y2={y + 8} stroke={color} strokeWidth={2.6} />
            <title>{`${name} (n=${box.n}): Q1=${fmtNum(box.q1)}, Mediana=${fmtNum(box.median)}, Q3=${fmtNum(box.q3)}, RIC=${fmtNum(box.iqr)}, ${box.outlierCount} atípicos 1,5×RIC`}</title>
          </g>
        })}
        <text x={(left + right) / 2} y={base + 33} className="axis-title" textAnchor="middle">{meta.label} ({meta.unit}) · Bigotes Tukey 1,5×RIC</text>
      </svg>
    </div>
    <ChartConclusion>
      {mostControlled
        ? `El equipo más homogéneo (menor RIC) es ${mostControlled.name} con RIC = ${fmtStat(mostControlled.box.iqr)} ${meta.unit} (mediana ${fmtStat(mostControlled.box.median)} ${meta.unit}, ${fmtInt(mostControlled.box.outlierCount)} atípicos 1,5×RIC).`
        : 'Compara el ancho de las cajas para identificar qué equipos operan con menor variabilidad.'}
    </ChartConclusion>
  </figure>
}

export function DispersionPanel({
  dataset, evaluation, cleaning, scopeLabel, xKey, yKey, onChangePair, onNavigate,
}: DispersionPanelProps) {
  const [subTab, setSubTab] = useState<SubTab>('dispersion')
  const [percentile, setPercentile] = useState(75)
  const [boxField, setBoxField] = useState<NumericKey>(xKey)

  const system = useMemo(() => dominantSystem(dataset, evaluation.cleanIndices), [dataset, evaluation.cleanIndices])

  const xSummary: VarSummary = useMemo(() => {
    const vals = evaluation.extractColumn(xKey)
    return {
      shortRole: 'Var. A', role: 'Variable seleccionada A', key: xKey,
      label: NUMERIC_META[xKey].label, unit: NUMERIC_META[xKey].unit,
      stats: dispersion(vals), central: centralTendency(vals),
      hist: histogram(vals), ordered: sorted(vals),
    }
  }, [evaluation, xKey])

  const ySummary: VarSummary = useMemo(() => {
    const vals = evaluation.extractColumn(yKey)
    return {
      shortRole: 'Var. B', role: 'Variable seleccionada B', key: yKey,
      label: NUMERIC_META[yKey].label, unit: NUMERIC_META[yKey].unit,
      stats: dispersion(vals), central: centralTendency(vals),
      hist: histogram(vals), ordered: sorted(vals),
    }
  }, [evaluation, yKey])

  const pkX = quantile(xSummary.ordered, percentile / 100)
  const pkY = quantile(ySummary.ordered, percentile / 100)

  return <section className="dispersion-section" aria-labelledby="disp-title">
    <SectionTitle
      id="disp-title"
      eyebrow="Tendencia central, dispersión, posición y forma"
      title="Medidas descriptivas sobre la base activa"
      description={`Calculado en vivo sobre ${fmtInt(evaluation.report.afterRowRules)} filas (${scopeLabel}). NA nunca se rellena con 0.`}
      action={
        <div className="inline-controls">
          <label className="compact-select">Var. A
            <select value={xKey} onChange={e => { const v = e.target.value as NumericKey; onChangePair(v, yKey); setBoxField(v) }}>
              {NUMERIC_KEYS.map(k => <option key={k} value={k}>{NUMERIC_META[k].shortLabel}</option>)}
            </select>
          </label>
          <label className="compact-select">Var. B
            <select value={yKey} onChange={e => onChangePair(xKey, e.target.value as NumericKey)}>
              {NUMERIC_KEYS.map(k => <option key={k} value={k}>{NUMERIC_META[k].shortLabel}</option>)}
            </select>
          </label>
        </div>
      }
    />

    <div className="panel-tabs" role="group" aria-label="Vistas descriptivas">
      <button type="button" aria-pressed={subTab === 'dispersion'} onClick={() => setSubTab('dispersion')}>Dispersión y cajas</button>
      <button type="button" aria-pressed={subTab === 'central'} onClick={() => setSubTab('central')}>Tendencia central y forma</button>
      <button type="button" aria-pressed={subTab === 'percentiles'} onClick={() => setSubTab('percentiles')}>Percentiles y tabla</button>
    </div>

    {subTab === 'dispersion' && <>
      <div className="dispersion-grid">
        <DispersionCard item={xSummary} />
        <DispersionCard item={ySummary} />
      </div>
      <div className="charts-grid">
        <RangeSpreadTrack x={xSummary} y={ySummary} />
        <CvComparisonChart x={xSummary} y={ySummary} scopeLabel={scopeLabel} />
        <TemporalMedianChart dataset={dataset} evaluation={evaluation} cleaning={cleaning} field={boxField} />
        <div>
          <div className="scatter-toolbar">
            <label className="compact-select">Boxplot / Serie de
              <select value={boxField} onChange={e => setBoxField(e.target.value as NumericKey)}>
                {NUMERIC_KEYS.map(k => <option key={k} value={k}>{NUMERIC_META[k].label}</option>)}
              </select>
            </label>
          </div>
          <EquipmentBoxplot dataset={dataset} evaluation={evaluation} cleaning={cleaning} field={boxField} />
        </div>
      </div>
    </>}

    {subTab === 'central' && <>
      <div className="dispersion-grid">
        <CentralShapeCard item={xSummary} />
        <CentralShapeCard item={ySummary} />
      </div>
      <div className="charts-grid">
        <ShapeHistogram item={xSummary} color="#1b5a8a" optBand={OPERATING_BANDS[system][xKey]?.optimal} />
        <ShapeHistogram item={ySummary} color="#a52137" optBand={OPERATING_BANDS[system][yKey]?.optimal} />
      </div>
    </>}

    {subTab === 'percentiles' && <>
      <article className="card dispersion-card">
        <h3>Explorador de percentiles (P₁ a P₉₉) y cuartiles (Q₁, Q₂, Q₃)</h3>
        <div className="percentile-box">
          <div className="percentile-controls">
            <label className="loss-slider">
              <span>Percentil: <strong>P{percentile}</strong> ({percentile} % de los datos)</span>
              <input type="range" min={1} max={99} value={percentile} onChange={e => setPercentile(Number(e.target.value))} />
            </label>
            <div className="percentile-presets">
              {[{ k: 10, l: 'P₁₀' }, { k: 25, l: 'Q₁ · P₂₅' }, { k: 50, l: 'Q₂ · Mediana' }, { k: 75, l: 'Q₃ · P₇₅' }, { k: 90, l: 'P₉₀' }].map(p => (
                <button key={p.k} type="button" className="button ghost small" aria-pressed={percentile === p.k} onClick={() => setPercentile(p.k)}>{p.l}</button>
              ))}
            </div>
          </div>
          <div className="percentile-readout">
            <div><span>{xSummary.label} (P{percentile})</span><strong>{fmtStat(pkX)} {xSummary.unit}</strong></div>
            <div><span>{ySummary.label} (P{percentile})</span><strong>{fmtStat(pkY)} {ySummary.unit}</strong></div>
          </div>
          <p className="model-sample">
            Solo existen tres cuartiles (Q₁ = P₂₅, Q₂ = P₅₀, Q₃ = P₇₅; no existe Q₄). El rango intercuartílico (RIC = Q₃ − Q₁) agrupa el 50 % más concentrado de la operación.
          </p>
        </div>
      </article>

      <article className="card dispersion-card">
        <h3>Tabla completa de estadísticos ({scopeLabel})</h3>
        <DataTable
          rows={[xSummary, ySummary]}
          keyOfRow={i => i.shortRole}
          label="Tabla de tendencia central, dispersión y forma"
          columns={[
            { label: 'Variable', render: i => `${i.shortRole} · ${NUMERIC_META[i.key].shortLabel}` },
            { label: 'n', render: i => fmtInt(i.stats.n), align: 'right' },
            { label: 'Media', render: i => fmtStat(i.central.mean), align: 'right' },
            { label: 'Mediana', render: i => fmtStat(i.central.median), align: 'right' },
            { label: 'Moda ag.', render: i => fmtStat(i.central.groupedMode), align: 'right' },
            { label: 'M. geom.', render: i => fmtStat(i.central.geometricMean), align: 'right' },
            { label: 'M. arm.', render: i => fmtStat(i.central.harmonicMean), align: 'right' },
            { label: 'Q₁', render: i => fmtStat(i.stats.q1), align: 'right' },
            { label: 'Q₃', render: i => fmtStat(i.stats.q3), align: 'right' },
            { label: 'RIC', render: i => fmtStat(i.stats.iqr), align: 'right' },
            { label: 'Rango', render: i => fmtStat(i.stats.range), align: 'right' },
            { label: 's²', render: i => fmtStat(i.stats.variance), align: 'right' },
            { label: 's', render: i => fmtStat(i.stats.stdDev), align: 'right' },
            { label: 'CV', render: i => fmtPct(i.stats.cv), align: 'right' },
            { label: 'Aₛ', render: i => fmtStat(i.stats.pearsonSkewness), align: 'right' },
            { label: 'g₁', render: i => fmtStat(i.stats.skewness), align: 'right' },
            { label: 'g₂', render: i => fmtStat(i.stats.kurtosis), align: 'right' },
          ]}
        />
        <Details title="Fórmulas y criterio metodológico (NA ≠ 0)">
          <ul className="guide-bullets">
            <li><strong>NA ≠ 0:</strong> «No disp», «No Hay dato» y celdas vacías se excluyen y nunca se reemplazan por 0.</li>
            <li><strong>Tendencia central:</strong> Media aritmética x̄ = Σxᵢ/n; Mediana Q₂; Moda agrupada (Czuber, clases de Sturges); Media geométrica G = (∏xᵢ)^(1/n) y Media armónica H = n / Σ(1/xᵢ), ambas definidas solo si todos los datos son positivos (xᵢ &gt; 0).</li>
            <li><strong>Dispersión:</strong> Rango = máx − mín; Varianza muestral s² = Σ(xᵢ − x̄)²/(n − 1); Desviación estándar s = √s²; CV = (s/x̄)×100 %.</li>
            <li><strong>Forma (sin ajuste muestral):</strong> Aₛ = 3(x̄ − Q₂)/s; g₁ = Σ((xᵢ − x̄)/s)³ / n; Exceso de curtosis g₂ = [Σ((xᵢ − x̄)/s)⁴ / n] − 3 (≈ 0 mesocúrtica; &gt; 0 leptocúrtica; &lt; 0 platicúrtica).</li>
          </ul>
        </Details>
      </article>
    </>}

    <div className="next-action">
      <span className="next-hint">Explora por qué se relacionan las variables y el modelo lineal</span>
      <div className="next-buttons">
        <button type="button" className="button ghost" onClick={() => onNavigate('#depuracion')}>← Depuración y outliers</button>
        <button type="button" className="button" onClick={() => onNavigate('#estadisticas')}>Matriz, regresión y costo 3D <ArrowRight size={17} aria-hidden="true" /></button>
      </div>
    </div>
  </section>
}
