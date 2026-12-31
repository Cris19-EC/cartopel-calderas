import { scaleLinear } from 'd3-scale'
import { AlertTriangle, ArrowRight, CheckCircle2, Gauge, GitCompareArrows, Info, ShieldAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { EvaluationResult } from '../analysis/cleaning'
import { fmtDateInt, fmtInt, fmtNum, fmtPct, fmtStat } from '../analysis/format'
import {
  compareEquipments, evaluateManualReading, findCriticalEvents, summarizeHealthByEquipment,
  summarizeHealthByParam, summarizeHealthByPeriod,
} from '../analysis/health'
import { NUMERIC_META, OPERATING_BANDS, STATUS_META, SYSTEM_LABELS } from '../config'
import type { CleaningOptions, ColumnarDataset, NumericKey, OperationalStatus } from '../types'
import { ChartConclusion, DataTable, Details, Empty, SectionTitle, StatusBadge } from './common'

interface BoilerHealthPanelProps {
  dataset: ColumnarDataset
  evaluation: EvaluationResult
  cleaning: CleaningOptions
  scopeLabel: string
  onToggleEquipo: (name: string) => void
  onNavigate: (hash: string) => void
}

type SimKey = 'ph' | 'conductivity' | 'alkOH' | 'hardness' | 'silica' | 'sulfite'
const SIM_KEYS: SimKey[] = ['ph', 'conductivity', 'alkOH', 'hardness', 'silica', 'sulfite']

const SIM_PRESETS: { label: string; values: Record<SimKey, string> }[] = [
  { label: 'Óptimo típico', values: { ph: '11.2', conductivity: '1250', alkOH: '160', hardness: '1', silica: '48', sulfite: '42' } },
  { label: 'Riesgo corrosión', values: { ph: '9.1', conductivity: '450', alkOH: '20', hardness: '1', silica: '30', sulfite: '5' } },
  { label: 'Incrustación y arrastre', values: { ph: '12.6', conductivity: '3800', alkOH: '520', hardness: '14', silica: '165', sulfite: '130' } },
]

export function BoilerHealthPanel({
  dataset, evaluation, cleaning, scopeLabel, onToggleEquipo, onNavigate,
}: BoilerHealthPanelProps) {
  const [selectedParam, setSelectedParam] = useState<string>('all')
  const [simValues, setSimValues] = useState<Record<SimKey, string>>(SIM_PRESETS[0].values)

  const equipments = useMemo(
    () => summarizeHealthByEquipment(dataset, evaluation, cleaning),
    [dataset, evaluation, cleaning],
  )
  const period = useMemo(() => summarizeHealthByPeriod(dataset, evaluation), [dataset, evaluation])
  const paramSummary = useMemo(
    () => summarizeHealthByParam(dataset, evaluation, cleaning),
    [dataset, evaluation, cleaning],
  )
  const criticalEvents = useMemo(
    () => findCriticalEvents(dataset, evaluation, cleaning, 150),
    [dataset, evaluation, cleaning],
  )

  const uniqueEqNames = useMemo(() => Array.from(new Set(equipments.map(e => e.name))), [equipments])
  const [eqA, setEqA] = useState<string>('')
  const [eqB, setEqB] = useState<string>('')
  const activeEqA = eqA && uniqueEqNames.includes(eqA) ? eqA : (uniqueEqNames[0] ?? '')
  const activeEqB = eqB && uniqueEqNames.includes(eqB) ? eqB : (uniqueEqNames[1] ?? uniqueEqNames[0] ?? '')

  const comparison = useMemo(
    () => (activeEqA && activeEqB && activeEqA !== activeEqB
      ? compareEquipments(dataset, evaluation, cleaning, activeEqA, activeEqB)
      : null),
    [dataset, evaluation, cleaning, activeEqA, activeEqB],
  )

  const simResult = useMemo(() => {
    const parsed: Partial<Record<NumericKey, number | ''>> = {}
    for (const k of SIM_KEYS) {
      const raw = simValues[k].trim().replace(',', '.')
      parsed[k] = raw === '' ? '' : Number.isFinite(Number(raw)) ? Number(raw) : ''
    }
    return evaluateManualReading(paramSummary.system, parsed)
  }, [paramSummary.system, simValues])

  if (!evaluation.cleanIndices.length) return <Empty />

  const bestEq = [...equipments].filter(e => (e.optimo + e.normal + e.alerta + e.pesimo) >= 30 && e.avgScore !== null)
    .sort((a, b) => (b.avgScore ?? 0) - (a.avgScore ?? 0))[0]
  const worstEq = [...equipments].filter(e => (e.optimo + e.normal + e.alerta + e.pesimo) >= 30 && e.avgScore !== null)
    .sort((a, b) => (a.avgScore ?? 0) - (b.avgScore ?? 0))[0]
  const shownParams = selectedParam === 'all' ? paramSummary.params : paramSummary.params.filter(p => p.key === selectedParam)

  const pts = period.points
  const chartW = 620
  const chartH = 224
  const left = 48
  const right = 598
  const top = 20
  const bottom = 180
  const xScale = scaleLinear([0, Math.max(1, pts.length - 1)], [left, right])
  const yPct = scaleLinear([0, 1], [bottom, top])
  const goodPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i)} ${yPct(p.goodPct)}`).join(' ')
  const badPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i)} ${yPct(p.badPct)}`).join(' ')

  return <section className="health-section" aria-labelledby="health-title">
    <SectionTitle
      id="health-title"
      eyebrow="Diagnóstico operativo · Normas ASME / ABMA"
      title={`Estado de operación: ${SYSTEM_LABELS[paramSummary.system]}`}
      description={`Evalúa cada lectura activa dentro de «${scopeLabel}». Las filas en reposo / stand-by se separan automáticamente para no inflar falsos «Pésimo».`}
      action={<button type="button" className="button ghost small" onClick={() => onNavigate('#guia')}>
        <Info size={15} aria-hidden="true" /> ¿Cómo se califican?
      </button>}
    />

    <div className="charts-grid">
      <figure className="card chart-card">
        <figcaption>
          <h3>Desempeño por caldera / equipo</h3>
          <p>Óptimo, Normal, Alerta y Pésimo solo sobre operación activa; gris indica Reposo / Stand-by. Clic para filtrar.</p>
        </figcaption>
        <div className="eq-stacked-list">
          {equipments.slice(0, 12).map(eq => {
            const ev = eq.optimo + eq.normal + eq.alerta + eq.pesimo
            const totBar = Math.max(1, ev + eq.standby)
            return <button key={`${eq.dest}-${eq.name}`} type="button" className="eq-stacked-row" onClick={() => onToggleEquipo(eq.name)}>
              <div className="eq-stacked-head">
                <strong>{eq.name}</strong>
                <span>{eq.avgScore !== null ? `${fmtStat(eq.avgScore)}/100` : 'Solo reposo'} · {fmtInt(ev)} activas</span>
              </div>
              <div className="eq-stacked-bar">
                {(['optimo', 'normal', 'alerta', 'pesimo', 'standby'] as OperationalStatus[]).map(st => {
                  const pct = (eq[st] / totBar) * 100
                  return pct > 0 ? (
                    <span key={st} style={{ width: `${pct}%`, background: STATUS_META[st].color }}
                      title={`${STATUS_META[st].label}: ${fmtInt(eq[st])} (${pct.toFixed(1)} %)`} />
                  ) : null
                })}
              </div>
              <small>
                Activas → Óptimo {fmtPct(ev > 0 ? eq.optimo / ev : null)} · Normal {fmtPct(ev > 0 ? eq.normal / ev : null)} · Pésimo {fmtPct(ev > 0 ? eq.pesimo / ev : null)}
                {eq.standby > 0 ? ` · Reposo: ${fmtInt(eq.standby)}` : ''}
                {eq.worstParam ? ` · Desvío: ${NUMERIC_META[eq.worstParam].shortLabel}` : ''}
              </small>
            </button>
          })}
        </div>
        <ChartConclusion>
          {bestEq && worstEq
            ? `En operación activa (excluyendo stand-by), el mejor desempeño es ${bestEq.name} (${fmtStat(bestEq.avgScore)}/100, ${fmtPct(bestEq.goodPct)} en óptimo/normal) y el más exigente es ${worstEq.name} (${fmtStat(worstEq.avgScore)}/100${worstEq.worstParam ? `, desvíos en ${NUMERIC_META[worstEq.worstParam].shortLabel}` : ''}).`
            : 'Se requieren equipos con al menos 30 registros activos para comparar su desempeño.'}
        </ChartConclusion>
      </figure>

      <figure className="card chart-card">
        <figcaption>
          <h3>{period.mode === 'month' ? `Evolución mensual (${period.year})` : `Evolución anual (${pts[0]?.label ?? '—'}–${pts.at(-1)?.label ?? '—'})`}</h3>
          <p>{period.mode === 'month'
            ? 'Segmentación por un solo año: se muestra mes a mes.'
            : 'Porcentaje de lecturas activas en rango seguro frente a Pésimo. Filtra 1 año en «Segmentar» para ver mes a mes.'}</p>
        </figcaption>
        {pts.length >= 2 ? <svg className="data-chart" viewBox={`0 0 ${chartW} ${chartH}`} role="img" aria-label="Evolución temporal del porcentaje óptimo, normal y pésimo">
          {[0, 0.25, 0.5, 0.75, 1].map(tick => (
            <g key={tick}>
              <line className="chart-gridline" x1={left} x2={right} y1={yPct(tick)} y2={yPct(tick)} />
              <text className="axis-label" x={left - 8} y={yPct(tick) + 4} textAnchor="end">{Math.round(tick * 100)}%</text>
            </g>
          ))}
          <path d={goodPath} fill="none" stroke="#146c43" strokeWidth="2.6" strokeLinejoin="round" />
          <path d={badPath} fill="none" stroke="#a52137" strokeWidth="2.4" strokeDasharray="5 3" strokeLinejoin="round" />
          {pts.map((p, i) => (
            <g key={p.key}>
              <circle cx={xScale(i)} cy={yPct(p.goodPct)} r="3.6" fill="#146c43">
                <title>{`${p.label}: ${fmtPct(p.goodPct)} Óptimo/Normal (${fmtInt(p.total)} filas)`}</title>
              </circle>
              <circle cx={xScale(i)} cy={yPct(p.badPct)} r="3.2" fill="#a52137">
                <title>{`${p.label}: ${fmtPct(p.badPct)} Pésimo`}</title>
              </circle>
              {(period.mode === 'month' || i === 0 || i === pts.length - 1 || (i % Math.max(1, Math.ceil(pts.length / 7)) === 0 && i < pts.length - 2)) && (
                <text className="axis-label" x={xScale(i)} y={bottom + 19} textAnchor="middle">{p.label}</text>
              )}
            </g>
          ))}
          <g transform="translate(48 214)" fontSize="11" fill="#475b70">
            <line x1="0" x2="18" y1="-4" y2="-4" stroke="#146c43" strokeWidth="2.6" />
            <text x="23" y="0">Óptimo + Normal</text>
            <line x1="140" x2="158" y1="-4" y2="-4" stroke="#a52137" strokeWidth="2.4" strokeDasharray="5 3" />
            <text x="163" y="0">Pésimo</text>
          </g>
        </svg> : <Empty message="Amplía el rango temporal para ver la tendencia." />}
        <ChartConclusion>
          {pts.length >= 2 && (() => {
            const bestP = [...pts].sort((a, b) => b.goodPct - a.goodPct)[0]
            const worstP = [...pts].sort((a, b) => a.goodPct - b.goodPct)[0]
            return `El periodo más estable fue ${bestP.label} (${fmtPct(bestP.goodPct)} en rango seguro) y el más exigente fue ${worstP.label} (${fmtPct(worstP.goodPct)} en rango seguro, ${fmtPct(worstP.badPct)} pésimo).`
          })()}
        </ChartConclusion>
      </figure>
    </div>

    {/* M2: Interactive Simulator + 2-Boiler Comparator */}
    <div className="charts-grid">
      <article className="card sim-card">
        <div className="card-inner-head">
          <div className="chem-head">
            <Gauge size={18} aria-hidden="true" />
            <div>
              <span className="eyebrow">Simulador interactivo</span>
              <h3>¿Cómo está operando mi caldera?</h3>
            </div>
          </div>
          <StatusBadge status={simResult.overall} />
        </div>
        <div className="quick-picks">
          {SIM_PRESETS.map(p => (
            <button key={p.label} type="button" className="eq-pill" onClick={() => setSimValues(p.values)}>{p.label}</button>
          ))}
        </div>
        <div className="sim-inputs">
          {SIM_KEYS.map(k => (
            <label key={k}>
              <span>{NUMERIC_META[k].shortLabel} ({NUMERIC_META[k].unit})</span>
              <input type="number" step="any" value={simValues[k]}
                onChange={e => setSimValues(cur => ({ ...cur, [k]: e.target.value }))} />
            </label>
          ))}
        </div>
        <div className="sim-verdict">
          <strong>Puntaje estimado: {simResult.score !== null ? `${fmtStat(simResult.score)} / 100` : '—'}</strong>
          <span>Evaluado con bandas ASME / ABMA de {SYSTEM_LABELS[paramSummary.system]}.</span>
        </div>
        <ul className="sim-items">
          {simResult.items.map(it => (
            <li key={it.key}>
              <div className="sim-item-head">
                <strong>{NUMERIC_META[it.key].shortLabel}: {fmtNum(it.value)} {NUMERIC_META[it.key].unit}</strong>
                <StatusBadge status={it.status} />
              </div>
              <p>{it.explanation} <em>Acción:</em> {it.action}</p>
            </li>
          ))}
        </ul>
      </article>

      <article className="card sim-card">
        <div className="card-inner-head">
          <div className="chem-head">
            <GitCompareArrows size={18} aria-hidden="true" />
            <div>
              <span className="eyebrow">Comparador lado a lado</span>
              <h3>Compara 2 calderas o equipos</h3>
            </div>
          </div>
        </div>
        {uniqueEqNames.length >= 2 ? <>
          <div className="year-inputs">
            <label>Equipo A
              <select value={activeEqA} onChange={e => setEqA(e.target.value)}>
                {uniqueEqNames.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label>Equipo B
              <select value={activeEqB} onChange={e => setEqB(e.target.value)}>
                {uniqueEqNames.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>
          {comparison ? <>
            <div className="comp-summary">
              <div className={((comparison.scoreA ?? 0) >= (comparison.scoreB ?? 0)) ? 'is-winner' : undefined}>
                <strong>{comparison.nameA}</strong>
                <span>{comparison.scoreA !== null ? `${fmtStat(comparison.scoreA)}/100` : '—'} · {fmtPct(comparison.goodPctA)} bien</span>
                <small>{fmtInt(comparison.activeA)} activas · {fmtInt(comparison.standbyA)} reposo</small>
              </div>
              <div className={((comparison.scoreB ?? 0) > (comparison.scoreA ?? 0)) ? 'is-winner' : undefined}>
                <strong>{comparison.nameB}</strong>
                <span>{comparison.scoreB !== null ? `${fmtStat(comparison.scoreB)}/100` : '—'} · {fmtPct(comparison.goodPctB)} bien</span>
                <small>{fmtInt(comparison.activeB)} activas · {fmtInt(comparison.standbyB)} reposo</small>
              </div>
            </div>
            <DataTable
              label="Comparación lado a lado de equipos"
              keyOfRow={r => r.key}
              rows={comparison.params}
              columns={[
                { label: 'Parámetro', render: r => <strong>{NUMERIC_META[r.key].shortLabel}</strong> },
                { label: `${comparison.nameA} (Med / CV)`, render: r => `${fmtNum(r.medianA)} / ${fmtPct(r.cvA)}`, align: 'right' },
                { label: `${comparison.nameB} (Med / CV)`, render: r => `${fmtNum(r.medianB)} / ${fmtPct(r.cvB)}`, align: 'right' },
                { label: 'Más estable', render: r => {
                  if (r.cvA === null || r.cvB === null) return '—'
                  return Math.abs(r.cvA - r.cvB) < 0.01 ? 'Empate' : r.cvA < r.cvB ? comparison.nameA : comparison.nameB
                } },
              ]}
            />
          </> : <Empty message="Elige dos equipos distintos para comparar sus parámetros." />}
        </> : <Empty message="Amplía el filtro de equipos para comparar dos calderas lado a lado." />}
      </article>
    </div>

    <div className="param-head-row">
      <h3>Diagnóstico por parámetro: ¿por qué está bien o mal?</h3>
      <div className="panel-tabs" role="group" aria-label="Filtrar diagnóstico por parámetro">
        <button type="button" aria-pressed={selectedParam === 'all'} onClick={() => setSelectedParam('all')}>Todos</button>
        {paramSummary.params.map(p => (
          <button key={p.key} type="button" aria-pressed={selectedParam === p.key} onClick={() => setSelectedParam(p.key)}>
            {NUMERIC_META[p.key].shortLabel}
          </button>
        ))}
      </div>
    </div>

    <div className="param-diag-grid">
      {shownParams.map(param => {
        const meta = NUMERIC_META[param.key]
        const band = OPERATING_BANDS[param.system][param.key]!
        const domMin = Math.min(band.alert[0], param.q1 ?? band.alert[0]) * (band.alert[0] > 0 ? 0.92 : 1)
        const domMax = Math.max(band.alert[1], param.q3 ?? band.alert[1]) * 1.08
        const span = Math.max(1e-6, domMax - domMin)
        const pos = (v: number) => Math.max(0, Math.min(100, ((v - domMin) / span) * 100))

        const statusTone: OperationalStatus = param.total === 0 ? 'sin_dato'
          : param.goodPct >= 0.85 ? 'optimo'
            : param.goodPct >= 0.65 ? 'normal'
              : param.badPct < 0.2 ? 'alerta' : 'pesimo'

        return <article key={param.key} className="card param-card">
          <div className="param-card-top">
            <div>
              <span className="eyebrow">{meta.unit} · n = {fmtInt(param.total)} activas</span>
              <h4>{meta.label}</h4>
            </div>
            <StatusBadge status={statusTone} />
          </div>

          <div className="band-track-wrap">
            <div className="band-track">
              <span className="band-seg is-bad" style={{ left: '0%', width: '100%' }} />
              <span className="band-seg is-alert" style={{ left: `${pos(band.alert[0])}%`, width: `${Math.max(0, pos(band.alert[1]) - pos(band.alert[0]))}%` }} />
              <span className="band-seg is-normal" style={{ left: `${pos(band.normal[0])}%`, width: `${Math.max(0, pos(band.normal[1]) - pos(band.normal[0]))}%` }} />
              <span className="band-seg is-opt" style={{ left: `${pos(band.optimal[0])}%`, width: `${Math.max(0, pos(band.optimal[1]) - pos(band.optimal[0]))}%` }} />
              {param.q1 !== null && param.q3 !== null && (
                <span className="band-iqr" style={{ left: `${pos(param.q1)}%`, width: `${Math.max(1.5, pos(param.q3) - pos(param.q1))}%` }}
                  title={`50 % central observado: Q1=${fmtNum(param.q1)} a Q3=${fmtNum(param.q3)}`} />
              )}
              {param.median !== null && (
                <span className="band-median" style={{ left: `${pos(param.median)}%` }}
                  title={`Mediana observada: ${fmtNum(param.median)} ${meta.unit}`} />
              )}
            </div>
            <div className="band-labels">
              <span>Óptimo: {fmtNum(band.optimal[0])}–{fmtNum(band.optimal[1])}</span>
              <span>Normal: {fmtNum(band.normal[0])}–{fmtNum(band.normal[1])}</span>
              <span>Mediana: <strong>{fmtNum(param.median)}</strong></span>
            </div>
          </div>

          <div className="param-counts">
            <span style={{ color: '#146c43' }}><CheckCircle2 size={13} aria-hidden="true" /> Óptimo {fmtPct(param.total ? param.optimo / param.total : null)}</span>
            <span style={{ color: '#1d568d' }}><Info size={13} aria-hidden="true" /> Normal {fmtPct(param.total ? param.normal / param.total : null)}</span>
            <span style={{ color: '#9c5a08' }}><AlertTriangle size={13} aria-hidden="true" /> Alerta {fmtPct(param.total ? param.alerta / param.total : null)}</span>
            <span style={{ color: '#a52137' }}><ShieldAlert size={13} aria-hidden="true" /> Pésimo {fmtPct(param.total ? param.pesimo / param.total : null)}</span>
          </div>

          <p className="param-diagnosis">{param.diagnosis}</p>

          <Details title="Explicación técnica: ¿qué pasa si baja o sube?">
            <ul className="guide-bullets">
              <li><strong>Rango óptimo ({fmtNum(band.optimal[0])}–{fmtNum(band.optimal[1])} {meta.unit}):</strong> {band.whyOptimal}</li>
              <li><strong>Si está demasiado bajo:</strong> {band.whyLow} <em>Acción:</em> {band.actionLow}</li>
              <li><strong>Si está demasiado alto:</strong> {band.whyHigh} <em>Acción:</em> {band.actionHigh}</li>
              <li><strong>Referencia:</strong> {band.source}.</li>
            </ul>
          </Details>
        </article>
      })}
    </div>

    <article className="card">
      <div className="card-inner-head">
        <h3>Muestra de eventos críticos («Pésimo» en operación activa)</h3>
        <span className="muted-tag">Primeros {fmtInt(criticalEvents.length)} detectados</span>
      </div>
      <DataTable
        rows={criticalEvents}
        keyOfRow={e => `${e.rowIndex}-${e.key}`}
        label="Eventos en estado pésimo"
        paginate
        pageSize={10}
        columns={[
          { label: 'Fecha', render: e => fmtDateInt(e.date) },
          { label: 'Equipo', render: e => e.eq },
          { label: 'Parámetro', render: e => NUMERIC_META[e.key].shortLabel },
          { label: 'Valor', render: e => <strong>{fmtNum(e.value)} {NUMERIC_META[e.key].unit}</strong>, align: 'right' },
          { label: 'Rango normal', render: e => e.expected, align: 'right' },
          { label: 'Por qué no está bien', render: e => e.reason },
        ]}
      />
    </article>

    <div className="next-action">
      <span className="next-hint">¿Quieres eliminar errores y valores extremos?</span>
      <div className="next-buttons">
        <button type="button" className="button ghost" onClick={() => onNavigate('#resumen')}>← Resumen</button>
        <button type="button" className="button" onClick={() => onNavigate('#depuracion')}>Ir a Depuración y outliers <ArrowRight size={17} aria-hidden="true" /></button>
      </div>
    </div>
  </section>
}
