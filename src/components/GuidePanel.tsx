import {
  ArrowRight, BookOpen, Compass, FlaskConical, Lightbulb, Play, Search, ShieldCheck,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { fmtNum } from '../analysis/format'
import { NUMERIC_KEYS, NUMERIC_META, OPERATING_BANDS, STATUS_META, SYSTEM_LABELS } from '../config'
import type { NumericKey, OperationalStatus, SystemType } from '../types'
import { DataTable, SectionTitle, StatusBadge } from './common'

export type RecipeId = 'industrial-audit' | 'clean-impact' | 'year-2025' | 'active-only' | 'cond-blowdowns' | 'alk-pm'

interface GuidePanelProps {
  onNavigate: (hash: string) => void
  onRunRecipe: (recipe: RecipeId) => void
}

type GuideTab = 'criterios' | 'recorrido' | 'glosario' | 'avances'

const RUBRIC_CARDS: { status: OperationalStatus; scoreText: string; summary: string; action: string }[] = [
  {
    status: 'optimo',
    scoreText: '100 pts',
    summary: 'La lectura cae dentro del rango ideal de operación continua. Minimiza corrosión, incrustaciones y desperdicio de energía.',
    action: 'Mantener el régimen actual de purgas y dosificación química.',
  },
  {
    status: 'normal',
    scoreText: '80 pts',
    summary: 'Aceptable y seguro para operación estable, aunque ligeramente fuera del centro óptimo.',
    action: 'Vigilar tendencia para evitar deriva hacia alerta.',
  },
  {
    status: 'alerta',
    scoreText: '45 pts',
    summary: 'Desvío apreciable respecto a la banda segura. Puede acelerar desgaste o consumo químico si se mantiene.',
    action: 'Ajustar purgas o dosificación en el próximo turno y confirmar muestreo.',
  },
  {
    status: 'pesimo',
    scoreText: '10 pts',
    summary: 'Fuera del límite de alerta (o valor físicamente imposible en modo Crudo). Riesgo alto de corrosión, incrustación o arrastre.',
    action: 'Revisión inmediata de equipo, ablandadores, desaerador o verificación de error de laboratorio.',
  },
  {
    status: 'standby',
    scoreText: 'No penaliza',
    summary: 'En calderas: sin química de alcalinidad/sulfito, conductividad ausente o < 200 µS/cm y 0 purgas. Indica equipo en reposo o muestreo parcial.',
    action: 'Se separa automáticamente para no inflar falsos «Pésimo».',
  },
]

const WALKTHROUGH_STEPS = [
  {
    num: '1',
    title: 'Segmenta lo que quieres ver',
    desc: 'Usa la barra superior para elegir el sistema (Calderas, Alimentación, Condensados o toda la planta) y abre «Segmentar» para filtrar por años, meses, fechas exactas, equipos o rangos de variables.',
    hash: '#resumen',
    cta: 'Ir a Resumen',
  },
  {
    num: '2',
    title: 'Depura errores y atípicos',
    desc: 'Cambia entre «Crudo», «Sin imposibles», «Tukey 1,5×RIC», «3×RIC», «P1–P99» o «Limpieza completa». En Depuración y outliers verás cuánto cambian la media, el CV y r antes y después.',
    hash: '#depuracion',
    cta: 'Ir a Depuración',
  },
  {
    num: '3',
    title: 'Audita la operación industrial',
    desc: 'Abre Operación Planta para evaluar ciclos de concentración (CoC), ahorro en purgas, pureza de condensados Cartopel/Ondutec, cartas SPC X̄ ± 3σ y protocolos SOP de turno.',
    hash: '#operacion',
    cta: 'Ir a Operación Planta',
  },
  {
    num: '4',
    title: 'Evalúa la salud de cada caldera',
    desc: 'Revisa las barras apiladas por equipo, la evolución anual/mensual, el diagnóstico técnico por parámetro y usa el simulador o el comparador de 2 calderas lado a lado.',
    hash: '#estado',
    cta: 'Ir a Estado',
  },
  {
    num: '5',
    title: 'Dispersión, correlación y modelo',
    desc: 'Consulta Rango, s², s, CV, medias G/H, boxplots, g₂ sin ajuste, matriz heatmap 11×11, regresión múltiple (QR), costo 3D J(θ₀, θ₁) y validación cruzada.',
    hash: '#estadisticas',
    cta: 'Ir a Correlación',
  },
]

const RECIPES: { id: RecipeId; title: string; desc: string; effect: string }[] = [
  {
    id: 'industrial-audit',
    title: 'Auditoría industrial CARTOPEL (CoC + Condensados)',
    desc: 'Activa operación real sin stand-by ni imposibles físicos y abre Operación Planta para revisar eficiencia de purgas, líneas secadoras y cartas SPC.',
    effect: 'Abre Operación Planta',
  },
  {
    id: 'clean-impact',
    title: 'Ver impacto real de la depuración',
    desc: 'Aplica «Limpieza completa» en Calderas (sin imposibles, sin P > M, solo nota normal, sin reposo y Tukey 1,5×RIC).',
    effect: 'Abre Depuración y outliers',
  },
  {
    id: 'year-2025',
    title: 'Cómo operó 2025 mes a mes',
    desc: 'Segmenta únicamente el año 2025 en Calderas para que la evolución cambie automáticamente a vista mensual (Ene–Dic).',
    effect: 'Abre Estado de calderas',
  },
  {
    id: 'active-only',
    title: 'Solo operación activa (sin stand-by)',
    desc: 'Mantiene los datos reales sin imposibles físicos pero excluye las filas en reposo / stand-by para comparar estabilidad real.',
    effect: 'Abre Estado de calderas',
  },
  {
    id: 'cond-blowdowns',
    title: 'Relación operativa: Conductividad ↔ Purgas',
    desc: 'Selecciona el par Conductividad y Purgas sin imposibles físicos para analizar cómo responden las purgas a la concentración.',
    effect: 'Abre Correlación y modelo',
  },
  {
    id: 'alk-pm',
    title: 'Relación química: Alc. P ↔ Alc. M',
    desc: 'Aplica recorte Tukey 1,5×RIC y carga el par Alc. P y Alc. M para comprobar el balance estequiométrico casi lineal.',
    effect: 'Abre Correlación y modelo',
  },
]

const GLOSSARY_ITEMS: { term: string; category: string; formula: string; meaning: string; boilers: string }[] = [
  {
    term: 'Ausencia de datos (NA ≠ 0)',
    category: 'Calidad',
    formula: 'NA se excluye; nunca se sustituye por 0',
    meaning: 'Un campo vacío o «No disp» significa que no hubo medición, no que el valor fuera cero.',
    boilers: 'Si rellenáramos pH o conductividad ausentes con 0, parecerían episodios de acidez extrema o agua pura y hundirían las medias.',
  },
  {
    term: 'Media aritmética vs. Mediana vs. Moda',
    category: 'Tendencia central',
    formula: 'x̄ = Σxᵢ / n · Q₂ = centro ordenado (50 %)',
    meaning: 'La media suma y divide (se deja arrastrar por picos extremos); la mediana es el valor del medio (robusta); la moda es el valor o intervalo más frecuente.',
    boilers: 'Cuando la base aún tiene errores como Alc. M = 800.160 ppm, la media se dispara pero la mediana casi ni se mueve.',
  },
  {
    term: 'Media geométrica (G) y armónica (H)',
    category: 'Tendencia central',
    formula: 'G = (∏xᵢ)^(1/n) · H = n / Σ(1/xᵢ)  (exigen xᵢ > 0)',
    meaning: 'G es ideal para escalas multiplicativas o sesgadas; H es adecuada para razones/tasas y pesa más los valores pequeños. Siempre cumplen H ≤ G ≤ x̄.',
    boilers: 'En purgas no se calculan porque existen muchos ceros; en conductividad o pH activos sí aportan referencia de escala.',
  },
  {
    term: 'Rango, Varianza (s²), Desv. estándar (s) y CV',
    category: 'Dispersión',
    formula: 's² = Σ(xᵢ − x̄)²/(n−1) · s = √s² · CV = (s/x̄)×100 %',
    meaning: 'Miden cuánto se dispersan los datos. El CV no tiene unidades y permite comparar variables distintas (como pH frente a conductividad).',
    boilers: 'CV < 15 % indica proceso muy controlado y estable; CV alto advierte mezcla de equipos, reposo o errores de registro.',
  },
  {
    term: 'Cuartiles (Q₁, Q₂, Q₃), RIC y Boxplot Tukey',
    category: 'Posición y atípicos',
    formula: 'RIC = Q₃ − Q₁ · Vallas: Q₁ − 1,5·RIC y Q₃ + 1,5·RIC',
    meaning: 'Solo existen tres cuartiles (no existe Q₄). El RIC concentra el 50 % central; Tukey marca como posibles atípicos los valores fuera de las vallas.',
    boilers: 'En el diagrama de cajas por caldera, una caja más angosta indica operación más uniforme y predecible.',
  },
  {
    term: 'Asimetría (Aₛ, g₁) y Curtosis (g₂)',
    category: 'Forma',
    formula: 'Aₛ = 3(x̄−Q₂)/s · g₁ = Σzᵢ³/n · g₂ = (Σzᵢ⁴/n) − 3',
    meaning: 'La asimetría indica hacia qué lado está la cola; el exceso de curtosis (sin ajuste muestral) mide qué tan pesadas son las colas frente a la normal (g₂ ≈ 0).',
    boilers: 'Una curtosis enorme (ej. g₂ > 20 en conductividad cruda) suele delatar picos de digitación o eventos aislados extremos.',
  },
  {
    term: 'Covarianza y Correlación de Pearson (r)',
    category: 'Relación',
    formula: 'r = cov(X, Y) / (sₓ · sᵧ)  ∈ [−1, +1]',
    meaning: 'Mide fuerza y dirección de la relación lineal sin unidades. |r| < 0,10 nula · 0,10–0,29 débil · 0,30–0,69 moderada · ≥ 0,70 fuerte.',
    boilers: 'No prueba causalidad directa. En Alc. P ↔ Alc. M, eliminar errores hace subir r de 0,04 a más de 0,92.',
  },
  {
    term: 'Regresión lineal (θ₀, θ₁), R² y R² ajustado',
    category: 'Modelado',
    formula: 'Ŷ = θ₀ + θ₁X · R² = 1 − (SSE / SST)',
    meaning: 'Estima el cambio promedio de Y por cada unidad de X. R² muestra el % de variabilidad explicada; R² ajustado penaliza añadir variables inútiles.',
    boilers: 'En regresión múltiple (QR) puedes evaluar si varias variables juntas (como P y M) predicen mejor el parámetro objetivo.',
  },
  {
    term: 'EMC, RMSE, Costo J = EMC/2 y Validación cruzada',
    category: 'Evaluación',
    formula: 'EMC = Σ(yᵢ − ŷᵢ)² / n · RMSE = √EMC · J = EMC / 2',
    meaning: 'EMC y RMSE miden el error promedio de predicción; J es la superficie convexa cuyo punto más bajo coincide con los parámetros óptimos θ₀ y θ₁.',
    boilers: 'La validación en 5 grupos comprueba si la recta realmente predice mejor datos no usados en el ajuste frente a usar solo la media.',
  },
  {
    term: 'Ciclos de Concentración (CoC) y % de Purga',
    category: 'Ingeniería industrial',
    formula: 'CoC = Cond. caldera / Cond. alimentación · % Purga ≈ 100 / (CoC − 1)',
    meaning: 'Indica cuántas veces se concentran las sales disueltas dentro de la caldera antes de ser desalojadas por purga.',
    boilers: 'CoC < 6× sugiere sobrepurga (pérdida de agua y combustible); 6×–15× es eficiente; > 15× exige vigilar sílice y arrastre.',
  },
  {
    term: 'Control Estadístico de Procesos (SPC · X̄ ± 3σ)',
    category: 'Ingeniería industrial',
    formula: 'LCS = X̄ + 3s · LCI = máx(0, X̄ − 3s) · Racha ≥ 7',
    meaning: 'Distingue variación normal del proceso de causas especiales (puntos fuera de ±3s o 7+ periodos seguidos al mismo lado de la media).',
    boilers: 'Anticipa desajustes de dosificación química o agotamiento de ablandadores antes de cruzar los límites ASME.',
  },
  {
    term: 'Capacidad de Proceso (Cp y Cpk)',
    category: 'Ingeniería industrial',
    formula: 'Cp = (LSE − LIE)/6s · Cpk = mín[(LSE−X̄)/3s, (X̄−LIE)/3s]',
    meaning: 'Mide qué tanto cabe la variabilidad natural del proceso dentro de la banda de especificación Normal ASME/ABMA.',
    boilers: 'Cpk ≥ 1,33 indica proceso capaz; 1,00–1,32 marginal; < 1,00 incapaz. En dureza/sílice/hierro (LIE = 0) se reporta Cpk unilateral.',
  },
  {
    term: 'Carryover y Retorno de Condensados',
    category: 'Ingeniería industrial',
    formula: 'Condensado puro: Cond ≤ 60 µS/cm · Alerta: > 120 µS/cm',
    meaning: 'El carryover ocurre cuando espuma o exceso de sólidos arrastran agua de caldera hacia las líneas de vapor y grupos secadores.',
    boilers: 'Recuperar condensado limpio ahorra combustible y agua; los grupos contaminados deben desviarse y auditarse.',
  },
]

const ROADMAP_ITEMS: { priority: string; title: string; detail: string; impact: string }[] = [
  {
    priority: 'Alta · Estadística',
    title: 'Modelos no lineales (logarítmicos y por tramos)',
    detail: 'Relaciones como pH ↔ Alc. OH siguen una curva logarítmica, no una recta. Incorporar regresión log-lineal o polinómica mejoraría el R² real.',
    impact: 'Mayor precisión predictiva en parámetros químicos.',
  },
  {
    priority: 'Alta · Calidad de datos',
    title: 'Validación automática en el laboratorio de origen',
    detail: 'Agregar reglas de entrada al momento de registrar (0 ≤ pH ≤ 14, P ≤ M, sin negativos) y una columna explícita «Estado: Operando / Stand-by / Parada».',
    impact: 'Elimina errores de digitación y ambigüedad de reposo.',
  },
  {
    priority: 'Media · Control industrial',
    title: 'Cartas de control SPC (X̄–R, ±3σ) y estacionalidad',
    detail: 'Detectar derivas graduales antes de cruzar el límite ASME y comparar época lluviosa vs. seca (calidad del agua cruda de make-up).',
    impact: 'Prevención proactiva de incrustación o corrosión.',
  },
  {
    priority: 'Media · Operación',
    title: 'Cruzar presión, flujo de vapor y consumo de combustible',
    detail: 'Unir esta base química con presión (psi), producción de vapor y combustible para estimar ciclos de concentración reales y pérdida energética por purgas.',
    impact: 'Convierte la estadística en ahorro de agua y energía.',
  },
  {
    priority: 'Media · Analítica avanzada',
    title: 'Detección multivariante de anomalías',
    detail: 'Complementar las vallas Tukey por variable con distancia de Mahalanobis o Isolation Forest para detectar combinaciones inusuales aunque cada variable luzca «normal».',
    impact: 'Captura fallas sutiles en ablandadores o dosificadoras.',
  },
  {
    priority: 'Baja · Automatización',
    title: 'Sensores en línea y alertas tempranas',
    detail: 'Conectar sondas continuas de pH/conductividad/temperatura a un tablero de alertas automáticas cuando un equipo permanezca en Alerta o Pésimo.',
    impact: 'Reducción del tiempo de respuesta en planta.',
  },
]

export function GuidePanel({ onNavigate, onRunRecipe }: GuidePanelProps) {
  const [subTab, setSubTab] = useState<GuideTab>('criterios')
  const [system, setSystem] = useState<Exclude<SystemType, 'otro'>>('caldera')
  const [glossaryQuery, setGlossaryQuery] = useState('')

  const bandRows = useMemo(() => {
    const bands = OPERATING_BANDS[system]
    return (Object.keys(bands) as NumericKey[]).map(key => {
      const b = bands[key]!
      const meta = NUMERIC_META[key]
      const lowLabel = b.alert[0] > 0 ? `< ${fmtNum(b.alert[0])}` : ''
      const highLabel = `> ${fmtNum(b.alert[1])}`
      const badLabel = [lowLabel, highLabel].filter(Boolean).join(' o ')
      return {
        key,
        name: `${meta.label} (${meta.unit})`,
        optimal: `${fmtNum(b.optimal[0])} – ${fmtNum(b.optimal[1])}`,
        normal: `${fmtNum(b.normal[0])} – ${fmtNum(b.normal[1])}`,
        alert: `${fmtNum(b.alert[0])} – ${fmtNum(b.alert[1])}`,
        bad: badLabel,
        why: b.whyOptimal,
        source: b.source,
      }
    })
  }, [system])

  const filteredGlossary = useMemo(() => {
    const q = glossaryQuery.trim().toLowerCase()
    if (!q) return GLOSSARY_ITEMS
    return GLOSSARY_ITEMS.filter(item =>
      item.term.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.meaning.toLowerCase().includes(q) ||
      item.boilers.toLowerCase().includes(q),
    )
  }, [glossaryQuery])

  return <section className="guide-section" aria-labelledby="guide-title">
    <SectionTitle
      id="guide-title"
      eyebrow="Transparencia metodológica y aprendizaje"
      title="Cómo calificamos las calderas y guía del dashboard"
      description="Aquí se explica con exactitud en qué normas, puntajes y fórmulas nos basamos para calificar cada lectura, cómo usar cada pestaña y qué avances futuros recomendamos."
    />

    <div className="panel-tabs" role="group" aria-label="Secciones de la guía">
      <button type="button" aria-pressed={subTab === 'criterios'} onClick={() => setSubTab('criterios')}>
        <ShieldCheck size={14} aria-hidden="true" /> Criterios de calificación
      </button>
      <button type="button" aria-pressed={subTab === 'recorrido'} onClick={() => setSubTab('recorrido')}>
        <Compass size={14} aria-hidden="true" /> Cómo usar y recetas
      </button>
      <button type="button" aria-pressed={subTab === 'glosario'} onClick={() => setSubTab('glosario')}>
        <BookOpen size={14} aria-hidden="true" /> Glosario fácil
      </button>
      <button type="button" aria-pressed={subTab === 'avances'} onClick={() => setSubTab('avances')}>
        <Lightbulb size={14} aria-hidden="true" /> Avances futuros
      </button>
    </div>

    {subTab === 'criterios' && <>
      <div className="rubric-grid">
        {RUBRIC_CARDS.map(card => {
          const meta = STATUS_META[card.status]
          return <article key={card.status} className="card rubric-card" style={{ borderTopColor: meta.color }}>
            <div className="rubric-head">
              <StatusBadge status={card.status} />
              <strong>{card.scoreText}</strong>
            </div>
            <p>{card.summary}</p>
            <small><strong>Qué hacer:</strong> {card.action}</small>
          </article>
        })}
      </div>

      <div className="charts-grid">
        <article className="card model-card">
          <div className="chem-head">
            <FlaskConical size={18} aria-hidden="true" />
            <div>
              <span className="eyebrow">Lógica de evaluación</span>
              <h3>¿Cómo se calcula el estado y el puntaje (0–100)?</h3>
            </div>
          </div>
          <ul className="guide-bullets">
            <li><strong>1. Estado de cada fila (regla del eslabón más débil):</strong> la fila toma la calificación más severa entre los parámetros válidos medidos ese día. Por ejemplo, si 5 parámetros están Óptimos pero la dureza está en Pésimo, el estado general es <strong>Pésimo</strong> porque basta un parámetro crítico para dañar la caldera.</li>
            <li><strong>2. Índice operativo (0–100):</strong> es el promedio simple de los puntajes de los parámetros válidos medidos (<code>Óptimo=100</code>, <code>Normal=80</code>, <code>Alerta=45</code>, <code>Pésimo=10</code>). Los valores ausentes (<code>NA</code>) no suman ni restan.</li>
            <li><strong>3. Separación automática de Reposo / Stand-by:</strong> en <em>Calderas</em>, si una fila no tiene mediciones de alcalinidad (P/M) ni sulfito, la conductividad falta o es <code>&lt; 200 µS/cm</code> y las purgas son <code>0</code> o faltan, se etiqueta como <strong>Reposo / Stand-by</strong> y queda fuera del denominador de «% Pésimo».</li>
            <li><strong>4. Efecto de la depuración:</strong> con <em>Sin imposibles</em> activo, los errores obvios de digitación (ej. pH = 19 o −2) se excluyen antes de puntuar; en modo <em>Crudo</em> sí penalizan el estado.</li>
          </ul>
        </article>

        <article className="card model-card">
          <div className="chem-head">
            <ShieldCheck size={18} aria-hidden="true" />
            <div>
              <span className="eyebrow">Filtro de integridad física</span>
              <h3>Límites físicos usados para detectar errores</h3>
            </div>
          </div>
          <p className="model-card-help">
            Todo valor fuera de estos rangos físicamente posibles se marca como <strong>Imposible físico</strong> (probable error de digitación o sensor):
          </p>
          <div className="bounds-grid">
            {NUMERIC_KEYS.map(k => (
              <div key={k}>
                <span>{NUMERIC_META[k].shortLabel}</span>
                <strong>{fmtNum(NUMERIC_META[k].physicalBounds[0])} – {fmtNum(NUMERIC_META[k].physicalBounds[1])} {NUMERIC_META[k].unit}</strong>
              </div>
            ))}
          </div>
          <p className="chem-caveat">
            <strong>Regla química adicional:</strong> si existen ambos valores, siempre debe cumplirse <code>Alcalinidad P ≤ Alcalinidad M</code>. En esta base se detectan 151 registros inconsistentes.
          </p>
        </article>
      </div>

      <article className="card">
        <div className="card-inner-head">
          <div>
            <h3>Tabla exacta de umbrales ASME / ABMA</h3>
            <p className="model-card-help">Valores referenciales para calderas industriales de baja-media presión. Cambia el sistema para ver sus rangos.</p>
          </div>
          <div className="panel-tabs" role="group" aria-label="Elegir sistema de agua">
            {(['caldera', 'alimentacion', 'condensado'] as const).map(sys => (
              <button key={sys} type="button" aria-pressed={system === sys} onClick={() => setSystem(sys)}>
                {SYSTEM_LABELS[sys]}
              </button>
            ))}
          </div>
        </div>
        <DataTable
          label={`Rangos operativos de ${SYSTEM_LABELS[system]}`}
          keyOfRow={r => r.key}
          rows={bandRows}
          columns={[
            { label: 'Parámetro', render: r => <strong>{r.name}</strong> },
            { label: 'Óptimo (100)', render: r => <span className="range-chip is-opt">{r.optimal}</span>, align: 'right' },
            { label: 'Normal (80)', render: r => <span className="range-chip is-norm">{r.normal}</span>, align: 'right' },
            { label: 'Alerta (45)', render: r => <span className="range-chip is-alert">{r.alert}</span>, align: 'right' },
            { label: 'Pésimo (10)', render: r => <span className="range-chip is-bad">{r.bad}</span>, align: 'right' },
            { label: 'Por qué importa', render: r => r.why },
          ]}
        />
        <p className="guide-note">
          <strong>Nota de rigor:</strong> Estos rangos son referencias generales basadas en guías <strong>ASME / ABMA</strong> para operación industrial típica; los límites exactos de planta pueden ajustarse según la presión de trabajo (psi) de cada caldera y el programa químico del proveedor.
        </p>
      </article>
    </>}

    {subTab === 'recorrido' && <>
      <article className="card model-card">
        <h3>Recorrido recomendado en 5 pasos</h3>
        <div className="walkthrough-grid">
          {WALKTHROUGH_STEPS.map(step => (
            <div key={step.num} className="walkthrough-step">
              <span className="step-num">{step.num}</span>
              <h4>{step.title}</h4>
              <p>{step.desc}</p>
              <button type="button" className="text-button" onClick={() => onNavigate(step.hash)}>
                {step.cta} <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </article>

      <div className="param-head-row">
        <h3>Recetas rápidas de 1 clic</h3>
        <span className="muted-tag">Aplican filtros y abren la vista lista</span>
      </div>
      <div className="recipe-grid">
        {RECIPES.map(rec => (
          <article key={rec.id} className="card recipe-card">
            <h4>{rec.title}</h4>
            <p>{rec.desc}</p>
            <div className="recipe-foot">
              <small>{rec.effect}</small>
              <button type="button" className="button small" onClick={() => onRunRecipe(rec.id)}>
                <Play size={13} aria-hidden="true" /> Probar ahora
              </button>
            </div>
          </article>
        ))}
      </div>
    </>}

    {subTab === 'glosario' && <>
      <div className="records-toolbar">
        <label className="search-box">
          <Search size={15} aria-hidden="true" />
          <input type="search" placeholder="Buscar concepto: CV, curtosis, armónica, R², NA…"
            value={glossaryQuery} onChange={e => setGlossaryQuery(e.target.value)} />
        </label>
        <span className="muted-tag">{filteredGlossary.length} {filteredGlossary.length === 1 ? 'concepto' : 'conceptos'}</span>
      </div>
      <div className="glossary-grid">
        {filteredGlossary.map(item => (
          <article key={item.term} className="card glossary-card">
            <div className="glossary-head">
              <span className="eyebrow">{item.category}</span>
              <h4>{item.term}</h4>
            </div>
            <p className="glossary-formula">{item.formula}</p>
            <p><strong>Qué mide:</strong> {item.meaning}</p>
            <p className="glossary-example"><strong>En calderas:</strong> {item.boilers}</p>
          </article>
        ))}
      </div>
    </>}

    {subTab === 'avances' && <>
      <div className="roadmap-grid">
        {ROADMAP_ITEMS.map(item => (
          <article key={item.title} className="card roadmap-card">
            <span className="roadmap-pill">{item.priority}</span>
            <h4>{item.title}</h4>
            <p>{item.detail}</p>
            <small><strong>Valor aportado:</strong> {item.impact}</small>
          </article>
        ))}
      </div>
    </>}

    <div className="next-action">
      <span className="next-hint">¿Listo para aplicar estos criterios en vivo?</span>
      <div className="next-buttons">
        <button type="button" className="button ghost" onClick={() => onNavigate('#estado')}>Ver estado de calderas</button>
        <button type="button" className="button" onClick={() => onNavigate('#estadisticas')}>Ir a correlación y modelo <ArrowRight size={17} aria-hidden="true" /></button>
      </div>
    </div>
  </section>
}
