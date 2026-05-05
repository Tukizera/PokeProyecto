import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAppStore } from '@/store/appStore'
import { REGULATIONS } from '@/data/regulations'
import { fetchPokemon, formatPokemonName, getSpriteUrl } from '@/api/pokeapi'
import { TYPE_COLORS } from '@/data/typeColors'
import { VGC_ITEMS } from '@/data/vgcItems'
import {
  GROQ_API_KEY_STORAGE,
  buildGroqBattleUserJson,
  runGroqTurnAdvisor,
  type SlotStateLite,
} from '@/api/groqAdvisor'
import { TypeBadge } from '@/components/ui/TypeBadge'
import type { TeamSlot } from '@/types/pokemon'
import {
  type TaPokemonInput,
  type TaBattleConditions,
  type TaAnalyzeResponse,
  type TaSideEffectsFlags,
  type TaSideEffectsDuration,
  type TaWeather, type TaField, type TaRoom,
  type RankedCombination,
  EMPTY_STATS,
  DEFAULT_BATTLE_CONDITIONS,
  buildTaPokemonInput,
  buildTaTeam,
  slugToShowdownName,
  analyzeTurn,
  rankCombinations,
} from '@/api/turnAssistant'

// ─── Volatile statuses ────────────────────────────────────────────────────────
//
// Lista oficial que TA descarga desde `/volatile.txt`. La traducimos al UI en
// español pero el `value` que mandamos por la API coincide con el de TA.
//
// Algunos volátiles muy técnicos se ocultan tras un toggle "más" para no
// abrumar la UI; aparecen igual cuando el usuario expande la lista.

interface VolStatus { value: string; label: string; common?: boolean }

const VOLATILE_STATUSES: VolStatus[] = [
  // — Frecuentes en VGC doubles —
  { value: 'taunt',           label: 'Mofa',           common: true },
  { value: 'encore',          label: 'Otra Vez',       common: true },
  { value: 'disable',         label: 'Inhabilitar',    common: true },
  { value: 'torment',         label: 'Tormento',       common: true },
  { value: 'confusion',       label: 'Confusión',      common: true },
  { value: 'infatuation',     label: 'Enamorado',      common: true },
  { value: 'seeded',          label: 'Drenadoras',     common: true },
  { value: 'bound',           label: 'Atrapado',       common: true },
  { value: 'perish song',     label: 'C. Fúnebre',     common: true },
  { value: 'cursed',          label: 'Maldición',      common: true },
  { value: 'nightmare',       label: 'Pesadilla',      common: true },
  { value: 'salt cure',       label: 'Sal',            common: true },
  { value: 'embargo',         label: 'Embargo',        common: true },
  { value: 'heal block',      label: 'Blq. Cura',      common: true },
  { value: 'telekinesis',     label: 'Telequinesis',   common: true },
  { value: 'grounded',        label: 'Arraigado',      common: true },
  { value: 'magnetic rise',   label: 'Levitación',     common: true },
  { value: 'aqua ring',       label: 'Aqua Aro',       common: true },
  { value: 'ingrain',         label: 'Raíces',         common: true },
  { value: 'laser focus',     label: 'Pulso Láser',    common: true },
  { value: 'flinch',          label: 'Retroceso',      common: true },
  { value: 'choice lock (choice band, etc.)', label: 'Choice Lock', common: true },
  // — Avanzados —
  { value: 'splinters',       label: 'Astillas' },
  { value: 'taking aim',      label: 'Apuntando' },
  { value: 'drowsy',          label: 'Adormecido' },
  { value: 'charged',         label: 'Cargado' },
  { value: 'stockpile count', label: 'Reserva' },
  { value: 'defense curl',    label: 'Rizo Defensa' },
  { value: 'primed',          label: 'Primed' },
  { value: 'imprison',        label: 'Sellar' },
  { value: 'throat chop',     label: 'Golpe Garganta' },
  { value: 'getting pumped',  label: 'Concentrado' },
  { value: 'guard split',     label: 'Isoguardia' },
  { value: 'power split',     label: 'Isofuerza' },
  { value: 'speed swap',      label: 'Cede-Velocidad' },
  { value: 'power trick',     label: 'Truco-Fuerza' },
  { value: 'power boost',     label: 'Power Boost' },
  { value: 'power drop',      label: 'Power Drop' },
  { value: 'guard boost',     label: 'Guard Boost' },
  { value: 'guard drop',      label: 'Guard Drop' },
  { value: 'critical hit boost', label: 'Crítico+' },
  { value: 'obscured',        label: 'Oscurecido' },
  { value: 'rampage',         label: 'Furia ciega' },
  { value: 'rolling',         label: 'Rodando' },
  { value: 'uproar',          label: 'Alboroto' },
  { value: 'fixated',         label: 'Fijado' },
  { value: 'bide',            label: 'Venganza' },
  { value: 'recharging',      label: 'Recargando' },
  { value: 'semi-invulnerable turn', label: 'Semi-invulnerable' },
  { value: 'transient',       label: 'Transient' },
  { value: 'bracing',         label: 'Aguantando' },
  { value: 'center of attention', label: 'Centro de atención' },
  { value: 'magic coat',      label: 'Capa Mágica' },
]

// ─── Slot state ───────────────────────────────────────────────────────────────

interface SlotState {
  teamIndex: number | null
  hpPercent: number
  /** Stat stages atk/def/spa/spd/spe/acc/eva en escala -6..+6. */
  stages: { atk: number; def: number; spa: number; spd: number; spe: number; acc: number; eva: number }
  volatileStatuses: string[]
  filterStats: boolean
}

const emptySlotState = (): SlotState => ({
  teamIndex: null, hpPercent: 100,
  stages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 },
  volatileStatuses: [], filterStats: false,
})

// ─── UI helpers ───────────────────────────────────────────────────────────────

function StageControl({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-0.5">
      <span className="text-[9px] text-text-muted w-7 text-right shrink-0">{label}</span>
      <button onClick={() => onChange(Math.max(-6, value - 1))}
        className="w-5 h-5 flex items-center justify-center rounded text-text-muted hover:bg-surface-hover hover:text-text-primary text-sm transition-colors">−</button>
      <span className={`text-xs font-mono font-bold w-5 text-center ${value > 0 ? 'text-green-400' : value < 0 ? 'text-red-400' : 'text-text-muted'}`}>
        {value > 0 ? `+${value}` : value}
      </span>
      <button onClick={() => onChange(Math.min(6, value + 1))}
        className="w-5 h-5 flex items-center justify-center rounded text-text-muted hover:bg-surface-hover hover:text-text-primary text-sm transition-colors">+</button>
    </div>
  )
}

function TurnsInput({ value, onChange, max = 8 }: { value: number; onChange: (v: number) => void; max?: number }) {
  return (
    <div className="flex items-center gap-1 shrink-0">
      <span className="text-[9px] text-text-muted">Turnos</span>
      <input
        type="number" min={0} max={max} value={value}
        onChange={e => onChange(Math.max(0, Math.min(max, parseInt(e.target.value) || 0)))}
        className="w-10 text-center text-xs bg-bg-card border border-surface-border rounded px-1 py-0.5 text-text-primary focus:outline-none focus:border-accent/50"
      />
    </div>
  )
}

// ─── Active Pokémon card ──────────────────────────────────────────────────────

function ActivePokemonCard({
  label, accentColor, team, state, onChange,
}: {
  label: string; accentColor: string; team: TeamSlot[]
  state: SlotState; onChange: (s: SlotState) => void
}) {
  const [showAllVol, setShowAllVol] = useState(false)
  const slot = state.teamIndex !== null ? team[state.teamIndex] : null
  const { data: pokemon } = useQuery({
    queryKey: ['pokemon', slot?.pokemonId ?? 0],
    queryFn: () => fetchPokemon(slot!.pokemonId!),
    staleTime: Infinity, enabled: !!slot?.pokemonId,
  })

  const STAGES = [
    { key: 'atk' as const, label: 'Atq' }, { key: 'def' as const, label: 'Def' },
    { key: 'spa' as const, label: 'AtE' }, { key: 'spd' as const, label: 'DeE' },
    { key: 'spe' as const, label: 'Vel' }, { key: 'acc' as const, label: 'Pre' },
    { key: 'eva' as const, label: 'Eva' },
  ]

  const hpColor = state.hpPercent <= 25 ? '#f87171' : state.hpPercent <= 50 ? '#fbbf24' : '#4ade80'
  const showdownName = slot?.pokemonName ? slugToShowdownName(slot.pokemonName) : ''
  const visibleVols = showAllVol ? VOLATILE_STATUSES : VOLATILE_STATUSES.filter(v => v.common)

  return (
    <div className="bg-bg-card border-2 rounded-2xl overflow-hidden transition-all"
      style={{ borderColor: slot?.pokemonId ? accentColor + '80' : 'rgba(255,255,255,0.08)' }}>

      <div className="px-3 pt-3 pb-2">
        <p className="text-[9px] font-bold uppercase tracking-widest mb-1.5" style={{ color: accentColor }}>{label}</p>
        <select
          value={state.teamIndex ?? ''}
          onChange={e => onChange({ ...emptySlotState(), teamIndex: e.target.value === '' ? null : parseInt(e.target.value) })}
          className="w-full bg-bg-card border border-surface-border rounded-lg px-2 py-1.5 text-sm text-text-primary focus:outline-none focus:border-accent/50"
        >
          <option value="">— Seleccionar —</option>
          {team.map((s, i) => s.pokemonId ? (
            <option key={i} value={i}>{formatPokemonName(s.pokemonName ?? `Slot ${i + 1}`)}</option>
          ) : null)}
        </select>
      </div>

      {slot?.pokemonId && pokemon ? (
        <div className="px-3 pb-3 space-y-2.5">
          <div className="flex items-center gap-2.5">
            <img src={getSpriteUrl(slot.pokemonId)} alt="" className="w-12 h-12 object-contain shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-text-primary leading-tight truncate" title={`Showdown: ${showdownName}`}>
                {formatPokemonName(slot.pokemonName ?? '')}
              </p>
              <div className="flex gap-1 mt-0.5 flex-wrap">
                {pokemon.types.map(t => <TypeBadge key={t.type.name} type={t.type.name} size="sm" />)}
                {slot.teraType && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full border font-semibold"
                    style={{ color: TYPE_COLORS[slot.teraType] ?? '#888', borderColor: `${TYPE_COLORS[slot.teraType] ?? '#888'}55`, backgroundColor: `${TYPE_COLORS[slot.teraType] ?? '#888'}22` }}>
                    Tera {slot.teraType}
                  </span>
                )}
              </div>
              <p className="text-[10px] text-text-muted mt-0.5 truncate">
                {slot.ability ? formatPokemonName(slot.ability) : '—'}
                {slot.item ? ` · ${VGC_ITEMS.find(i => i.slug === slot.item)?.name ?? formatPokemonName(slot.item)}` : ''}
              </p>
            </div>
          </div>

          {/* HP */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-bold uppercase tracking-widest text-text-muted">HP</span>
              <span className="text-xs font-mono font-bold" style={{ color: hpColor }}>{state.hpPercent}%</span>
            </div>
            <div className="relative h-2 rounded-full bg-white/10">
              <div className="h-full rounded-full transition-all" style={{ width: `${state.hpPercent}%`, backgroundColor: hpColor }} />
              <input type="range" min={0} max={100} value={state.hpPercent}
                onChange={e => onChange({ ...state, hpPercent: parseInt(e.target.value) })}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
            </div>
          </div>

          {/* Stat stages */}
          <div className="flex flex-wrap gap-x-2 gap-y-0.5">
            {STAGES.map(({ key, label: lbl }) => (
              <StageControl key={key} label={lbl} value={state.stages[key]}
                onChange={v => onChange({ ...state, stages: { ...state.stages, [key]: v } })} />
            ))}
          </div>

          {/* Filter Stats toggle */}
          <label className="flex items-center gap-2 cursor-pointer select-none pt-1 border-t border-white/5">
            <input type="checkbox" checked={state.filterStats}
              onChange={e => onChange({ ...state, filterStats: e.target.checked })}
              className="w-3.5 h-3.5 accent-accent" />
            <span className="text-[10px] text-text-muted">Usar stages como filtro estricto</span>
          </label>

          {/* Volatiles */}
          <div className="pt-0.5 border-t border-white/5">
            <div className="flex items-center justify-between mb-1">
              <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted">Estados volátiles</p>
              <button onClick={() => setShowAllVol(v => !v)}
                className="text-[9px] text-accent hover:underline">
                {showAllVol ? 'Ocultar avanzados' : `+${VOLATILE_STATUSES.length - VOLATILE_STATUSES.filter(v => v.common).length} más`}
              </button>
            </div>
            <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto">
              {visibleVols.map(vs => {
                const active = state.volatileStatuses.includes(vs.value)
                return (
                  <button key={vs.value}
                    onClick={() => onChange({
                      ...state,
                      volatileStatuses: active
                        ? state.volatileStatuses.filter(s => s !== vs.value)
                        : [...state.volatileStatuses, vs.value],
                    })}
                    title={vs.value}
                    className="text-[9px] px-1.5 py-0.5 rounded-full border transition-all font-semibold"
                    style={active ? {
                      backgroundColor: '#f8d03030', color: '#f8d030', borderColor: '#f8d03060',
                    } : {
                      backgroundColor: 'transparent', color: '#444', borderColor: 'rgba(255,255,255,0.06)',
                    }}>
                    {vs.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-center h-20 text-text-muted text-xs pb-3">
          {team.some(s => s.pokemonId) ? 'Seleccioná un Pokémon' : 'Equipo vacío'}
        </div>
      )}
    </div>
  )
}

// ─── Battle Conditions Modal ──────────────────────────────────────────────────

function SidePanel({ title, conditions, side, onChange }: {
  title: string
  conditions: TaBattleConditions
  side: 'yourSide' | 'opponentSide'
  onChange: (c: TaBattleConditions) => void
}) {
  const flags    = conditions.sideEffects[side]
  const duration = conditions.sideEffectsDuration[side]
  const hazards    = conditions.entryHazards[side]
  const hazLevel   = conditions.entryHazardsLevel[side]

  function setFlag<K extends keyof TaSideEffectsFlags>(k: K, v: boolean) {
    onChange({
      ...conditions,
      sideEffects:         { ...conditions.sideEffects,         [side]: { ...flags,    [k]: v } },
      sideEffectsDuration: { ...conditions.sideEffectsDuration, [side]: { ...duration, [k]: v ? (k === 'tailwind' ? 4 : 5) : 0 } },
    })
  }
  function setDur<K extends keyof TaSideEffectsDuration>(k: K, v: number) {
    onChange({ ...conditions, sideEffectsDuration: { ...conditions.sideEffectsDuration, [side]: { ...duration, [k]: v } } })
  }
  function setHazardBool(k: 'stealthrock' | 'stickyweb', v: boolean) {
    onChange({ ...conditions, entryHazards: { ...conditions.entryHazards, [side]: { ...hazards, [k]: v } } })
  }
  function setHazardLevel(k: 'spikes' | 'toxicspikes', v: number) {
    onChange({
      ...conditions,
      entryHazards:      { ...conditions.entryHazards,      [side]: { ...hazards,  [k]: v > 0 } },
      entryHazardsLevel: { ...conditions.entryHazardsLevel, [side]: { ...hazLevel, [k]: v } },
    })
  }

  const SCREEN_LABELS: Record<keyof TaSideEffectsFlags, { label: string; defaultTurns: number }> = {
    tailwind:    { label: 'Tailwind',     defaultTurns: 4 },
    reflect:     { label: 'Reflect',      defaultTurns: 5 },
    lightscreen: { label: 'Light Screen', defaultTurns: 5 },
    auroraveil:  { label: 'Aurora Veil',  defaultTurns: 5 },
  }

  return (
    <div className="flex-1 space-y-2">
      <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted">{title}</p>

      {(Object.keys(SCREEN_LABELS) as (keyof TaSideEffectsFlags)[]).map(k => (
        <div key={k} className="flex items-center gap-2">
          <button
            onClick={() => setFlag(k, !flags[k])}
            className={`flex-1 text-[10px] px-2 py-1 rounded-lg border text-left transition-all ${flags[k] ? 'bg-accent/20 border-accent/40 text-accent font-semibold' : 'border-surface-border text-text-muted hover:text-text-primary'}`}>
            {SCREEN_LABELS[k].label}
          </button>
          {flags[k] && (
            <TurnsInput value={duration[k]} onChange={v => setDur(k, v)} max={8} />
          )}
        </div>
      ))}

      <div className="pt-1 border-t border-white/5 space-y-1.5">
        <p className="text-[9px] text-text-muted font-semibold uppercase tracking-wide">Trampas</p>

        <div className="flex items-center gap-2">
          <span className="flex-1 text-[10px] text-text-secondary">Púas</span>
          <div className="flex gap-1">
            {[0, 1, 2, 3].map(n => (
              <button key={n} onClick={() => setHazardLevel('spikes', n)}
                className={`w-6 h-6 rounded text-[10px] font-bold transition-all ${(hazLevel.spikes ?? 0) === n ? 'bg-accent text-white' : 'bg-surface-DEFAULT text-text-muted hover:bg-surface-hover'}`}>
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="flex-1 text-[10px] text-text-secondary">Púas Tóxicas</span>
          <div className="flex gap-1">
            {[0, 1, 2].map(n => (
              <button key={n} onClick={() => setHazardLevel('toxicspikes', n)}
                className={`w-6 h-6 rounded text-[10px] font-bold transition-all ${(hazLevel.toxicspikes ?? 0) === n ? 'bg-accent text-white' : 'bg-surface-DEFAULT text-text-muted hover:bg-surface-hover'}`}>
                {n}
              </button>
            ))}
          </div>
        </div>

        {(['stealthrock', 'stickyweb'] as const).map(k => {
          const labels: Record<string, string> = { stealthrock: 'Roca Afilada', stickyweb: 'Red Viscosa' }
          return (
            <div key={k} className="flex items-center gap-2">
              <span className="flex-1 text-[10px] text-text-secondary">{labels[k]}</span>
              <button onClick={() => setHazardBool(k, !hazards[k])}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-all ${hazards[k] ? 'bg-red-500/20 text-red-400 border border-red-500/40' : 'bg-surface-DEFAULT text-text-muted border border-surface-border hover:text-text-primary'}`}>
                {hazards[k] ? 'Activa' : 'No'}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function BattleConditionsModal({ conditions, onChange, onClose }: {
  conditions: TaBattleConditions
  onChange: (c: TaBattleConditions) => void
  onClose: () => void
}) {
  const [local, setLocal] = useState<TaBattleConditions>(conditions)

  function apply() { onChange(local); onClose() }
  function clear() { setLocal(DEFAULT_BATTLE_CONDITIONS) }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-bg-secondary border border-surface-border rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-surface-border shrink-0">
          <span className="font-bold text-text-primary">Condiciones de batalla</span>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary text-xl leading-none">×</button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">

          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-3">Condiciones globales</p>
            <div className="space-y-2.5">
              <div className="flex items-center gap-3">
                <span className="text-xs text-text-secondary w-16 shrink-0">Clima</span>
                <select value={local.weather}
                  onChange={e => setLocal({ ...local, weather: e.target.value as TaWeather })}
                  className="flex-1 bg-bg-card border border-surface-border rounded-lg px-2 py-1.5 text-sm text-text-primary focus:outline-none">
                  <option value="none">Despejado</option>
                  <option value="rain">🌧 Lluvia</option>
                  <option value="sun">☀️ Sol intenso</option>
                  <option value="sand">🌪 Tormenta de arena</option>
                  <option value="snow">❄️ Nieve</option>
                  <option value="hail">🧊 Granizo</option>
                </select>
                {local.weather !== 'none' && (
                  <TurnsInput value={local.weatherDuration} onChange={v => setLocal({ ...local, weatherDuration: v })} />
                )}
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs text-text-secondary w-16 shrink-0">Terreno</span>
                <select value={local.field}
                  onChange={e => setLocal({ ...local, field: e.target.value as TaField })}
                  className="flex-1 bg-bg-card border border-surface-border rounded-lg px-2 py-1.5 text-sm text-text-primary focus:outline-none">
                  <option value="none">Ninguno</option>
                  <option value="electric">⚡ Eléctrico</option>
                  <option value="grassy">🌿 Herboso</option>
                  <option value="misty">🌫 Brumoso</option>
                  <option value="psychic">🔮 Psíquico</option>
                </select>
                {local.field !== 'none' && (
                  <TurnsInput value={local.fieldDuration} onChange={v => setLocal({ ...local, fieldDuration: v })} />
                )}
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs text-text-secondary w-16 shrink-0">Sala</span>
                <select value={local.room}
                  onChange={e => setLocal({ ...local, room: e.target.value as TaRoom })}
                  className="flex-1 bg-bg-card border border-surface-border rounded-lg px-2 py-1.5 text-sm text-text-primary focus:outline-none">
                  <option value="none">Ninguna</option>
                  <option value="trick">Sala Trucos</option>
                  <option value="magic">Sala Mágica</option>
                  <option value="wonder">Sala Extraña</option>
                </select>
                {local.room !== 'none' && (
                  <TurnsInput value={local.roomDuration} onChange={v => setLocal({ ...local, roomDuration: v })} />
                )}
              </div>
            </div>
          </div>

          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-3">Efectos por bando</p>
            <div className="flex gap-6">
              <SidePanel title="Mi lado"     conditions={local} side="yourSide"     onChange={setLocal} />
              <div className="w-px bg-surface-border shrink-0" />
              <SidePanel title="Lado rival"  conditions={local} side="opponentSide" onChange={setLocal} />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-5 py-3 border-t border-surface-border shrink-0">
          <button onClick={clear} className="text-xs text-text-muted hover:text-red-400 transition-colors px-3 py-1.5 rounded-lg hover:bg-red-500/10">
            Limpiar todo
          </button>
          <div className="flex gap-2">
            <button onClick={onClose} className="text-xs px-4 py-2 rounded-lg border border-surface-border text-text-secondary hover:text-text-primary transition-colors">
              Cancelar
            </button>
            <button onClick={apply} className="text-xs px-4 py-2 rounded-lg bg-accent text-white font-semibold hover:bg-accent/90 transition-colors">
              Aplicar
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Field summary badge ──────────────────────────────────────────────────────

function FieldSummary({ conditions }: { conditions: TaBattleConditions }) {
  const tags: string[] = []
  const W: Record<TaWeather, string> = { none: '', rain: '🌧', sun: '☀️', sand: '🌪', snow: '❄️', hail: '🧊' }
  const F: Record<TaField, string> = { none: '', electric: '⚡', grassy: '🌿', misty: '🌫', psychic: '🔮' }
  const R: Record<TaRoom, string> = { none: '', trick: 'TR', magic: 'MR', wonder: 'WR' }
  if (conditions.weather !== 'none') tags.push(W[conditions.weather])
  if (conditions.field   !== 'none') tags.push(F[conditions.field])
  if (conditions.room    !== 'none') tags.push(R[conditions.room])
  if (conditions.sideEffects.yourSide.tailwind || conditions.sideEffects.opponentSide.tailwind) tags.push('💨 Tailwind')
  if (conditions.sideEffects.yourSide.reflect  || conditions.sideEffects.opponentSide.reflect)  tags.push('🛡 Reflect')
  if (conditions.entryHazards.yourSide.stealthrock || conditions.entryHazards.opponentSide.stealthrock) tags.push('🪨 Roca')
  if (!tags.length) return null
  return (
    <div className="flex flex-wrap gap-1 justify-center">
      {tags.map((t, i) => (
        <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-surface-DEFAULT border border-surface-border text-text-secondary">{t}</span>
      ))}
    </div>
  )
}

// ─── Combo card ───────────────────────────────────────────────────────────────

const RANK_COLORS = ['#FFD700', '#C0C0C0', '#CD7F32']
const RANK_LABELS = ['1°', '2°', '3°']

/** Trainer Academy: `winRate ?? 100 * score` en la tarjeta de combo. */
function comboDisplayWinRate(c: RankedCombination): number {
  if (typeof c.winRate === 'number') return c.winRate
  if (c.score != null) return 100 * c.score
  return 0
}

function ComboCard({ combo, rank, baseline }: { combo: RankedCombination; rank: number; baseline: number }) {
  const [open, setOpen] = useState(false)
  const color = RANK_COLORS[rank] ?? 'rgba(255,255,255,0.3)'
  const isTop = rank === 0
  const wr = comboDisplayWinRate(combo)
  const deltaPct = combo.delta * 100
  const deltaColor = deltaPct > 0 ? '#4ade80' : deltaPct < 0 ? '#f87171' : '#888'

  return (
    <div onClick={() => setOpen(o => !o)}
      className="rounded-xl overflow-hidden cursor-pointer transition-colors"
      style={{
        border: isTop ? `2px solid ${color}` : '1px solid rgba(255,255,255,0.1)',
        backgroundColor: isTop ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.03)',
      }}>
      <div className="flex items-center gap-3 p-3 flex-wrap">
        <span className="font-bold text-xs w-10 text-center shrink-0" style={{ color }}>
          {RANK_LABELS[rank] ?? `#${rank + 1}`}
        </span>
        <div className="flex-1 min-w-0 space-y-0.5">
          <p className="text-sm text-text-primary leading-tight">
            <span className="text-text-muted">{combo.pokemon1}:</span> {combo.move1}
            {combo.target1 && !combo.target1.includes('&') && (
              <span className="text-text-muted"> → {combo.target1}</span>
            )}
          </p>
          {combo.move2 && combo.move2 !== 'Pass' && (
            <p className="text-sm text-text-primary leading-tight">
              <span className="text-text-muted">{combo.pokemon2}:</span> {combo.move2}
              {combo.target2 && !combo.target2.includes('&') && (
                <span className="text-text-muted"> → {combo.target2}</span>
              )}
            </p>
          )}
        </div>
        <div className="text-right shrink-0">
          <p className="text-base font-bold" style={{ color: isTop ? color : '#fff' }}>{wr.toFixed(0)}%</p>
          <p className="text-[10px] font-mono" style={{ color: deltaColor }}>
            {deltaPct > 0 ? '+' : ''}{deltaPct.toFixed(1)}%
          </p>
        </div>
      </div>
      {open && combo.generatedReasons.length > 0 && (
        <div className="px-3 pb-3 pt-0 border-t border-white/5 space-y-1">
          {combo.generatedReasons.map((r, i) => (
            <p key={i} className="text-[11px] text-text-secondary leading-relaxed">• {r}</p>
          ))}
          {combo.games > 0 && (
            <p className="text-[10px] text-text-muted pt-1">
              Basado en {combo.games} game{combo.games === 1 ? '' : 's'} similar{combo.games === 1 ? '' : 'es'} ({combo.wins} victoria{combo.wins === 1 ? '' : 's'}). Baseline {baseline.toFixed(1)}%.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

// ─── Results panel ────────────────────────────────────────────────────────────

function slotStateLite(s: SlotState): SlotStateLite {
  return { hpPercent: s.hpPercent, stages: s.stages, volatileStatuses: s.volatileStatuses }
}

function ResultsPanel({
  result,
  adviceSource,
  groqConfigured,
}: {
  result: TaAnalyzeResponse
  adviceSource: 'ta' | 'groq' | null
  groqConfigured: boolean
}) {
  const data = result.data ?? {}
  const matching = result.matchingScenarios ?? 0
  /** Igual que rankCombinations / TA (`data.winRate ?? 50`). */
  const baseline = data.winRate ?? 50
  const isMl = data.mlPowered === true
  const isGroq = adviceSource === 'groq'
  const evaluation = isMl ? (data.evaluation ?? 0) * 100 : baseline
  const evalColor = evaluation > 60 ? '#4ade80' : evaluation < 40 ? '#f87171' : '#fbbf24'
  const ranked = useMemo(() => rankCombinations(result, 5), [result])

  /**
   * TA sólo muestra el estado vacío cuando el motor estadístico no matchea.
   * Con ML pueden llegar `evaluation` + `combinations` con matchingScenarios === 0.
   */
  if (!isMl && matching === 0) {
    return (
      <div className="bg-bg-card border border-surface-border rounded-xl p-5 text-center space-y-3">
        <p className="text-2xl">📭</p>
        <p className="text-sm font-semibold text-text-primary">Sin escenarios en el motor estadístico</p>
        <p className="text-xs text-text-muted">
          {result.message ?? 'No matching battle scenarios found with these Pokémon.'}
        </p>
        <div className="text-[10px] text-text-muted/80 text-left space-y-1.5 max-w-md mx-auto border border-white/5 rounded-lg p-3 bg-black/20">
          <p className="font-semibold text-text-secondary">Por qué pasa</p>
          <ul className="list-disc pl-4 space-y-1">
            <li>
              La base de réplicas de Trainer Academy es sobre todo <strong>VGC mainline</strong> (Reg G/H/I, Worlds 2025). En <strong>Reg. Champions M-A</strong> casi no hay partidas indexadas: el cuarto de campo casi nunca matchea.
            </li>
            <li>
              ProDex ya reintenta con el <strong>motor ML de TA</strong> y hace fallback al estadístico si falla. Si todo viene vacío, sigue el intento con <strong>Groq</strong> si configuraste la API key arriba.
            </li>
            <li>
              Sin clave Groq, podés desactivar &quot;stages como filtro estricto&quot; o probar Pokémon muy usados en VGC reciente solo para comprobar TA.
            </li>
          </ul>
        </div>
        {!groqConfigured && (
          <p className="text-[10px] text-amber-400/90">
            Agregá una API key de Groq en la barra superior para obtener recomendaciones con el mismo criterio que Turn Assistant cuando TA no tenga datos.
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {isGroq && (
        <div className="rounded-lg border border-violet-500/35 bg-violet-500/10 px-3 py-2 text-[11px] text-violet-200/95">
          <strong className="text-violet-100">IA Groq</strong> — mismo objetivo que Turn Academy: ordenar <em>pares de jugadas</em> por mejora estimada de probabilidad de victoria (delta). No utiliza réplicas ni modelos de traineracademy.xyz.
        </div>
      )}
      {(isMl || matching > 0) && (
      <div className="bg-bg-card border border-surface-border rounded-xl p-4 space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs text-text-muted">
            {isGroq ? 'Probabilidad estimada (IA)' : isMl ? 'Tu probabilidad de victoria' : 'Win-rate empírico'}
          </p>
          <div className="flex items-center gap-2">
            <p className="text-lg font-bold" style={{ color: evalColor }}>{evaluation.toFixed(1)}%</p>
            {isMl && data.confidence != null && (
              <span
                title={`Confianza del modelo: ${(data.confidence * 100).toFixed(0)}%`}
                className="text-[9px] px-1.5 py-0.5 rounded font-bold"
                style={{
                  backgroundColor: data.confidence > 0.6 ? '#2e7d32' : data.confidence > 0.35 ? '#e65100' : '#b71c1c',
                  color: 'white',
                }}>
                {(data.confidence * 100).toFixed(0)}% conf.
              </span>
            )}
          </div>
        </div>
        <div className="h-2 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, evaluation)}%`, backgroundColor: evalColor }} />
        </div>
        <p className="text-[11px] text-text-muted">
          {!isMl && matching > 0 && (
            <>
              Basado en <span className="text-text-primary font-semibold">{matching}</span> escenari{matching === 1 ? 'o' : 'os'} similar{matching === 1 ? '' : 'es'}, tu win-rate aproximado es <span className="text-text-primary font-semibold">{baseline.toFixed(1)}%</span>.
            </>
          )}
          {isMl && matching > 0 && (
            <>
              Basado en <span className="text-text-primary font-semibold">{matching}</span> escenari{matching === 1 ? 'o' : 'os'} similar{matching === 1 ? '' : 'es'} en la base de Trainer Academy.
            </>
          )}
          {isMl && matching === 0 && (
            <span>
              {isGroq
                ? 'Generado con modelo de lenguaje; revisá la amenaza indicada por TA en el mensaje si aplica.'
                : 'Predicción del modelo ML (sin escenarios históricos coincidentes para este estado).'}
            </span>
          )}
          {isMl && data.modelType ? ` · ${data.modelType}` : ''}
          {isMl && data.inferenceTimeMs != null ? ` · ${data.inferenceTimeMs}ms` : ''}
        </p>
      </div>
      )}

      {ranked.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-widest text-text-muted">Mejores combinaciones</p>
            <p className="text-[10px] text-text-muted">{ranked.length} total · click para detalles</p>
          </div>
          <div className="space-y-2">
            {ranked.map((c, i) => (
              <ComboCard key={i} combo={c} rank={i} baseline={baseline} />
            ))}
          </div>
        </div>
      ) : (
        <div className="text-center text-text-muted text-xs py-4">No se encontraron combinaciones rankeables.</div>
      )}

      {isGroq && result.message && (
        <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-wide text-text-muted mb-1">Amenaza clave</p>
          <p className="text-sm text-text-secondary leading-snug">{result.message}</p>
        </div>
      )}
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────

export function BattleAdvisor() {
  const { team, rivalTeam, selectedRegulationId } = useAppStore()

  const [my1, setMy1] = useState<SlotState>(emptySlotState())
  const [my2, setMy2] = useState<SlotState>(emptySlotState())
  const [riv1, setRiv1] = useState<SlotState>(emptySlotState())
  const [riv2, setRiv2] = useState<SlotState>(emptySlotState())

  const [conditions, setConditions] = useState<TaBattleConditions>(DEFAULT_BATTLE_CONDITIONS)
  const [showConditions, setShowConditions] = useState(false)
  const [useMl, setUseMl] = useState(true)
  const [result, setResult] = useState<TaAnalyzeResponse | null>(null)
  const [adviceSource, setAdviceSource] = useState<'ta' | 'groq' | null>(null)
  const [groqKeyInput, setGroqKeyInput] = useState(
    () => (typeof localStorage !== 'undefined' ? localStorage.getItem(GROQ_API_KEY_STORAGE) ?? '' : ''),
  )
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  function persistGroqKey() {
    const t = groqKeyInput.trim()
    if (t) localStorage.setItem(GROQ_API_KEY_STORAGE, t)
    else localStorage.removeItem(GROQ_API_KEY_STORAGE)
  }

  const slotPokemon = (s: SlotState, t: TeamSlot[]) => s.teamIndex !== null ? t[s.teamIndex] : null
  const mySlot1  = slotPokemon(my1, team)
  const mySlot2  = slotPokemon(my2, team)
  const rivSlot1 = slotPokemon(riv1, rivalTeam)
  const rivSlot2 = slotPokemon(riv2, rivalTeam)

  const hasMy  = !!(mySlot1?.pokemonId  || mySlot2?.pokemonId)
  const hasRiv = !!(rivSlot1?.pokemonId || rivSlot2?.pokemonId)
  const canAnalyze = hasMy && hasRiv

  const fieldActive = useMemo(() => {
    const c = conditions
    return c.weather !== 'none' || c.field !== 'none' || c.room !== 'none'
      || Object.values(c.sideEffects.yourSide).some(Boolean)
      || Object.values(c.sideEffects.opponentSide).some(Boolean)
      || Object.keys(c.entryHazards.yourSide).length > 0
      || Object.keys(c.entryHazards.opponentSide).length > 0
  }, [conditions])

  function resetAll() {
    setMy1(emptySlotState()); setMy2(emptySlotState())
    setRiv1(emptySlotState()); setRiv2(emptySlotState())
    setConditions(DEFAULT_BATTLE_CONDITIONS)
    setResult(null); setError(''); setAdviceSource(null)
  }

  function buildSlotInput(s: SlotState, t: TeamSlot[]): TaPokemonInput | null {
    const sl = slotPokemon(s, t)
    if (!sl?.pokemonName) return null
    return buildTaPokemonInput(sl.pokemonName, {
      volatileStatuses: s.volatileStatuses,
      stats: { ...EMPTY_STATS, hp: s.hpPercent, ...s.stages },
      filterStats: s.filterStats,
    })
  }

  function isEmptyStatisticalResponse(resp: TaAnalyzeResponse): boolean {
    const d = resp.data ?? {}
    if (d.mlPowered === true) return false
    if ((resp.matchingScenarios ?? 0) > 0) return false
    const hasCombos =
      (d.topCombinations?.length ?? 0) > 0 || (d.combinations?.length ?? 0) > 0
    return !hasCombos
  }

  async function analyze() {
    setLoading(true); setError(''); setResult(null); setAdviceSource(null)
    try {
      // Validación: si los 6 del equipo están armados, los activos deben pertenecer
      const fullMy  = team.filter(s => s.pokemonId).length === 6
      const fullRiv = rivalTeam.filter(s => s.pokemonId).length === 6

      const tl = buildSlotInput(my1, team)
      const tr = buildSlotInput(my2, team)
      const bl = buildSlotInput(riv1, rivalTeam)
      const br = buildSlotInput(riv2, rivalTeam)

      if (!tl && !tr) throw new Error('Seleccioná al menos 1 Pokémon en tu equipo.')
      if (!bl && !br) throw new Error('Seleccioná al menos 1 Pokémon rival.')

      // Marcar como "revelados" a los activos para que TA los considere ya
      // vistos en la batalla.
      const activeMyNames = [tl?.name, tr?.name].filter((n): n is string => !!n)
      const activeRivNames = [bl?.name, br?.name].filter((n): n is string => !!n)

      const yourTeam     = fullMy  ? buildTaTeam(team,      { revealedNames: activeMyNames })  : []
      const opponentTeam = fullRiv ? buildTaTeam(rivalTeam, { revealedNames: activeRivNames }) : []

      const payload = {
        pokemonData: { topLeft: tl, topRight: tr, bottomLeft: bl, bottomRight: br },
        battleConditions: conditions,
        yourTeam, opponentTeam,
      }
      let resp = await analyzeTurn(payload, useMl)
      /**
       * Reg. Champions / cuartetos raros: el motor estadístico a menudo devuelve 0
       * escenarios. Trainer Academy en web suele usar ML por defecto; si el usuario
       * desactivó ML o el main hizo fallback 503→estadístico, reintentamos una vez
       * con el endpoint ML.
       */
      if (isEmptyStatisticalResponse(resp)) {
        const mlResp = await analyzeTurn(payload, true)
        if (!isEmptyStatisticalResponse(mlResp) || (mlResp.data?.mlPowered === true)) {
          resp = mlResp
        }
      }

      if (!isEmptyStatisticalResponse(resp)) {
        setResult(resp)
        setAdviceSource('ta')
        return
      }

      const groqKey = groqKeyInput.trim() || (typeof localStorage !== 'undefined' ? localStorage.getItem(GROQ_API_KEY_STORAGE)?.trim() : '') || ''
      if (groqKey) {
        const reg = REGULATIONS.find(r => r.id === selectedRegulationId) ?? REGULATIONS[0]
        const regulationLabel = reg ? `${reg.name} (${reg.shortName})` : selectedRegulationId
        const userJson = buildGroqBattleUserJson({
          regulationLabel,
          battleConditions: conditions,
          yourTeam: team,
          rivalTeam,
          yourActiveIndices: [my1.teamIndex, my2.teamIndex],
          rivalActiveIndices: [riv1.teamIndex, riv2.teamIndex],
          yourSlotStates: [slotStateLite(my1), slotStateLite(my2)],
          rivalSlotStates: [slotStateLite(riv1), slotStateLite(riv2)],
        })
        const { response: groqResp } = await runGroqTurnAdvisor(groqKey, userJson)
        setResult(groqResp)
        setAdviceSource('groq')
      } else {
        setResult(resp)
      }
    } catch (e: any) {
      setError(e?.message ?? 'Error desconocido al analizar el turno.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">

      <div className="px-4 py-3 border-b border-surface-border shrink-0 space-y-2">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-base font-bold text-text-primary">Turn Assistant</h2>
            <p className="text-xs text-text-muted">
              Trainer Academy + fallback <span className="text-violet-300/90">Groq</span> (mismo criterio de elección)
            </p>
          </div>
          <label
            className="flex items-center gap-2 cursor-pointer select-none text-[10px] text-text-muted max-w-[220px] text-right"
            title="Igual que traineracademy.xyz: intenta el endpoint ML primero; si responde 503, el proceso principal hace fallback al motor estadístico.">
            <input type="checkbox" checked={useMl} onChange={e => setUseMl(e.target.checked)} className="accent-accent" />
            Motor ML TA (por defecto)
          </label>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-end gap-2 max-w-2xl">
          <div className="flex-1 min-w-0">
            <label className="text-[9px] text-text-muted uppercase tracking-wide">Groq API key (si TA no tiene escenarios)</label>
            <input
              type="password"
              autoComplete="off"
              value={groqKeyInput}
              onChange={e => setGroqKeyInput(e.target.value)}
              onBlur={persistGroqKey}
              placeholder="gsk_…"
              className="mt-0.5 w-full bg-bg-card border border-surface-border rounded-lg px-2 py-1.5 text-xs text-text-primary focus:outline-none focus:border-violet-500/50 font-mono"
            />
          </div>
          <a
            href="https://console.groq.com/keys"
            target="_blank"
            rel="noreferrer"
            className="text-[10px] text-violet-400 hover:underline whitespace-nowrap pb-1">
            Obtener clave en Groq ↗
          </a>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 py-5 space-y-5">

          {/* Mi equipo */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-accent shrink-0" />
              <h3 className="text-sm font-bold text-text-primary">Tu equipo</h3>
              {!team.some(s => s.pokemonId) && (
                <span className="text-[10px] text-yellow-400 bg-yellow-400/10 border border-yellow-400/20 px-2 py-0.5 rounded-full">
                  Armá tu equipo en "Equipo" primero
                </span>
              )}
            </div>
            {team.some(s => s.pokemonId) && (
              <div className="flex gap-1 justify-center py-1">
                {team.map((s, i) => s.pokemonId ? (
                  <img key={i} src={getSpriteUrl(s.pokemonId)} alt={s.pokemonName ?? ''} className="w-10 h-10 object-contain"
                    style={{ opacity: (my1.teamIndex === i || my2.teamIndex === i) ? 1 : 0.35 }} />
                ) : null)}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <ActivePokemonCard label="Tu Pokémon 1" accentColor="#7c6aff" team={team} state={my1} onChange={setMy1} />
              <ActivePokemonCard label="Tu Pokémon 2" accentColor="#a78bfa" team={team} state={my2} onChange={setMy2} />
            </div>
          </section>

          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-surface-border" />
            <div className="w-8 h-8 rounded-full border-2 border-surface-border bg-bg-secondary flex items-center justify-center text-text-muted text-sm">⚔</div>
            <div className="flex-1 h-px bg-surface-border" />
          </div>

          {/* Rival */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-red-400 shrink-0" />
              <h3 className="text-sm font-bold text-text-primary">Equipo rival</h3>
              {!rivalTeam.some(s => s.pokemonId) && (
                <span className="text-[10px] text-yellow-400 bg-yellow-400/10 border border-yellow-400/20 px-2 py-0.5 rounded-full">
                  Armá el equipo rival en "Rival" primero
                </span>
              )}
            </div>
            {rivalTeam.some(s => s.pokemonId) && (
              <div className="flex gap-1 justify-center py-1">
                {rivalTeam.map((s, i) => s.pokemonId ? (
                  <img key={i} src={getSpriteUrl(s.pokemonId)} alt={s.pokemonName ?? ''} className="w-10 h-10 object-contain"
                    style={{ opacity: (riv1.teamIndex === i || riv2.teamIndex === i) ? 1 : 0.35 }} />
                ) : null)}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <ActivePokemonCard label="Rival 1" accentColor="#f87171" team={rivalTeam} state={riv1} onChange={setRiv1} />
              <ActivePokemonCard label="Rival 2" accentColor="#fca5a5" team={rivalTeam} state={riv2} onChange={setRiv2} />
            </div>
          </section>

          <div className="flex flex-col items-center gap-3">
            <FieldSummary conditions={conditions} />
            <div className="flex gap-3 flex-wrap justify-center">
              <button
                onClick={() => setShowConditions(true)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold transition-all ${
                  fieldActive
                    ? 'bg-accent/20 border-accent/40 text-accent'
                    : 'border-surface-border text-text-secondary hover:text-text-primary hover:border-surface-hover'
                }`}>
                ⚙️ Condiciones de batalla{fieldActive ? ' ●' : ''}
              </button>
              <button
                onClick={analyze}
                disabled={loading || !canAnalyze}
                className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-accent text-white font-bold text-sm hover:bg-accent/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-glow">
                {loading
                  ? <><span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" /> Analizando…</>
                  : '▶ Analizar turno'}
              </button>
              <button onClick={resetAll}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-red-500/20 text-red-400 text-sm hover:bg-red-500/10 transition-colors">
                🗑 Reset
              </button>
            </div>
            {!canAnalyze && (
              <p className="text-[10px] text-text-muted">Seleccioná al menos 1 Pokémon de cada lado</p>
            )}
          </div>

          {error && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3">
              <p className="text-sm text-red-400">{error}</p>
            </div>
          )}

          {result && (
            <ResultsPanel
              result={result}
              adviceSource={adviceSource}
              groqConfigured={!!groqKeyInput.trim()}
            />
          )}

          {!result && !loading && !error && (
            <div className="flex flex-col items-center justify-center py-10 text-center text-text-muted space-y-2">
              <div className="text-4xl">⚔️</div>
              <p className="text-sm font-medium text-text-secondary">Configurá el campo y analizá el turno</p>
              <p className="text-xs">Solo los 4 Pokémon activos son obligatorios — items, naturaleza, EVs, equipo completo y condiciones de campo refinan el matching</p>
            </div>
          )}

          <div className="h-4" />
        </div>
      </div>

      {showConditions && (
        <BattleConditionsModal
          conditions={conditions}
          onChange={setConditions}
          onClose={() => setShowConditions(false)}
        />
      )}
    </div>
  )
}
