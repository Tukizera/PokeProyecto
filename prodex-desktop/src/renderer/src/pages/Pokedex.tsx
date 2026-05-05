import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAppStore } from '@/store/appStore'
import { REGULATIONS } from '@/data/regulations'
import { fetchPokedex, fetchPokedexByIds, fetchPokemon, formatPokemonName, padId, getArtworkUrl } from '@/api/pokeapi'
import { TypeBadge } from '@/components/ui/TypeBadge'
import type { NationalDexEntry } from '@/types/pokemon'
import { useUsageStats, usageMap } from '@/api/pokedb'

function RegulationSelector() {
  const { selectedRegulationId, setRegulation } = useAppStore()
  const [open, setOpen] = useState(false)
  const current = REGULATIONS.find(r => r.id === selectedRegulationId)!

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-DEFAULT hover:bg-surface-hover border border-surface-border transition-all text-sm"
      >
        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: current.color }} />
        <span className="text-text-primary font-medium">{current.shortName}</span>
        <span className="text-text-muted text-xs">— {current.game}</span>
        <svg className="w-3 h-3 text-text-muted ml-1" viewBox="0 0 10 6" fill="currentColor">
          <path d="M0 0l5 6 5-6z"/>
        </svg>
      </button>
      {open && (
        <div className="absolute top-full mt-1 left-0 z-50 bg-bg-card border border-surface-border rounded-xl shadow-card overflow-hidden min-w-72 animate-fade-in">
          <div className="px-3 py-2 border-b border-surface-border">
            <span className="text-[10px] font-bold uppercase tracking-widest text-text-muted">Seleccionar Regulación</span>
          </div>
          {REGULATIONS.map(reg => (
            <button
              key={reg.id}
              onClick={() => { setRegulation(reg.id); setOpen(false) }}
              className={`w-full text-left px-3 py-2.5 hover:bg-surface-hover transition-colors flex items-start gap-3 ${
                reg.id === selectedRegulationId ? 'bg-surface-DEFAULT' : ''
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full mt-1 shrink-0" style={{ backgroundColor: reg.color }} />
              <div>
                <div className="text-text-primary text-sm font-semibold">{reg.name}</div>
                <div className="text-text-muted text-xs">{reg.game} · {reg.period}</div>
                <div className="text-text-secondary text-xs mt-0.5 leading-tight">{reg.description}</div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function PokemonCard({ entry, regulationBanned, usagePct }: {
  entry: NationalDexEntry; regulationBanned: Set<string>; usagePct?: number
}) {
  const navigate = useNavigate()
  const banned = regulationBanned.has(entry.name)

  const { data: pokemon, isLoading } = useQuery({
    queryKey: ['pokemon', entry.nationalId],
    queryFn: () => fetchPokemon(entry.nationalId),
    staleTime: Infinity,
    enabled: !banned,
  })

  if (banned) return null

  const types = pokemon?.types ?? []

  return (
    <button
      onClick={() => navigate(`/pokemon/${entry.nationalId}`)}
      className="relative bg-bg-card hover:bg-bg-hover border border-surface-border rounded-2xl p-3 flex flex-col items-center gap-1.5 transition-all hover:scale-[1.02] hover:shadow-card hover:border-accent/30 group animate-fade-in"
    >
      {usagePct !== undefined && usagePct > 0 && (
        <span
          className="absolute top-1.5 right-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full leading-none"
          style={{ backgroundColor: 'rgba(124,106,255,0.22)', color: '#a78bfa' }}
        >
          {usagePct.toFixed(0)}%
        </span>
      )}
      <div className="w-20 h-20 flex items-center justify-center">
        {isLoading ? (
          <div className="w-16 h-16 rounded-full bg-surface-DEFAULT animate-pulse" />
        ) : (
          <img
            src={getArtworkUrl(entry.nationalId)}
            alt={entry.name}
            className="w-20 h-20 object-contain group-hover:scale-105 transition-transform"
            loading="lazy"
            onError={(e) => {
              ;(e.target as HTMLImageElement).src = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${entry.nationalId}.png`
            }}
          />
        )}
      </div>
      <span className="text-[10px] text-text-muted font-mono">#{padId(entry.nationalId)}</span>
      <span className="text-xs font-semibold text-text-primary text-center leading-tight">
        {formatPokemonName(entry.name)}
      </span>
      <div className="flex gap-1 flex-wrap justify-center">
        {types.map(t => (
          <TypeBadge key={t.type.name} type={t.type.name} size="sm" />
        ))}
      </div>
    </button>
  )
}

export function Pokedex() {
  const { selectedRegulationId, searchQuery, setSearchQuery, selectedTypes } = useAppStore()
  const regulation = REGULATIONS.find(r => r.id === selectedRegulationId)!
  const { data: usageStats = [] } = useUsageStats(selectedRegulationId)
  const usageByName = useMemo(() => usageMap(usageStats), [usageStats])

  const { data: dexEntries = [], isLoading: loadingDex } = useQuery({
    queryKey: regulation.allowedNationalIds
      ? ['pokedex-ids', regulation.id]
      : ['pokedex', ...(regulation.pokedexSlugs ?? [])],
    queryFn: async () => {
      if (regulation.allowedNationalIds) {
        return fetchPokedexByIds(regulation.allowedNationalIds)
      }
      const slugs = regulation.pokedexSlugs ?? []
      const results = await Promise.all(slugs.map(slug => fetchPokedex(slug)))
      const seen = new Set<number>()
      const merged: NationalDexEntry[] = []
      for (const list of results) {
        for (const entry of list) {
          if (!seen.has(entry.nationalId)) {
            seen.add(entry.nationalId)
            merged.push(entry)
          }
        }
      }
      return merged.sort((a, b) => a.nationalId - b.nationalId)
    },
    staleTime: 1000 * 60 * 60,
  })

  const bannedSet = useMemo(() => new Set(regulation.bannedSpecies ?? []), [regulation])

  const filtered = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    return dexEntries.filter(e => {
      if (bannedSet.has(e.name)) return false
      if (q && !e.name.includes(q) && !formatPokemonName(e.name).toLowerCase().includes(q) && !String(e.nationalId).includes(q)) return false
      return true
    })
  }, [dexEntries, bannedSet, searchQuery])

  const totalVisible = filtered.length

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Top bar */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-surface-border shrink-0">
        <RegulationSelector />
        <div className="flex-1 relative">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input
            type="text"
            placeholder="Buscar Pokémon por nombre o número..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-bg-card border border-surface-border rounded-xl pl-9 pr-4 py-2 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent/50 transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
            >
              ×
            </button>
          )}
        </div>
        <div className="text-xs text-text-muted shrink-0">
          {loadingDex ? 'Cargando...' : `${totalVisible} Pokémon`}
        </div>
      </div>

      {/* Grid */}
      <div className="flex-1 overflow-y-auto p-4">
        {loadingDex ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-center">
              <div className="w-12 h-12 rounded-full border-2 border-accent border-t-transparent animate-spin mx-auto mb-3" />
              <p className="text-text-secondary text-sm">Cargando Pokédex...</p>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-center text-text-secondary">
              <div className="text-5xl mb-3">🔍</div>
              <p className="text-base font-medium">No se encontraron Pokémon</p>
              <p className="text-sm text-text-muted mt-1">Prueba con otro nombre o limpia los filtros</p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
            {filtered.map(entry => (
              <PokemonCard key={entry.nationalId} entry={entry} regulationBanned={bannedSet}
                usagePct={usageByName.get(entry.name)} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
