import {
  Activity, ArrowRight, Check, Copy, Database, Droplets, Factory, Flame, Printer, ShieldAlert, Sparkles,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { fmtInt, fmtNum, fmtPct, fmtStat } from '../analysis/format'
import type { EvaluationResult } from '../analysis/cleaning'
import type { EquipmentHealth, StatusCounts } from '../analysis/health'
import { computeCyclesOfConcentration, type CircuitSummary } from '../analysis/industrial'
import { correlateArrays } from '../analysis/regression'
import { CARTOPEL_INFO, cleanModeLabel, STATUS_META } from '../config'
import type { CleaningOptions, ColumnarDataset, Filters } from '../types'

interface OverviewPanelProps {
  dataset: ColumnarDataset
  evaluation: EvaluationResult
  health: StatusCounts
  equipments: EquipmentHealth[]
  circuitOverview: CircuitSummary
  filters: Filters
  cleaning: CleaningOptions
  scopeLabel: string
  onSelectEquipo: (name: string) => void
  onFilterDestinos: (destinos: string[]) => void
  onQuickClean: () => void
  onPrint: () => void
  onNavigate: (hash: string) => void
}

export function OverviewPanel({
  dataset, evaluation, health, equipments, circuitOverview, filters, cleaning,
  scopeLabel, onSelectEquipo, onFilterDestinos, onQuickClean, onPrint, onNavigate,
}: OverviewPanelProps) {
  const [copied, setCopied] = useState(false)
  const impact = useMemo(() => {
    const rawPM = evaluation.extractPairRaw('alkP', 'alkM')
    const cleanPM = evaluation.extractPair('alkP', 'alkM')
    const rawCP = evaluation.extractPairRaw('conductivity', 'blowdowns')
    const cleanCP = evaluation.extractPair('conductivity', 'blowdowns')
    return {
      pmRaw: correlateArrays(rawPM.x, rawPM.y),
      pmClean: correlateArrays(cleanPM.x, cleanPM.y),
      cpRaw: correlateArrays(rawCP.x, rawCP.y),
      cpClean: correlateArrays(cleanCP.x, cleanCP.y),
    }
  }, [evaluation])

  const cocQuick = useMemo(
    () => computeCyclesOfConcentration(dataset, filters, cleaning, 'auto'),
    [dataset, filters, cleaning],
  )

  const topEquipments = equipments.slice(0, 8)
  const evaluated = health.optimo + health.normal + health.alerta + health.pesimo

  const copySummary = async () => {
    const lines = [
      `Resumen Ejecutivo ${CARTOPEL_INFO.brand} (${CARTOPEL_INFO.site}) — ${scopeLabel}`,
      `Normas: ${CARTOPEL_INFO.certifications}`,
      `Reglas de depuración: ${cleanModeLabel(cleaning)}`,
      `Filas activas en vista: ${fmtInt(evaluation.report.afterRowRules)} (de ${fmtInt(dataset.n)} totales) · Reposo/Stand-by: ${fmtInt(health.standby)}`,
      `Operación evaluada (${fmtInt(evaluated)} filas): Óptimo ${fmtPct(evaluated ? health.optimo / evaluated : null)}, Normal ${fmtPct(evaluated ? health.normal / evaluated : null)}, Alerta ${fmtPct(evaluated ? health.alerta / evaluated : null)}, Pésimo ${fmtPct(evaluated ? health.pesimo / evaluated : null)}`,
      `Índice operativo promedio (ASME/ABMA): ${health.avgScore !== null ? `${fmtStat(health.avgScore)} / 100` : '—'}`,
      `Ciclos de concentración (CoC mediano): ${cocQuick.medianCoC !== null ? `${fmtNum(cocQuick.medianCoC)}× (purga est. ${fmtNum(cocQuick.estBlowdownPct)} %)` : '—'}`,
      `Pureza retorno condensados Cartopel/Ondutec: ${fmtPct(circuitOverview.condensado.condN > 0 ? circuitOverview.condensado.purityPct : null)} (${fmtInt(circuitOverview.condensado.over120)} eventos > 120 µS/cm)`,
      `Correlación Alc. P ↔ Alc. M: r crudo = ${impact.pmRaw.ok ? fmtStat(impact.pmRaw.r) : '—'} | r actual = ${impact.pmClean.ok ? fmtStat(impact.pmClean.r) : '—'}`,
      `Correlación Conductividad ↔ Purgas: r crudo = ${impact.cpRaw.ok ? fmtStat(impact.cpRaw.r) : '—'} | r actual = ${impact.cpClean.ok ? fmtStat(impact.cpClean.r) : '—'}`,
    ]
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2400)
    } catch {
      setCopied(false)
    }
  }

  return <section className="overview-section" aria-label="Resumen general de calderas">
    <div className="hero">
      <div className="hero-copy">
        <div className="hero-location"><Factory size={14} aria-hidden="true" /> {CARTOPEL_INFO.site.toUpperCase()} · {dataset.minYear}–{dataset.maxYear}</div>
        <h1>Control industrial de calderas, vapor y condensados</h1>
        <p>
          Analiza <strong>{fmtInt(dataset.n)}</strong> registros fisicoquímicos de <strong>Molino Papelero &amp; Corrugadora</strong>.
          Evalúa ciclos de concentración (CoC), recuperación de condensados <strong>Cartopel / Ondutec</strong>, estabilidad SPC y desempeño ASME/ABMA en tiempo real.
        </p>
        <div className="hero-actions">
          <button type="button" className="button hero-button" onClick={() => onNavigate('#operacion')}>
            <Factory size={17} aria-hidden="true" /> Operación Planta (CoC y Condensados) <ArrowRight size={17} aria-hidden="true" />
          </button>
          <button type="button" className="button hero-secondary" onClick={() => onNavigate('#estado')}>
            <Activity size={17} aria-hidden="true" /> Estado de calderas
          </button>
        </div>
      </div>
      <div className="hero-status-box" aria-label="Distribución de estados operativos">
        <h3>Semáforo en operación activa</h3>
        <div className="hero-bar">
          {(['optimo', 'normal', 'alerta', 'pesimo'] as const).map(st => {
            const count = health[st]
            const pct = evaluated > 0 ? (count / evaluated) * 100 : 0
            return pct > 0 ? (
              <span key={st} style={{ width: `${pct}%`, background: st === 'optimo' ? '#20a372' : STATUS_META[st].color }}
                title={`${STATUS_META[st].label}: ${fmtInt(count)} (${pct.toFixed(1).replace('.', ',')} %)`} />
            ) : null
          })}
        </div>
        <ul>
          {(['optimo', 'normal', 'alerta', 'pesimo'] as const).map(st => (
            <li key={st}>
              <i style={{ background: st === 'optimo' ? '#20a372' : STATUS_META[st].color }} aria-hidden="true" />
              <span>{STATUS_META[st].label}</span>
              <strong>{fmtPct(evaluated > 0 ? health[st] / evaluated : null)}</strong>
            </li>
          ))}
        </ul>
        {health.standby > 0 && (
          <div className="hero-standby-note">
            <span>Reposo / Stand-by (excluido del semáforo):</span>
            <strong>{fmtInt(health.standby)} filas</strong>
          </div>
        )}
        <button type="button" className="hero-guide-link" onClick={() => onNavigate('#guia')}>
          ¿Cómo se califica cada nivel? Ver guía y rangos →
        </button>
      </div>
    </div>

    <div aria-label="Estado del ciclo agua–vapor en 3 circuitos">
      <div className="param-head-row" style={{ marginBottom: '8px' }}>
        <h3 style={{ fontSize: '16.5px' }}>Estado del Ciclo Agua–Vapor (3 Circuitos)</h3>
        <span className="muted-tag">Clic en una etapa para enfocar</span>
      </div>
      <div className="circuit-strip">
        <button type="button" className="circuit-card is-teal"
          onClick={() => onFilterDestinos(['Alimentacion Calderas', 'Alimentacion Caldera FONTANA'])}>
          <div className="circuit-head">
            <div>
              <span className="circuit-step">Etapa 1 · Entrada</span>
              <h3>Agua de Alimentación</h3>
            </div>
            <span className="icon-tile sky"><Droplets size={17} aria-hidden="true" /></span>
          </div>
          <div className="circuit-stats">
            <div><span>Óptimo + Normal</span><strong>{fmtPct(circuitOverview.alimentacion.evaluated > 0 ? circuitOverview.alimentacion.goodPct : null)}</strong></div>
            <div><span>Cond. Mediana</span><strong>{circuitOverview.alimentacion.medianCond !== null ? `${fmtNum(circuitOverview.alimentacion.medianCond)} µS` : '—'}</strong></div>
          </div>
          <span className="circuit-cta">{fmtInt(circuitOverview.alimentacion.hardnessHits)} alertas dureza &gt; 1 ppm · Filtrar →</span>
        </button>

        <div className="circuit-arrow" aria-hidden="true"><ArrowRight size={22} /></div>

        <button type="button" className="circuit-card"
          onClick={() => onFilterDestinos(['Calderas'])}>
          <div className="circuit-head">
            <div>
              <span className="circuit-step">Etapa 2 · Generación</span>
              <h3>Calderas Activas</h3>
            </div>
            <span className="icon-tile mint"><Flame size={17} aria-hidden="true" /></span>
          </div>
          <div className="circuit-stats">
            <div><span>Óptimo + Normal</span><strong>{fmtPct(circuitOverview.caldera.evaluated > 0 ? circuitOverview.caldera.goodPct : null)}</strong></div>
            <div><span>Índice ASME</span><strong>{circuitOverview.caldera.avgScore !== null ? `${fmtStat(circuitOverview.caldera.avgScore)} / 100` : '—'}</strong></div>
          </div>
          <span className="circuit-cta">{fmtInt(circuitOverview.caldera.active)} activas · {fmtInt(circuitOverview.caldera.standby)} stand-by →</span>
        </button>

        <div className="circuit-arrow" aria-hidden="true"><ArrowRight size={22} /></div>

        <button type="button" className="circuit-card is-kraft"
          onClick={() => onNavigate('#operacion')}>
          <div className="circuit-head">
            <div>
              <span className="circuit-step">Etapa 3 · Recuperación</span>
              <h3>Condensados Cartopel / Ondutec</h3>
            </div>
            <span className="icon-tile kraft"><Factory size={17} aria-hidden="true" /></span>
          </div>
          <div className="circuit-stats">
            <div><span>Pureza ≤ 60 µS</span><strong>{fmtPct(circuitOverview.condensado.condN > 0 ? circuitOverview.condensado.purityPct : null)}</strong></div>
            <div><span>pH Mediano</span><strong>{circuitOverview.condensado.medianPh !== null ? fmtNum(circuitOverview.condensado.medianPh) : '—'}</strong></div>
          </div>
          <span className="circuit-cta">{fmtInt(circuitOverview.condensado.over120)} arrastres &gt; 120 µS · Auditar →</span>
        </button>
      </div>
    </div>

    <div className="kpi-grid">
      <article className="card kpi">
        <div className="kpi-caption"><span className="icon-tile sky"><Database size={17} aria-hidden="true" /></span><h2>Registros activos</h2></div>
        <strong>{fmtInt(evaluation.report.afterRowRules)}</strong>
        <p>De {fmtInt(dataset.n)} totales · {fmtInt(health.standby)} en stand-by.</p>
      </article>
      <article className="card kpi">
        <div className="kpi-caption"><span className="icon-tile mint"><Activity size={17} aria-hidden="true" /></span><h2>En nivel Óptimo + Normal</h2></div>
        <strong>{fmtPct(evaluated > 0 ? health.goodPct : null)}</strong>
        <p>{fmtInt(health.optimo + health.normal)} de {fmtInt(evaluated)} lecturas activas evaluadas.</p>
      </article>
      <article className="card kpi">
        <div className="kpi-caption"><span className="icon-tile sun"><ShieldAlert size={17} aria-hidden="true" /></span><h2>Errores y atípicos</h2></div>
        <strong>{fmtInt(evaluation.report.totalFlaggedAnomalies)}</strong>
        <p>{fmtInt(evaluation.report.impossibleCells)} imposibles · {fmtInt(evaluation.report.chemInconsistentRows)} P&gt;M · {fmtInt(evaluation.report.outlier15Cells)} Tukey.</p>
      </article>
      <article className="card kpi">
        <div className="kpi-caption"><span className="icon-tile rose"><Sparkles size={17} aria-hidden="true" /></span><h2>Índice operativo</h2></div>
        <strong>{health.avgScore !== null ? `${fmtStat(health.avgScore)} / 100` : '—'}</strong>
        <p>CoC mediano: {cocQuick.medianCoC !== null ? `${fmtNum(cocQuick.medianCoC)}×` : '—'} · ASME / ABMA.</p>
      </article>
    </div>

    <div className="overview-grid">
      <article className="card overview-card">
        <div className="overview-title">
          <h3>Salud operativa por equipo</h3>
          <span className="muted-tag">Clic para filtrar</span>
        </div>
        <ul className="eq-health-list">
          {topEquipments.map(eq => {
            const ev = eq.optimo + eq.normal + eq.alerta + eq.pesimo
            const totBar = Math.max(1, ev + eq.standby)
            return <li key={`${eq.dest}-${eq.name}`}>
              <button type="button" onClick={() => onSelectEquipo(eq.name)}>
                <div className="eq-row-head">
                  <strong>{eq.name}</strong>
                  <span>{ev > 0 ? fmtPct(eq.goodPct) + ' bien' : 'Solo reposo'}{eq.standby > 0 ? ` · ${fmtInt(eq.standby)} reposo` : ''}</span>
                </div>
                <div className="mini-stack" aria-hidden="true">
                  {(['optimo', 'normal', 'alerta', 'pesimo', 'standby'] as const).map(st => {
                    const pct = (eq[st] / totBar) * 100
                    return pct > 0 ? <span key={st} style={{ width: `${pct}%`, background: STATUS_META[st].color }} /> : null
                  })}
                </div>
              </button>
            </li>
          })}
        </ul>
      </article>

      <article className="card overview-card">
        <div className="overview-title">
          <h3>Por qué depurar transforma el análisis</h3>
          <span className="muted-tag">Crudo vs actual</span>
        </div>
        <p className="card-lead">
          Un solo error de digitación (como pH = 11.386 o Alc. M = 800.160 ppm) hunde las correlaciones reales. Observa el efecto en vivo:
        </p>
        <div className="impact-rows">
          <div>
            <span>Alcalinidad P ↔ Alcalinidad M</span>
            <strong>r crudo: {impact.pmRaw.ok ? fmtStat(impact.pmRaw.r) : '—'} → r actual: {impact.pmClean.ok ? fmtStat(impact.pmClean.r) : '—'}</strong>
          </div>
          <div>
            <span>Conductividad ↔ Purgas</span>
            <strong>r crudo: {impact.cpRaw.ok ? fmtStat(impact.cpRaw.r) : '—'} → r actual: {impact.cpClean.ok ? fmtStat(impact.cpClean.r) : '—'}</strong>
          </div>
        </div>
        <div className="overview-actions">
          <button type="button" className="button small" onClick={onQuickClean}>Aplicar limpieza completa</button>
          <button type="button" className="button ghost small" onClick={() => onNavigate('#depuracion')}>Inspeccionar atípicos</button>
          <button type="button" className="button ghost small" onClick={copySummary}>
            {copied ? <><Check size={14} aria-hidden="true" /> Resumen copiado</> : <><Copy size={14} aria-hidden="true" /> Copiar resumen</>}
          </button>
          <button type="button" className="button ghost small" onClick={onPrint}>
            <Printer size={14} aria-hidden="true" /> Vista previa / Reporte PDF
          </button>
        </div>
      </article>
    </div>

    <div className="next-action">
      <span className="next-hint">Explora los módulos industriales y estadísticos de planta</span>
      <div className="next-buttons">
        <button type="button" className="button ghost" onClick={() => onNavigate('#dispersion')}>Dispersión y forma</button>
        <button type="button" className="button" onClick={() => onNavigate('#operacion')}>Ir a Operación Planta <ArrowRight size={17} aria-hidden="true" /></button>
      </div>
    </div>
  </section>
}
