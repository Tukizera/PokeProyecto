import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useAppStore } from '@/store/appStore'
import { REGULATIONS } from '@/data/regulations'
import { fetchPokedex, fetchPokedexByIds, fetchPokemon, formatPokemonName, padId, getSpriteUrl } from '@/api/pokeapi'
import type { ChecklistKey } from '@/types/pokemon'

const KEYS: { key: ChecklistKey; label: string; emoji: string; color: string }[] = [
  { key: 'seen',        label: 'Visto',      emoji: '👁',  color: '#6890F0' },
  { key: 'caught',      label: 'Capturado',  emoji: '✅',  color: '#78C850' },
  { key: 'shiny',       label: 'Shiny',      emoji: '✨',  color: '#F8D030' },
  { key: 'favorite',    label: 'Favorito',   emoji: '❤️',  color: '#F85888' },
  { key: 'battleReady', label: 'Listo VGC',  emoji: '⚔️',  color: '#7038F8' },
]

export function Checklists() {
  const { selectedRegulationId, checklists, toggleChecklist, clearChecklists } = useAppStore()
  const navigate = useNavigate()
  const regulation = REGULATIONS.find(r => r.id === selectedRegulationId)!
  const [filterKey, setFilterKey] = useState<ChecklistKey | 'all'>('all')
  const [search, setSearch] = useState('')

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
      const results = await Promise.all(slugs.map(s => fetchPokedex(s)))
      const seen = new Set<number>()
      const merged: { name: string; nationalId: number }[] = []
      for (const list of results)
        for (const entry of list)
          if (!seen.has(entry.nationalId) && !bannedSet.has(entry.name)) {
            seen.add(entry.nationalId)
            merged.push(entry)
          }
      return merged.sort((a, b) => a.nationalId - b.nationalId)
    },
    staleTime: 1000 * 60 * 60,
  })

  const filtered = useMemo(() => entries.filter(e => {
    if (search && !e.name.includes(search.toLowerCase()) && !formatPokemonName(e.name).toLowerCase().includes(search.toLowerCase())) return false
    if (filterKey !== 'all' && !checklists[e.name]?.[filterKey]) return false
    return true
  }), [entries, search, filterKey, checklists])

  const stats = KEYS.map(k => ({
    ...k,
    count: entries.filter(e => checklists[e.name]?.[k.key]).length,
    total: entries.length,
  }))

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-surface-border shrink-0">
        <div>
          <h2 className="text-base font-bold text-text-primary">Mis Listas</h2>
          <p className="text-xs text-text-muted">{regulation.name} · {entries.length} Pokémon</p>
        </div>
        <button
          onClick={clearChecklists}
          className="text-xs text-text-muted hover:text-red-400 transition-colors px-3 py-1.5 rounded-lg hover:bg-red-500/10"
        >
          Reiniciar todo
        </button>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Left: stats + filters */}
        <div className="w-56 border-r border-surface-border p-4 flex flex-col gap-3 shrink-0">
          <div className="space-y-2">
            <button
              onClick={() => setFilterKey('all')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm transition-colors ${
                filterKey === 'all' ? 'bg-accent/20 text-accent' : 'text-text-secondary hover:bg-surface-hover'
              }`}
            >
              <span>Todos</span>
              <span className="text-xs font-mono">{entries.length}</span>
            </button>
            {stats.map(s => (
              <button
                key={s.key}
                onClick={() => setFilterKey(filterKey === s.key ? 'all' : s.key)}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-sm transition-colors ${
                  filterKey === s.key ? 'bg-accent/20 text-accent' : 'text-text-secondary hover:bg-surface-hover'
                }`}
              >
                <span>{s.emoji}</span>
                <span className="flex-1 text-left">{s.label}</span>
                <span className="text-xs font-mono" style={{ color: s.color }}>{s.count}</span>
              </button>
            ))}
          </div>

          {/* Progress bars */}
          <div className="mt-2 space-y-2.5">
            {stats.map(s => (
              <div key={s.key}>
                <div className="flex justify-between text-[10px] text-text-muted mb-1">
                  <span>{s.emoji} {s.label}</span>
                  <span>{s.count}/{s.total}</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${s.total > 0 ? (s.count / s.total) * 100 : 0}%`, backgroundColor: s.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Pokémon table */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-4 py-2 border-b border-surface-border shrink-0">
            <input
              type="text"
              placeholder="Buscar..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full max-w-xs bg-bg-card border border-surface-border rounded-xl px-3 py-1.5 text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-accent/50"
            />
          </div>
          {isLoading ? (
            <div className="flex items-center justify-center h-full">
              <div className="w-8 h-8 rounded-full border-2 border-accent border-t-transparent animate-spin" />
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              <table className="w-full">
                <thead className="sticky top-0 bg-bg-secondary">
                  <tr>
                    <th className="text-left text-[10px] uppercase tracking-widest text-text-muted font-semibold px-4 py-2.5">Pokémon</th>
                    {KEYS.map(k => (
                      <th key={k.key} className="text-center text-[10px] uppercase tracking-widest text-text-muted font-semibold px-2 py-2.5 w-16">
                        {k.emoji}
                      </th>
                    ))}
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(entry => {
                    const cl = checklists[entry.name] ?? {}
                    return (
                      <tr key={entry.nationalId} className="border-t border-surface-border hover:bg-surface-hover transition-colors group">
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={getSpriteUrl(entry.nationalId)}
                              alt={entry.name}
                              className="w-8 h-8 object-contain"
                            />
                            <div>
                              <span className="text-sm font-medium text-text-primary">{formatPokemonName(entry.name)}</span>
                              <span className="text-[10px] text-text-muted ml-2 font-mono">#{padId(entry.nationalId)}</span>
                            </div>
                          </div>
                        </td>
                        {KEYS.map(k => (
                          <td key={k.key} className="text-center px-2 py-2">
                            <button
                              onClick={() => toggleChecklist(entry.name, k.key)}
                              className={`w-6 h-6 rounded-full border transition-all mx-auto flex items-center justify-center text-xs ${
                                cl[k.key]
                                  ? 'border-transparent text-white'
                                  : 'border-surface-border bg-transparent text-text-muted hover:border-white/30'
                              }`}
                              style={cl[k.key] ? { backgroundColor: k.color } : {}}
                            >
                              {cl[k.key] ? '✓' : ''}
                            </button>
                          </td>
                        ))}
                        <td className="px-2">
                          <button
                            onClick={() => navigate(`/pokemon/${entry.nationalId}`)}
                            className="opacity-0 group-hover:opacity-100 transition-opacity text-text-muted hover:text-accent text-xs px-2 py-1 rounded"
                          >
                            →
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
