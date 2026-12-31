import { ArrowRight, BookOpen, HelpCircle, Search, X } from 'lucide-react'
import { useEffect, useId, useMemo, useState } from 'react'

type HelpTabId = 'resumen' | 'operacion' | 'estado' | 'depuracion' | 'dispersion' | 'estadisticas' | 'registros' | 'guia'
type PopoverView = 'screen' | 'glossary'

interface GlossaryEntry {
  id: string
  term: string
  plain: string
  example: string
}

const GLOSSARY: GlossaryEntry[] = [
  {
    id: 'iso9001',
    term: 'ISO 9001:2015',
    plain: 'Norma internacional de gestión de la calidad. Certifica que la empresa tiene procesos documentados, los mide y los mejora de forma continua con registros, auditorías y acciones correctivas. No certifica la caldera ni el agua en sí, sino la forma ordenada de trabajar.',
    example: 'Anotar cada regeneración del ablandador en la bitácora y verificar que la dureza haya bajado.',
  },
  {
    id: 'basc',
    term: 'BASC V5-2017',
    plain: 'Siglas de Business Alliance for Secure Commerce. Es una certificación de seguridad en la cadena de suministro y comercio exterior (control de accesos, carga y envíos para prevenir contrabando o narcotráfico).',
    example: 'Auditar los camiones y sellos antes de despachar bobinas o cajas de cartón para exportación.',
  },
  {
    id: 'asme_abma',
    term: 'ASME / ABMA',
    plain: 'Sociedad Americana de Ingenieros Mecánicos y Asociación Americana de Fabricantes de Calderas. Publican guías técnicas de calidad de agua que esta página usa como rangos Óptimo, Normal, Alerta y Pésimo.',
    example: 'Pedir que el pH interno de la caldera se mantenga entre 10,5 y 11,8 para proteger el metal.',
  },
  {
    id: 'caldera',
    term: 'Caldera',
    plain: 'Equipo industrial parecido a una gran olla a presión que calienta agua para generar vapor. Ese vapor lleva calor a la fábrica.',
    example: 'Babcock, Cleaver brooks 1400, 70-07, 70-08 y Fontana en el Parque Industrial de Cuenca.',
  },
  {
    id: 'vapor',
    term: 'Vapor',
    plain: 'Agua en forma de gas caliente que transporta energía térmica hacia las máquinas secadoras de papel y la corrugadora.',
    example: 'El vapor calienta los cilindros que secan el papel en el molino papelero.',
  },
  {
    id: 'alimentacion',
    term: 'Agua de alimentación',
    plain: 'Agua tratada y ablandada que entra a la caldera para reemplazar el agua que se convierte en vapor o sale en las purgas.',
    example: 'Tanques como TQ Make UP, TQ Pulmón, H2O filtrada y el Desaerador.',
  },
  {
    id: 'condensado',
    term: 'Condensado',
    plain: 'Es el vapor que ya entregó su calor en las máquinas y volvió a convertirse en agua caliente. Si está limpio, regresarlo a la caldera ahorra agua, químicos y combustible.',
    example: 'Las líneas de retorno de los grupos secadores (1ER. a 6TO. GRUPO) y Ondutec.',
  },
  {
    id: 'ondutec',
    term: 'Ondutec',
    plain: 'Línea o área de proceso asociada a la planta de cartón corrugado cuyos retornos de condensado se monitorean para comprobar que lleguen limpios.',
    example: 'Si Ondutec marca conductividad ≤ 60 µS/cm, el condensado es apto para reutilizar.',
  },
  {
    id: 'purga',
    term: 'Purga',
    plain: 'Sacar intencionalmente un poco de agua concentrada de la caldera para botar las sales acumuladas. Muy poca purga incrusta tubos; demasiada bota calor y dinero.',
    example: 'Abrir la válvula de fondo 2 o 3 veces al día según cuánto suba la conductividad.',
  },
  {
    id: 'coc',
    term: 'Ciclos de concentración (CoC)',
    plain: 'Cuántas veces más concentradas están las sales dentro de la caldera comparadas con el agua que entra. Se calcula dividiendo conductividad caldera ÷ conductividad alimentación.',
    example: 'Un CoC de 10× significa que el agua interna tiene 10 veces más sales que el agua de entrada (meta típica: 6× a 15×).',
  },
  {
    id: 'standby',
    term: 'Stand-by / reposo',
    plain: 'Estado en que una caldera está apagada o en espera, sin producir vapor. Se separa del semáforo para no calificar falsamente como «Pésimo» a un equipo que simplemente no trabajó ese día.',
    example: 'Pelucchi o 70-08 cuando no hay pruebas de alcalinidad ni purgas registradas.',
  },
  {
    id: 'ph',
    term: 'pH',
    plain: 'Escala de 0 a 14 que dice si el agua es ácida (< 7), neutra (7) o alcalina (> 7). En calderas se busca agua alcalina (10,5–11,8) para que el acero no se oxide.',
    example: 'Un pH de −1 o de 120 es un error de digitación (imposible físico).',
  },
  {
    id: 'conductividad',
    term: 'Conductividad (µS/cm)',
    plain: 'Mide qué tan fácil pasa electricidad por el agua, lo que indica cuántas sales disueltas tiene. Mientras más sales, más alta la conductividad.',
    example: 'Condensado puro ≈ 10 µS/cm; agua dentro de la caldera operando ≈ 1.000–2.000 µS/cm.',
  },
  {
    id: 'dureza',
    term: 'Dureza',
    plain: 'Cantidad de calcio y magnesio en el agua. Con el calor forman «sarro» (incrustaciones) pegado a los tubos, igual que en un hervidor doméstico.',
    example: 'La meta ideal es 0 ppm; si sube de 5 ppm en caldera hay que regenerar los ablandadores.',
  },
  {
    id: 'silice',
    term: 'Sílice (SiO₂)',
    plain: 'Mineral natural del agua que, si se concentra demasiado, forma una costra dura parecida al vidrio sobre los tubos metálicos.',
    example: 'Se controla principalmente con purgas para mantenerla por debajo de 80–110 ppm.',
  },
  {
    id: 'sulfito',
    term: 'Sulfito',
    plain: 'Químico protector que «atrapa» el oxígeno disuelto del agua para evitar picaduras y óxido en los tubos internos.',
    example: 'El nivel óptimo en caldera suele estar entre 30 y 60 ppm.',
  },
  {
    id: 'alcalinidad',
    term: 'Alcalinidad P, M y OH',
    plain: 'Tres formas de medir las sustancias que protegen el agua contra la acidez: M es la total, P incluye hidróxidos y la mitad de carbonatos (siempre debe cumplirse P ≤ M) y OH se aproxima con OH ≈ 2P − M.',
    example: 'Si una fila dice P > M (por ejemplo P = 300 y M = 200), seguramente hubo un error al anotar.',
  },
  {
    id: 'hierro',
    term: 'Hierro (Fe)',
    plain: 'Presencia de partículas de óxido en el agua. Es una señal directa de que alguna tubería o tanque se está corroyendo.',
    example: 'Un hierro mayor a 0,10 ppm en condensados advierte corrosión en las líneas de retorno.',
  },
  {
    id: 'outlier',
    term: 'Outlier / dato atípico',
    plain: 'Una lectura muy alejada del comportamiento normal de los demás datos. Puede ser un error de escritura o una falla real puntual.',
    example: 'Una conductividad de 8.000 µS/cm cuando la caldera casi siempre trabaja cerca de 1.200 µS/cm.',
  },
  {
    id: 'imposible',
    term: 'Imposible físico',
    plain: 'Valor que no puede existir en la realidad (como pH negativo o de 19, o dureza negativa). Casi siempre ocurre por un punto decimal mal puesto o error de tipeo.',
    example: 'En esta base se detectan valores como pH = −1 o conductividad negativa y se pueden quitar en 1 clic.',
  },
  {
    id: 'tukey',
    term: 'Tukey / RIC',
    plain: 'Regla estadística que ubica el 50 % central de los datos (RIC = Q₃ − Q₁) y marca como atípicos los que se alejan más de 1,5 veces (moderados) o 3 veces (extremos) ese ancho.',
    example: 'Activar «Tukey 1,5×RIC» recorta picos raros para ver mejor la tendencia típica.',
  },
  {
    id: 'media_mediana',
    term: 'Media y mediana',
    plain: 'La media es el promedio común (suma dividida entre cantidad) y se distorsiona fácil con un error enorme. La mediana es el valor justo del medio al ordenar los datos, así que casi no se afecta por extremos.',
    example: 'Si entra una lectura de 800.160 ppm por error, la media se dispara pero la mediana ni se mueve.',
  },
  {
    id: 'sd_cv',
    term: 'Desviación estándar y CV',
    plain: 'Miden qué tanto varían los datos alrededor del promedio. El CV (coeficiente de variación, en %) no tiene unidades y permite comparar estabilidad entre variables distintas.',
    example: 'Un CV menor al 15 % indica un proceso muy estable y controlado.',
  },
  {
    id: 'correlacion_r',
    term: 'Correlación (r)',
    plain: 'Número de −1 a +1 que indica si dos variables suben juntas (+), si una baja cuando la otra sube (−) o si no tienen relación lineal (≈ 0).',
    example: 'Alc. P y Alc. M tienen r ≈ +0,94: cuando una sube, la otra casi siempre sube también.',
  },
  {
    id: 'r2',
    term: 'R² (ajuste del modelo)',
    plain: 'Porcentaje de 0 % a 100 % que dice qué tanto logra explicar o predecir el modelo matemático. Mientras más cercano a 100 %, mejor acierta.',
    example: 'Un R² de 87,6 % significa que el modelo explica casi 9 de cada 10 partes de la variación real.',
  },
  {
    id: 'theta',
    term: 'Ecuación θ₀ y θ₁',
    plain: 'En una recta (Y = θ₀ + θ₁ × X), θ₀ es el punto donde arranca la línea cuando X vale 0, y θ₁ es cuánto cambia Y cada vez que X sube 1 unidad.',
    example: 'Si θ₁ = 1,2, cada +1 en X hace subir a Y en +1,2 en promedio.',
  },
  {
    id: 'emc_rmse',
    term: 'EMC / RMSE',
    plain: 'Miden cuánto se equivoca el modelo en promedio al predecir. RMSE está en las mismas unidades que la variable, así que es más fácil de leer: más bajo = más preciso.',
    example: 'Un RMSE de 35 ppm en Alc. M significa que las predicciones suelen fallar por ±35 ppm.',
  },
  {
    id: 'spc',
    term: 'SPC (X̄ ± 3σ)',
    plain: 'Control Estadístico de Procesos: una gráfica en el tiempo con un techo y un piso (±3 desviaciones). Permite detectar cuándo el proceso se salió de su comportamiento habitual o lleva 7+ meses seguidos desviándose.',
    example: 'Ver si el pH de una caldera subió poco a poco antes de cruzar el límite ASME.',
  },
  {
    id: 'cp_cpk',
    term: 'Cp / Cpk',
    plain: 'Notas de qué tan holgada y centrada trabaja la caldera dentro del rango permitido (Normal ASME). Cpk ≥ 1,33 es «Capaz», entre 1,00 y 1,32 «Marginal» y menor a 1,00 «Incapaz».',
    example: 'Si el Cpk sale 0,74, hay que reducir la variación o centrar mejor las purgas/dosificación.',
  },
  {
    id: 'carryover',
    term: 'Carryover / arrastre',
    plain: 'Ocurre cuando la espuma o el exceso de sales en la caldera hacen que el vapor arrastre gotitas de agua sucia hacia las tuberías de la fábrica.',
    example: 'Un pico > 120 µS/cm en condensado es alerta de posible arrastre o fuga.',
  },
  {
    id: 'na_cero',
    term: 'NA ≠ 0',
    plain: 'Un espacio vacío (NA) significa «no se midió ese día», NO significa cero. Tratar un vacío como cero dañaría los promedios y crearía falsas alarmas.',
    example: 'Si un día no se midió hierro, se ignora en el promedio en vez de poner 0 ppm.',
  },
]

const GLOSSARY_BY_ID = new Map(GLOSSARY.map(g => [g.id, g]))

const TAB_HELP: Record<HelpTabId, { title: string; what: string; steps: string[]; terms: string[] }> = {
  resumen: {
    title: 'Resumen ejecutivo',
    what: 'Es la vista general de la planta: muestra cómo están el agua que entra, las calderas que generan vapor y el condensado que regresa.',
    steps: [
      'Haz clic en cualquiera de las 3 tarjetas del ciclo agua–vapor para enfocar esa parte.',
      'Revisa el semáforo de la derecha: solo cuenta calderas activas (no las apagadas).',
      'Pulsa «Reporte PDF» arriba para abrir una vista previa ejecutiva inteligente que cambia según tus filtros antes de imprimir o guardar PDF.',
    ],
    terms: ['iso9001', 'basc', 'caldera', 'condensado', 'standby'],
  },
  operacion: {
    title: 'Operación Planta',
    what: 'Herramientas pensadas para el día a día de la fábrica: cuántas veces se concentra el agua (CoC), si el condensado regresa limpio y si el proceso está bajo control.',
    steps: [
      'En «Ciclos de Concentración» mueve los valores de la calculadora para estimar ahorro anual.',
      'En «Retorno de Condensados» revisa las líneas rojas y el aviso de 1ER. GRUPO.',
      'En «Control SPC y Protocolos SOP» elige un equipo y mira qué acciones correctivas toca aplicar.',
    ],
    terms: ['coc', 'purga', 'ondutec', 'carryover', 'spc', 'cp_cpk'],
  },
  estado: {
    title: 'Estado de calderas',
    what: 'Califica cada lectura diaria como Óptimo, Normal, Alerta o Pésimo según normas técnicas, y te permite probar valores o comparar dos calderas.',
    steps: [
      'Haz clic en una caldera de la gráfica para filtrarla y ver su evolución.',
      'Si eliges un solo año arriba (en Segmentar), la gráfica cambia a mes por mes.',
      'Usa el simulador para escribir un valor de laboratorio y leer qué significa y qué hacer.',
    ],
    terms: ['asme_abma', 'ph', 'dureza', 'sulfito', 'standby'],
  },
  depuracion: {
    title: 'Depuración y outliers',
    what: 'Ayuda a detectar errores de escritura (como pH negativo) y valores extremos raros antes de sacar conclusiones.',
    steps: [
      'Compara los botones «Crudo», «Sin imposibles», «Tukey 1,5×RIC» y «Limpieza completa».',
      'Mira la tabla «Antes vs. después» para ver cuánto mejoran el promedio y las correlaciones.',
      'Revisa la lista inferior de atípicos para saber exactamente qué fila del archivo falló.',
    ],
    terms: ['imposible', 'outlier', 'tukey', 'alcalinidad', 'na_cero'],
  },
  dispersion: {
    title: 'Dispersión y forma',
    what: 'Muestra qué tan estables o cambiantes son las mediciones: si se concentran cerca de un valor ideal o saltan mucho de un día a otro.',
    steps: [
      'Revisa el CV (%): mientras más bajo (ideal < 15 %), más controlado está el parámetro.',
      'Compara la media con la mediana: si son muy distintas, hay valores extremos empujando el promedio.',
      'Usa el diagrama de cajas por equipo para ver cuál caldera trabaja más parejo.',
    ],
    terms: ['media_mediana', 'sd_cv', 'tukey', 'conductividad', 'silice'],
  },
  estadisticas: {
    title: 'Correlación y modelo',
    what: 'Descubre qué variables se mueven juntas y qué ecuación matemática sirve mejor para predecir una a partir de otra.',
    steps: [
      'Abre ⭐ Mejor modelo recomendado: te dice qué par de variables predice mejor, con qué filtro y su ecuación; pulsa «Aplicar este modelo».',
      'En «Matriz y explicación» haz clic en cualquier cuadro de color para entender la química de ese par.',
      'En «Recta, simulador y residuos» y «Costo 3D» mueve θ₀ y θ₁ para ver cómo sube o baja el error.',
    ],
    terms: ['correlacion_r', 'r2', 'theta', 'emc_rmse', 'alcalinidad'],
  },
  registros: {
    title: 'Registros',
    what: 'Es la tabla con los datos fila por fila, igual que un Excel, para verificar lecturas puntuales o descargar una copia limpia.',
    steps: [
      'Escribe un equipo, fecha o palabra en el buscador para encontrar una lectura específica.',
      'Las celdas en rojo y tachadas fueron excluidas por la regla de depuración que elegiste.',
      'Pulsa «Exportar CSV» para descargar únicamente las filas filtradas y limpias.',
    ],
    terms: ['na_cero', 'imposible', 'outlier', 'hierro'],
  },
  guia: {
    title: 'Guía y criterios',
    what: 'Explica con transparencia las reglas, rangos y fórmulas de toda la página, además de incluir recetas rápidas de 1 clic.',
    steps: [
      'En «Criterios» revisa los límites exactos usados para Óptimo, Normal, Alerta y Pésimo.',
      'En «Cómo usar y recetas» pulsa «Probar ahora» para lanzar un análisis ya configurado.',
      'En «Glosario fácil» busca cualquier término técnico cuando tengas dudas.',
    ],
    terms: ['iso9001', 'basc', 'asme_abma', 'purga', 'r2'],
  },
}

export function QuickHelp({ tab, onOpenGuide }: { tab: HelpTabId; onOpenGuide: () => void }) {
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<PopoverView>('screen')
  const [query, setQuery] = useState('')
  const panelId = useId()
  const info = TAB_HELP[tab] ?? TAB_HELP.resumen

  const screenTerms = useMemo(
    () => info.terms.map(id => GLOSSARY_BY_ID.get(id)).filter((t): t is GlossaryEntry => Boolean(t)),
    [info.terms],
  )

  const filteredGlossary = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return GLOSSARY
    return GLOSSARY.filter(item =>
      item.term.toLowerCase().includes(q) ||
      item.plain.toLowerCase().includes(q) ||
      item.example.toLowerCase().includes(q),
    )
  }, [query])

  useEffect(() => {
    setView('screen')
  }, [tab])

  useEffect(() => {
    if (!open) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return <>
    {open && (
      <aside id={panelId} className="help-popover card" role="dialog" aria-label={`Ayuda rápida: ${info.title}`}>
        <header className="help-popover-head">
          <div>
            <span className="eyebrow">Ayuda en lenguaje simple</span>
            <strong>{info.title}</strong>
          </div>
          <button type="button" className="icon-button" aria-label="Cerrar ayuda rápida" onClick={() => setOpen(false)}>
            <X size={15} aria-hidden="true" />
          </button>
        </header>

        <div className="help-tabs" role="tablist" aria-label="Secciones de ayuda rápida">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'screen'}
            onClick={() => setView('screen')}
          >
            Esta pantalla
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'glossary'}
            onClick={() => setView('glossary')}
          >
            <BookOpen size={13} aria-hidden="true" /> Diccionario ({GLOSSARY.length})
          </button>
        </div>

        <div className="help-popover-body">
          {view === 'screen' ? (
            <>
              <div className="help-block">
                <span className="help-subhead">¿Qué ves en esta pantalla?</span>
                <p>{info.what}</p>
              </div>
              <div className="help-block">
                <span className="help-subhead">Cómo usarla</span>
                <ol className="help-steps">
                  {info.steps.map(step => <li key={step}>{step}</li>)}
                </ol>
              </div>
              <div className="help-block">
                <span className="help-subhead">Términos clave de esta vista</span>
                <div className="help-term-list">
                  {screenTerms.map(t => (
                    <div key={t.id} className="help-term">
                      <strong>{t.term}</strong>
                      <p>{t.plain}</p>
                      <small>Ejemplo: {t.example}</small>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <label className="help-search">
                <Search size={14} aria-hidden="true" />
                <input
                  type="search"
                  placeholder="Buscar: ISO, caldera, purga, R², pH…"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                />
              </label>
              <span className="help-count">
                Mostrando {filteredGlossary.length} de {GLOSSARY.length} términos
              </span>
              {filteredGlossary.length ? (
                <div className="help-term-list">
                  {filteredGlossary.map(t => (
                    <div key={t.id} className="help-term">
                      <strong>{t.term}</strong>
                      <p>{t.plain}</p>
                      <small>Ejemplo: {t.example}</small>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="help-empty">No hay términos que coincidan con «{query}».</p>
              )}
            </>
          )}
        </div>

        <button type="button" className="button small" onClick={() => { setOpen(false); onOpenGuide() }}>
          Ver guía y criterios completos <ArrowRight size={14} aria-hidden="true" />
        </button>
      </aside>
    )}
    <button type="button" className="help-fab button" aria-expanded={open} aria-controls={panelId}
      onClick={() => setOpen(v => !v)}>
      {open ? <X size={17} aria-hidden="true" /> : <HelpCircle size={17} aria-hidden="true" />}
      <span>{open ? 'Cerrar' : 'Ayuda rápida'}</span>
    </button>
  </>
}
