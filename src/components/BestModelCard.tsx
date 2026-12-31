import { AlertTriangle, ArrowRight, CheckCircle2, Layers, Sparkles, Star } from 'lucide-react'
import { useMemo } from 'react'
import { rankBestModels } from '../analysis/bestModel'
import { fmtCoef, fmtInt, fmtNum, fmtPct, fmtStat } from '../analysis/format'
import { explainRelationship, NUMERIC_META } from '../config'
import type { CleaningOptions, ColumnarDataset, Filters, NumericKey } from '../types'
import { DataTable, Empty } from './common'

interface BestModelCardProps {
  dataset: ColumnarDataset
  filters: Filters
  scopeLabel: string
  onApplyModel: (cleaning: CleaningOptions, x: NumericKey, y: NumericKey) => void
}

export function BestModelCard({ dataset, filters, scopeLabel, onApplyModel }: BestModelCardProps) {
  const analysis = useMemo(() => rankBestModels(dataset, filters), [dataset, filters])

  if (!analysis.scopeOk || !analysis.best) {
    return (
      <article className="card model-card">
        <Empty message="Amplía el filtro de años o equipos: hacen falta al menos 100 lecturas completas por par para recomendar un modelo confiable." />
      </article>
    )
  }

  const { best, top, presetCurve, traps, multi } = analysis
  const xMeta = NUMERIC_META[best.x]
  const yMeta = NUMERIC_META[best.y]
  const sign = best.fit.slope < 0 ? '−' : '+'
  const absSlope = Math.abs(best.fit.slope)
  const mechanism = explainRelationship(best.x, best.y, best.r).mechanism
  const hasFormulaInTop = top.some(item => item.byFormula)
  const maxCurveR2 = Math.max(0.01, ...presetCurve.map(p => p.rSquared ?? 0))

  return <div className="best-model-stack">
    <article className="card best-model-hero">
      <div className="best-hero-top">
        <div>
          <span className="eyebrow best-eyebrow"><Star size={12} aria-hidden="true" /> Recomendación automática</span>
          <h3>Tu mejor modelo matemático en esta selección</h3>
          <p className="model-card-help">
            Evaluamos automáticamente los <strong>55 pares de variables</strong> en <strong>6 filtros de limpieza</strong> distintos y elegimos el que mejor predice sin inflarse por calderas apagadas ni fórmulas repetidas.
          </p>
        </div>
        <button
          type="button"
          className="button"
          onClick={() => onApplyModel(best.preset.options, best.x, best.y)}
        >
          Aplicar este modelo <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="model-equation-box best-equation">
        <strong>
          {yMeta.shortLabel} = {fmtCoef(best.fit.intercept)} {sign} {fmtCoef(absSlope)} × {xMeta.shortLabel}
        </strong>
      </div>

      <dl className="best-chips">
        <div>
          <dt>Variables (X → Y)</dt>
          <dd>{xMeta.shortLabel} ({xMeta.unit}) → {yMeta.shortLabel} ({yMeta.unit})</dd>
        </div>
        <div>
          <dt>Filtro recomendado</dt>
          <dd>{best.preset.short} · {scopeLabel}</dd>
        </div>
        <div>
          <dt>Correlación (r)</dt>
          <dd>{fmtStat(best.r)}</dd>
        </div>
        <div>
          <dt>R² (ajuste)</dt>
          <dd>{fmtPct(best.rSquared)}</dd>
        </div>
        <div>
          <dt>Muestra (n)</dt>
          <dd>{fmtInt(best.n)} lecturas</dd>
        </div>
        <div>
          <dt>Error típico (RMSE)</dt>
          <dd>{fmtNum(best.fit.rmse)} {yMeta.unit}</dd>
        </div>
        <div>
          <dt>R² validación cruzada (5 grupos)</dt>
          <dd>{best.cvR2 !== null ? fmtPct(best.cvR2) : '—'}</dd>
        </div>
      </dl>

      <p className="best-plain-summary">
        <CheckCircle2 size={16} aria-hidden="true" />
        <span>
          El <strong>{fmtPct(best.rSquared)}</strong> de la variación de <strong>{yMeta.shortLabel}</strong> se explica con{' '}
          <strong>{xMeta.shortLabel}</strong>. Por cada <strong>1 {xMeta.unit}</strong> que sube {xMeta.shortLabel},{' '}
          {yMeta.shortLabel} {best.fit.slope >= 0 ? 'sube' : 'baja'} <strong>{fmtCoef(absSlope)} {yMeta.unit}</strong> en promedio.
        </span>
      </p>
      <p className="best-mechanism"><strong>¿Por qué pasa esto en la caldera?</strong> {mechanism}</p>
      <small className="best-preset-detail">Detalle del filtro ganador: {best.preset.label}.</small>
    </article>

    <div className="charts-grid">
      <article className="card model-card">
        <div className="card-inner-head">
          <div>
            <span className="eyebrow">Sensibilidad al filtro</span>
            <h3>Cómo cambia el R² de {xMeta.shortLabel} → {yMeta.shortLabel}</h3>
          </div>
          <span className="muted-tag">6 niveles de limpieza</span>
        </div>
        <p className="model-card-help">
          Un mismo par de variables puede verse «malo» si la base trae errores de digitación y mejorar mucho al depurarla.
        </p>
        <div className="preset-bars" role="list" aria-label="Comparación de R cuadrado según filtro">
          {presetCurve.map(pt => {
            const pct = pt.rSquared ?? 0
            const widthPct = Math.max(2, (pct / maxCurveR2) * 100)
            return (
              <div key={pt.preset.id} className={`preset-bar-row${pt.isBest ? ' is-best' : ''}`} role="listitem">
                <span className="preset-bar-label">
                  {pt.preset.short}
                  {pt.isBest && <em> ★ Mejor</em>}
                </span>
                <div className="preset-bar-track" aria-hidden="true">
                  <div className="preset-bar-fill" style={{ width: pt.rSquared !== null ? `${widthPct}%` : '0%' }} />
                </div>
                <strong className="preset-bar-val">
                  {pt.rSquared !== null ? fmtPct(pt.rSquared) : '—'}
                </strong>
              </div>
            )
          })}
        </div>
      </article>

      <article className="card model-card">
        <div className="card-inner-head">
          <div>
            <span className="eyebrow">Prueba multivariable</span>
            <h3><Layers size={15} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: '5px' }} />¿Mejora si añades una 2.ª variable?</h3>
          </div>
          <span className="muted-tag">R² ajustado</span>
        </div>
        {multi ? <>
          <p className="best-plain-summary">
            <Sparkles size={16} aria-hidden="true" />
            <span>
              Sí: añadir <strong>{NUMERIC_META[multi.addedPredictor].shortLabel}</strong> sube el R² ajustado de{' '}
              <strong>{fmtPct(multi.simpleAdjR2)}</strong> a <strong>{fmtPct(multi.multiAdjR2)}</strong>{' '}
              (+{fmtNum(multi.gain * 100)} puntos porcentuales, n = {fmtInt(multi.fit.n)}).
            </span>
          </p>
          <p className="model-card-help">
            Puedes probar esta combinación en la pestaña <strong>Matriz y explicación → Regresión lineal múltiple</strong> seleccionando{' '}
            <strong>{yMeta.shortLabel}</strong> como objetivo y <strong>{xMeta.shortLabel} + {NUMERIC_META[multi.addedPredictor].shortLabel}</strong> como explicativas.
          </p>
        </> : <>
          <p className="best-plain-summary is-neutral">
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>
              Añadir otra variable no mejora al menos 1 punto porcentual el R² ajustado: el{' '}
              <strong>modelo simple ({xMeta.shortLabel} → {yMeta.shortLabel}) es suficiente</strong> y más fácil de explicar.
            </span>
          </p>
          <p className="model-card-help">
            En química de agua de caldera, mantener un modelo simple evita sobreajustar ruido y facilita verificar cada resultado en laboratorio.
          </p>
        </>}
      </article>
    </div>

    <article className="card model-card">
      <div className="card-inner-head">
        <div>
          <span className="eyebrow">Comparativa general</span>
          <h3>Top 5 modelos (cada par con su mejor filtro)</h3>
        </div>
        <span className="muted-tag">Mínimo 100 lecturas por par</span>
      </div>
      <DataTable
        label="Cinco mejores pares de variables por R cuadrado"
        keyOfRow={r => `${r.x}-${r.y}`}
        rows={top}
        columns={[
          {
            label: 'Variables (X → Y)',
            render: r => (
              <span className="top-model-name">
                <strong>{NUMERIC_META[r.x].shortLabel} → {NUMERIC_META[r.y].shortLabel}</strong>
                {r.x === best.x && r.y === best.y && <span className="risk-badge is-optimo">Recomendado</span>}
                {r.byFormula && <span className="risk-badge is-vigilar">relación por fórmula</span>}
              </span>
            ),
          },
          { label: 'Mejor filtro', render: r => r.preset.short },
          { label: 'r', render: r => fmtStat(r.r), align: 'right' },
          { label: 'R²', render: r => <strong>{fmtPct(r.rSquared)}</strong>, align: 'right' },
          { label: 'n', render: r => fmtInt(r.n), align: 'right' },
          { label: 'Fuerza', render: r => r.strength },
          {
            label: 'Acción',
            render: r => (
              <button
                type="button"
                className="button ghost small"
                onClick={() => onApplyModel(r.preset.options, r.x, r.y)}
              >
                Usar
              </button>
            ),
          },
        ]}
      />
    </article>

    <div className="best-warnings">
      {traps.map(trap => (
        <p key={`${trap.x}-${trap.y}`} className="chem-caveat best-warn-item">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>
            <strong>R² inflado por calderas en reposo:</strong> {NUMERIC_META[trap.x].shortLabel} ↔ {NUMERIC_META[trap.y].shortLabel}{' '}
            parece fuerte (R² <strong>{fmtPct(trap.r2Before)}</strong>, n = {fmtInt(trap.nBefore)}), pero baja a{' '}
            <strong>{fmtPct(trap.r2After)}</strong> (n = {fmtInt(trap.nAfter)}) al excluir calderas en reposo/stand-by:
            los ceros de equipos apagados inflan artificialmente la relación.
          </span>
        </p>
      ))}
      {hasFormulaInTop && (
        <p className="chem-caveat best-warn-item">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>
            <strong>Por qué algunos pares dicen «relación por fórmula»:</strong> la Alcalinidad OH se calcula directamente a partir de P y M
            (<code>OH ≈ 2P − M</code>). Por eso siempre da un R² alto aunque no sea un descubrimiento físico independiente; no se elige como puesto #1.
          </span>
        </p>
      )}
      <p className="chem-caveat best-warn-item">
        <AlertTriangle size={15} aria-hidden="true" />
        <span>
          <strong>Recordatorio: correlación no es causalidad.</strong> Que dos variables se muevan juntas no prueba por sí solo que una cause a la otra;
          siempre interpreta el resultado junto con la química del agua y la operación real de planta.
        </span>
      </p>
    </div>
  </div>
}
