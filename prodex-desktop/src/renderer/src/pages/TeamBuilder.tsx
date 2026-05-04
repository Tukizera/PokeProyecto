import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAppStore, emptySlot } from '@/store/appStore'
import type { SavedTeam } from '@/store/appStore'
import { fetchPokemon, fetchMove, formatPokemonName, getArtworkUrl, getSpriteUrl, fetchPokedex, fetchPokedexByIds } from '@/api/pokeapi'
import { TypeBadge } from '@/components/ui/TypeBadge'
import { TYPE_CHART, ALL_TYPES, TYPE_COLORS, STAT_COLORS, STAT_NAMES } from '@/data/typeColors'
import { REGULATIONS } from '@/data/regulations'
import { VGC_ITEMS, ALL_TYPES_FOR_TERA } from '@/data/vgcItems'
import type { TeamSlot, StatKey, EVSpread } from '@/types/pokemon'
import { STAT_KEYS } from '@/types/pokemon'
import { parseShowdownTeam, scaleEvsToChampions } from '@/utils/showdownParser'
import { FEATURED_TEAMS, type FeaturedTeam } from '@/data/featuredTeams'
import { DEFAULT_SETS, getDefaultSet, type DefaultSet } from '@/data/defaultSets'

// ─── Nature data ────────────────────────────────────────────────────────────

const NATURES: Record<string, { plus?: StatKey; minus?: StatKey }> = {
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

function calcFinalStat(base: number, ev: number, natureMod: number, isHp: boolean): number {
  if (isHp) return base + ev
  return Math.floor((base + ev) * natureMod)
}

function getNatureMod(nature: string, stat: StatKey): number {
  const n = NATURES[nature] ?? {}
  if (n.plus === stat) return 1.1
  if (n.minus === stat) return 0.9
  return 1.0
}

function totalEVs(evs: EVSpread): number {
  return Object.values(evs).reduce((a, b) => a + b, 0)
}

// ─── Type coverage hook (avoids hooks-in-loops) ──────────────────────────────

function useTeamPokemonData(team: TeamSlot[]) {
  const q0 = useQuery({ queryKey: ['pokemon', team[0]?.pokemonId ?? 0], queryFn: () => fetchPokemon(team[0].pokemonId!), staleTime: Infinity, enabled: !!team[0]?.pokemonId })
  const q1 = useQuery({ queryKey: ['pokemon', team[1]?.pokemonId ?? 0], queryFn: () => fetchPokemon(team[1].pokemonId!), staleTime: Infinity, enabled: !!team[1]?.pokemonId })
  const q2 = useQuery({ queryKey: ['pokemon', team[2]?.pokemonId ?? 0], queryFn: () => fetchPokemon(team[2].pokemonId!), staleTime: Infinity, enabled: !!team[2]?.pokemonId })
  const q3 = useQuery({ queryKey: ['pokemon', team[3]?.pokemonId ?? 0], queryFn: () => fetchPokemon(team[3].pokemonId!), staleTime: Infinity, enabled: !!team[3]?.pokemonId })
  const q4 = useQuery({ queryKey: ['pokemon', team[4]?.pokemonId ?? 0], queryFn: () => fetchPokemon(team[4].pokemonId!), staleTime: Infinity, enabled: !!team[4]?.pokemonId })
  const q5 = useQuery({ queryKey: ['pokemon', team[5]?.pokemonId ?? 0], queryFn: () => fetchPokemon(team[5].pokemonId!), staleTime: Infinity, enabled: !!team[5]?.pokemonId })
  return [q0, q1, q2, q3, q4, q5].map(q => q.data).filter(Boolean)
}

// ─── Move picker ─────────────────────────────────────────────────────────────

function MoveBadge({ moveName }: { moveName: string }) {
  const { data: move } = useQuery({
    queryKey: ['move', moveName],
    queryFn: () => fetchMove(moveName),
    staleTime: Infinity,
    enabled: !!moveName,
  })
  const color = move ? (TYPE_COLORS[move.type.name] ?? '#888') : '#333'
  return (
    <span
      className="text-[10px] px-1.5 py-0.5 rounded font-semibold"
      style={{ backgroundColor: `${color}33`, color, border: `1px solid ${color}55` }}
    >
      {move?.type.name ?? '…'}
    </span>
  )
}

function MovePicker({
  pokemonId, currentMoves, onSelect, onClose,
}: {
  pokemonId: number; currentMoves: string[]; onSelect: (move: string) => void; onClose: () => void
}) {
  const [search, setSearch] = useState('')

  const { data: pokemon } = useQuery({
    queryKey: ['pokemon', pokemonId],
    queryFn: () => fetchPokemon(pokemonId),
    staleTime: Infinity,
  })

  const svMoves = useMemo(() => {
    if (!pokemon) return []
    const seen = new Set<string>()
    const result: string[] = []
    for (const m of pokemon.moves) {
      const inSV = m.version_group_details.some(d => d.version_group.name === 'scarlet-violet')
      if (inSV && !seen.has(m.move.name)) {
        seen.add(m.move.name)
        result.push(m.move.name)
      }
    }
    // Fallback: all moves if no SV entries found
    if (result.length === 0) {
      for (const m of pokemon.moves) {
        if (!seen.has(m.move.name)) { seen.add(m.move.name); result.push(m.move.name) }
      }
    }
    return result.sort()
  }, [pokemon])

  const filtered = useMemo(() => {
    if (!search) return svMoves
    const q = search.toLowerCase()
    return svMoves.filter(m => m.includes(q) || formatPokemonName(m).toLowerCase().includes(q))
  }, [svMoves, search])

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between mb-2 shrink-0">
        <span className="text-xs font-semibold text-text-primary">
          Seleccionar movimiento · {svMoves.length} disponibles
        </span>
        <button onClick={onClose} className="text-text-muted hover:text-text-primary text-lg leading-none">×</button>
      </div>
      <input
        autoFocus
        type="text"
        placeholder="Buscar movimiento..."
        value={search}
        onChange={e => setSearch(e.target.value)}
        className="w-full bg-bg-card border border-surface-border rounded-lg px-3 py-1.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent/50 mb-2 shrink-0"
      />
      <div className="flex-1 overflow-y-auto space-y-0.5">
        {filtered.slice(0, 80).map(moveName => {
          const already = currentMoves.includes(moveName)
          return (
            <MoveRow
              key={moveName}
              moveName={moveName}
              already={already}
              onSelect={() => !already && onSelect(moveName)}
            />
          )
        })}
        {filtered.length === 0 && (
          <p className="text-center text-text-muted text-xs py-6">Sin resultados</p>
        )}
      </div>
    </div>
  )
}

function MoveRow({ moveName, already, onSelect }: { moveName: string; already: boolean; onSelect: () => void }) {
  const { data: move } = useQuery({
    queryKey: ['move', moveName],
    queryFn: () => fetchMove(moveName),
    staleTime: Infinity,
  })
  const typeColor = move ? (TYPE_COLORS[move.type.name] ?? '#888') : '#555'
  const catIcon = move?.damage_class.name === 'physical' ? '⚔️'
    : move?.damage_class.name === 'special' ? '✨' : '🔵'

  return (
    <button
      onClick={onSelect}
      disabled={already}
      className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left transition-all ${
        already
          ? 'opacity-30 cursor-not-allowed'
          : 'hover:bg-surface-hover cursor-pointer'
      }`}
    >
      <span className="flex-1 font-medium text-text-primary">{formatPokemonName(moveName)}</span>
      <span className="text-[10px]">{catIcon}</span>
      {move ? (
        <>
          <span className="w-7 text-right text-text-muted">{move.power ?? '—'}</span>
          <span className="w-7 text-right text-text-muted">{move.accuracy ? `${move.accuracy}%` : '—'}</span>
          <span
            className="w-14 text-center text-[10px] font-bold py-0.5 rounded"
            style={{ backgroundColor: `${typeColor}33`, color: typeColor }}
          >
            {move.type.name}
          </span>
        </>
      ) : (
        <span className="w-32 h-3 bg-surface-DEFAULT rounded animate-pulse" />
      )}
    </button>
  )
}

// ─── EV / Stats Editor ────────────────────────────────────────────────────────

const NATURE_STAT_LABELS: Record<string, string> = {
  hp: 'PS', attack: 'Atq', defense: 'Def',
  'special-attack': 'AtE', 'special-defense': 'DeE', speed: 'Vel',
}

function EVEditor({ slot, onChange }: { slot: TeamSlot; onChange: (updated: Partial<TeamSlot>) => void }) {
  const { data: pokemon, isLoading } = useQuery({
    queryKey: ['pokemon', slot.pokemonId],
    queryFn: () => fetchPokemon(slot.pokemonId!),
    staleTime: Infinity,
    enabled: !!slot.pokemonId,
  })

  const nature = slot.nature || 'hardy'
  const safeEvs = slot.evs ?? { hp:0, attack:0, defense:0, 'special-attack':0, 'special-defense':0, speed:0 }
  const usedEVs = totalEVs(safeEvs)
  const remaining = 66 - usedEVs

  function setEV(stat: StatKey, raw: number) {
    const other = usedEVs - safeEvs[stat]
    const clamped = Math.max(0, Math.min(32, Math.min(raw, 66 - other)))
    onChange({ evs: { ...safeEvs, [stat]: clamped } })
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="w-6 h-6 rounded-full border-2 border-accent border-t-transparent animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-5">

      {/* Nature */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-[10px] font-bold uppercase tracking-widest text-text-muted">Naturaleza</label>
          {NATURES[nature]?.plus && (
            <span className="text-xs text-text-muted">
              <span className="text-green-400">+{NATURE_STAT_LABELS[NATURES[nature].plus!]}</span>
              {' / '}
              <span className="text-red-400">-{NATURE_STAT_LABELS[NATURES[nature].minus!]}</span>
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-1">
          {Object.keys(NATURES).map(n => {
            const nat = NATURES[n]
            const isSelected = nature === n
            return (
              <button
                key={n}
                onClick={() => onChange({ nature: n })}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-all ${
                  isSelected ? 'bg-accent text-white' : 'bg-surface-DEFAULT text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                }`}
              >
                {n.charAt(0).toUpperCase() + n.slice(1)}
              </button>
            )
          })}
        </div>
      </div>

      {/* Tera Type */}
      <div>
        <label className="text-[10px] font-bold uppercase tracking-widest text-text-muted block mb-1.5">Tera Tipo</label>
        <div className="flex flex-wrap gap-1">
          {ALL_TYPES_FOR_TERA.map(t => {
            const color = TYPE_COLORS[t] ?? '#888'
            const isSelected = slot.teraType === t
            return (
              <button key={t} onClick={() => onChange({ teraType: isSelected ? '' : t })}
                className="px-2 py-0.5 rounded-full text-[10px] font-semibold transition-all"
                style={{ backgroundColor: isSelected ? color : `${color}22`, color: isSelected ? '#fff' : color, border: `1px solid ${color}55` }}>
                {t}
              </button>
            )
          })}
        </div>
      </div>

      {/* Stats table */}
      <div>
        {/* EV bar */}
        <div className="flex items-center gap-3 mb-3">
          <label className="text-[10px] font-bold uppercase tracking-widest text-text-muted shrink-0">EVs</label>
          <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${Math.min((usedEVs / 66) * 100, 100)}%`,
                backgroundColor: remaining < 0 ? '#f87171' : remaining === 0 ? '#7c6aff' : '#78C850',
              }}
            />
          </div>
          <span className={`text-xs font-mono font-bold shrink-0 w-16 text-right ${remaining < 0 ? 'text-red-400' : remaining === 0 ? 'text-accent' : 'text-text-secondary'}`}>
            {usedEVs} / 66
          </span>
        </div>

        {/* Column headers */}
        <div className="grid grid-cols-[80px_44px_1fr_52px_52px] gap-x-2 mb-1 px-1">
          <span className="text-[9px] font-bold uppercase tracking-widest text-text-muted text-right">Stat</span>
          <span className="text-[9px] font-bold uppercase tracking-widest text-text-muted text-center">Base</span>
          <span className="text-[9px] font-bold uppercase tracking-widest text-text-muted text-center">EVs</span>
          <span className="text-[9px] font-bold uppercase tracking-widest text-text-muted text-center">EV</span>
          <span className="text-[9px] font-bold uppercase tracking-widest text-text-muted text-center">Final</span>
        </div>

        <div className="space-y-1.5">
          {STAT_KEYS.map(stat => {
            const base = pokemon?.stats.find(s => s.stat.name === stat)?.base_stat ?? 0
            const ev   = safeEvs[stat]
            const natMod = getNatureMod(nature, stat)
            const final  = pokemon ? calcFinalStat(base, ev, natMod, stat === 'hp') : null
            const color  = STAT_COLORS[stat] ?? '#aaa'
            const isPlus  = NATURES[nature]?.plus  === stat
            const isMinus = NATURES[nature]?.minus === stat
            const maxStat = stat === 'hp' ? 255 + 32 : 255 + 32
            const barPct  = final ? Math.min((final / maxStat) * 100, 100) : 0

            return (
              <div key={stat} className="grid grid-cols-[80px_44px_1fr_52px_52px] gap-x-2 items-center">

                {/* Stat name */}
                <span className={`text-right text-xs font-semibold ${isPlus ? 'text-green-400' : isMinus ? 'text-red-400' : 'text-text-secondary'}`}>
                  {STAT_NAMES[stat]}
                  {isPlus && <span className="ml-0.5 text-[9px]">▲</span>}
                  {isMinus && <span className="ml-0.5 text-[9px]">▼</span>}
                </span>

                {/* Base stat */}
                <span className="text-center text-xs font-mono text-text-muted">{base}</span>

                {/* EV bar + slider */}
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1 h-4 flex items-center">
                    <div className="absolute inset-0 rounded bg-white/5" />
                    <div className="absolute left-0 top-0 bottom-0 rounded" style={{ width: `${(ev / 32) * 100}%`, backgroundColor: `${color}55` }} />
                    <input
                      type="range" min={0} max={32} step={1} value={ev}
                      onChange={e => setEV(stat, parseInt(e.target.value))}
                      className="relative w-full h-full opacity-0 cursor-pointer z-10"
                    />
                  </div>
                </div>

                {/* EV number input */}
                <input
                  type="number" min={0} max={32} value={ev}
                  onChange={e => setEV(stat, parseInt(e.target.value) || 0)}
                  className="text-center text-xs font-mono bg-bg-card border border-surface-border rounded px-1 py-1 text-text-primary focus:outline-none focus:border-accent/50 w-full"
                />

                {/* Final stat */}
                <div className="flex items-center gap-1">
                  <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${barPct}%`, backgroundColor: color }} />
                  </div>
                  <span className={`text-xs font-bold w-8 text-right shrink-0 ${isPlus ? 'text-green-400' : isMinus ? 'text-red-400' : 'text-text-primary'}`}>
                    {final ?? '—'}
                  </span>
                </div>

              </div>
            )
          })}
        </div>

        <div className="flex items-center mt-3 pt-3 border-t border-surface-border">
          <button
            onClick={() => onChange({ evs: { hp:0, attack:0, defense:0, 'special-attack':0, 'special-defense':0, speed:0 } })}
            className="text-[10px] text-text-muted hover:text-red-400 transition-colors"
          >
            Reiniciar EVs
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Item / Ability Selector ──────────────────────────────────────────────────

function ItemAbilityEditor({ slot, onChange }: { slot: TeamSlot; onChange: (updated: Partial<TeamSlot>) => void }) {
  const { data: pokemon } = useQuery({
    queryKey: ['pokemon', slot.pokemonId],
    queryFn: () => fetchPokemon(slot.pokemonId!),
    staleTime: Infinity,
    enabled: !!slot.pokemonId,
  })
  const [itemSearch, setItemSearch] = useState('')

  const filteredItems = useMemo(() => {
    if (!itemSearch) return VGC_ITEMS
    const q = itemSearch.toLowerCase()
    return VGC_ITEMS.filter(i => i.name.toLowerCase().includes(q) || i.slug.includes(q) || i.category.toLowerCase().includes(q))
  }, [itemSearch])

  const categories = [...new Set(filteredItems.map(i => i.category))]

  return (
    <div className="space-y-5">
      {/* Ability */}
      <div>
        <label className="text-[10px] font-bold uppercase tracking-widest text-text-muted block mb-2">Habilidad</label>
        <div className="flex flex-col gap-1.5">
          {pokemon?.abilities.map(a => (
            <button
              key={a.ability.name}
              onClick={() => onChange({ ability: a.ability.name })}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm text-left transition-all ${
                slot.ability === a.ability.name
                  ? 'bg-accent/20 border border-accent/40 text-accent'
                  : 'bg-bg-card border border-surface-border text-text-primary hover:border-accent/30'
              }`}
            >
              <span className="flex-1 font-medium">{formatPokemonName(a.ability.name)}</span>
              {a.is_hidden && (
                <span className="text-[10px] bg-yellow-500/20 text-yellow-400 px-1.5 py-0.5 rounded-full">Oculta</span>
              )}
              {slot.ability === a.ability.name && <span className="text-accent">✓</span>}
            </button>
          ))}
        </div>
      </div>

      {/* Item */}
      <div>
        <label className="text-[10px] font-bold uppercase tracking-widest text-text-muted block mb-2">Objeto</label>
        {slot.item && (
          <div className="flex items-center justify-between bg-accent/10 border border-accent/30 rounded-xl px-3 py-2 mb-2">
            <span className="text-sm font-semibold text-accent">
              {VGC_ITEMS.find(i => i.slug === slot.item)?.name ?? formatPokemonName(slot.item)}
            </span>
            <button onClick={() => onChange({ item: '' })} className="text-text-muted hover:text-red-400 text-xs">Quitar</button>
          </div>
        )}
        <input
          type="text"
          placeholder="Buscar objeto..."
          value={itemSearch}
          onChange={e => setItemSearch(e.target.value)}
          className="w-full bg-bg-card border border-surface-border rounded-lg px-3 py-1.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent/50 mb-2"
        />
        <div className="max-h-64 overflow-y-auto space-y-2">
          {categories.map(cat => (
            <div key={cat}>
              <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-1 px-1">{cat}</p>
              <div className="flex flex-wrap gap-1">
                {filteredItems.filter(i => i.category === cat).map(item => (
                  <button
                    key={item.slug}
                    onClick={() => onChange({ item: item.slug })}
                    className={`text-xs px-2 py-1 rounded-lg transition-all ${
                      slot.item === item.slug
                        ? 'bg-accent text-white'
                        : 'bg-surface-DEFAULT text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                    }`}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── Slot Editor (right panel when slot is filled) ────────────────────────────

type EditorTab = 'moves' | 'evs' | 'item'

function SlotEditor({ slot, slotIndex, setTeamSlot }: {
  slot: TeamSlot; slotIndex: number; setTeamSlot: (index: number, slot: TeamSlot) => void
}) {
  const [tab, setTab] = useState<EditorTab>('moves')
  const [movePicking, setMovePicking] = useState<number | null>(null) // 0-3

  const { data: pokemon } = useQuery({
    queryKey: ['pokemon', slot.pokemonId],
    queryFn: () => fetchPokemon(slot.pokemonId!),
    staleTime: Infinity,
    enabled: !!slot.pokemonId,
  })

  function update(partial: Partial<TeamSlot>) {
    setTeamSlot(slotIndex, { ...slot, ...partial })
  }

  function setMove(moveIndex: number, moveName: string) {
    const moves = [...slot.moves] as [string, string, string, string]
    moves[moveIndex] = moveName
    update({ moves })
    setMovePicking(null)
  }

  function clearMove(moveIndex: number) {
    const moves = [...slot.moves] as [string, string, string, string]
    moves[moveIndex] = ''
    update({ moves })
  }

  if (!pokemon) return <div className="flex items-center justify-center h-full"><div className="w-6 h-6 rounded-full border-2 border-accent border-t-transparent animate-spin" /></div>

  const firstType = pokemon.types[0]?.type.name ?? 'normal'

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Pokémon header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-surface-border shrink-0">
        <img
          src={getArtworkUrl(pokemon.id)}
          alt={pokemon.name}
          className="w-12 h-12 object-contain"
          onError={e => { (e.target as HTMLImageElement).src = getSpriteUrl(pokemon.id) }}
        />
        <div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-text-primary">{formatPokemonName(pokemon.name)}</span>
            {pokemon.types.map(t => <TypeBadge key={t.type.name} type={t.type.name} size="sm" />)}
          </div>
          <div className="text-xs text-text-muted mt-0.5">
            {slot.ability ? formatPokemonName(slot.ability) : 'Sin habilidad'} ·{' '}
            {slot.item ? (VGC_ITEMS.find(i => i.slug === slot.item)?.name ?? formatPokemonName(slot.item)) : 'Sin objeto'} ·{' '}
            {slot.nature.charAt(0).toUpperCase() + slot.nature.slice(1)}{' '}
            {slot.teraType ? `· Tera: ${slot.teraType}` : ''}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-surface-border px-4 shrink-0">
        {([['moves', 'Movimientos'], ['evs', 'EVs / Naturaleza'], ['item', 'Objeto / Hab.']] as [EditorTab, string][]).map(([t, label]) => (
          <button
            key={t}
            onClick={() => { setTab(t); setMovePicking(null) }}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
              tab === t ? 'border-accent text-accent' : 'border-transparent text-text-secondary hover:text-text-primary'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto p-4">
        {tab === 'moves' && (
          movePicking !== null ? (
            <MovePicker
              pokemonId={slot.pokemonId!}
              currentMoves={slot.moves.filter(Boolean)}
              onSelect={m => setMove(movePicking, m)}
              onClose={() => setMovePicking(null)}
            />
          ) : (
            <div className="space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-3">4 Movimientos</p>
              {slot.moves.map((moveName, i) => (
                <MoveSlotButton
                  key={i}
                  index={i}
                  moveName={moveName}
                  onPick={() => setMovePicking(i)}
                  onClear={() => clearMove(i)}
                />
              ))}
            </div>
          )
        )}
        {tab === 'evs' && <EVEditor slot={slot} onChange={update} />}
        {tab === 'item' && <ItemAbilityEditor slot={slot} onChange={update} />}
      </div>
    </div>
  )
}

function MoveSlotButton({ index, moveName, onPick, onClear }: {
  index: number; moveName: string; onPick: () => void; onClear: () => void
}) {
  const { data: move } = useQuery({
    queryKey: ['move', moveName],
    queryFn: () => fetchMove(moveName),
    staleTime: Infinity,
    enabled: !!moveName,
  })

  const typeColor = move ? (TYPE_COLORS[move.type.name] ?? '#888') : '#444'
  const catIcon = move?.damage_class.name === 'physical' ? '⚔️'
    : move?.damage_class.name === 'special' ? '✨' : '🔵'

  return (
    <div className="flex items-center gap-2 group">
      <button
        onClick={onPick}
        className={`flex-1 flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-all text-left ${
          moveName
            ? 'border-surface-border bg-bg-card hover:border-accent/30'
            : 'border-dashed border-surface-border bg-bg-card/50 hover:border-accent/50 hover:bg-bg-card'
        }`}
        style={moveName ? { borderLeftColor: typeColor, borderLeftWidth: 3 } : {}}
      >
        <span className="w-5 text-center text-text-muted text-xs shrink-0">{index + 1}</span>
        {moveName ? (
          <>
            <span className="flex-1 text-sm font-medium text-text-primary">{formatPokemonName(moveName)}</span>
            <span className="text-xs">{catIcon}</span>
            <span className="text-xs text-text-muted">{move?.power ?? '—'}</span>
            <span
              className="text-[10px] px-1.5 py-0.5 rounded font-bold"
              style={{ backgroundColor: `${typeColor}33`, color: typeColor }}
            >
              {move?.type.name ?? ''}
            </span>
          </>
        ) : (
          <span className="text-xs text-text-muted">Toca para seleccionar movimiento...</span>
        )}
      </button>
      {moveName && (
        <button
          onClick={onClear}
          className="opacity-0 group-hover:opacity-100 w-6 h-6 rounded flex items-center justify-center text-text-muted hover:text-red-400 transition-all"
        >
          ×
        </button>
      )}
    </div>
  )
}

// ─── Team slot card ──────────────────────────────────────────────────────────

function SlotCard({ slot, index, isActive, onClick }: {
  slot: TeamSlot; index: number; isActive: boolean; onClick: () => void
}) {
  const { data: pokemon } = useQuery({
    queryKey: ['pokemon', slot.pokemonId],
    queryFn: () => fetchPokemon(slot.pokemonId!),
    staleTime: Infinity,
    enabled: !!slot.pokemonId,
  })
  const filledMoves = slot.moves.filter(Boolean).length

  return (
    <button
      onClick={onClick}
      className={`relative flex flex-col items-center gap-1 p-2.5 rounded-2xl border transition-all ${
        isActive
          ? 'border-accent/60 bg-accent/10 shadow-glow'
          : slot.pokemonId
          ? 'border-surface-border bg-bg-card hover:border-accent/30'
          : 'border-dashed border-surface-border bg-bg-card/40 hover:border-accent/30'
      }`}
    >
      {slot.pokemonId && pokemon ? (
        <>
          <img src={getArtworkUrl(pokemon.id)} alt={pokemon.name} className="w-14 h-14 object-contain"
            onError={e => { (e.target as HTMLImageElement).src = getSpriteUrl(pokemon.id) }} />
          <span className="text-[10px] font-medium text-text-primary leading-tight text-center">{formatPokemonName(pokemon.name)}</span>
          <div className="flex gap-0.5">
            {pokemon.types.map(t => <TypeBadge key={t.type.name} type={t.type.name} size="sm" />)}
          </div>
          <div className="flex gap-0.5 mt-0.5">
            {[0,1,2,3].map(i => (
              <div key={i} className={`w-2 h-2 rounded-full ${slot.moves[i] ? 'bg-accent' : 'bg-surface-DEFAULT'}`} />
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="w-14 h-14 rounded-full border-2 border-dashed border-surface-border flex items-center justify-center">
            <span className="text-xl text-text-muted">+</span>
          </div>
          <span className="text-[10px] text-text-muted">Slot {index + 1}</span>
        </>
      )}
    </button>
  )
}

// ─── Pokemon picker ──────────────────────────────────────────────────────────

function PokemonPicker({ onSelect, onSelectDefault, regulationId }: {
  onSelect: (id: number, name: string) => void
  onSelectDefault?: (id: number, name: string, set: DefaultSet) => void
  regulationId: string
}) {
  const [search, setSearch] = useState('')
  const regulation = REGULATIONS.find(r => r.id === regulationId)!
  const { data: entries = [], isLoading } = useQuery({
    queryKey: regulation.allowedNationalIds
      ? ['pokedex-ids', regulation.id]
      : ['pokedex', ...(regulation.pokedexSlugs ?? [])],
    queryFn: async () => {
      if (regulation.allowedNationalIds) {
        return fetchPokedexByIds(regulation.allowedNationalIds)
      }
      const bannedSet = new Set(regulation.bannedSpecies ?? [])
      const slugs = regulation.pokedexSlugs ?? []
      const results = await Promise.all(slugs.map(slug => fetchPokedex(slug)))
      const seen = new Set<number>()
      const merged: { name: string; nationalId: number }[] = []
      for (const list of results)
        for (const entry of list)
          if (!seen.has(entry.nationalId) && !bannedSet.has(entry.name)) {
            seen.add(entry.nationalId); merged.push(entry)
          }
      return merged.sort((a, b) => a.nationalId - b.nationalId)
    },
    staleTime: 1000 * 60 * 60,
  })

  const filtered = entries.filter(e =>
    !search || e.name.includes(search.toLowerCase()) || formatPokemonName(e.name).toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="flex flex-col h-full">
      <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">Elegir Pokémon</p>
      <input
        autoFocus
        type="text"
        placeholder="Buscar Pokémon..."
        value={search}
        onChange={e => setSearch(e.target.value)}
        className="w-full bg-bg-card border border-surface-border rounded-xl px-3 py-2 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent/50 mb-3 shrink-0"
      />
      {onSelectDefault && (
        <p className="text-[10px] text-text-muted mb-1.5 shrink-0">
          Clic → solo Pokémon · <span className="text-yellow-400 font-semibold">⚡</span> → Pokémon + set por defecto
        </p>
      )}
      {isLoading ? (
        <div className="text-center py-8 text-text-muted text-sm">Cargando...</div>
      ) : (
        <div className="overflow-y-auto flex-1 grid grid-cols-4 gap-1.5">
          {filtered.slice(0, 160).map(entry => {
            const defaultSet = getDefaultSet(entry.name)
            return (
              <div key={entry.nationalId} className="relative group">
                <button
                  onClick={() => onSelect(entry.nationalId, entry.name)}
                  className="w-full flex flex-col items-center gap-0.5 p-1.5 rounded-xl hover:bg-surface-hover transition-colors"
                >
                  <img src={getSpriteUrl(entry.nationalId)} alt={entry.name} className="w-10 h-10 object-contain" />
                  <span className="text-[9px] text-text-secondary text-center leading-tight">{formatPokemonName(entry.name)}</span>
                </button>
                {defaultSet && onSelectDefault && (
                  <button
                    onClick={e => { e.stopPropagation(); onSelectDefault(entry.nationalId, entry.name, defaultSet) }}
                    title={`Set por defecto: ${defaultSet.label}`}
                    className="absolute top-0.5 right-0.5 w-5 h-5 bg-yellow-500 hover:bg-yellow-400 rounded-full text-[10px] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-md z-10 leading-none"
                  >
                    ⚡
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── Type Coverage ────────────────────────────────────────────────────────────

function TypeCoverage({ team }: { team: TeamSlot[] }) {
  const teamData = useTeamPokemonData(team)

  const offensiveCoverage = ALL_TYPES.map(type => {
    const bestMult = teamData.reduce((best, pokemon) => {
      const pokemonTypes = pokemon!.types.map(t => t.type.name)
      const mult = pokemonTypes.reduce((m, pType) => Math.max(m, TYPE_CHART[pType]?.[type] ?? 1), 0)
      return Math.max(best, mult)
    }, 0)
    return { type, mult: bestMult }
  })

  const defensiveWeaknesses = ALL_TYPES.map(attackType => {
    const weakCount = teamData.filter(pokemon => {
      const defTypes = pokemon!.types.map(t => t.type.name)
      let mult = 1
      for (const dt of defTypes) mult *= TYPE_CHART[attackType]?.[dt] ?? 1
      return mult > 1
    }).length
    return { type: attackType, count: weakCount }
  }).filter(x => x.count > 0).sort((a, b) => b.count - a.count)

  if (teamData.length === 0) return <p className="text-text-muted text-sm text-center py-8">Añade Pokémon para ver el análisis</p>

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">Cobertura ofensiva</p>
        <div className="flex flex-wrap gap-1.5">
          {offensiveCoverage.map(({ type, mult }) => (
            <div key={type} className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs"
              style={{ backgroundColor: mult >= 2 ? `${TYPE_COLORS[type]}33` : 'rgba(255,255,255,0.04)', border: `1px solid ${mult >= 2 ? TYPE_COLORS[type] + '55' : 'rgba(255,255,255,0.06)'}`, opacity: mult === 0 ? 0.4 : 1 }}>
              <span style={{ color: mult >= 2 ? TYPE_COLORS[type] : '#888', fontWeight: 600 }}>{type}</span>
              {mult >= 2 && <span className="text-[10px] opacity-70">×{mult}</span>}
            </div>
          ))}
        </div>
      </div>
      {defensiveWeaknesses.length > 0 && (
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">Debilidades del equipo</p>
          <div className="flex flex-wrap gap-1.5">
            {defensiveWeaknesses.map(({ type, count }) => (
              <div key={type} className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs"
                style={{ backgroundColor: `${TYPE_COLORS[type]}33`, border: `1px solid ${TYPE_COLORS[type]}55` }}>
                <span style={{ color: TYPE_COLORS[type], fontWeight: 600 }}>{type}</span>
                <span className="bg-black/30 rounded-full w-4 h-4 flex items-center justify-center text-[10px] font-bold text-white">{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Saved Teams ─────────────────────────────────────────────────────────────

function SavedTeamRow({ saved, onLoad, onDelete }: {
  saved: SavedTeam; onLoad: () => void; onDelete: () => void
}) {
  return (
    <div className="flex items-center gap-3 p-3 bg-bg-card border border-surface-border rounded-xl hover:border-accent/30 transition-colors group">
      <div className="flex gap-0.5 shrink-0">
        {saved.slots.map((slot, i) =>
          slot.pokemonId ? (
            <img key={i} src={getSpriteUrl(slot.pokemonId)} alt={slot.pokemonName ?? ''} className="w-8 h-8 object-contain" />
          ) : (
            <div key={i} className="w-8 h-8 rounded-full bg-surface-DEFAULT border border-dashed border-surface-border/50" />
          )
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-text-primary truncate">{saved.name}</p>
        <p className="text-[10px] text-text-muted">
          {saved.slots.filter(s => s.pokemonId).length}/6 · {new Date(saved.createdAt).toLocaleDateString('es-AR')}
        </p>
      </div>
      <div className="flex gap-1.5 shrink-0">
        <button
          onClick={onLoad}
          className="text-xs px-2.5 py-1 rounded-lg bg-accent/15 text-accent hover:bg-accent/25 transition-colors font-semibold"
        >
          Cargar
        </button>
        <button
          onClick={onDelete}
          className="text-xs px-2 py-1 rounded-lg text-text-muted hover:text-red-400 hover:bg-red-500/10 transition-colors"
        >
          ×
        </button>
      </div>
    </div>
  )
}

function SavedTeamsPanel({ currentSlots, mode, onLoad }: {
  currentSlots: TeamSlot[]; mode: 'own' | 'rival'; onLoad: () => void
}) {
  const { savedTeams, saveTeam, deleteSavedTeam, loadTeam, loadRivalTeam } = useAppStore()
  const [name, setName] = useState('')

  function handleSave() {
    const trimmed = name.trim()
    if (!trimmed) return
    saveTeam(trimmed, currentSlots)
    setName('')
  }

  function handleLoad(saved: SavedTeam) {
    if (mode === 'own') loadTeam(saved.slots)
    else loadRivalTeam(saved.slots)
    onLoad()
  }

  return (
    <div className="flex flex-col h-full overflow-hidden p-4">
      <div className="shrink-0">
        <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">Guardar equipo actual</p>
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Nombre del equipo..."
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSave()}
            className="flex-1 bg-bg-card border border-surface-border rounded-lg px-3 py-1.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent/50"
          />
          <button
            onClick={handleSave}
            disabled={!name.trim()}
            className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold disabled:opacity-40 hover:bg-accent/90 transition-colors"
          >
            Guardar
          </button>
        </div>
      </div>

      <div className="mt-5 flex-1 overflow-y-auto">
        <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">
          Equipos guardados · {savedTeams.length}
        </p>
        {savedTeams.length === 0 ? (
          <p className="text-center text-text-muted text-sm py-10">No hay equipos guardados</p>
        ) : (
          <div className="space-y-2">
            {[...savedTeams].reverse().map(saved => (
              <SavedTeamRow
                key={saved.id}
                saved={saved}
                onLoad={() => handleLoad(saved)}
                onDelete={() => deleteSavedTeam(saved.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Showdown Import ──────────────────────────────────────────────────────────

type ImportStatus = { species: string; state: 'loading' | 'ok' | 'error'; message?: string }

function ImportPanel({ setTeamSlot, onDone }: {
  setTeamSlot: (index: number, slot: TeamSlot) => void
  onDone: () => void
}) {
  const [text, setText] = useState('')
  const [statuses, setStatuses] = useState<ImportStatus[]>([])
  const [running, setRunning] = useState(false)

  async function handleImport() {
    const parsed = parseShowdownTeam(text)
    if (!parsed.length) return

    setRunning(true)
    const initial: ImportStatus[] = parsed.map(p => ({ species: p.species, state: 'loading' }))
    setStatuses(initial)

    const slots: (TeamSlot | null)[] = Array(parsed.length).fill(null)

    await Promise.all(parsed.map(async (p, i) => {
      const slugsToTry = [p.slug, ...p.slugFallbacks]
      let pokemon = null
      let foundSlug = ''

      for (const slug of slugsToTry) {
        try {
          pokemon = await fetchPokemon(slug)
          foundSlug = slug
          break
        } catch {
          // try next
        }
      }

      if (!pokemon) {
        setStatuses(prev => prev.map((s, idx) => idx === i ? { ...s, state: 'error', message: 'No encontrado en PokéAPI' } : s))
        return
      }

      const scaledEvs = scaleEvsToChampions(p.evs)
      const matchedItem = VGC_ITEMS.find(item => item.slug === p.item)?.slug ?? ''
      const matchedAbility = pokemon.abilities.find(a => a.ability.name === p.ability)?.ability.name
        ?? pokemon.abilities[0]?.ability.name ?? ''

      slots[i] = {
        pokemonId: pokemon.id,
        pokemonName: pokemon.name,
        moves: p.moves,
        evs: scaledEvs,
        nature: p.nature || 'hardy',
        ability: matchedAbility,
        item: matchedItem,
        teraType: p.teraType || '',
      }

      setStatuses(prev => prev.map((s, idx) => idx === i ? { ...s, state: 'ok' } : s))
    }))

    let slotIndex = 0
    for (const slot of slots) {
      if (slot && slotIndex < 6) {
        setTeamSlot(slotIndex, slot)
        slotIndex++
      }
    }

    setRunning(false)
    if (slots.every(s => s !== null)) {
      setTimeout(onDone, 800)
    }
  }

  const parsed = useMemo(() => {
    try { return parseShowdownTeam(text) } catch { return [] }
  }, [text])

  return (
    <div className="flex flex-col h-full overflow-hidden p-4">
      <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">
        Importar desde Pokémon Showdown
      </p>
      <p className="text-xs text-text-muted mb-3">
        Pegá el texto exportado de Showdown. Los EVs se escalan automáticamente al formato Champions (máx 32/stat, 66 total).
      </p>
      <textarea
        value={text}
        onChange={e => { setText(e.target.value); setStatuses([]) }}
        placeholder={"Bibarel @ Sitrus Berry\nAbility: Simple\nEVs: 252 HP / 252 Def / 4 SpD\nBold Nature\nTera Type: Normal\n- Amnesia\n- Stockpile\n- ..."}
        className="flex-1 bg-bg-card border border-surface-border rounded-xl px-3 py-2.5 text-xs text-text-primary placeholder-text-muted font-mono focus:outline-none focus:border-accent/50 resize-none mb-3 min-h-[180px]"
      />
      <div className="flex items-center gap-3 shrink-0">
        <button
          onClick={handleImport}
          disabled={running || parsed.length === 0}
          className="px-4 py-2 rounded-lg bg-accent text-white text-sm font-semibold disabled:opacity-40 hover:bg-accent/90 transition-colors"
        >
          {running ? 'Importando...' : `Importar ${parsed.length > 0 ? `(${parsed.length} Pokémon)` : ''}`}
        </button>
        {statuses.length > 0 && (
          <span className="text-xs text-text-muted">
            {statuses.filter(s => s.state === 'ok').length}/{statuses.length} importados
          </span>
        )}
      </div>
      {statuses.length > 0 && (
        <div className="mt-3 space-y-1.5 overflow-y-auto">
          {statuses.map((s, i) => (
            <div key={i} className="flex items-center gap-2 text-xs">
              {s.state === 'loading' && <div className="w-3 h-3 rounded-full border border-accent border-t-transparent animate-spin shrink-0" />}
              {s.state === 'ok' && <span className="text-green-400 shrink-0">✓</span>}
              {s.state === 'error' && <span className="text-red-400 shrink-0">✗</span>}
              <span className={s.state === 'ok' ? 'text-text-primary' : s.state === 'error' ? 'text-red-400' : 'text-text-muted'}>
                {s.species}
              </span>
              {s.message && <span className="text-text-muted">— {s.message}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Featured Teams (torneos reales) ─────────────────────────────────────────

function FeaturedSprite({ slug }: { slug: string }) {
  const { data: pokemon } = useQuery({
    queryKey: ['pokemon', slug],
    queryFn: () => fetchPokemon(slug),
    staleTime: Infinity,
    retry: 1,
  })
  if (!pokemon) {
    return <div className="w-8 h-8 rounded-full bg-surface-DEFAULT animate-pulse shrink-0" />
  }
  return (
    <img
      src={getSpriteUrl(pokemon.id)}
      alt={slug}
      className="w-8 h-8 object-contain shrink-0"
      onError={e => { (e.target as HTMLImageElement).style.opacity = '0.3' }}
    />
  )
}

const ARCHETYPE_COLORS: Record<string, string> = {
  Sun: '#f97316', Rain: '#3b82f6', Sand: '#a16207', Snow: '#93c5fd',
  'Trick Room': '#a855f7', Tailwind: '#06b6d4', Offense: '#ef4444',
  Balance: '#10b981', Hybrid: '#8b5cf6',
}

type LoadStatus = 'idle' | 'loading' | 'done' | 'error'

function FeaturedTeamsPanel({ mode, onLoad }: { mode: 'own' | 'rival'; onLoad: () => void }) {
  const { setTeamSlot, setRivalTeamSlot } = useAppStore()
  const setSlot = mode === 'own' ? setTeamSlot : setRivalTeamSlot

  const [filter, setFilter] = useState('')
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [loadedId, setLoadedId] = useState<string | null>(null)

  const filtered = FEATURED_TEAMS.filter(t => {
    if (!filter) return true
    const q = filter.toLowerCase()
    return (
      t.player.toLowerCase().includes(q) ||
      t.handle.toLowerCase().includes(q) ||
      t.archetype.toLowerCase().includes(q) ||
      t.pokemon.some(p => p.includes(q))
    )
  })

  async function handleLoad(team: FeaturedTeam) {
    setLoadingId(team.id)
    const results = await Promise.allSettled(team.pokemon.map(slug => fetchPokemon(slug)))
    results.forEach((result, i) => {
      if (result.status === 'fulfilled') {
        const pk = result.value
        setSlot(i, {
          pokemonId: pk.id,
          pokemonName: pk.name,
          moves: ['', '', '', ''],
          ability: pk.abilities[0]?.ability.name ?? '',
          item: '',
          nature: 'hardy',
          teraType: '',
          evs: { hp: 0, attack: 0, defense: 0, 'special-attack': 0, 'special-defense': 0, speed: 0 },
        })
      }
    })
    setLoadingId(null)
    setLoadedId(team.id)
    setTimeout(onLoad, 600)
  }

  return (
    <div className="flex flex-col h-full overflow-hidden p-4">
      <div className="shrink-0 mb-3">
        <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-1">
          Equipos Destacados · Reg M-A · Victory Road + Pikalytics
        </p>
        <p className="text-xs text-text-muted mb-3">
          Equipos reales de torneo. Se cargan sin sets — usá ⚡ en el selector de Pokémon para aplicar el set por defecto.
        </p>
        <input
          type="text"
          placeholder="Buscar jugador, arquetipo o Pokémon..."
          value={filter}
          onChange={e => setFilter(e.target.value)}
          className="w-full bg-bg-card border border-surface-border rounded-lg px-3 py-1.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent/50"
        />
      </div>

      <div className="flex-1 overflow-y-auto space-y-2">
        {filtered.length === 0 && (
          <p className="text-center text-text-muted text-sm py-10">Sin resultados</p>
        )}
        {filtered.map(team => {
          const archetypeKey = team.archetype.split(' / ')[0]
          const color = ARCHETYPE_COLORS[archetypeKey] ?? '#888'
          const isLoading = loadingId === team.id
          const isDone = loadedId === team.id

          return (
            <div
              key={team.id}
              className="flex items-center gap-3 p-3 bg-bg-card border border-surface-border rounded-xl hover:border-accent/30 transition-colors"
            >
              {/* Sprites */}
              <div className="flex gap-0.5 shrink-0">
                {team.pokemon.map((slug, i) => (
                  <FeaturedSprite key={i} slug={slug} />
                ))}
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-sm font-semibold text-text-primary truncate">{team.player}</span>
                  <span
                    className="text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0"
                    style={{ backgroundColor: `${color}22`, color, border: `1px solid ${color}44` }}
                  >
                    {team.archetype}
                  </span>
                </div>
                <p className="text-[10px] text-text-muted truncate">{team.countryFlag} {team.handle} · {team.source}</p>
              </div>

              {/* Load button */}
              <button
                onClick={() => handleLoad(team)}
                disabled={loadingId !== null}
                className={`text-xs px-2.5 py-1 rounded-lg transition-colors font-semibold shrink-0 ${
                  isDone
                    ? 'bg-green-500/15 text-green-400'
                    : 'bg-accent/15 text-accent hover:bg-accent/25 disabled:opacity-40'
                }`}
              >
                {isLoading ? '…' : isDone ? '✓' : 'Cargar'}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export function TeamBuilder({ mode = 'own' }: { mode?: 'own' | 'rival' }) {
  const store = useAppStore()
  const team           = mode === 'own' ? store.team            : store.rivalTeam
  const setTeamSlot    = mode === 'own' ? store.setTeamSlot     : store.setRivalTeamSlot
  const clearTeam      = mode === 'own' ? store.clearTeam       : store.clearRivalTeam
  const activeTeamSlot = mode === 'own' ? store.activeTeamSlot  : store.activeRivalTeamSlot
  const setActiveTeamSlot = mode === 'own' ? store.setActiveTeamSlot : store.setActiveRivalTeamSlot
  const { selectedRegulationId } = store
  const [picking, setPicking] = useState(false)
  const [rightTab, setRightTab] = useState<'edit' | 'coverage' | 'saved' | 'import' | 'featured'>('edit')

  function handleSelectPokemon(id: number, name: string) {
    setTeamSlot(activeTeamSlot, { ...team[activeTeamSlot], pokemonId: id, pokemonName: name })
    setPicking(false)
  }

  function handleSelectWithDefault(id: number, name: string, defaultSet: DefaultSet) {
    setTeamSlot(activeTeamSlot, {
      pokemonId: id,
      pokemonName: name,
      moves: defaultSet.moves,
      ability: defaultSet.ability,
      item: defaultSet.item,
      nature: defaultSet.nature,
      teraType: defaultSet.teraType,
      evs: defaultSet.evs,
    })
    setPicking(false)
  }

  function handleRemoveSlot(index: number) {
    setTeamSlot(index, emptySlot())
  }

  const [applyFeedback, setApplyFeedback] = useState<number | null>(null)

  function handleApplyAllDefaultSets() {
    let count = 0
    team.forEach((slot, i) => {
      if (!slot.pokemonId || !slot.pokemonName) return
      const ds = getDefaultSet(slot.pokemonName)
      if (!ds) return
      setTeamSlot(i, { ...slot, moves: ds.moves, ability: ds.ability, item: ds.item, nature: ds.nature, teraType: ds.teraType, evs: ds.evs })
      count++
    })
    setApplyFeedback(count)
    setTimeout(() => setApplyFeedback(null), 2500)
  }

  const availableDefaultSets = useMemo(
    () => team.filter(s => s.pokemonId && s.pokemonName && getDefaultSet(s.pokemonName)).length,
    [team]
  )

  const currentSlot = team[activeTeamSlot]

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-surface-border shrink-0">
        <div>
          <h2 className="text-base font-bold text-text-primary">
            {mode === 'rival' ? 'Equipo Rival' : 'Constructor de Equipo'}
          </h2>
          <p className="text-xs text-text-muted">VGC · 6 Pokémon · EVs + Movimientos + Objetos</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setRightTab(rightTab === 'featured' ? 'edit' : 'featured')}
            className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
              rightTab === 'featured'
                ? 'bg-yellow-500/20 border-yellow-500/40 text-yellow-400'
                : 'border-surface-border text-text-secondary hover:text-text-primary'
            }`}
          >
            🏆 Top Equipos
          </button>
          <button
            onClick={() => setRightTab(rightTab === 'import' ? 'edit' : 'import')}
            className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
              rightTab === 'import'
                ? 'bg-accent/20 border-accent/40 text-accent'
                : 'border-surface-border text-text-secondary hover:text-text-primary'
            }`}
          >
            📋 Importar
          </button>
          <button
            onClick={() => setRightTab(rightTab === 'saved' ? 'edit' : 'saved')}
            className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
              rightTab === 'saved'
                ? 'bg-accent/20 border-accent/40 text-accent'
                : 'border-surface-border text-text-secondary hover:text-text-primary'
            }`}
          >
            💾 Mis Equipos
          </button>
          <button
            onClick={() => setRightTab(rightTab === 'coverage' ? 'edit' : 'coverage')}
            className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
              rightTab === 'coverage'
                ? 'bg-accent/20 border-accent/40 text-accent'
                : 'border-surface-border text-text-secondary hover:text-text-primary'
            }`}
          >
            📊 Cobertura
          </button>
          <button onClick={clearTeam} className="text-xs text-text-muted hover:text-red-400 transition-colors px-3 py-1.5 rounded-lg hover:bg-red-500/10">
            Limpiar
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Left: slot grid */}
        <div className="w-64 border-r border-surface-border p-3 flex flex-col gap-3 overflow-y-auto shrink-0">
          <div className="grid grid-cols-2 gap-2">
            {team.map((slot, i) => (
              <SlotCard
                key={i}
                slot={slot}
                index={i}
                isActive={activeTeamSlot === i && !rightTab || activeTeamSlot === i}
                onClick={() => { setActiveTeamSlot(i); setPicking(!slot.pokemonId); setRightTab('edit') }}
              />
            ))}
          </div>

          {currentSlot.pokemonId && (
            <div className="flex gap-1.5">
              <button
                onClick={() => setPicking(true)}
                className="flex-1 text-xs bg-surface-DEFAULT hover:bg-surface-hover border border-surface-border rounded-lg py-2 transition-colors text-text-secondary"
              >
                Cambiar
              </button>
              <button
                onClick={() => handleRemoveSlot(activeTeamSlot)}
                className="flex-1 text-xs bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 rounded-lg py-2 transition-colors text-red-400"
              >
                Quitar
              </button>
            </div>
          )}

          {availableDefaultSets > 0 && (
            <div className="flex flex-col gap-1">
              <button
                onClick={handleApplyAllDefaultSets}
                className="w-full text-xs bg-yellow-500/10 hover:bg-yellow-500/20 border border-yellow-500/25 rounded-lg py-2 transition-colors text-yellow-400 font-semibold"
              >
                ⚡ Sets por defecto ({availableDefaultSets}/{team.filter(s => s.pokemonId).length})
              </button>
              {applyFeedback !== null && (
                <p className="text-center text-[10px] text-yellow-400">
                  ✓ {applyFeedback} set{applyFeedback !== 1 ? 's' : ''} aplicado{applyFeedback !== 1 ? 's' : ''}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Right: editor, coverage or saved teams */}
        <div className="flex-1 overflow-hidden flex flex-col">
          {rightTab === 'featured' ? (
            <FeaturedTeamsPanel
              mode={mode}
              onLoad={() => setRightTab('edit')}
            />
          ) : rightTab === 'import' ? (
            <ImportPanel
              setTeamSlot={setTeamSlot}
              onDone={() => setRightTab('edit')}
            />
          ) : rightTab === 'saved' ? (
            <SavedTeamsPanel
              currentSlots={team}
              mode={mode}
              onLoad={() => setRightTab('edit')}
            />
          ) : rightTab === 'coverage' ? (
            <div className="flex-1 overflow-y-auto p-4">
              <TypeCoverage team={team} />
            </div>
          ) : picking || !currentSlot.pokemonId ? (
            <div className="flex-1 p-4 overflow-hidden flex flex-col">
              <PokemonPicker
                onSelect={handleSelectPokemon}
                onSelectDefault={handleSelectWithDefault}
                regulationId={selectedRegulationId}
              />
            </div>
          ) : (
            <SlotEditor slot={currentSlot} slotIndex={activeTeamSlot} setTeamSlot={setTeamSlot} />
          )}
        </div>
      </div>
    </div>
  )
}
