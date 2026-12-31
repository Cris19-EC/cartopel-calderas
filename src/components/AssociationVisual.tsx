import { fmtInt, fmtPct, fmtStat } from '../analysis/format'
import { pearsonDescription, type PearsonResult, type SimpleFit, type SimpleFitFailure } from '../analysis/regression'
import { ChartConclusion, Details } from './common'

export function AssociationVisual({
  pearson,
  fit,
  rawPearson,
  xLabel,
  yLabel,
  scopeLabel,
}: {
  pearson: PearsonResult
  fit: SimpleFit | SimpleFitFailure
  rawPearson: PearsonResult
  xLabel: string
  yLabel: string
  scopeLabel: string
}) {
  const x0 = 20
  const x1 = 340
  const w = x1 - x0
  const mid = x0 + w / 2
  const posR = (r: number) => mid + r * (w / 2)
  const posR2 = (r2: number) => x0 + Math.min(1, Math.max(0, r2)) * w

  const rVal = pearson.ok && pearson.r !== null ? pearson.r : null
  const r2Val = fit.ok ? fit.rSquared : null
  const rawR = rawPearson.ok && rawPearson.r !== null ? rawPearson.r : null
  const showRaw = rawR !== null && rVal !== null && Math.abs(rawR - rVal) >= 0.01

  return <section className="card association-visual" aria-label="Resumen visual de correlación r y R²">
    <div className="association-head">
      <div>
        <span className="eyebrow">Lectura visual integrada</span>
        <h3>Correlación lineal (r) y Determinación (R²)</h3>
      </div>
      <div className="filter-scope-pill">
        <strong>{scopeLabel}</strong>
        {fit.ok && <em>n = {fmtInt(fit.n)}</em>}
      </div>
    </div>

    <div className="r-visual-grid">
      <div className="r-visual-card">
        <div className="r-visual-top">
          <div>
            <span className="r-visual-label">Correlación de Pearson (r)</span>
            <strong className="r-visual-value">{rVal !== null ? fmtStat(rVal) : '—'}</strong>
          </div>
          {rVal !== null && <span className="r-strength-badge" data-neg={rVal < 0}>{pearsonDescription(rVal)}</span>}
        </div>
        {rVal !== null ? <svg className="r-gauge" viewBox="0 0 360 92" role="img" aria-label={`Pearson r = ${fmtStat(rVal)}`}>
          {[
            { from: -1, to: -0.7, fill: '#fbe7eb' }, { from: -0.7, to: -0.3, fill: '#f7eef2' },
            { from: -0.3, to: -0.1, fill: '#f4f6fa' }, { from: -0.1, to: 0.1, fill: '#e9eef5' },
            { from: 0.1, to: 0.3, fill: '#f4f6fa' }, { from: 0.3, to: 0.7, fill: '#edf3fa' },
            { from: 0.7, to: 1, fill: '#dfeaf8' },
          ].map(seg => <rect key={seg.from} x={posR(seg.from)} y={26} width={posR(seg.to) - posR(seg.from)} height={16} fill={seg.fill} />)}
          <rect x={x0} y={26} width={w} height={16} rx={5} fill="none" stroke="#c8d6e8" />
          <line x1={mid} x2={mid} y1={21} y2={47} stroke="#697d96" strokeWidth="1.2" />
          <rect x={Math.min(mid, posR(rVal))} y={28} width={Math.max(2, Math.abs(posR(rVal) - mid))} height={12} rx={4}
            fill={rVal >= 0 ? '#1b5a8a' : '#a52137'} />
          <circle cx={posR(rVal)} cy={34} r={5.8} fill={rVal >= 0 ? '#0f2942' : '#a52137'} stroke="#fff" strokeWidth="1.8" />
          {showRaw && rawR !== null && <g>
            <line x1={posR(rawR)} x2={posR(rawR)} y1={17} y2={50} stroke="#64748b" strokeWidth="1.5" strokeDasharray="3 2" />
            <text x={Math.min(Math.max(posR(rawR), 46), 314)} y={12} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#475569">
              Crudo ({fmtStat(rawR)})
            </text>
          </g>}
          {[-1, -0.7, -0.3, 0, 0.3, 0.7, 1].map(t => (
            <text key={t} x={posR(t)} y={60} textAnchor="middle" fontSize="9.5" fill="#4b5e74">{t > 0 ? '+' + fmtStat(t) : fmtStat(t)}</text>
          ))}
          <text x={x0} y={80} fontSize="10" fill="#a52137" fontWeight="650">Negativa</text>
          <text x={mid} y={80} textAnchor="middle" fontSize="10" fill="#4b5e74">Casi nula</text>
          <text x={x1} y={80} textAnchor="end" fontSize="10" fill="#1b5a8a" fontWeight="650">Positiva</text>
        </svg> : <p className="model-warning">{pearson.message}</p>}
      </div>

      <div className="r-visual-card">
        <div className="r-visual-top">
          <div>
            <span className="r-visual-label">Coeficiente de determinación (R²)</span>
            <strong className="r-visual-value">{r2Val !== null ? fmtPct(r2Val) : '—'}</strong>
          </div>
          {fit.ok && <div className="r-visual-badges">
            <span className="r-adj-badge">R² aj.: {fmtStat(fit.adjustedR2)}</span>
            <span className="r-eq-badge">R² = r²</span>
          </div>}
        </div>
        {r2Val !== null ? <svg className="r-gauge" viewBox="0 0 360 92" role="img" aria-label={`R² = ${fmtPct(r2Val)}`}>
          <rect x={x0} y={26} width={w} height={18} rx={6} fill="#dce6f2" />
          <rect x={x0} y={26} width={Math.max(r2Val > 0 ? 4 : 0, r2Val * w)} height={18} rx={6} fill="#0f2942" />
          {showRaw && rawR !== null && <g>
            <line x1={posR2(rawR * rawR)} x2={posR2(rawR * rawR)} y1={17} y2={50} stroke="#a52137" strokeWidth="1.5" strokeDasharray="3 2" />
            <text x={Math.min(Math.max(posR2(rawR * rawR), 46), 314)} y={12} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#a52137">
              Crudo ({fmtPct(rawR * rawR)})
            </text>
          </g>}
          {[0, 0.25, 0.5, 0.75, 1].map(t => (
            <text key={t} x={posR2(t)} y={60} textAnchor="middle" fontSize="9.5" fill="#4b5e74">{Math.round(t * 100)} %</text>
          ))}
          <rect x={x0} y={71} width="11" height="11" rx="2.5" fill="#0f2942" />
          <text x={x0 + 16} y={80} fontSize="10" fontWeight="680" fill="#0f2942">Explicado: {fmtPct(r2Val)}</text>
          <rect x={182} y={71} width="11" height="11" rx="2.5" fill="#dce6f2" stroke="#b9c8dc" />
          <text x={198} y={80} fontSize="10" fill="#4b5e74">Otros factores: {fmtPct(1 - r2Val)}</text>
        </svg> : <p className="model-warning">{!fit.ok ? fit.message : 'Sin ajuste.'}</p>}
      </div>
    </div>

    {fit.ok && <ChartConclusion>
      «{xLabel}» explica el <strong>{fmtPct(fit.rSquared)}</strong> de la variabilidad de «{yLabel}».
      {showRaw && rawR !== null && ` Sin depurar, el coeficiente caía a r = ${fmtStat(rawR)} (R² = ${fmtPct(rawR * rawR)}): limpiar errores/outliers reveló la relación real.`}
    </ChartConclusion>}
    <Details title="Guía rápida: covarianza, Pearson (r) y determinación (R²)">
      <ul className="guide-bullets">
        <li><strong>Covarianza muestral:</strong> Σ[(X − x̄)(Y − ȳ)] / (n − 1). Indica el sentido conjunto en unidades originales.</li>
        <li><strong>Pearson (r):</strong> covarianza normalizada entre −1 y +1. |r| &lt; 0,10 casi nula · 0,10–0,29 débil · 0,30–0,69 moderada · ≥ 0,70 fuerte.</li>
        <li><strong>R²:</strong> fracción de variabilidad explicada por la recta. En regresión simple se cumple R² = r².</li>
      </ul>
    </Details>
  </section>
}
