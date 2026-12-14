import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import {
  Settings, X, Plus, Trash2, ChevronUp, ChevronDown, Copy, Download, Upload,
  Volume2, VolumeX, Maximize, Minimize, Lock, History, Check, Shuffle, Eye, EyeOff,
} from 'lucide-react'
import logoWhite from './assets/logo-white.png'
import logoBlue from './assets/logo-blue.png'
import volante from './assets/volante.png'

/* =========================================================
   Datos y almacenamiento
   ========================================================= */

const STORAGE_KEY = 'jano-ruleta-v1'

const PALETTES = {
  'JANO': ['#1246D8', '#FFD400', '#082B7A', '#FFFFFF'],
  'Navidad': ['#C62828', '#FFFFFF', '#1B5E20', '#FFD400'],
  'Vibrante': ['#1246D8', '#FF6B00', '#FFD400', '#00A86B', '#E91E63', '#7C3AED'],
  'Sobria': ['#082B7A', '#1246D8', '#3B82F6', '#93C5FD'],
}

const uid = () => Math.random().toString(36).slice(2, 10)

function contrastText(hex) {
  const h = (hex || '#000000').replace('#', '')
  const n = h.length === 3 ? h.split('').map(c => c + c).join('') : h
  const r = parseInt(n.slice(0, 2), 16), g = parseInt(n.slice(2, 4), 16), b = parseInt(n.slice(4, 6), 16)
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return lum > 0.6 ? '#082B7A' : '#FFFFFF'
}

const seg = (label, color, weight = 1, stock = null) => ({
  id: uid(), label, color, weight, stock, active: true,
})

function defaultWheels() {
  return [
    {
      id: uid(),
      name: 'Ruleta general',
      title: '¡Gira y gana!',
      subtitle: 'Premios para nuestros clientes',
      proportional: false,
      segments: [
        seg('10% dcto.\nen tu compra', '#1246D8', 3),
        seg('Aromatizante', '#FFD400', 3, 20),
        seg('Sigue\nparticipando', '#FFFFFF', 4),
        seg('Limpia\nparabrisas', '#082B7A', 2, 10),
        seg('5% dcto.', '#FFD400', 4),
        seg('Gorro JANO', '#1246D8', 1, 5),
        seg('Sigue\nparticipando', '#FFFFFF', 4),
        seg('Revisión\nde frenos', '#082B7A', 1, 5),
      ],
    },
    {
      id: uid(),
      name: 'Navidad',
      title: 'Ruleta Navideña',
      subtitle: 'Gira y llévate un regalo',
      proportional: false,
      segments: [
        seg('Regalo\nsorpresa', '#C62828', 1, 10),
        seg('15% dcto.', '#FFFFFF', 2),
        seg('Aromatizante', '#1B5E20', 3, 30),
        seg('Sigue\nparticipando', '#FFD400', 4),
        seg('Llavero JANO', '#C62828', 3, 25),
        seg('10% dcto.', '#FFFFFF', 3),
      ],
    },
  ]
}

function defaultState() {
  const wheels = defaultWheels()
  return {
    wheels,
    activeId: wheels[0].id,
    history: [],
    settings: { pin: '1234', sound: true, duration: 7 },
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultState()
    const s = JSON.parse(raw)
    if (!s.wheels?.length) return defaultState()
    return { ...defaultState(), ...s, settings: { ...defaultState().settings, ...(s.settings || {}) } }
  } catch {
    return defaultState()
  }
}

function saveState(s) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)) } catch { /* sin espacio o modo privado */ }
}

const isAvailable = s => s.active && (s.stock === null || s.stock === '' || Number(s.stock) > 0)

/* =========================================================
   Sonido (Web Audio, sin archivos)
   ========================================================= */

let audioCtx = null
function ctx() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (AC) audioCtx = new AC()
  }
  if (audioCtx?.state === 'suspended') audioCtx.resume()
  return audioCtx
}
function tick() {
  const c = ctx(); if (!c) return
  const o = c.createOscillator(), g = c.createGain()
  o.type = 'square'; o.frequency.value = 1400
  g.gain.setValueAtTime(0.08, c.currentTime)
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.04)
  o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.05)
}
function fanfare() {
  const c = ctx(); if (!c) return
  ;[523, 659, 784, 1047].forEach((f, i) => {
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.12
    o.type = 'triangle'; o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + (i === 3 ? 0.8 : 0.25))
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.9)
  })
}

/* =========================================================
   Geometría de la ruleta
   ========================================================= */

// Ángulos medidos en grados, sentido horario, 0 = arriba (donde está el puntero)
function computeArcs(segments, proportional) {
  const total = proportional ? segments.reduce((a, s) => a + Math.max(0.0001, Number(s.weight) || 0), 0) : segments.length
  let acc = 0
  return segments.map(s => {
    const span = proportional ? (Math.max(0.0001, Number(s.weight) || 0) / total) * 360 : 360 / segments.length
    const a = { start: acc, end: acc + span, mid: acc + span / 2, span }
    acc += span
    return a
  })
}

const polar = (cx, cy, r, deg) => {
  const rad = (deg * Math.PI) / 180
  return [cx + r * Math.sin(rad), cy - r * Math.cos(rad)]
}

function slicePath(cx, cy, r, a0, a1) {
  if (a1 - a0 >= 359.999) {
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
  }
  const [x0, y0] = polar(cx, cy, r, a0)
  const [x1, y1] = polar(cx, cy, r, a1)
  const large = a1 - a0 > 180 ? 1 : 0
  return `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1} Z`
}

function pickWeighted(items) {
  const total = items.reduce((a, s) => a + Math.max(0, Number(s.weight) || 0), 0)
  if (total <= 0) return items[Math.floor(Math.random() * items.length)]
  let r = Math.random() * total
  for (const s of items) {
    r -= Math.max(0, Number(s.weight) || 0)
    if (r < 0) return s
  }
  return items[items.length - 1]
}

const segIndexAt = (arcs, rotation) => {
  const phi = (((-rotation) % 360) + 360) % 360
  return arcs.findIndex(a => phi >= a.start && phi < a.end)
}

/* =========================================================
   Componente Ruleta (SVG)
   ========================================================= */

function Wheel({ segments, arcs, rotation, onSpin, spinning, pointerKick }) {
  const size = 1000, c = size / 2, r = 470
  const n = segments.length
  const lights = 24

  return (
    <div className="wheel-wrap">
      <div className={`pointer ${pointerKick ? 'kick' : ''}`}>
        <svg viewBox="0 0 80 100" width="100%" height="100%">
          <path d="M40 96 L8 22 A34 34 0 1 1 72 22 Z" fill="#FFD400" stroke="#082B7A" strokeWidth="6" strokeLinejoin="round" />
          <circle cx="40" cy="32" r="11" fill="#082B7A" />
        </svg>
      </div>

      <svg viewBox={`0 0 ${size} ${size}`} className="wheel-svg" onClick={() => !spinning && onSpin()}>
        <defs>
          <radialGradient id="shine" cx="50%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
            <stop offset="60%" stopColor="#FFFFFF" stopOpacity="0" />
          </radialGradient>
          <filter id="ds" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="10" stdDeviation="14" floodColor="#000" floodOpacity="0.35" />
          </filter>
        </defs>

        {/* Aro exterior con luces */}
        <circle cx={c} cy={c} r={r + 26} fill="#082B7A" filter="url(#ds)" />
        <circle cx={c} cy={c} r={r + 26} fill="none" stroke="#FFD400" strokeWidth="5" />
        {Array.from({ length: lights }).map((_, i) => {
          const [x, y] = polar(c, c, r + 13, (360 / lights) * i)
          return <circle key={i} cx={x} cy={y} r="7" className={`bulb ${i % 2 ? 'b2' : 'b1'} ${spinning ? 'fast' : ''}`} />
        })}

        <g style={{ transform: `rotate(${rotation}deg)`, transformOrigin: `${c}px ${c}px` }}>
          {segments.map((s, i) => {
            const a = arcs[i]
            const fill = s.color
            const txt = contrastText(fill)
            const lines = String(s.label || '').split('\n').slice(0, 3)
            const longest = Math.max(...lines.map(l => l.length), 1)
            // tamaño de fuente según largo del texto y ancho del segmento
            const byLen = (r * 0.56) / (Math.max(longest, 5) * 0.6)
            const bySpan = (a.span / 360) * 2 * Math.PI * (r * 0.5) / (lines.length * 1.15)
            const fs = Math.max(18, Math.min(62, byLen, bySpan))
            return (
              <g key={s.id}>
                <path d={slicePath(c, c, r, a.start, a.end)} fill={fill} stroke="#082B7A" strokeOpacity="0.25" strokeWidth="2" />
                <g transform={`rotate(${a.mid} ${c} ${c})`}>
                  <text
                    x={c}
                    y={c - r * 0.635}
                    fill={txt}
                    fontSize={fs}
                    fontWeight="800"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    transform={`rotate(-90 ${c} ${c - r * 0.635})`}
                    style={{ fontFamily: 'Inter, system-ui, sans-serif', letterSpacing: '-0.01em' }}
                  >
                    {lines.map((l, li) => (
                      <tspan key={li} x={c} dy={li === 0 ? -((lines.length - 1) * fs * 1.08) / 2 : fs * 1.08}>{l}</tspan>
                    ))}
                  </text>
                </g>
              </g>
            )
          })}
          {n > 1 && arcs.map((a, i) => {
            const [x, y] = polar(c, c, r - 4, a.start)
            return <circle key={'p' + i} cx={x} cy={y} r="6" fill="#FFD400" stroke="#082B7A" strokeWidth="2" />
          })}
        </g>

        <circle cx={c} cy={c} r={r} fill="url(#shine)" pointerEvents="none" />
      </svg>

      <button className={`hub ${spinning ? 'spinning' : ''}`} onClick={onSpin} disabled={spinning} aria-label="Girar">
        <img src={volante} alt="" draggable="false" style={{ transform: `rotate(${rotation}deg)` }} />
      </button>
    </div>
  )
}

/* =========================================================
   Confeti
   ========================================================= */

function Confetti({ run }) {
  const ref = useRef(null)
  useEffect(() => {
    if (!run) return
    const cv = ref.current, g = cv.getContext('2d')
    const dpr = window.devicePixelRatio || 1
    const W = (cv.width = window.innerWidth * dpr), H = (cv.height = window.innerHeight * dpr)
    const colors = ['#FFD400', '#1246D8', '#FFFFFF', '#FF6B00', '#00A86B', '#E91E63']
    const parts = Array.from({ length: 220 }, () => ({
      x: W / 2 + (Math.random() - 0.5) * W * 0.3,
      y: H * 0.45,
      vx: (Math.random() - 0.5) * 26 * dpr,
      vy: (-Math.random() * 26 - 8) * dpr,
      s: (6 + Math.random() * 8) * dpr,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.4,
      c: colors[Math.floor(Math.random() * colors.length)],
    }))
    let raf, t0 = performance.now()
    const loop = now => {
      g.clearRect(0, 0, W, H)
      parts.forEach(p => {
        p.vy += 0.55 * dpr; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr
        g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c
        g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore()
      })
      if (now - t0 < 4500) raf = requestAnimationFrame(loop)
      else g.clearRect(0, 0, W, H)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [run])
  return <canvas ref={ref} className="confetti" />
}

/* =========================================================
   App principal
   ========================================================= */

export default function App() {
  const [state, setState] = useState(loadState)
  const [rotation, setRotation] = useState(0)
  const [spinning, setSpinning] = useState(false)
  const [result, setResult] = useState(null)
  const [confettiKey, setConfettiKey] = useState(0)
  const [kick, setKick] = useState(false)
  const [pinOpen, setPinOpen] = useState(false)
  const [adminOpen, setAdminOpen] = useState(false)
  const [isFs, setIsFs] = useState(false)
  const rotRef = useRef(0)

  useEffect(() => { saveState(state) }, [state])

  const wheel = state.wheels.find(w => w.id === state.activeId) || state.wheels[0]
  const visible = useMemo(() => wheel.segments.filter(isAvailable), [wheel])
  const arcs = useMemo(() => computeArcs(visible, wheel.proportional), [visible, wheel.proportional])

  useEffect(() => {
    const h = () => setIsFs(!!(document.fullscreenElement || document.webkitFullscreenElement))
    document.addEventListener('fullscreenchange', h)
    document.addEventListener('webkitfullscreenchange', h)
    return () => { document.removeEventListener('fullscreenchange', h); document.removeEventListener('webkitfullscreenchange', h) }
  }, [])

  const toggleFs = () => {
    const el = document.documentElement
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)
    } else {
      (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)
    }
  }

  const spin = useCallback(() => {
    if (spinning || visible.length < 2) return
    if (state.settings.sound) ctx() // desbloquea audio en iOS con el toque
    const winner = pickWeighted(visible)
    const idx = visible.findIndex(s => s.id === winner.id)
    const a = arcs[idx]
    const offset = (Math.random() - 0.5) * a.span * 0.7
    const start = rotRef.current
    const targetMod = ((-(a.mid + offset)) % 360 + 360) % 360
    const curMod = ((start % 360) + 360) % 360
    let delta = targetMod - curMod
    if (delta < 0) delta += 360
    const turns = 6 + Math.floor(Math.random() * 3)
    const total = turns * 360 + delta
    const dur = Math.max(3, Number(state.settings.duration) || 7) * 1000
    const ease = t => 1 - Math.pow(1 - t, 4)

    setSpinning(true)
    setResult(null)
    let last = segIndexAt(arcs, start)
    const t0 = performance.now()
    const frame = now => {
      const t = Math.min(1, (now - t0) / dur)
      const rot = start + total * ease(t)
      rotRef.current = rot
      setRotation(rot)
      const i = segIndexAt(arcs, rot)
      if (i !== last) {
        last = i
        if (state.settings.sound) tick()
        setKick(true); setTimeout(() => setKick(false), 60)
      }
      if (t < 1) requestAnimationFrame(frame)
      else finish(winner)
    }
    requestAnimationFrame(frame)

    function finish(w) {
      setSpinning(false)
      setResult(w)
      if (state.settings.sound) fanfare()
      setConfettiKey(k => k + 1)
      setState(s => ({
        ...s,
        history: [{ id: uid(), at: new Date().toISOString(), wheel: wheel.name, prize: w.label.replace(/\n/g, ' ') }, ...s.history].slice(0, 2000),
        wheels: s.wheels.map(wh => wh.id !== wheel.id ? wh : {
          ...wh,
          segments: wh.segments.map(sg => sg.id === w.id && sg.stock !== null && sg.stock !== ''
            ? { ...sg, stock: Math.max(0, Number(sg.stock) - 1) } : sg),
        }),
      }))
    }
  }, [spinning, visible, arcs, state.settings, wheel])

  const isLosing = result && /sigue|participando|suerte/i.test(result.label)

  return (
    <div className="app">
      <div className="bg-rays" />
      <header className="top">
        <div className="brand">
          <img src={logoWhite} alt="JANO Repuestos" draggable="false" />
        </div>
        <div className="top-actions">
          <button className="icon-btn" onClick={() => setState(s => ({ ...s, settings: { ...s.settings, sound: !s.settings.sound } }))} aria-label="Sonido">
            {state.settings.sound ? <Volume2 size={22} /> : <VolumeX size={22} />}
          </button>
          <button className="icon-btn" onClick={toggleFs} aria-label="Pantalla completa">
            {isFs ? <Minimize size={22} /> : <Maximize size={22} />}
          </button>
          <button className="icon-btn" onClick={() => !spinning && setPinOpen(true)} aria-label="Configurar">
            <Settings size={22} />
          </button>
        </div>
      </header>

      <main className="stage">
        <div className="titles">
          <h1>{wheel.title}</h1>
          {wheel.subtitle && <p>{wheel.subtitle}</p>}
        </div>
        {visible.length >= 2 ? (
          <Wheel segments={visible} arcs={arcs} rotation={rotation} onSpin={spin} spinning={spinning} pointerKick={kick} />
        ) : (
          <div className="empty">
            <p>La ruleta necesita al menos 2 premios activos con stock.</p>
            <button className="btn primary" onClick={() => setPinOpen(true)}><Settings size={18} /> Configurar premios</button>
          </div>
        )}
        {visible.length >= 2 && (
          <button className="spin-btn" onClick={spin} disabled={spinning}>
            {spinning ? '¡Girando…!' : '¡GIRAR!'}
          </button>
        )}
      </main>

      {result && !spinning && (
        <div className="overlay" onClick={() => setResult(null)}>
          <div className="result-card" onClick={e => e.stopPropagation()}>
            <img className="result-logo" src={logoBlue} alt="JANO Repuestos" />
            <div className="result-kicker">{isLosing ? '¡Uy, casi!' : '¡Felicitaciones!'}</div>
            <div className="result-prize" style={{ background: result.color, color: contrastText(result.color) }}>
              {result.label.split('\n').map((l, i) => <div key={i}>{l}</div>)}
            </div>
            <div className="result-sub">{isLosing ? 'Gracias por participar' : 'Acércate al mesón para canjear tu premio'}</div>
            <button className="btn primary big" onClick={() => setResult(null)}><Check size={22} /> Listo</button>
          </div>
        </div>
      )}

      <Confetti run={confettiKey && !isLosing ? confettiKey : 0} />

      {pinOpen && (
        <PinPad
          pin={state.settings.pin}
          onClose={() => setPinOpen(false)}
          onOk={() => { setPinOpen(false); setAdminOpen(true) }}
        />
      )}

      {adminOpen && <Admin state={state} setState={setState} onClose={() => setAdminOpen(false)} />}
    </div>
  )
}

/* =========================================================
   PIN
   ========================================================= */

function PinPad({ pin, onOk, onClose }) {
  const [val, setVal] = useState('')
  const [err, setErr] = useState(false)
  const press = d => {
    const v = (val + d).slice(0, 8)
    setVal(v); setErr(false)
    if (v.length >= String(pin).length) {
      if (v === String(pin)) onOk()
      else { setErr(true); setTimeout(() => setVal(''), 350) }
    }
  }
  return (
    <div className="overlay" onClick={onClose}>
      <div className={`pin-card ${err ? 'shake' : ''}`} onClick={e => e.stopPropagation()}>
        <div className="pin-head"><Lock size={20} /> Ingresa el PIN</div>
        <div className="pin-dots">
          {Array.from({ length: String(pin).length }).map((_, i) => <span key={i} className={i < val.length ? 'on' : ''} />)}
        </div>
        <div className="pin-grid">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) => k === '' ? <span key={i} /> : (
            <button key={i} onClick={() => k === '⌫' ? setVal(v => v.slice(0, -1)) : press(k)}>{k}</button>
          ))}
        </div>
        <button className="btn ghost" onClick={onClose}>Cancelar</button>
      </div>
    </div>
  )
}

/* =========================================================
   Panel de administración
   ========================================================= */

function Admin({ state, setState, onClose }) {
  const [tab, setTab] = useState('premios')
  const wheel = state.wheels.find(w => w.id === state.activeId) || state.wheels[0]
  const fileRef = useRef(null)

  const updWheel = patch => setState(s => ({ ...s, wheels: s.wheels.map(w => w.id === wheel.id ? { ...w, ...patch } : w) }))
  const updSeg = (id, patch) => updWheel({ segments: wheel.segments.map(sg => sg.id === id ? { ...sg, ...patch } : sg) })
  const moveSeg = (i, d) => {
    const arr = [...wheel.segments]; const j = i + d
    if (j < 0 || j >= arr.length) return
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
    updWheel({ segments: arr })
  }
  const addSeg = () => {
    const pal = PALETTES.JANO
    updWheel({ segments: [...wheel.segments, seg('Nuevo premio', pal[wheel.segments.length % pal.length], 1, null)] })
  }
  const delSeg = id => updWheel({ segments: wheel.segments.filter(sg => sg.id !== id) })
  const applyPalette = name => {
    const pal = PALETTES[name]
    updWheel({ segments: wheel.segments.map((sg, i) => ({ ...sg, color: pal[i % pal.length] })) })
  }
  const shuffle = () => {
    const arr = [...wheel.segments]
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]] }
    updWheel({ segments: arr })
  }

  const newWheel = () => {
    const w = { id: uid(), name: 'Nueva ruleta', title: '¡Gira y gana!', subtitle: '', proportional: false,
      segments: [seg('Premio 1', '#1246D8'), seg('Premio 2', '#FFD400'), seg('Sigue\nparticipando', '#FFFFFF')] }
    setState(s => ({ ...s, wheels: [...s.wheels, w], activeId: w.id }))
  }
  const dupWheel = () => {
    const w = { ...JSON.parse(JSON.stringify(wheel)), id: uid(), name: wheel.name + ' (copia)' }
    w.segments = w.segments.map(sg => ({ ...sg, id: uid() }))
    setState(s => ({ ...s, wheels: [...s.wheels, w], activeId: w.id }))
  }
  const delWheel = () => {
    if (state.wheels.length < 2) return
    if (!window.confirm(`¿Eliminar la ruleta "${wheel.name}"?`)) return
    setState(s => {
      const wheels = s.wheels.filter(w => w.id !== wheel.id)
      return { ...s, wheels, activeId: wheels[0].id }
    })
  }

  const totalW = wheel.segments.filter(isAvailable).reduce((a, sg) => a + (Number(sg.weight) || 0), 0)

  const download = (name, text, type) => {
    const blob = new Blob([text], { type })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = name; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const exportCsv = () => {
    const rows = [['Fecha', 'Hora', 'Ruleta', 'Premio'], ...state.history.map(h => {
      const d = new Date(h.at)
      return [d.toLocaleDateString('es-CL'), d.toLocaleTimeString('es-CL'), h.wheel, h.prize]
    })]
    const csv = '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n')
    download(`ruleta-historial-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv')
  }
  const exportJson = () => download(`ruleta-respaldo-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify({ wheels: state.wheels, activeId: state.activeId, settings: state.settings }, null, 2), 'application/json')
  const importJson = e => {
    const f = e.target.files?.[0]; if (!f) return
    const rd = new FileReader()
    rd.onload = () => {
      try {
        const d = JSON.parse(rd.result)
        if (!Array.isArray(d.wheels) || !d.wheels.length) throw new Error()
        setState(s => ({ ...s, wheels: d.wheels, activeId: d.activeId || d.wheels[0].id, settings: { ...s.settings, ...(d.settings || {}) } }))
        alert('Respaldo cargado ✔')
      } catch { alert('El archivo no es un respaldo válido de la ruleta.') }
    }
    rd.readAsText(f); e.target.value = ''
  }

  // Resumen de premios entregados hoy
  const today = new Date().toDateString()
  const todayCounts = state.history.filter(h => new Date(h.at).toDateString() === today)
    .reduce((m, h) => (m[h.prize] = (m[h.prize] || 0) + 1, m), {})

  return (
    <div className="admin">
      <div className="admin-head">
        <div className="admin-title"><Settings size={22} /> Configuración de la ruleta</div>
        <button className="btn primary" onClick={onClose}><Check size={18} /> Guardar y volver</button>
      </div>

      <div className="tabs">
        {[['premios', 'Premios'], ['ruletas', 'Ruletas'], ['historial', 'Historial'], ['ajustes', 'Ajustes']].map(([k, l]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      <div className="admin-body">
        {tab === 'premios' && (
          <>
            <div className="card">
              <div className="row wrap gap">
                <label className="field grow">
                  <span>Ruleta activa</span>
                  <select value={wheel.id} onChange={e => setState(s => ({ ...s, activeId: e.target.value }))}>
                    {state.wheels.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </label>
                <label className="field grow">
                  <span>Título en pantalla</span>
                  <input value={wheel.title} onChange={e => updWheel({ title: e.target.value })} />
                </label>
                <label className="field grow">
                  <span>Subtítulo</span>
                  <input value={wheel.subtitle} onChange={e => updWheel({ subtitle: e.target.value })} />
                </label>
              </div>
            </div>

            <div className="card">
              <div className="row between wrap gap">
                <div>
                  <div className="card-title">Premios / categorías</div>
                  <div className="muted">Usa <b>Enter</b> en el nombre para partirlo en 2 líneas. Stock vacío = ilimitado; al llegar a 0 el premio desaparece de la ruleta.</div>
                </div>
                <div className="row gap wrap">
                  <select className="sm" defaultValue="" onChange={e => { if (e.target.value) applyPalette(e.target.value); e.target.value = '' }}>
                    <option value="" disabled>Aplicar colores…</option>
                    {Object.keys(PALETTES).map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                  <button className="btn ghost sm" onClick={shuffle}><Shuffle size={16} /> Mezclar</button>
                  <button className="btn primary sm" onClick={addSeg}><Plus size={16} /> Agregar premio</button>
                </div>
              </div>

              <div className="seg-list">
                <div className="seg-row head">
                  <span></span><span>Color</span><span>Premio</span><span>Peso</span><span>Prob.</span><span>Stock</span><span></span>
                </div>
                {wheel.segments.map((sg, i) => {
                  const avail = isAvailable(sg)
                  const prob = avail && totalW > 0 ? ((Number(sg.weight) || 0) / totalW) * 100 : 0
                  return (
                    <div key={sg.id} className={`seg-row ${avail ? '' : 'off'}`}>
                      <div className="ord">
                        <button onClick={() => moveSeg(i, -1)} disabled={i === 0}><ChevronUp size={16} /></button>
                        <button onClick={() => moveSeg(i, 1)} disabled={i === wheel.segments.length - 1}><ChevronDown size={16} /></button>
                      </div>
                      <label className="swatch" style={{ background: sg.color }}>
                        <input type="color" value={sg.color} onChange={e => updSeg(sg.id, { color: e.target.value })} />
                      </label>
                      <textarea rows={2} value={sg.label} onChange={e => updSeg(sg.id, { label: e.target.value })} />
                      <input type="number" min="0" step="1" inputMode="numeric" value={sg.weight}
                        onChange={e => updSeg(sg.id, { weight: e.target.value === '' ? '' : Number(e.target.value) })} />
                      <div className="prob"><div className="bar"><i style={{ width: `${prob}%` }} /></div><span>{prob.toFixed(1)}%</span></div>
                      <input type="number" min="0" step="1" inputMode="numeric" placeholder="∞" value={sg.stock ?? ''}
                        onChange={e => updSeg(sg.id, { stock: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })} />
                      <div className="acts">
                        <button title={sg.active ? 'Ocultar' : 'Mostrar'} onClick={() => updSeg(sg.id, { active: !sg.active })}>
                          {sg.active ? <Eye size={18} /> : <EyeOff size={18} />}
                        </button>
                        <button className="danger" title="Eliminar" onClick={() => delSeg(sg.id)}><Trash2 size={18} /></button>
                      </div>
                    </div>
                  )
                })}
              </div>

              <label className="check">
                <input type="checkbox" checked={!!wheel.proportional} onChange={e => updWheel({ proportional: e.target.checked })} />
                <span>Tamaño de cada sector proporcional a su probabilidad <em className="muted">(si está apagado, todos los sectores se ven iguales pero la probabilidad sigue el peso)</em></span>
              </label>
            </div>
          </>
        )}

        {tab === 'ruletas' && (
          <div className="card">
            <div className="card-title">Tus ruletas</div>
            <div className="muted">Ten una ruleta por campaña (Navidad, aniversario, Cyber…) y cambia la activa en un toque.</div>
            <div className="wheel-list">
              {state.wheels.map(w => (
                <button key={w.id} className={`wheel-item ${w.id === state.activeId ? 'on' : ''}`} onClick={() => setState(s => ({ ...s, activeId: w.id }))}>
                  <div className="mini">{w.segments.slice(0, 8).map(sg => <i key={sg.id} style={{ background: sg.color }} />)}</div>
                  <div className="grow left">
                    <b>{w.name}</b>
                    <small>{w.segments.length} premios · {w.segments.filter(isAvailable).length} disponibles</small>
                  </div>
                  {w.id === state.activeId && <span className="pill">Activa</span>}
                </button>
              ))}
            </div>
            <label className="field">
              <span>Nombre interno de la ruleta activa</span>
              <input value={wheel.name} onChange={e => updWheel({ name: e.target.value })} />
            </label>
            <div className="row gap wrap">
              <button className="btn primary sm" onClick={newWheel}><Plus size={16} /> Nueva ruleta</button>
              <button className="btn ghost sm" onClick={dupWheel}><Copy size={16} /> Duplicar activa</button>
              <button className="btn danger sm" onClick={delWheel} disabled={state.wheels.length < 2}><Trash2 size={16} /> Eliminar activa</button>
            </div>
          </div>
        )}

        {tab === 'historial' && (
          <div className="card">
            <div className="row between wrap gap">
              <div>
                <div className="card-title"><History size={18} /> Historial de giros</div>
                <div className="muted">{state.history.length} giros registrados en este iPad</div>
              </div>
              <div className="row gap">
                <button className="btn ghost sm" onClick={exportCsv} disabled={!state.history.length}><Download size={16} /> Exportar Excel (CSV)</button>
                <button className="btn danger sm" disabled={!state.history.length}
                  onClick={() => window.confirm('¿Borrar todo el historial?') && setState(s => ({ ...s, history: [] }))}><Trash2 size={16} /> Borrar</button>
              </div>
            </div>
            {Object.keys(todayCounts).length > 0 && (
              <div className="today">
                <div className="muted">Entregado hoy</div>
                <div className="chips">{Object.entries(todayCounts).sort((a, b) => b[1] - a[1]).map(([p, n]) => <span key={p} className="chip">{p} <b>×{n}</b></span>)}</div>
              </div>
            )}
            <div className="hist">
              {state.history.slice(0, 300).map(h => {
                const d = new Date(h.at)
                return (
                  <div key={h.id} className="hist-row">
                    <span>{d.toLocaleDateString('es-CL')} {d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}</span>
                    <b>{h.prize}</b>
                    <small>{h.wheel}</small>
                  </div>
                )
              })}
              {!state.history.length && <div className="muted pad">Aún no hay giros.</div>}
            </div>
          </div>
        )}

        {tab === 'ajustes' && (
          <>
            <div className="card">
              <div className="card-title">General</div>
              <div className="row wrap gap">
                <label className="field">
                  <span>PIN de configuración</span>
                  <input inputMode="numeric" maxLength={8} value={state.settings.pin}
                    onChange={e => { const v = e.target.value.replace(/\D/g, ''); if (v.length) setState(s => ({ ...s, settings: { ...s.settings, pin: v } })) }} />
                </label>
                <label className="field">
                  <span>Duración del giro: {state.settings.duration} s</span>
                  <input type="range" min="3" max="12" value={state.settings.duration}
                    onChange={e => setState(s => ({ ...s, settings: { ...s.settings, duration: Number(e.target.value) } }))} />
                </label>
              </div>
              <label className="check">
                <input type="checkbox" checked={state.settings.sound} onChange={e => setState(s => ({ ...s, settings: { ...s.settings, sound: e.target.checked } }))} />
                <span>Sonido al girar y al ganar</span>
              </label>
            </div>
            <div className="card">
              <div className="card-title">Respaldo</div>
              <div className="muted">La configuración se guarda en este iPad. Descarga un respaldo para pasarla a otro equipo o recuperarla.</div>
              <div className="row gap wrap">
                <button className="btn ghost sm" onClick={exportJson}><Download size={16} /> Descargar respaldo</button>
                <button className="btn ghost sm" onClick={() => fileRef.current?.click()}><Upload size={16} /> Cargar respaldo</button>
                <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importJson} />
                <button className="btn danger sm" onClick={() => {
                  if (window.confirm('¿Volver a la configuración de ejemplo? Se perderán tus ruletas (el historial se mantiene).')) {
                    const d = defaultState(); setState(s => ({ ...s, wheels: d.wheels, activeId: d.activeId }))
                  }
                }}>Restablecer ejemplo</button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
