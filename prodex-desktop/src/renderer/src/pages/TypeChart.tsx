import { useState } from 'react'
import { TYPE_CHART, ALL_TYPES, TYPE_COLORS, TYPE_NAMES_ES } from '@/data/typeColors'

function getEffectiveness(attacker: string, defender: string): number {
  return TYPE_CHART[attacker]?.[defender] ?? 1
}

function EffCell({ value }: { value: number }) {
  if (value === 0)   return <span className="text-slate-500 font-bold text-sm">0</span>
  if (value === 0.5) return <span className="text-red-400 font-bold text-sm">½</span>
  if (value === 2)   return <span className="text-green-400 font-bold text-sm">2</span>
  return <span className="text-text-muted text-xs">1</span>
}

export function TypeChart() {
  const [mode, setMode] = useState<'offense' | 'defense'>('offense')
  const [highlight, setHighlight] = useState<string | null>(null)

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center gap-4 px-4 py-3 border-b border-surface-border shrink-0">
        <h2 className="text-base font-bold text-text-primary">Tabla de Tipos</h2>
        <div className="flex bg-bg-card border border-surface-border rounded-lg p-0.5 text-xs">
          {(['offense', 'defense'] as const).map(m => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`px-3 py-1.5 rounded-md font-medium transition-all ${
                mode === m ? 'bg-accent text-white' : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {m === 'offense' ? 'Ataque' : 'Defensa'}
            </button>
          ))}
        </div>
        <p className="text-xs text-text-muted">
          {mode === 'offense'
            ? 'Filas = tipo atacante · Columnas = tipo defensor'
            : 'Filas = tipo atacante · Columnas = tu tipo'}
        </p>
      </div>

      <div className="flex-1 overflow-auto p-4">
        <div className="inline-block min-w-full">
          {/* Header row */}
          <div className="flex">
            <div className="w-24 shrink-0" />
            {ALL_TYPES.map(defType => (
              <div
                key={defType}
                className="w-10 shrink-0 flex items-end justify-center pb-1"
                onMouseEnter={() => setHighlight(defType)}
                onMouseLeave={() => setHighlight(null)}
              >
                <span
                  className="text-[9px] font-bold uppercase"
                  style={{
                    color: TYPE_COLORS[defType],
                    writingMode: 'vertical-rl',
                    transform: 'rotate(180deg)',
                    display: 'block',
                    height: 56,
                    overflow: 'hidden',
                  }}
                >
                  {defType}
                </span>
              </div>
            ))}
          </div>

          {/* Data rows */}
          {ALL_TYPES.map(atkType => (
            <div
              key={atkType}
              className="flex items-center hover:bg-surface-hover transition-colors rounded"
              onMouseEnter={() => setHighlight(atkType)}
              onMouseLeave={() => setHighlight(null)}
            >
              {/* Row label */}
              <div className="w-24 shrink-0 py-1 pr-2 flex items-center justify-end gap-1.5">
                <span
                  className="text-[10px] font-bold uppercase"
                  style={{ color: TYPE_COLORS[atkType] }}
                >
                  {TYPE_NAMES_ES[atkType] ?? atkType}
                </span>
              </div>

              {/* Cells */}
              {ALL_TYPES.map(defType => {
                const val = getEffectiveness(atkType, defType)
                const isHighlighted = highlight === atkType || highlight === defType
                let bg = 'transparent'
                if (val === 2)   bg = 'rgba(74,222,128,0.12)'
                if (val === 0.5) bg = 'rgba(248,113,113,0.12)'
                if (val === 0)   bg = 'rgba(100,116,139,0.15)'

                return (
                  <div
                    key={defType}
                    className="w-10 h-8 shrink-0 flex items-center justify-center rounded transition-all"
                    style={{
                      backgroundColor: isHighlighted && val !== 1 ? bg : 'transparent',
                      opacity: highlight && !isHighlighted ? 0.4 : 1,
                    }}
                  >
                    <EffCell value={val} />
                  </div>
                )
              })}
            </div>
          ))}
        </div>

        {/* Legend */}
        <div className="flex items-center gap-6 mt-6 text-xs text-text-muted">
          <div className="flex items-center gap-2">
            <span className="text-green-400 font-bold">2</span> Super efectivo
          </div>
          <div className="flex items-center gap-2">
            <span className="text-text-muted">1</span> Normal
          </div>
          <div className="flex items-center gap-2">
            <span className="text-red-400 font-bold">½</span> Poco efectivo
          </div>
          <div className="flex items-center gap-2">
            <span className="text-slate-500 font-bold">0</span> Sin efecto
          </div>
        </div>
      </div>
    </div>
  )
}
