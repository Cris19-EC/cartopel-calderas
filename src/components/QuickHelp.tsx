import { ArrowRight, HelpCircle, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'

type HelpTabId = 'resumen' | 'operacion' | 'estado' | 'depuracion' | 'dispersion' | 'estadisticas' | 'registros' | 'guia'

const TAB_HELP: Record<HelpTabId, { title: string; bullets: string[] }> = {
  resumen: {
    title: 'Ayuda · Resumen ejecutivo',
    bullets: [
      'Las 3 etapas del ciclo agua–vapor (Alimentación → Calderas → Condensados) te dejan filtrar el sistema con un clic.',
      'El semáforo solo evalúa lecturas activas; las filas en Reposo / Stand-by aparecen aparte para no inflar falsos «Pésimo».',
      'Usa «Copiar resumen» o «Imprimir / Guardar PDF» para emitir el reporte con membrete oficial de Grupo CARTOPEL.',
    ],
  },
  operacion: {
    title: 'Ayuda · Operación Planta',
    bullets: [
      'Ciclos de Concentración (CoC) = Conductividad caldera ÷ Conductividad alimentación del mismo día. Meta típica: 6×–15×.',
      'En Condensados Cartopel / Ondutec revisa el aviso de 1ER. GRUPO (lecturas > 120 µS/cm con alcalinidad M registrada).',
      'Control SPC usa límites X̄ ± 3s y evalúa capacidad Cpk frente a la banda Normal ASME/ABMA.',
    ],
  },
  estado: {
    title: 'Ayuda · Estado de calderas',
    bullets: [
      'Cada lectura se clasifica con bandas ASME/ABMA: Óptimo (100), Normal (80), Alerta (45) y Pésimo (10).',
      'El estado de una fila usa la regla del «eslabón más débil»: toma el parámetro más severo medido ese día.',
      'Si segmentas un solo año (ej. 2025), la gráfica cambia automáticamente a evolución mensual (Ene–Dic).',
    ],
  },
  depuracion: {
    title: 'Ayuda · Depuración y outliers',
    bullets: [
      '«Imposibles físicos» son errores obvios (pH fuera de 0–14, negativos o picos fuera de rango).',
      'Tukey 1,5×RIC recorta atípicos moderados y extremos; 3×RIC quita solo los más extremos.',
      'En «Antes vs. después» comprueba cómo limpiar errores corrige la media, el CV, g₂ y la correlación r.',
    ],
  },
  dispersion: {
    title: 'Ayuda · Dispersión y forma',
    bullets: [
      'El CV no tiene unidades: valores menores al 15 % reflejan un proceso muy controlado y estable.',
      'G (geométrica) y H (armónica) solo existen cuando todos los datos son estrictamente positivos (sin ceros).',
      'La curtosis g₂ se calcula sin ajuste muestral: ≈ 0 indica curva normal; > 0 colas pesadas; < 0 aplanada.',
    ],
  },
  estadisticas: {
    title: 'Ayuda · Correlación y modelo',
    bullets: [
      'Haz clic en cualquier celda de la matriz 11×11 para ver la explicación fisicoquímica del par seleccionado.',
      'Usa «Regresión lineal múltiple» para evaluar varias explicativas a la vez (ej. Alc. OH ~ P + M).',
      'En «Costo 3D y validación», el punto rojo marca el mínimo exacto de EMC y J = EMC / 2.',
    ],
  },
  registros: {
    title: 'Ayuda · Registros',
    bullets: [
      'Las celdas rojas y tachadas indican valores excluidos por la regla de depuración activa.',
      'Puedes buscar por equipo, fecha, nota o número de fila exacta del CSV original.',
      '«Exportar CSV» descarga únicamente las filas filtradas con las celdas excluidas vacías (NA ≠ 0).',
    ],
  },
  guia: {
    title: 'Ayuda · Guía y criterios',
    bullets: [
      'En «Criterios» tienes los rangos exactos ASME/ABMA y los límites físicos de depuración.',
      'En «Cómo usar y recetas» puedes lanzar 6 análisis completos (incluida auditoría industrial CARTOPEL) con 1 clic.',
      'En «Glosario fácil» busca CoC, SPC, Cpk, carryover, curtosis o cualquier término sin salir de la página.',
    ],
  },
}

export function QuickHelp({ tab, onOpenGuide }: { tab: HelpTabId; onOpenGuide: () => void }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const info = TAB_HELP[tab] ?? TAB_HELP.resumen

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
      <aside id={panelId} className="help-popover card" role="dialog" aria-label={info.title}>
        <header className="help-popover-head">
          <strong>{info.title}</strong>
          <button type="button" className="icon-button" aria-label="Cerrar ayuda rápida" onClick={() => setOpen(false)}>
            <X size={15} aria-hidden="true" />
          </button>
        </header>
        <ul className="help-popover-list">
          {info.bullets.map(text => <li key={text}>{text}</li>)}
        </ul>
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
