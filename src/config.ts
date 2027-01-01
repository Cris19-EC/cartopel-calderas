import type { CleaningOptions, Filters, NumericKey, NumericMeta, OperatingBand, OperationalStatus, SystemType } from './types'

export const CARTOPEL_INFO = {
  legalName: 'CARTONES NACIONALES S.A.I. CARTOPEL',
  brand: 'Grupo CARTOPEL',
  site: 'Parque Industrial de Cuenca',
  address: 'Av. Cornelio Vintimilla y Av. Carlos Tosi',
  phone: '(+593 7) 2860600 Ext. 7110',
  divisions: 'Molino Papelero & Corrugadora · Ondutec',
  certifications: 'ISO 9001:2015 · BASC V5-2017',
  website: 'https://www.cartopel.com/',
} as const

export const NUMERIC_KEYS: NumericKey[] = [
  'ph', 'conductivity', 'alkP', 'alkM', 'alkOH', 'hardness',
  'silica', 'molybdate', 'iron', 'sulfite', 'blowdowns',
]

export const NUMERIC_INDEX = Object.fromEntries(
  NUMERIC_KEYS.map((key, idx) => [key, idx]),
) as Record<NumericKey, number>

export const NUMERIC_META: Record<NumericKey, NumericMeta> = {
  ph: {
    key: 'ph',
    label: 'pH',
    shortLabel: 'pH',
    csvHeader: 'PH',
    unit: 'pH',
    physicalBounds: [0, 14],
    summary: 'Grado de acidez o alcalinidad en escala química 0–14.',
  },
  conductivity: {
    key: 'conductivity',
    label: 'Conductividad eléctrica',
    shortLabel: 'Conductividad',
    csvHeader: 'Conductividad',
    unit: 'µS/cm',
    physicalBounds: [0, 10000],
    summary: 'Estima la concentración de sólidos disueltos totales (TDS) en el agua.',
  },
  alkP: {
    key: 'alkP',
    label: 'Alcalinidad P (fenolftaleína)',
    shortLabel: 'Alc. P',
    csvHeader: 'Alcalinidad P',
    unit: 'ppm CaCO₃',
    physicalBounds: [0, 2000],
    summary: 'Mide hidróxidos totales más la mitad de los carbonatos.',
  },
  alkM: {
    key: 'alkM',
    label: 'Alcalinidad M (total)',
    shortLabel: 'Alc. M',
    csvHeader: 'Alcalinidad M',
    unit: 'ppm CaCO₃',
    physicalBounds: [0, 3000],
    summary: 'Capacidad total de neutralizar ácidos (siempre debe cumplirse M ≥ P).',
  },
  alkOH: {
    key: 'alkOH',
    label: 'Alcalinidad OH (hidróxidos)',
    shortLabel: 'Alc. OH',
    csvHeader: 'Alcalinidad OH',
    unit: 'ppm CaCO₃',
    physicalBounds: [0, 1500],
    summary: 'Alcalinidad cáustica libre que protege contra corrosión y sílice.',
  },
  hardness: {
    key: 'hardness',
    label: 'Dureza total',
    shortLabel: 'Dureza',
    csvHeader: 'Dureza total',
    unit: 'ppm CaCO₃',
    physicalBounds: [0, 200],
    summary: 'Sales de calcio y magnesio que forman incrustaciones aislantes.',
  },
  silica: {
    key: 'silica',
    label: 'Sílice (SiO₂)',
    shortLabel: 'Sílice',
    csvHeader: 'Sílice',
    unit: 'ppm',
    physicalBounds: [0, 300],
    summary: 'Mineral crítico que vitrifica tubos y puede arrastrarse hacia turbinas.',
  },
  molybdate: {
    key: 'molybdate',
    label: 'Molibdato',
    shortLabel: 'Molibdato',
    csvHeader: 'Molibdato',
    unit: 'ppm',
    physicalBounds: [0, 200],
    summary: 'Inhibidor de corrosión / trazador de dosificación química.',
  },
  iron: {
    key: 'iron',
    label: 'Hierro total (Fe)',
    shortLabel: 'Hierro',
    csvHeader: 'Hierro',
    unit: 'ppm',
    physicalBounds: [0, 20],
    summary: 'Indicador directo de corrosión activa en líneas, condensados o caldera.',
  },
  sulfite: {
    key: 'sulfite',
    label: 'Sulfito residual (SO₃²⁻)',
    shortLabel: 'Sulfito',
    csvHeader: 'Sulfito ppm',
    unit: 'ppm',
    physicalBounds: [0, 500],
    summary: 'Secuestrante de oxígeno disuelto para prevenir corrosión por picaduras.',
  },
  blowdowns: {
    key: 'blowdowns',
    label: 'Purgas',
    shortLabel: 'Purgas',
    csvHeader: 'Purgas',
    unit: 'purgas/día',
    physicalBounds: [0, 50],
    summary: 'Frecuencia de purgas de fondo/superficie para controlar la concentración.',
  },
}

export const MONTH_NAMES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'] as const

export const DEFAULT_CLEANING: CleaningOptions = {
  dropEmptyMeta: true,
  dropImpossible: true,
  dropChemInconsistent: false,
  onlyNormalNotes: false,
  excludeStandby: false,
  outlierMode: 'none',
}

export const DEFAULT_FILTERS: Filters = {
  destinos: ['Calderas'],
  equipos: [],
  years: [],
  yearMin: '',
  yearMax: '',
  months: [],
  dateFrom: '',
  dateTo: '',
  statusFilter: '',
  noteSearch: '',
  varRules: [],
}

export const STATUS_META: Record<OperationalStatus, { label: string; color: string; bg: string; score: number }> = {
  optimo: { label: 'Óptimo', color: '#095540', bg: '#e3f4ec', score: 100 },
  normal: { label: 'Normal', color: '#1a5c7a', bg: '#e5f1f7', score: 80 },
  alerta: { label: 'Alerta', color: '#9a5b0c', bg: '#fdf2dc', score: 45 },
  pesimo: { label: 'Pésimo', color: '#a82433', bg: '#fce8ea', score: 10 },
  standby: { label: 'Reposo / Stand-by', color: '#5c6b66', bg: '#edf1ef', score: NaN },
  sin_dato: { label: 'Sin dato', color: '#697672', bg: '#f2f5f3', score: NaN },
}

export const SYSTEM_LABELS: Record<SystemType, string> = {
  caldera: 'Calderas (agua interna)',
  alimentacion: 'Agua de alimentación',
  condensado: 'Retorno de condensados',
  otro: 'Sin clasificar',
}

export function detectSystemType(destino: string): SystemType {
  const norm = destino.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase()
  if (norm === 'calderas' || (norm.startsWith('caldera') && !norm.includes('alimenta'))) return 'caldera'
  if (norm.includes('alimentacion')) return 'alimentacion'
  if (norm.includes('condensado')) return 'condensado'
  return 'otro'
}

export const OPERATING_BANDS: Record<Exclude<SystemType, 'otro'>, Partial<Record<NumericKey, OperatingBand>>> = {
  caldera: {
    ph: {
      optimal: [10.5, 11.8],
      normal: [10.0, 12.0],
      alert: [9.5, 12.5],
      source: 'ASME / ABMA (calderas industriales baja-media presión)',
      whyOptimal: 'Mantiene la capa protectora de magnetita (Fe₃O₄) estable y favorece que los fosfatos/sílice permanezcan solubles.',
      whyLow: 'A pH bajo se acelera la corrosión ácida generalizada y se disuelve la película protectora de acero.',
      whyHigh: 'Un pH excesivamente alto favorece fragilidad cáustica, espuma, arrastre de agua al vapor y riesgo de ataques alcalinos bajo depósito.',
      actionLow: 'Revisar dosificación de alcalinizante / amina y verificar ingreso de agua cruda o condensados ácidos.',
      actionHigh: 'Aumentar purgas controladas y reducir dosificación de hidróxido o alcalinizante.',
    },
    conductivity: {
      optimal: [500, 2000],
      normal: [200, 2500],
      alert: [50, 3500],
      source: 'ABMA (sólidos disueltos internos en calderas pirotubulares/acuotubulares)',
      whyOptimal: 'Indica un ciclo de concentración eficiente: protege sin desperdigar agua ni energía en purgas excesivas.',
      whyLow: 'Conductividad demasiado baja suele indicar caldera en stand-by, purga excesiva o ingreso alto de condensado sin tratamiento.',
      whyHigh: 'Exceso de sólidos disueltos produce espuma, arrastre de humedad en el vapor (carryover) y depósitos en sobrecalentadores.',
      actionLow: 'Ajustar régimen de purgas (reducir frecuencia) y confirmar estado operativo del equipo.',
      actionHigh: 'Incrementar purgas de superficie/fondo y verificar tasa de reposición (make-up) y dosificación química.',
    },
    alkOH: {
      optimal: [100, 300],
      normal: [60, 400],
      alert: [30, 500],
      source: 'ABMA / control clásico de calderas',
      whyOptimal: 'Garantiza reserva cáustica suficiente para precipitar magnesio en lodos dispersables y mantener la sílice en solución.',
      whyLow: 'Baja reserva de hidróxidos deja vulnerable el metal a corrosión ácida y precipitación de sílice dura.',
      whyHigh: 'Riesgo de corrosión cáustica bajo depósitos, arrastre espumoso y daño en empaques o válvulas.',
      actionLow: 'Aumentar gradualmente la dosificación de alcalinizante cáustico y controlar dureza de entrada.',
      actionHigh: 'Incrementar purgas y recortar la inyección de producto alcalinizante.',
    },
    alkM: {
      optimal: [150, 500],
      normal: [100, 650],
      alert: [50, 800],
      source: 'ABMA (alcalinidad total máxima según presión)',
      whyOptimal: 'Mantiene capacidad amortiguadora equilibrada para sostener el pH y minimizar CO₂ corrosivo en el vapor.',
      whyLow: 'Poca capacidad buffer: cualquier ingreso ácido o pico de dureza derrumba el pH rápidamente.',
      whyHigh: 'Alcalinidad total elevada genera exceso de CO₂ en condensados (ácido carbónico) y tendencia al espumamiento.',
      actionLow: 'Verificar dosificación química y revisar agua de reposición.',
      actionHigh: 'Aumentar purgas continuas/intermitentes y reducir ciclos de concentración.',
    },
    hardness: {
      optimal: [0, 3],
      normal: [0, 5],
      alert: [0, 10],
      source: 'ASME (control de dureza residual en caldera)',
      whyOptimal: 'Calcio y magnesio casi nulos evitan la formación de incrustaciones aislantes sobre los tubos de fuego.',
      whyLow: 'No existe riesgo por dureza baja (el objetivo ideal es 0 ppm).',
      whyHigh: 'La dureza precipita como incrustación calcárea (baja transferencia térmica, sobrecalentamiento y fallas de tubos).',
      actionLow: 'Mantener monitoreo rutinario de ablandadores.',
      actionHigh: 'Regenerar ablandadores inmediatamente, verificar fugas de agua cruda y purgar fondo para retirar lodos.',
    },
    silica: {
      optimal: [0, 80],
      normal: [0, 110],
      alert: [0, 150],
      source: 'ASME (límite recomendado ≤ 150 ppm a baja-media presión)',
      whyOptimal: 'Mantiene la sílice soluble y evita incrustaciones vítreas extremadamente difíciles de remover.',
      whyLow: 'No existe riesgo por sílice baja (menor concentración es más segura).',
      whyHigh: 'Forma incrustación vítrea muy aislante y puede volatilizarse con el vapor, depositándose en equipos aguas abajo.',
      actionLow: 'Mantener control habitual.',
      actionHigh: 'Aumentar purgas y asegurar buena alcalinidad OH para mantener la sílice en solución.',
    },
    sulfite: {
      optimal: [30, 60],
      normal: [20, 80],
      alert: [10, 120],
      source: 'ASME / ABMA (secuestrante de oxígeno residual)',
      whyOptimal: 'Reserva óptima para neutralizar instantáneamente cualquier traza de oxígeno disuelto sin generar exceso de sólidos.',
      whyLow: 'Sin sulfito suficiente, el oxígeno provoca corrosión localizada por picaduras (pitting) que perfora tubos.',
      whyHigh: 'Sobredosificación innecesaria que eleva sólidos disueltos, costo químico y posible descomposición ácida a alta presión.',
      actionLow: 'Aumentar dosificación de sulfito de sodio y revisar temperatura/venteo del desaerador.',
      actionHigh: 'Reducir la bomba dosificadora de sulfito y comprobar si bajó el flujo de make-up.',
    },
    iron: {
      optimal: [0, 0.15],
      normal: [0, 0.30],
      alert: [0, 0.50],
      source: 'Guía industrial de monitoreo de corrosión interna',
      whyOptimal: 'Niveles mínimos confirman superficies metálicas bien pasivadas y condensados limpios.',
      whyLow: 'No existe riesgo por hierro bajo (ideal próximo a 0 ppm).',
      whyHigh: 'Hierro alto delata corrosión activa o arrastre de óxidos desde retorno de condensados; forma depósitos porosos.',
      actionLow: 'Continuar monitoreo periódico.',
      actionHigh: 'Inspeccionar pH/oxígeno en condensados y desaerador; programar purgas de fondo para desalojar óxidos.',
    },
  },
  alimentacion: {
    ph: {
      optimal: [8.0, 9.5],
      normal: [7.5, 9.8],
      alert: [7.0, 10.2],
      source: 'ASME (agua de alimentación hacia caldera)',
      whyOptimal: 'Protege bombas, economizadores y tuberías de alimentación contra corrosión ácida y carbónica.',
      whyLow: 'El agua ácida disuelve hierro y cobre en la línea de alimentación y los arrastra hacia la caldera.',
      whyHigh: 'Puede provocar corrosión en aleaciones de cobre (si existen) o exceso de alcalinidad en el ciclo.',
      actionLow: 'Ajustar neutralizante de aminas o revisar mezcla con agua filtrada fría.',
      actionHigh: 'Reducir dosificación de aminas neutralizantes y revisar purgas del tanque.',
    },
    conductivity: {
      optimal: [0, 250],
      normal: [0, 400],
      alert: [0, 600],
      source: 'ABMA (calidad de agua de alimentación con retorno de condensados)',
      whyOptimal: 'Permite mayores ciclos de concentración dentro de la caldera, ahorrando agua, combustible y químicos.',
      whyLow: 'Excelente pureza; menos sólidos ingresando al generador de vapor.',
      whyHigh: 'Obliga a purgar mucho más seguido en las calderas y eleva el costo operativo de energía y tratamiento.',
      actionLow: 'Mantener alta tasa de recuperación de condensados.',
      actionHigh: 'Revisar eficiencia de ósmosis/ablandadores y detectar posible contaminación en retornos.',
    },
    hardness: {
      optimal: [0, 1],
      normal: [0, 2],
      alert: [0, 5],
      source: 'ASME (límite estricto en alimentación de calderas)',
      whyOptimal: 'Asegura que el tren de ablandamiento está protegiendo eficazmente el interior de las calderas.',
      whyLow: 'Ideal: agua blanda sin incrustantes.',
      whyHigh: 'Ingreso directo de calcio/magnesio que terminará incrustando tubos y reduciendo eficiencia térmica.',
      actionLow: 'Continuar control diario de ablandadores.',
      actionHigh: 'Poner en regeneración el ablandador, revisar salmuera y válvulas de bypass.',
    },
    iron: {
      optimal: [0, 0.05],
      normal: [0, 0.10],
      alert: [0, 0.20],
      source: 'ASME (control de productos de corrosión en alimentación)',
      whyOptimal: 'Indica mínima corrosión en tanques, desaerador y líneas de condensado.',
      whyLow: 'Ideal: sin arrastre de óxidos.',
      whyHigh: 'Los óxidos ingresan a la caldera y generan depósitos porosos que atrapan cáusticos y sobrecalientan tubos.',
      actionLow: 'Mantener vigilancia.',
      actionHigh: 'Revisar aminas fílmicas/neutralizantes y operación térmica del desaerador.',
    },
  },
  condensado: {
    ph: {
      optimal: [8.2, 9.4],
      normal: [7.5, 9.8],
      alert: [7.0, 10.2],
      source: 'ABMA (protección de líneas de retorno de condensado)',
      whyOptimal: 'Neutraliza el CO₂ disuelto en el vapor evitando corrosión por ácido carbónico en las líneas de retorno.',
      whyLow: 'Condensado ácido corroe rápidamente tuberías de retorno e incrementa el hierro que vuelve a la caldera.',
      whyHigh: 'Exceso de amina neutralizante o arrastre alcalino (carryover) desde la caldera.',
      actionLow: 'Aumentar dosis de amina neutralizante o reducir alcalinidad M en la caldera.',
      actionHigh: 'Descartar arrastre de agua de caldera verificando conductividad del condensado.',
    },
    conductivity: {
      optimal: [0, 30],
      normal: [0, 60],
      alert: [0, 120],
      source: 'Estándar de retorno de condensado puro',
      whyOptimal: 'Confirma vapor limpio sin arrastre de agua de caldera ni contaminación de proceso.',
      whyLow: 'Condensado muy puro ideal para recuperar calor y agua.',
      whyHigh: 'Señal clara de arrastre (carryover) desde la caldera o fuga en intercambiadores de calor del proceso.',
      actionLow: 'Mantener retorno al desaerador.',
      actionHigh: 'Aislar o desviar el grupo contaminado, revisar trampas/intercambiadores y nivel en domo.',
    },
    hardness: {
      optimal: [0, 0.5],
      normal: [0, 1],
      alert: [0, 3],
      source: 'Control de contaminación en retorno de condensado',
      whyOptimal: 'Ausencia de fugas de agua de enfriamiento o proceso hacia la línea de condensados.',
      whyLow: 'Ideal: condensado libre de incrustantes.',
      whyHigh: 'Posible contaminación cruzada con agua dura de proceso o enfriamiento.',
      actionLow: 'Seguir recuperando condensado.',
      actionHigh: 'Inspeccionar el grupo afectado para detectar fugas y evitar retorno a calderas.',
    },
    iron: {
      optimal: [0, 0.05],
      normal: [0, 0.10],
      alert: [0, 0.20],
      source: 'Control de corrosión en retorno de condensados',
      whyOptimal: 'Tuberías protegidas sin arrastre significativo de óxidos de hierro.',
      whyLow: 'Excelente integridad de líneas.',
      whyHigh: 'Indica corrosión activa por CO₂ u oxígeno en las líneas de retorno de vapor.',
      actionLow: 'Mantener monitoreo.',
      actionHigh: 'Revisar pH de condensado, infiltración de aire en trampas y dosificación de aminas.',
    },
  },
}

export const KEY_BOILER_PARAMS: NumericKey[] = [
  'ph', 'conductivity', 'alkOH', 'alkM', 'hardness', 'silica', 'sulfite', 'iron',
]

export const QUICK_PAIRS: { x: NumericKey; y: NumericKey; label: string }[] = [
  { x: 'alkP', y: 'alkM', label: 'Alc. P ↔ Alc. M' },
  { x: 'conductivity', y: 'blowdowns', label: 'Conductividad ↔ Purgas' },
  { x: 'conductivity', y: 'alkM', label: 'Conductividad ↔ Alc. M' },
  { x: 'silica', y: 'blowdowns', label: 'Sílice ↔ Purgas' },
  { x: 'conductivity', y: 'silica', label: 'Conductividad ↔ Sílice' },
  { x: 'alkP', y: 'alkOH', label: 'Alc. P ↔ Alc. OH' },
]

function pairKey(a: NumericKey, b: NumericKey) {
  return [a, b].sort().join(':')
}

const PAIR_EXPLANATIONS: Record<string, { title: string; mechanism: string; expectedDirection: 'pos' | 'neg' | 'any'; caveat: string }> = {
  [pairKey('alkP', 'alkM')]: {
    title: 'Balance químico entre Alcalinidad P y Alcalinidad M',
    mechanism: 'Por estequiometría del sistema carbonato/bicarbonato/hidróxido, la alcalinidad M siempre incluye a toda la alcalinidad P (M = OH⁻ + CO₃²⁻ + HCO₃⁻ y P = OH⁻ + ½CO₃²⁻). Cuando los ciclos de concentración suben o se dosifica alcalinizante, ambas crecen de manera proporcional.',
    expectedDirection: 'pos',
    caveat: 'Si un registro tiene P > M es químicamente imposible y casi siempre revela un error de transcripción o digitación en laboratorio (en esta base hay 151 casos así).',
  },
  [pairKey('alkP', 'alkOH')]: {
    title: 'Reserva cáustica derivada de la alcalinidad P',
    mechanism: 'En calderas industriales suele cumplirse que OH ≈ 2P − M. Por eso, al elevar la alcalinidad P manteniendo moderados los carbonatos, aumenta directamente la alcalinidad cáustica libre (OH⁻).',
    expectedDirection: 'pos',
    caveat: 'Valores negativos de OH⁻ indican ausencia de hidróxidos libres o errores en la titulación P/M.',
  },
  [pairKey('alkM', 'alkOH')]: {
    title: 'Fracción cáustica dentro de la alcalinidad total',
    mechanism: 'A mayor alcalinidad total M impulsada por el tratamiento cáustico o mayor concentración del agua de caldera, normalmente aumenta también la fracción OH⁻.',
    expectedDirection: 'pos',
    caveat: 'Si M sube pero OH no, puede deberse a ingreso de bicarbonatos desde el agua de reposición (make-up).',
  },
  [pairKey('conductivity', 'blowdowns')]: {
    title: 'Control de sólidos disueltos mediante purgas',
    mechanism: 'Operativamente, cuando la conductividad (TDS) sube por evaporación de agua pura, el operador incrementa las purgas para desalojar sales y devolver la caldera al rango óptimo. Por eso en registros diarios suelen mostrar correlación positiva fuerte.',
    expectedDirection: 'pos',
    caveat: 'Esta relación puede parecer contraintuitiva: la purga *reduce* la conductividad al instante, pero en registros agregados las calderas con mayor carga/conductividad (como Babcock o 70-07) reciben más purgas que los equipos en stand-by (0 purgas).',
  },
  [pairKey('conductivity', 'alkM')]: {
    title: 'Concentración conjunta de iones y alcalinidad',
    mechanism: 'Los iones carbonato, bicarbonato e hidróxido conducen corriente eléctrica y se concentran juntos con los demás sólidos disueltos al evaporarse el agua de la caldera.',
    expectedDirection: 'pos',
    caveat: 'Si la conductividad se dispara sin que suba la alcalinidad M, sospeche de contaminación por sales neutras (cloruros/sulfatos) o sobredosis de sulfito.',
  },
  [pairKey('conductivity', 'alkP')]: {
    title: 'Aumento simultáneo de sólidos y alcalinidad fenolftaleína',
    mechanism: 'Al concentrarse el agua dentro del domo o incrementar la dosificación química alcalinizante, suben simultáneamente los sólidos disueltos totales y la fracción alcalina P.',
    expectedDirection: 'pos',
    caveat: 'Un pico extremo de conductividad con P estable puede indicar un error de lectura o ingreso externo de sales.',
  },
  [pairKey('conductivity', 'alkOH')]: {
    title: 'Aporte de iones hidróxido a la conductividad',
    mechanism: 'El ion OH⁻ tiene una movilidad iónica muy alta en agua, por lo que los aumentos en alcalinidad cáustica elevan visiblemente la conductividad eléctrica de la caldera.',
    expectedDirection: 'pos',
    caveat: 'Otros iones (sulfito, cloruros, sulfatos) también aportan conductividad, por eso el R² suele ser moderado.',
  },
  [pairKey('conductivity', 'silica')]: {
    title: 'Concentración paralela por ciclos de evaporación',
    mechanism: 'Al igual que los sólidos disueltos, la sílice no se evapora significativamente a baja-media presión y se concentra en el agua interna de la caldera al mismo ritmo que la conductividad.',
    expectedDirection: 'pos',
    caveat: 'Cuando el agua de reposición cambia de fuente o estacionalidad, puede subir la sílice sin que la conductividad cambie en la misma proporción.',
  },
  [pairKey('silica', 'blowdowns')]: {
    title: 'Respuesta de purgas ante niveles de sílice',
    mechanism: 'La sílice se controla principalmente con purgas. En calderas activas con sílice alta se ejecutan más purgas por turno, mientras que en equipos en reposo ambos valores caen.',
    expectedDirection: 'pos',
    caveat: 'Al filtrar solo una caldera en régimen estable, esta relación mide si las purgas se están ajustando oportunamente.',
  },
  [pairKey('conductivity', 'sulfite')]: {
    title: 'Acumulación de sulfito y sólidos disueltos',
    mechanism: 'El sulfito de sodio (Na₂SO₃) y el sulfato formado tras neutralizar oxígeno aportan iones adicionales al agua, elevando gradualmente la conductividad total.',
    expectedDirection: 'pos',
    caveat: 'Sobredosificar sulfito encarece el tratamiento y obliga a purgar más agua caliente.',
  },
  [pairKey('ph', 'alkOH')]: {
    title: 'Control logarítmico del pH mediante hidróxidos',
    mechanism: 'El pH responde de forma logarítmica a la concentración de OH⁻. En un rango estrecho (pH 10,8–11,8), pequeños cambios en pH corresponden a grandes variaciones lineales en ppm de OH⁻, por lo que el coeficiente lineal r suele ser débil o moderado.',
    expectedDirection: 'pos',
    caveat: 'Un pH fuera del rango 0–14 (como −2 o 11.386 en datos crudos) destruye completamente la correlación.',
  },
  [pairKey('ph', 'alkP')]: {
    title: 'Relación no lineal entre pH y alcalinidad P',
    mechanism: 'El pH refleja en escala logarítmica la actividad de OH⁻, mientras que la alcalinidad P mide una concentración lineal en ppm CaCO₃. Por ello tienden a subir juntos, pero la curva no es perfectamente recta.',
    expectedDirection: 'pos',
    caveat: 'Para estudiar esta relación con precisión conviene primero eliminar errores de digitación en pH.',
  },
  [pairKey('hardness', 'conductivity')]: {
    title: 'Contaminación mineral frente a sólidos disueltos',
    mechanism: 'El ingreso de agua dura (calcio y magnesio) puede aumentar ligeramente la conductividad; sin embargo, en calderas bien tratadas la dureza se mantiene cerca de 0–3 ppm, reduciendo la correlación lineal.',
    expectedDirection: 'any',
    caveat: 'Si se detectan picos simultáneos de dureza y conductividad, revise los ablandadores y el retorno de condensados.',
  },
  [pairKey('iron', 'ph')]: {
    title: 'Pasivación del acero según el pH',
    mechanism: 'Teóricamente, a pH bajo aumenta la corrosión y sube el hierro disuelto; en rango alcalino óptimo la magnetita protege el acero y el hierro permanece bajo.',
    expectedDirection: 'neg',
    caveat: 'Si existen pocos registros de hierro o la caldera opera casi siempre en pH estable, r puede resultar cercano a cero.',
  },
  [pairKey('molybdate', 'blowdowns')]: {
    title: 'Concentración de molibdato e historial de purgas',
    mechanism: 'El molibdato se usó en periodos puntuales (n reducido) como trazador/inhibidor; su asociación con purgas suele reflejar el régimen operativo de ese periodo específico.',
    expectedDirection: 'any',
    caveat: 'Verifique el tamaño de muestra n antes de generalizar: Molibdato tiene menos de 300 registros válidos en toda la base.',
  },
}

export function explainRelationship(x: NumericKey, y: NumericKey, r: number | null) {
  const custom = PAIR_EXPLANATIONS[pairKey(x, y)]
  const mx = NUMERIC_META[x]
  const my = NUMERIC_META[y]
  if (custom) {
    let alignment = ''
    if (r !== null) {
      const abs = Math.abs(r)
      if (abs < 0.1) {
        alignment = 'En esta selección la relación lineal salió casi nula; puede haber poca variación, muchos registros en stand-by, o un efecto no lineal (logarítmico/por tramos).'
      } else if (custom.expectedDirection === 'pos' && r < -0.1) {
        alignment = 'Ojo: aquí la correlación resultó negativa, contrario a la tendencia habitual. Revisa si los filtros están mezclando equipos distintos o estados de parada/purga correctiva.'
      } else if (custom.expectedDirection === 'neg' && r > 0.1) {
        alignment = 'Ojo: aquí la relación salió positiva, distinta a la esperada físicamente. Revisa si hay outliers o cambios de régimen operativo.'
      } else if (abs >= 0.65) {
        alignment = 'Los datos confirman fuertemente el comportamiento fisicoquímico esperado.'
      } else if (abs >= 0.3) {
        alignment = 'La dirección coincide con la química del agua de caldera, aunque otros factores operativos (carga, purgas, reposición) también influyen.'
      } else {
        alignment = 'La tendencia es débil en esta selección; desagregar por caldera o limpiar outliers puede mostrar con mayor nitidez el patrón.'
      }
    }
    return { ...custom, alignment }
  }
  return {
    title: `${mx.label} y ${my.label}`,
    mechanism: `${mx.shortLabel} (${mx.unit}) y ${my.shortLabel} (${my.unit}) no tienen un vínculo estequiométrico directo predefinido. Cuando presentan correlación en planta suele deberse a factores comunes: ciclos de concentración, régimen de purgas, mezcla entre equipos activos y en stand-by, o cambios estacionales en el agua de reposición.`,
    caveat: 'Recuerda que correlación estadística no implica causalidad directa; desagrega por equipo/año y revisa los outliers antes de sacar conclusiones técnicas.',
    alignment: r !== null && Math.abs(r) >= 0.5
      ? 'Existe una asociación estadística apreciable que vale la pena investigar filtrando por cada caldera individual.'
      : 'La asociación lineal es moderada o baja en la selección actual.',
  }
}

export const EQUIPMENT_COLORS = [
  '#095540', '#9b7e5c', '#1a5c7a', '#a82433', '#7d7f36',
  '#12785b', '#7b5e3b', '#2c6f8e', '#8c3d46', '#4a6b5d',
]

export function equipmentColor(name: string) {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0
  return EQUIPMENT_COLORS[Math.abs(hash) % EQUIPMENT_COLORS.length]
}

export function cleanModeLabel(options: CleaningOptions) {
  const parts: string[] = []
  if (options.dropEmptyMeta) parts.push('sin vacíos')
  if (options.dropImpossible) parts.push('sin imposibles físicos')
  if (options.dropChemInconsistent) parts.push('sin Alc. P > M')
  if (options.onlyNormalNotes) parts.push('solo operación normal')
  if (options.excludeStandby) parts.push('sin reposo/stand-by')
  if (options.outlierMode === 'tukey15') parts.push('sin outliers Tukey 1,5×RIC')
  else if (options.outlierMode === 'tukey30') parts.push('sin extremos Tukey 3×RIC')
  else if (options.outlierMode === 'p1p99') parts.push('recorte P1–P99')
  return parts.length ? parts.join(' · ') : 'Base cruda (sin depurar)'
}
