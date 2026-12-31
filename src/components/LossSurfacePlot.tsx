import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, RotateCcw } from 'lucide-react'
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { fmtStat } from '../analysis/format'

type Point = { u: number; v: number; loss: number }
type Sample = [number, number]
type Camera = { azimuth: number; elevation: number }
type Drag = { id: number; x: number; y: number; camera: Camera; turned: boolean; sample: Sample | null }
type ScreenPoint = { x: number; y: number; depth: number }

const initialCamera: Camera = { azimuth: 37, elevation: 32 }
const radians = Math.PI / 180
const turns = [
  { key: 'ArrowLeft', label: 'Girar izquierda', icon: ChevronLeft, azimuth: -15, elevation: 0 },
  { key: 'ArrowRight', label: 'Girar derecha', icon: ChevronRight, azimuth: 15, elevation: 0 },
  { key: 'ArrowUp', label: 'Elevar vista', icon: ChevronUp, azimuth: 0, elevation: 10 },
  { key: 'ArrowDown', label: 'Bajar vista', icon: ChevronDown, azimuth: 0, elevation: -10 },
] as const

const turn = (cam: Camera, az: number, el: number): Camera => ({
  azimuth: ((cam.azimuth + az) % 360 + 360) % 360,
  elevation: Math.max(12, Math.min(82, cam.elevation + el)),
})

function makeProjector({ azimuth, elevation }: Camera) {
  const sinA = Math.sin(azimuth * radians)
  const cosA = Math.cos(azimuth * radians)
  const sinE = Math.sin(elevation * radians)
  const cosE = Math.cos(elevation * radians)
  return (u: number, v: number, z: number): ScreenPoint => {
    const across = u * cosA - v * sinA
    const towards = u * sinA + v * cosA
    return { x: 310 + 149 * across, y: 210 + 103 * (towards * sinE - z * cosE), depth: towards * cosE + z * sinE }
  }
}

const poly = (pts: ScreenPoint[]) => pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')

export function LossSurfacePlot({
  grid, lossUnit, selected, pick,
}: {
  grid: Point[][]; lossUnit: string; selected: Sample; pick: (s: Sample) => void
}) {
  const [camera, setCamera] = useState(initialCamera)
  const [dragging, setDragging] = useState(false)
  const drag = useRef<Drag | null>(null)
  const center = Math.floor(grid.length / 2)
  const best = grid[center][center]

  const mesh = useMemo(() => {
    const span = Math.max(...grid.flat().map(p => p.loss - best.loss))
    const project = makeProjector(camera)
    const projected = grid.map(row => row.map(p => project(p.u, p.v, span ? (p.loss - best.loss) / span : 0)))
    const faces = grid.slice(1).flatMap((row, i) => row.slice(1).map((_, j) => {
      const corners = [projected[i][j], projected[i + 1][j], projected[i + 1][j + 1], projected[i][j + 1]]
      return {
        i, j, path: poly(corners),
        depth: corners.reduce((s, p) => s + p.depth, 0) / 4,
        shade: span ? ((grid[i][j].loss - best.loss) + (grid[i + 1][j + 1].loss - best.loss)) / (2 * span) : 0,
      }
    })).sort((a, b) => a.depth - b.depth)
    const floor = -0.07
    return {
      faces, projected,
      floor: poly([project(-1, -1, floor), project(1, -1, floor), project(1, 1, floor), project(-1, 1, floor)]),
      origin: project(-1, -1, floor),
      axes: [
        { id: 'x', label: 'X · θ₀', tip: project(1.2, -1, floor) },
        { id: 'y', label: 'Y · θ₁', tip: project(-1, 1.2, floor) },
        { id: 'z', label: 'Z · J', tip: project(-1, -1, 1.17) },
      ],
    }
  }, [best.loss, camera, grid])

  const active = mesh.projected[selected[0]][selected[1]]
  const optimum = mesh.projected[center][center]

  function onKey(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key === 'Home') { event.preventDefault(); setCamera(initialCamera); return }
    const d = turns.find(t => t.key === event.key)
    if (!d) return
    event.preventDefault()
    setCamera(c => turn(c, d.azimuth, d.elevation))
  }

  function start(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || drag.current) return
    const cell = (event.target as Element).closest('[data-surface-cell]')?.getAttribute('data-surface-cell')
    const idx = cell?.split(':').map(Number)
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, camera, turned: false, sample: idx ? [idx[0], idx[1]] : null }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    const cur = drag.current
    if (!cur || event.pointerId !== cur.id) return
    const dx = event.clientX - cur.x
    const dy = event.clientY - cur.y
    if (!cur.turned) {
      if (Math.hypot(dx, dy) < 4) return
      cur.turned = true
      setDragging(true)
    }
    setCamera(turn(cur.camera, dx * 0.55, dy * 0.42))
  }

  function end(event: PointerEvent<SVGSVGElement>) {
    const cur = drag.current
    if (!cur || event.pointerId !== cur.id) return
    if (event.type === 'pointerup' && !cur.turned && cur.sample) pick(cur.sample)
    drag.current = null
    setDragging(false)
  }

  return <div className="surface-view">
    <div className="surface-toolbar">
      <p>Arrastra para girar la superficie 3D o haz clic en un punto para probar θ₀ y θ₁.</p>
      <div className="surface-turns">
        {turns.map(({ key, label, icon: Icon, azimuth, elevation }) => (
          <button key={key} type="button" className="icon-button" aria-label={label} title={label}
            onClick={() => setCamera(c => turn(c, azimuth, elevation))}>
            <Icon size={15} aria-hidden="true" />
          </button>
        ))}
        <button type="button" className="button ghost small" onClick={() => setCamera(initialCamera)}>
          <RotateCcw size={14} aria-hidden="true" /> Restablecer
        </button>
      </div>
    </div>
    <svg className={`data-chart surface-chart${dragging ? ' is-dragging' : ''}`} viewBox="0 0 620 380"
      tabIndex={0} role="group" aria-label="Superficie de costo 3D"
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onKeyDown={onKey}>
      <polygon className="surface-floor" points={mesh.floor} />
      {mesh.axes.map(a => <line key={a.id} className={`surface-axis axis-${a.id}`} x1={mesh.origin.x} y1={mesh.origin.y} x2={a.tip.x} y2={a.tip.y} />)}
      {mesh.faces.map(({ i, j, path, shade }) => (
        <polygon key={`${i}-${j}`} className="surface-face" points={path} data-surface-cell={`${i}:${j}`}
          fill={`hsl(${212 + 120 * shade} 60% ${82 - 36 * shade}%)`} onClick={() => pick([i, j])}>
          <title>{`J = ${fmtStat(grid[i][j].loss)} ${lossUnit}`}</title>
        </polygon>
      ))}
      {mesh.axes.map(a => <text key={a.id} className={`surface-axis-label axis-${a.id}`} x={a.tip.x} y={a.tip.y - 7} textAnchor="middle">{a.label}</text>)}
      <circle className="loss-optimum" cx={optimum.x} cy={optimum.y} r={5}><title>Mínimo global de J</title></circle>
      <circle className="loss-selection" cx={active.x} cy={active.y} r={7} />
    </svg>
  </div>
}
