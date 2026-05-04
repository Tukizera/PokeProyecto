import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAppStore } from '@/store/appStore'
import { fetchPokemon, formatPokemonName, getSpriteUrl, getArtworkUrl } from '@/api/pokeapi'
import { TYPE_COLORS } from '@/data/typeColors'
import { VGC_ITEMS } from '@/data/vgcItems'
import { TypeBadge } from '@/components/ui/TypeBadge'
import type { TeamSlot } from '@/types/pokemon'

// ── Types ─────────────────────────────────────────────────────────────────────

type StatusCondition = 'none' | 'burned' | 'paralyzed' | 'poisoned' | 'badly-poisoned' | 'asleep'

interface SlotState {
  teamIndex: number | null
  hpPercent: number
  status: StatusCondition
  atkStage: number; defStage: number; spatkStage: number; spdefStage: number; spdStage: number
  accStage: number; evaStage: number
  volatileStatuses: string[]
}

interface SideConditions {
  tailwind: boolean; tailwindTurns: number
  reflect: boolean; reflectTurns: number
  lightScreen: boolean; lightScreenTurns: number
  auroraVeil: boolean; auroraVeilTurns: number
  spikes: number        // 0–3
  toxicSpikes: number   // 0–2
  stealthRock: boolean
  stickyWeb: boolean
}

interface FieldState {
  weather: 'none' | 'rain' | 'sun' | 'sand' | 'snow'
  weatherTurns: number
  terrain: 'none' | 'electric' | 'grassy' | 'misty' | 'psychic'
  terrainTurns: number
  roomEffect: 'none' | 'trick-room' | 'magic-room' | 'wonder-room'
  roomTurns: number
  mySide: SideConditions
  rivalSide: SideConditions
}

const VOLATILE_STATUSES: { key: string; label: string }[] = [
  { key: 'confusion', label: 'Confusión' },
  { key: 'taunt', label: 'Mofa' },
  { key: 'encore', label: 'Otra vez' },
  { key: 'disable', label: 'Inhabilitar' },
  { key: 'torment', label: 'Tormento' },
  { key: 'infatuation', label: 'Enamorado' },
  { key: 'seeded', label: 'Drenadoras' },
  { key: 'bound', label: 'Atrapado' },
  { key: 'perish-song', label: 'C. Fúnebre' },
  { key: 'cursed', label: 'Maldición' },
  { key: 'nightmare', label: 'Pesadilla' },
  { key: 'salt-cure', label: 'Sal' },
  { key: 'embargo', label: 'Embargo' },
  { key: 'heal-block', label: 'Blq. Cura' },
  { key: 'telekinesis', label: 'Telequinesis' },
  { key: 'grounded', label: 'Arraigado' },
  { key: 'magnetic-rise', label: 'Levitación' },
  { key: 'identified', label: 'Identificado' },
]

const emptySlotState = (): SlotState => ({
  teamIndex: null, hpPercent: 100, status: 'none',
  atkStage: 0, defStage: 0, spatkStage: 0, spdefStage: 0, spdStage: 0,
  accStage: 0, evaStage: 0, volatileStatuses: [],
})

const emptySide = (): SideConditions => ({
  tailwind: false, tailwindTurns: 0,
  reflect: false, reflectTurns: 0,
  lightScreen: false, lightScreenTurns: 0,
  auroraVeil: false, auroraVeilTurns: 0,
  spikes: 0, toxicSpikes: 0,
  stealthRock: false, stickyWeb: false,
})

const defaultField = (): FieldState => ({
  weather: 'none', weatherTurns: 0,
  terrain: 'none', terrainTurns: 0,
  roomEffect: 'none', roomTurns: 0,
  mySide: emptySide(), rivalSide: emptySide(),
})

// ── Helpers ───────────────────────────────────────────────────────────────────

function stageMult(n: number) { return n >= 0 ? (2 + n) / 2 : 2 / (2 - n) }
function stageLabel(n: number) { return n > 0 ? `+${n}` : `${n}` }

const STATUS_LABELS: Record<StatusCondition, string> = {
  none: 'Normal', burned: 'Quemado', paralyzed: 'Paralizado',
  poisoned: 'Envenenado', 'badly-poisoned': 'Muy env.', asleep: 'Dormido',
}
const STATUS_COLORS: Record<StatusCondition, string> = {
  none: '#555', burned: '#F08030', paralyzed: '#F8D030',
  poisoned: '#A040A0', 'badly-poisoned': '#7038F8', asleep: '#6890F0',
}

const NATURES_MAP: Record<string, { plus?: string; minus?: string }> = {
  hardy: {}, lonely: { plus: 'attack', minus: 'defense' },
  brave: { plus: 'attack', minus: 'speed' }, adamant: { plus: 'attack', minus: 'special-attack' },
  naughty: { plus: 'attack', minus: 'special-defense' }, bold: { plus: 'defense', minus: 'attack' },
  docile: {}, relaxed: { plus: 'defense', minus: 'speed' },
  impish: { plus: 'defense', minus: 'special-attack' }, lax: { plus: 'defense', minus: 'special-defense' },
  timid: { plus: 'speed', minus: 'attack' }, hasty: { plus: 'speed', minus: 'defense' },
  serious: {}, jolly: { plus: 'speed', minus: 'special-attack' },
  naive: { plus: 'speed', minus: 'special-defense' }, modest: { plus: 'special-attack', minus: 'attack' },
  mild: { plus: 'special-attack', minus: 'defense' }, quiet: { plus: 'special-attack', minus: 'speed' },
  bashful: {}, rash: { plus: 'special-attack', minus: 'special-defense' },
  calm: { plus: 'special-defense', minus: 'attack' }, gentle: { plus: 'special-defense', minus: 'defense' },
  sassy: { plus: 'special-defense', minus: 'speed' }, careful: { plus: 'special-defense', minus: 'special-attack' },
  quirky: {},
}

function natureMod(nature: string, stat: string) {
  const n = NATURES_MAP[nature] ?? {}
  if (n.plus === stat) return 1.1
  if (n.minus === stat) return 0.9
  return 1.0
}

function champStat(base: number, ev: number, mod: number, isHp: boolean) {
  return isHp ? base + ev : Math.floor((base + ev) * mod)
}

// ── Stat stage control ────────────────────────────────────────────────────────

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

// ── Active Pokémon card ───────────────────────────────────────────────────────

function ActivePokemonCard({ label, accentColor, team, state, onChange }: {
  label: string; accentColor: string; team: TeamSlot[]
  state: SlotState; onChange: (s: SlotState) => void
}) {
  const slot = state.teamIndex !== null ? team[state.teamIndex] : null
  const { data: pokemon } = useQuery({
    queryKey: ['pokemon', slot?.pokemonId ?? 0],
    queryFn: () => fetchPokemon(slot!.pokemonId!),
    staleTime: Infinity, enabled: !!slot?.pokemonId,
  })

  const STATUS_OPTIONS: StatusCondition[] = ['none', 'burned', 'paralyzed', 'poisoned', 'badly-poisoned', 'asleep']
  const STAGES = [
    { key: 'atkStage' as const, label: 'Atq' }, { key: 'defStage' as const, label: 'Def' },
    { key: 'spatkStage' as const, label: 'AtE' }, { key: 'spdefStage' as const, label: 'DeE' },
    { key: 'spdStage' as const, label: 'Vel' }, { key: 'accStage' as const, label: 'Pre' },
    { key: 'evaStage' as const, label: 'Eva' },
  ]

  const hpColor = state.hpPercent <= 25 ? '#f87171' : state.hpPercent <= 50 ? '#fbbf24' : '#4ade80'

  return (
    <div className="bg-bg-card border-2 rounded-2xl overflow-hidden transition-all"
      style={{ borderColor: slot?.pokemonId ? accentColor + '80' : 'rgba(255,255,255,0.08)' }}>

      {/* Slot selector */}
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
          {/* Pokémon identity */}
          <div className="flex items-center gap-2.5">
            <img src={getSpriteUrl(slot.pokemonId)} alt="" className="w-12 h-12 object-contain shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-text-primary leading-tight truncate">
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

          {/* HP bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-bold uppercase tracking-widest text-text-muted">HP</span>
              <span className="text-xs font-mono font-bold" style={{ color: hpColor }}>{state.hpPercent}%</span>
            </div>
            <div className="relative h-2 rounded-full bg-white/10">
              <div className="h-full rounded-full transition-all" style={{ width: `${state.hpPercent}%`, backgroundColor: hpColor }} />
            </div>
            <input type="range" min={0} max={100} value={state.hpPercent}
              onChange={e => onChange({ ...state, hpPercent: parseInt(e.target.value) })}
              className="w-full h-1 opacity-0 cursor-pointer -mt-2" />
          </div>

          {/* Status */}
          <div className="flex flex-wrap gap-1">
            {STATUS_OPTIONS.map(s => (
              <button key={s} onClick={() => onChange({ ...state, status: s })}
                className="text-[9px] px-1.5 py-0.5 rounded-full border transition-all font-semibold"
                style={state.status === s ? {
                  backgroundColor: s === 'none' ? 'rgba(255,255,255,0.12)' : `${STATUS_COLORS[s]}30`,
                  color: s === 'none' ? '#ccc' : STATUS_COLORS[s],
                  borderColor: s === 'none' ? 'rgba(255,255,255,0.25)' : `${STATUS_COLORS[s]}60`,
                } : { backgroundColor: 'transparent', color: '#444', borderColor: 'rgba(255,255,255,0.06)' }}>
                {STATUS_LABELS[s]}
              </button>
            ))}
          </div>

          {/* Stat stages */}
          <div className="flex flex-wrap gap-x-2 gap-y-0.5">
            {STAGES.map(({ key, label }) => (
              <StageControl key={key} label={label} value={state[key]}
                onChange={v => onChange({ ...state, [key]: v })} />
            ))}
          </div>

          {/* Volatile statuses */}
          <div className="pt-0.5 border-t border-white/5">
            <p className="text-[9px] font-bold uppercase tracking-widest text-text-muted mb-1">Estados volátiles</p>
            <div className="flex flex-wrap gap-1">
              {VOLATILE_STATUSES.map(vs => {
                const active = state.volatileStatuses.includes(vs.key)
                return (
                  <button
                    key={vs.key}
                    onClick={() => onChange({
                      ...state,
                      volatileStatuses: active
                        ? state.volatileStatuses.filter(s => s !== vs.key)
                        : [...state.volatileStatuses, vs.key],
                    })}
                    className="text-[9px] px-1.5 py-0.5 rounded-full border transition-all font-semibold"
                    style={active ? {
                      backgroundColor: '#f8d03030',
                      color: '#f8d030',
                      borderColor: '#f8d03060',
                    } : {
                      backgroundColor: 'transparent',
                      color: '#444',
                      borderColor: 'rgba(255,255,255,0.06)',
                    }}
                  >
                    {vs.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Moves */}
          {slot.moves.some(Boolean) && (
            <div className="flex flex-wrap gap-1 pt-0.5 border-t border-white/5">
              {slot.moves.filter(Boolean).map((m, i) => (
                <span key={i} className="text-[9px] px-1.5 py-0.5 rounded bg-surface-DEFAULT border border-surface-border text-text-secondary">
                  {formatPokemonName(m)}
                </span>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-center h-20 text-text-muted text-xs pb-3">
          {team.some(s => s.pokemonId) ? 'Seleccioná un Pokémon' : 'Equipo vacío'}
        </div>
      )}
    </div>
  )
}

// ── Battle Conditions Modal ───────────────────────────────────────────────────

function TurnsInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-1 shrink-0">
      <span className="text-[9px] text-text-muted">Turnos</span>
      <input
        type="number" min={0} max={8} value={value}
        onChange={e => onChange(Math.max(0, Math.min(8, parseInt(e.target.value) || 0)))}
        className="w-10 text-center text-xs bg-bg-card border border-surface-border rounded px-1 py-0.5 text-text-primary focus:outline-none focus:border-accent/50"
      />
    </div>
  )
}

function SidePanel({ title, side, onChange }: {
  title: string; side: SideConditions; onChange: (s: SideConditions) => void
}) {
  function toggleScreen(key: 'tailwind' | 'reflect' | 'lightScreen' | 'auroraVeil') {
    const turnsKey = `${key}Turns` as keyof SideConditions
    onChange({ ...side, [key]: !side[key], [turnsKey]: !side[key] ? 3 : 0 })
  }

  return (
    <div className="flex-1 space-y-2">
      <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted">{title}</p>

      {/* Screen effects */}
      {(['tailwind', 'reflect', 'lightScreen', 'auroraVeil'] as const).map(key => {
        const labels: Record<string, string> = { tailwind: 'Tailwind', reflect: 'Reflect', lightScreen: 'Light Screen', auroraVeil: 'Aurora Veil' }
        const turnsKey = `${key}Turns` as keyof SideConditions
        return (
          <div key={key} className="flex items-center gap-2">
            <button
              onClick={() => toggleScreen(key)}
              className={`flex-1 text-[10px] px-2 py-1 rounded-lg border text-left transition-all ${side[key] ? 'bg-accent/20 border-accent/40 text-accent font-semibold' : 'border-surface-border text-text-muted hover:text-text-primary'}`}>
              {labels[key]}
            </button>
            {side[key] && (
              <TurnsInput value={side[turnsKey] as number} onChange={v => onChange({ ...side, [turnsKey]: v })} />
            )}
          </div>
        )
      })}

      {/* Entry hazards */}
      <div className="pt-1 border-t border-white/5 space-y-1.5">
        <p className="text-[9px] text-text-muted font-semibold uppercase tracking-wide">Trampas</p>

        <div className="flex items-center gap-2">
          <span className="flex-1 text-[10px] text-text-secondary">Púas</span>
          <div className="flex gap-1">
            {[0, 1, 2, 3].map(n => (
              <button key={n} onClick={() => onChange({ ...side, spikes: n })}
                className={`w-6 h-6 rounded text-[10px] font-bold transition-all ${side.spikes === n ? 'bg-accent text-white' : 'bg-surface-DEFAULT text-text-muted hover:bg-surface-hover'}`}>
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="flex-1 text-[10px] text-text-secondary">Púas Tóxicas</span>
          <div className="flex gap-1">
            {[0, 1, 2].map(n => (
              <button key={n} onClick={() => onChange({ ...side, toxicSpikes: n })}
                className={`w-6 h-6 rounded text-[10px] font-bold transition-all ${side.toxicSpikes === n ? 'bg-accent text-white' : 'bg-surface-DEFAULT text-text-muted hover:bg-surface-hover'}`}>
                {n}
              </button>
            ))}
          </div>
        </div>

        {(['stealthRock', 'stickyWeb'] as const).map(key => {
          const labels: Record<string, string> = { stealthRock: 'Roca Afilada', stickyWeb: 'Red Viscosa' }
          return (
            <div key={key} className="flex items-center gap-2">
              <span className="flex-1 text-[10px] text-text-secondary">{labels[key]}</span>
              <button onClick={() => onChange({ ...side, [key]: !side[key] })}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-all ${side[key] ? 'bg-red-500/20 text-red-400 border border-red-500/40' : 'bg-surface-DEFAULT text-text-muted border border-surface-border hover:text-text-primary'}`}>
                {side[key] ? 'Activo' : 'No'}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function BattleConditionsModal({ field, onChange, onClose }: {
  field: FieldState; onChange: (f: FieldState) => void; onClose: () => void
}) {
  const [local, setLocal] = useState<FieldState>(field)

  function apply() { onChange(local); onClose() }
  function clear() { setLocal(defaultField()) }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-bg-secondary border border-surface-border rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-surface-border shrink-0">
          <span className="font-bold text-text-primary">Condiciones de batalla</span>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary text-xl leading-none">×</button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">

          {/* Field conditions */}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-3">Condiciones globales</p>
            <div className="space-y-2.5">
              {/* Weather */}
              <div className="flex items-center gap-3">
                <span className="text-xs text-text-secondary w-16 shrink-0">Clima</span>
                <select value={local.weather}
                  onChange={e => setLocal({ ...local, weather: e.target.value as FieldState['weather'] })}
                  className="flex-1 bg-bg-card border border-surface-border rounded-lg px-2 py-1.5 text-sm text-text-primary focus:outline-none">
                  <option value="none">Despejado</option>
                  <option value="rain">🌧 Lluvia</option>
                  <option value="sun">☀️ Sol intenso</option>
                  <option value="sand">🌪 Arena</option>
                  <option value="snow">❄️ Nieve</option>
                </select>
                {local.weather !== 'none' && (
                  <TurnsInput value={local.weatherTurns} onChange={v => setLocal({ ...local, weatherTurns: v })} />
                )}
              </div>

              {/* Terrain */}
              <div className="flex items-center gap-3">
                <span className="text-xs text-text-secondary w-16 shrink-0">Terreno</span>
                <select value={local.terrain}
                  onChange={e => setLocal({ ...local, terrain: e.target.value as FieldState['terrain'] })}
                  className="flex-1 bg-bg-card border border-surface-border rounded-lg px-2 py-1.5 text-sm text-text-primary focus:outline-none">
                  <option value="none">Ninguno</option>
                  <option value="electric">⚡ Terreno eléctrico</option>
                  <option value="grassy">🌿 Terreno herboso</option>
                  <option value="misty">🌫 Terreno brumoso</option>
                  <option value="psychic">🔮 Terreno psíquico</option>
                </select>
                {local.terrain !== 'none' && (
                  <TurnsInput value={local.terrainTurns} onChange={v => setLocal({ ...local, terrainTurns: v })} />
                )}
              </div>

              {/* Room Effect */}
              <div className="flex items-center gap-3">
                <span className="text-xs text-text-secondary w-16 shrink-0">Sala</span>
                <select value={local.roomEffect}
                  onChange={e => setLocal({ ...local, roomEffect: e.target.value as FieldState['roomEffect'] })}
                  className="flex-1 bg-bg-card border border-surface-border rounded-lg px-2 py-1.5 text-sm text-text-primary focus:outline-none">
                  <option value="none">Ninguna</option>
                  <option value="trick-room">Sala Trucos</option>
                  <option value="magic-room">Sala Mágica</option>
                  <option value="wonder-room">Sala Extraña</option>
                </select>
                {local.roomEffect !== 'none' && (
                  <TurnsInput value={local.roomTurns} onChange={v => setLocal({ ...local, roomTurns: v })} />
                )}
              </div>
            </div>
          </div>

          {/* Side effects */}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-3">Efectos de lado</p>
            <div className="flex gap-6">
              <SidePanel title="Mi lado" side={local.mySide} onChange={s => setLocal({ ...local, mySide: s })} />
              <div className="w-px bg-surface-border shrink-0" />
              <SidePanel title="Lado rival" side={local.rivalSide} onChange={s => setLocal({ ...local, rivalSide: s })} />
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

// ── Field conditions summary badge ────────────────────────────────────────────

function FieldSummary({ field }: { field: FieldState }) {
  const tags: string[] = []
  if (field.weather !== 'none') tags.push({ rain: '🌧', sun: '☀️', sand: '🌪', snow: '❄️' }[field.weather] ?? field.weather)
  if (field.terrain !== 'none') tags.push({ electric: '⚡', grassy: '🌿', misty: '🌫', psychic: '🔮' }[field.terrain] ?? field.terrain)
  if (field.roomEffect !== 'none') tags.push({ 'trick-room': 'TR', 'magic-room': 'MR', 'wonder-room': 'WR' }[field.roomEffect] ?? '')
  if (field.mySide.tailwind || field.rivalSide.tailwind) tags.push('💨 Tailwind')
  if (field.mySide.reflect || field.rivalSide.reflect) tags.push('🛡 Reflect')
  if (field.mySide.stealthRock || field.rivalSide.stealthRock) tags.push('🪨 Roca')
  if (!tags.length) return null
  return (
    <div className="flex flex-wrap gap-1 justify-center">
      {tags.map((t, i) => (
        <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-surface-DEFAULT border border-surface-border text-text-secondary">{t}</span>
      ))}
    </div>
  )
}

// ── Prompt builder ────────────────────────────────────────────────────────────

function buildPokemonBlock(state: SlotState, team: TeamSlot[], pokeData: any): string {
  if (state.teamIndex === null) return '  (sin seleccionar)'
  const slot = team[state.teamIndex]
  if (!slot?.pokemonId) return '  (slot vacío)'

  const evs = slot.evs ?? { hp: 0, attack: 0, defense: 0, 'special-attack': 0, 'special-defense': 0, speed: 0 }
  const nature = slot.nature || 'hardy'

  const STATS = [
    { key: 'atkStage' as const, stat: 'attack', label: 'Atq' },
    { key: 'defStage' as const, stat: 'defense', label: 'Def' },
    { key: 'spatkStage' as const, stat: 'special-attack', label: 'AtE' },
    { key: 'spdefStage' as const, stat: 'special-defense', label: 'DeE' },
    { key: 'spdStage' as const, stat: 'speed', label: 'Vel' },
  ]

  const statsLine = STATS.map(({ key, stat, label }) => {
    const base = pokeData?.stats?.find((s: any) => s.stat.name === stat)?.base_stat ?? 0
    const ev = evs[stat as keyof typeof evs] ?? 0
    const final = champStat(base, ev, natureMod(nature, stat), false)
    const withStage = Math.floor(final * stageMult(state[key]))
    return `${label}:${withStage}${state[key] !== 0 ? `(${stageLabel(state[key])})` : ''}`
  }).join(' ')

  const extraStages: string[] = []
  if (state.accStage !== 0) extraStages.push(`Precisión${stageLabel(state.accStage)}`)
  if (state.evaStage !== 0) extraStages.push(`Evasión${stageLabel(state.evaStage)}`)

  const types = pokeData?.types?.map((t: any) => t.type.name).join('/') ?? '?'
  const item = slot.item ? (VGC_ITEMS.find(i => i.slug === slot.item)?.name ?? formatPokemonName(slot.item)) : 'Sin objeto'
  const ability = slot.ability ? formatPokemonName(slot.ability) : 'Sin habilidad'
  const moves = slot.moves.filter(Boolean).map(formatPokemonName).join(', ') || 'Sin movimientos'
  const tera = slot.teraType ? ` | Tera: ${slot.teraType}` : ''
  const hpBar = state.hpPercent <= 25 ? '🔴' : state.hpPercent <= 50 ? '🟡' : '🟢'
  const volLabels = state.volatileStatuses.map(k => VOLATILE_STATUSES.find(v => v.key === k)?.label ?? k)

  return [
    `  ${formatPokemonName(slot.pokemonName ?? '?')} [${types}] ${hpBar} ${state.hpPercent}% HP`,
    `  Estado: ${STATUS_LABELS[state.status]}${volLabels.length ? ` | Volátiles: ${volLabels.join(', ')}` : ''} | Hab: ${ability} | Obj: ${item}${tera}`,
    `  Stats activos: ${statsLine}${extraStages.length ? ` | ${extraStages.join(', ')}` : ''}`,
    `  Movimientos: ${moves}`,
  ].join('\n')
}

function buildSideText(side: SideConditions, label: string): string {
  const effects: string[] = []
  if (side.tailwind) effects.push(`Tailwind (${side.tailwindTurns}t)`)
  if (side.reflect) effects.push(`Reflect (${side.reflectTurns}t)`)
  if (side.lightScreen) effects.push(`Light Screen (${side.lightScreenTurns}t)`)
  if (side.auroraVeil) effects.push(`Aurora Veil (${side.auroraVeilTurns}t)`)
  if (side.spikes > 0) effects.push(`Púas ×${side.spikes}`)
  if (side.toxicSpikes > 0) effects.push(`Púas Tóxicas ×${side.toxicSpikes}`)
  if (side.stealthRock) effects.push('Roca Afilada')
  if (side.stickyWeb) effects.push('Red Viscosa')
  return effects.length ? `${label}: ${effects.join(', ')}` : ''
}

function buildPrompt(
  my1: SlotState, my2: SlotState, riv1: SlotState, riv2: SlotState,
  team: TeamSlot[], rivalTeam: TeamSlot[],
  myD1: any, myD2: any, rivD1: any, rivD2: any,
  field: FieldState,
): string {
  const activeMyIdx = new Set([my1.teamIndex, my2.teamIndex].filter(i => i !== null))
  const activeRivIdx = new Set([riv1.teamIndex, riv2.teamIndex].filter(i => i !== null))
  const myBench = team.filter((s, i) => s.pokemonId && !activeMyIdx.has(i)).map(s => formatPokemonName(s.pokemonName ?? '')).join(', ') || '(ninguno)'
  const rivBench = rivalTeam.filter((s, i) => s.pokemonId && !activeRivIdx.has(i)).map(s => formatPokemonName(s.pokemonName ?? '')).join(', ') || '(ninguno)'

  const WEATHER_LABELS: Record<string, string> = { none: 'Despejado', rain: 'Lluvia', sun: 'Sol intenso', sand: 'Tormenta de arena', snow: 'Nevada' }
  const TERRAIN_LABELS: Record<string, string> = { none: 'Ninguno', electric: 'Terreno eléctrico', grassy: 'Terreno herboso', misty: 'Terreno brumoso', psychic: 'Terreno psíquico' }
  const ROOM_LABELS: Record<string, string> = { none: 'Ninguna', 'trick-room': 'Sala Trucos (velocidad invertida)', 'magic-room': 'Sala Mágica (objetos inactivos)', 'wonder-room': 'Sala Extraña (Def/DeE intercambiadas)' }

  const fieldLines: string[] = [
    `- Clima: ${WEATHER_LABELS[field.weather]}${field.weather !== 'none' && field.weatherTurns > 0 ? ` (${field.weatherTurns} turnos)` : ''}`,
    `- Terreno: ${TERRAIN_LABELS[field.terrain]}${field.terrain !== 'none' && field.terrainTurns > 0 ? ` (${field.terrainTurns} turnos)` : ''}`,
    `- Sala: ${ROOM_LABELS[field.roomEffect]}${field.roomEffect !== 'none' && field.roomTurns > 0 ? ` (${field.roomTurns} turnos)` : ''}`,
  ]
  const myEffect = buildSideText(field.mySide, 'Mi lado')
  const rivEffect = buildSideText(field.rivalSide, 'Lado rival')
  if (myEffect) fieldLines.push(`- ${myEffect}`)
  if (rivEffect) fieldLines.push(`- ${rivEffect}`)

  return `Sos un consejero experto en Pokémon VGC doubles (2v2) del juego Pokémon Champions.

Analizá el turno actual y respondé EXACTAMENTE en este formato (en español):

PROBABILIDAD DE GANAR: X% — [1 frase explicando por qué]

POKÉMON 1 — [nombre]:
• Acción recomendada: [movimiento concreto o "Cambiar por [nombre]"]
• Razón: [1-2 frases tácticas]

POKÉMON 2 — [nombre]:
• Acción recomendada: [movimiento concreto o "Cambiar por [nombre]"]
• Razón: [1-2 frases tácticas]

AMENAZA CLAVE: [el mayor peligro del rival este turno y cómo mitigarlo]

---
ESTADO DEL TURNO:

MIS POKÉMON EN CAMPO:
[1]
${buildPokemonBlock(my1, team, myD1)}
[2]
${buildPokemonBlock(my2, team, myD2)}

POKÉMON RIVAL EN CAMPO:
[1]
${buildPokemonBlock(riv1, rivalTeam, rivD1)}
[2]
${buildPokemonBlock(riv2, rivalTeam, rivD2)}

MI BANCA: ${myBench}
BANCA RIVAL: ${rivBench}

CAMPO:
${fieldLines.join('\n')}`
}

// ── Advice display ────────────────────────────────────────────────────────────

function AdvicePanel({ advice }: { advice: string }) {
  const lines = advice.split('\n').map(l => l.trim()).filter(Boolean)

  const sections: { header: string; lines: string[] }[] = []
  let current: { header: string; lines: string[] } | null = null

  for (const line of lines) {
    if (line.startsWith('PROBABILIDAD') || line.startsWith('POKÉMON') || line.startsWith('AMENAZA')) {
      if (current) sections.push(current)
      current = { header: line, lines: [] }
    } else if (current) {
      current.lines.push(line)
    }
  }
  if (current) sections.push(current)

  if (!sections.length) {
    return (
      <div className="bg-bg-card border border-surface-border rounded-xl p-4">
        <p className="text-sm text-text-primary leading-relaxed whitespace-pre-wrap">{advice}</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {sections.map((s, i) => {
        const isProb = s.header.startsWith('PROBABILIDAD')
        const isPoke = s.header.startsWith('POKÉMON')
        const isThreat = s.header.startsWith('AMENAZA')
        const accentColor = isProb ? '#4ade80' : isPoke ? '#7c6aff' : '#f87171'
        return (
          <div key={i} className="bg-bg-card border rounded-xl p-4 space-y-2"
            style={{ borderColor: `${accentColor}40` }}>
            <p className="text-xs font-bold" style={{ color: accentColor }}>{s.header}</p>
            {s.lines.map((l, j) => (
              <p key={j} className="text-sm text-text-primary leading-relaxed">{l}</p>
            ))}
          </div>
        )
      })}
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export function BattleAdvisor() {
  const { team, rivalTeam } = useAppStore()

  const [my1, setMy1] = useState<SlotState>(emptySlotState())
  const [my2, setMy2] = useState<SlotState>(emptySlotState())
  const [riv1, setRiv1] = useState<SlotState>(emptySlotState())
  const [riv2, setRiv2] = useState<SlotState>(emptySlotState())
  const [field, setField] = useState<FieldState>(defaultField())
  const [showConditions, setShowConditions] = useState(false)
  const [advice, setAdvice] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('anthropic-api-key') ?? '')
  const [showKey, setShowKey] = useState(false)

  const mySlot1 = my1.teamIndex !== null ? team[my1.teamIndex] : null
  const mySlot2 = my2.teamIndex !== null ? team[my2.teamIndex] : null
  const rivSlot1 = riv1.teamIndex !== null ? rivalTeam[riv1.teamIndex] : null
  const rivSlot2 = riv2.teamIndex !== null ? rivalTeam[riv2.teamIndex] : null

  const myQ1 = useQuery({ queryKey: ['pokemon', mySlot1?.pokemonId ?? 0], queryFn: () => fetchPokemon(mySlot1!.pokemonId!), staleTime: Infinity, enabled: !!mySlot1?.pokemonId })
  const myQ2 = useQuery({ queryKey: ['pokemon', mySlot2?.pokemonId ?? 0], queryFn: () => fetchPokemon(mySlot2!.pokemonId!), staleTime: Infinity, enabled: !!mySlot2?.pokemonId })
  const rivQ1 = useQuery({ queryKey: ['pokemon', rivSlot1?.pokemonId ?? 0], queryFn: () => fetchPokemon(rivSlot1!.pokemonId!), staleTime: Infinity, enabled: !!rivSlot1?.pokemonId })
  const rivQ2 = useQuery({ queryKey: ['pokemon', rivSlot2?.pokemonId ?? 0], queryFn: () => fetchPokemon(rivSlot2!.pokemonId!), staleTime: Infinity, enabled: !!rivSlot2?.pokemonId })

  const hasMyPoke = my1.teamIndex !== null || my2.teamIndex !== null
  const hasRivPoke = riv1.teamIndex !== null || riv2.teamIndex !== null
  const canAnalyze = hasMyPoke && hasRivPoke

  const fieldActive = field.weather !== 'none' || field.terrain !== 'none' || field.roomEffect !== 'none'
    || field.mySide.tailwind || field.mySide.reflect || field.mySide.lightScreen || field.mySide.auroraVeil
    || field.mySide.stealthRock || field.mySide.stickyWeb || field.mySide.spikes > 0 || field.mySide.toxicSpikes > 0
    || field.rivalSide.tailwind || field.rivalSide.reflect || field.rivalSide.lightScreen || field.rivalSide.auroraVeil
    || field.rivalSide.stealthRock || field.rivalSide.stickyWeb || field.rivalSide.spikes > 0 || field.rivalSide.toxicSpikes > 0

  function resetAll() {
    setMy1(emptySlotState()); setMy2(emptySlotState())
    setRiv1(emptySlotState()); setRiv2(emptySlotState())
    setField(defaultField()); setAdvice(''); setError('')
  }

  async function analyze() {
    if (!apiKey.trim()) { setError('Ingresá tu API key de Anthropic.'); setShowKey(true); return }
    setLoading(true); setError(''); setAdvice('')

    const prompt = buildPrompt(my1, my2, riv1, riv2, team, rivalTeam, myQ1.data, myQ2.data, rivQ1.data, rivQ2.data, field)

    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey.trim(),
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: 'claude-sonnet-4-6',
          max_tokens: 1024,
          messages: [{ role: 'user', content: prompt }],
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err?.error?.message ?? `Error ${res.status}`)
      }
      const data = await res.json()
      setAdvice(data.content?.[0]?.text ?? '(sin respuesta)')
    } catch (e: any) {
      setError(e.message ?? 'Error desconocido')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-surface-border shrink-0">
        <div>
          <h2 className="text-base font-bold text-text-primary">Asistente de turno</h2>
          <p className="text-xs text-text-muted">Consejero VGC doubles con IA · Seleccioná los 4 Pokémon activos</p>
        </div>
        <button onClick={() => setShowKey(v => !v)}
          className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${showKey ? 'bg-accent/20 border-accent/40 text-accent' : 'border-surface-border text-text-secondary hover:text-text-primary'}`}>
          🔑 API Key
        </button>
      </div>

      {/* API key bar */}
      {showKey && (
        <div className="px-4 py-2 border-b border-surface-border bg-surface-DEFAULT/40 shrink-0">
          <div className="flex items-center gap-2 max-w-lg">
            <span className="text-[10px] text-text-muted shrink-0">Anthropic API Key</span>
            <input type="password" value={apiKey}
              onChange={e => { setApiKey(e.target.value); localStorage.setItem('anthropic-api-key', e.target.value) }}
              placeholder="sk-ant-..."
              className="flex-1 bg-bg-card border border-surface-border rounded-lg px-3 py-1 text-xs font-mono text-text-primary placeholder-text-muted focus:outline-none focus:border-accent/50"
            />
          </div>
        </div>
      )}

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 py-5 space-y-5">

          {/* My team */}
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

          {/* Divider */}
          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-surface-border" />
            <div className="w-8 h-8 rounded-full border-2 border-surface-border bg-bg-secondary flex items-center justify-center text-text-muted text-sm">⚔</div>
            <div className="flex-1 h-px bg-surface-border" />
          </div>

          {/* Rival team */}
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

          {/* Field summary + action buttons */}
          <div className="flex flex-col items-center gap-3">
            <FieldSummary field={field} />
            <div className="flex gap-3 flex-wrap justify-center">
              <button
                onClick={() => setShowConditions(true)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold transition-all ${
                  fieldActive
                    ? 'bg-accent/20 border-accent/40 text-accent'
                    : 'border-surface-border text-text-secondary hover:text-text-primary hover:border-surface-hover'
                }`}
              >
                ⚙️ Condiciones de batalla{fieldActive ? ' ●' : ''}
              </button>
              <button
                onClick={analyze}
                disabled={loading || !canAnalyze}
                className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-accent text-white font-bold text-sm hover:bg-accent/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-glow"
              >
                {loading
                  ? <><span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" /> Analizando...</>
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

          {/* Error */}
          {error && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3">
              <p className="text-sm text-red-400">{error}</p>
            </div>
          )}

          {/* Advice */}
          {advice && (
            <div className="space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted text-center">Análisis del turno</p>
              <AdvicePanel advice={advice} />
            </div>
          )}

          {!advice && !loading && !error && (
            <div className="flex flex-col items-center justify-center py-10 text-center text-text-muted space-y-2">
              <div className="text-4xl">⚔️</div>
              <p className="text-sm font-medium text-text-secondary">Configurá el campo y analizá el turno</p>
              <p className="text-xs">Solo los 4 Pokémon activos son necesarios — items, naturaleza, EVs y condiciones mejoran el análisis</p>
            </div>
          )}

          <div className="h-4" />
        </div>
      </div>

      {/* Battle Conditions Modal */}
      {showConditions && (
        <BattleConditionsModal
          field={field}
          onChange={setField}
          onClose={() => setShowConditions(false)}
        />
      )}
    </div>
  )
}
