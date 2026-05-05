import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  fetchPokemon, fetchPokemonSpecies, fetchEvolutionChain,
  formatPokemonName, padId, getSpriteUrl, getArtworkUrl
} from '@/api/pokeapi'
import { TypeBadge } from '@/components/ui/TypeBadge'
import { StatBar } from '@/components/ui/StatBar'
import { useAppStore } from '@/store/appStore'
import type { ChecklistKey } from '@/types/pokemon'
import { usePokemonBuilds, usePokemonUsage, useChampionsStats, buildsByType, getBaseStat, getBaseTotal, CHAMPS_STAT_MAP } from '@/api/pokedb'
import { TYPE_COLORS } from '@/data/typeColors'

const CHECKLIST_LABELS: { key: ChecklistKey; label: string; emoji: string }[] = [
  { key: 'seen', label: 'Visto', emoji: '👁' },
  { key: 'caught', label: 'Capturado', emoji: '✅' },
  { key: 'shiny', label: 'Shiny', emoji: '✨' },
  { key: 'favorite', label: 'Favorito', emoji: '❤️' },
  { key: 'battleReady', label: 'Listo VGC', emoji: '⚔️' },
]

function EvolutionNode({ speciesName, currentName }: { speciesName: string; currentName: string }) {
  const navigate = useNavigate()
  const id = parseInt(speciesName.match(/\/(\d+)\//)?.[1] ?? '0', 10)
  const { data } = useQuery({
    queryKey: ['pokemon', id || speciesName],
    queryFn: () => fetchPokemon(id || speciesName),
    staleTime: Infinity,
    enabled: !!speciesName,
  })

  const nationalId = data?.id ?? 0

  return (
    <button
      onClick={() => nationalId && navigate(`/pokemon/${nationalId}`)}
      className={`flex flex-col items-center gap-1 p-2 rounded-xl transition-all ${
        speciesName === currentName
          ? 'bg-accent/20 border border-accent/40'
          : 'hover:bg-surface-hover'
      }`}
    >
      <img
        src={getArtworkUrl(nationalId)}
        alt={speciesName}
        className="w-16 h-16 object-contain"
        onError={e => { (e.target as HTMLImageElement).src = getSpriteUrl(nationalId) }}
      />
      <span className="text-xs font-medium text-text-primary text-center">{formatPokemonName(speciesName)}</span>
    </button>
  )
}

type TabId = 'stats' | 'moves' | 'meta' | 'info'

export function PokemonDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const numId = parseInt(id ?? '0', 10)
  const [shiny, setShiny] = useState(false)
  const [activeTab, setActiveTab] = useState<TabId>('stats')
  const { checklists, toggleChecklist, selectedRegulationId } = useAppStore()

  const { data: pokemon, isLoading } = useQuery({
    queryKey: ['pokemon', numId],
    queryFn: () => fetchPokemon(numId),
    staleTime: Infinity,
  })

  const { data: species } = useQuery({
    queryKey: ['species', numId],
    queryFn: () => fetchPokemonSpecies(numId),
    staleTime: Infinity,
    enabled: !!pokemon,
  })

  const { data: evoChain } = useQuery({
    queryKey: ['evolution', species?.evolution_chain?.url],
    queryFn: () => fetchEvolutionChain(species!.evolution_chain.url),
    staleTime: Infinity,
    enabled: !!species?.evolution_chain?.url,
  })

  const { data: builds = [] } = usePokemonBuilds(pokemon?.name, selectedRegulationId)
  const { data: usage } = usePokemonUsage(pokemon?.name, selectedRegulationId)
  const { data: champStats } = useChampionsStats(pokemon?.name, selectedRegulationId)

  const checklist = checklists[pokemon?.name ?? ''] ?? {}

  function flattenEvolutions(node: typeof evoChain['chain'] | undefined): { name: string; url: string }[][] {
    if (!node) return []
    const chains: { name: string; url: string }[][] = []
    function walk(n: typeof node, path: { name: string; url: string }[]) {
      const current = [...path, n.species]
      if (n.evolves_to.length === 0) chains.push(current)
      else n.evolves_to.forEach(child => walk(child, current))
    }
    walk(node, [])
    return chains
  }

  const evoChains = flattenEvolutions(evoChain?.chain)

  const flavorText = species?.flavor_text_entries
    .filter(e => e.language.name === 'es')
    .at(-1)?.flavor_text
    ?.replace(/\f/g, ' ')
    ?.replace(/\n/g, ' ')

  const genus = species?.genera.find(g => g.language.name === 'es')?.genus

  const totalStats = getBaseTotal(champStats, pokemon)

  const firstType = pokemon?.types[0]?.type.name ?? 'normal'

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-12 h-12 rounded-full border-2 border-accent border-t-transparent animate-spin" />
      </div>
    )
  }

  if (!pokemon) return null

  return (
    <div className="flex flex-col h-full overflow-hidden animate-fade-in">
      {/* Top bar */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-surface-border shrink-0">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-1.5 text-text-secondary hover:text-text-primary transition-colors text-sm"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>
          </svg>
          Atrás
        </button>
        <span className="text-text-muted text-sm">·</span>
        <span className="text-text-muted text-sm font-mono">#{padId(pokemon.id)}</span>
        <h1 className="text-lg font-bold text-text-primary">{formatPokemonName(pokemon.name)}</h1>
        {genus && <span className="text-text-muted text-sm">{genus}</span>}
      </div>

      {/* Content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left panel */}
        <div className="w-72 border-r border-surface-border flex flex-col items-center p-5 gap-4 shrink-0 overflow-y-auto">
          {/* Sprite */}
          <div
            className="relative w-48 h-48 rounded-2xl flex items-center justify-center"
            style={{ background: `radial-gradient(circle, ${getTypeGradient(firstType)} 0%, transparent 70%)` }}
          >
            <img
              src={shiny ? getArtworkUrl(pokemon.id, true) : getArtworkUrl(pokemon.id)}
              alt={pokemon.name}
              className="w-44 h-44 object-contain drop-shadow-lg"
              onError={e => { (e.target as HTMLImageElement).src = getSpriteUrl(pokemon.id, shiny) }}
            />
          </div>

          {/* Shiny toggle */}
          <button
            onClick={() => setShiny(s => !s)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
              shiny ? 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/40' : 'bg-surface-DEFAULT text-text-secondary hover:text-text-primary'
            }`}
          >
            ✨ Shiny
          </button>

          {/* Types */}
          <div className="flex gap-2">
            {pokemon.types.map(t => (
              <TypeBadge key={t.type.name} type={t.type.name} size="md" />
            ))}
          </div>

          {/* Checklist */}
          <div className="w-full bg-bg-card rounded-xl p-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">Seguimiento</p>
            <div className="space-y-1.5">
              {CHECKLIST_LABELS.map(({ key, label, emoji }) => (
                <button
                  key={key}
                  onClick={() => toggleChecklist(pokemon.name, key)}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs transition-all ${
                    checklist[key]
                      ? 'bg-accent/20 text-accent'
                      : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                  }`}
                >
                  <span>{emoji}</span>
                  <span className="font-medium">{label}</span>
                  {checklist[key] && <span className="ml-auto text-accent">✓</span>}
                </button>
              ))}
            </div>
          </div>

          {/* Physical info */}
          <div className="w-full grid grid-cols-2 gap-2">
            {[
              { label: 'Altura', value: `${(pokemon.height / 10).toFixed(1)} m` },
              { label: 'Peso', value: `${(pokemon.weight / 10).toFixed(1)} kg` },
              { label: 'Tasa captura', value: species?.capture_rate ?? '—' },
              { label: 'Felicidad', value: species?.base_happiness ?? '—' },
            ].map(({ label, value }) => (
              <div key={label} className="bg-bg-card rounded-xl p-2.5 text-center">
                <div className="text-[10px] text-text-muted uppercase tracking-wide">{label}</div>
                <div className="text-sm font-semibold text-text-primary mt-0.5">{value}</div>
              </div>
            ))}
          </div>

          {/* Evolution chain */}
          {evoChains.length > 0 && (
            <div className="w-full">
              <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">Evoluciones</p>
              {evoChains.map((chain, i) => (
                <div key={i} className="flex items-center gap-1 flex-wrap justify-center mb-2">
                  {chain.map((sp, j) => (
                    <div key={sp.name} className="flex items-center gap-1">
                      {j > 0 && <span className="text-text-muted text-base">→</span>}
                      <EvolutionNode speciesName={sp.name} currentName={pokemon.name} />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right panel */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Tabs */}
          <div className="flex border-b border-surface-border px-4 shrink-0">
            {(['stats', 'moves', 'meta', 'info'] as TabId[]).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === tab
                    ? 'border-accent text-accent'
                    : 'border-transparent text-text-secondary hover:text-text-primary'
                }`}
              >
                {tab === 'stats' ? 'Estadísticas' : tab === 'moves' ? 'Movimientos' : tab === 'meta' ? 'Meta' : 'Info'}
                {tab === 'meta' && builds.length > 0 && (
                  <span className="ml-1.5 text-[9px] bg-accent/20 text-accent px-1 py-0.5 rounded-full">DB</span>
                )}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {activeTab === 'stats' && (
              <div className="max-w-lg space-y-4">
                {champStats && (
                  <div className="flex items-center gap-2 px-3 py-2 bg-accent/10 border border-accent/30 rounded-xl">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-accent">Champions M-A</span>
                    <span className="text-xs text-text-secondary">Stats reescalados de Pokémon Champions (no son los del juego clásico)</span>
                  </div>
                )}
                <div className="space-y-3">
                  {pokemon.stats.map(s => {
                    const value = champStats
                      ? champStats[CHAMPS_STAT_MAP[s.stat.name]] ?? s.base_stat
                      : s.base_stat
                    return <StatBar key={s.stat.name} stat={s.stat.name} value={value} />
                  })}
                  <div className="flex items-center gap-3 pt-2 border-t border-surface-border">
                    <span className="w-20 text-right text-xs text-text-secondary shrink-0">Total</span>
                    <span className="w-8 text-right text-sm font-bold text-text-primary shrink-0">{totalStats}</span>
                    <div className="flex-1" />
                  </div>
                </div>

                {/* Abilities */}
                <div className="mt-6">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-3">Habilidades</p>
                  <div className="space-y-2">
                    {pokemon.abilities.map(a => (
                      <div key={a.ability.name} className="flex items-center gap-2 bg-bg-card rounded-xl px-3 py-2.5">
                        <span className="text-sm font-medium text-text-primary">{formatPokemonName(a.ability.name)}</span>
                        {a.is_hidden && (
                          <span className="text-[10px] bg-accent/20 text-accent px-1.5 py-0.5 rounded-full font-medium">Oculta</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'moves' && (
              <div className="max-w-2xl">
                <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-3">Movimientos por nivel (S/V)</p>
                <div className="space-y-1">
                  {pokemon.moves
                    .flatMap(m =>
                      m.version_group_details
                        .filter(d => d.move_learn_method.name === 'level-up' && d.version_group.name.includes('scarlet'))
                        .map(d => ({ name: m.move.name, level: d.level_learned_at }))
                    )
                    .sort((a, b) => a.level - b.level)
                    .slice(0, 60)
                    .map((mv, i) => (
                      <div key={i} className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-surface-hover transition-colors">
                        <span className="w-8 text-right text-xs font-mono text-text-muted shrink-0">
                          {mv.level === 0 ? '—' : mv.level}
                        </span>
                        <span className="text-sm text-text-primary">{formatPokemonName(mv.name)}</span>
                      </div>
                    ))}
                  {pokemon.moves
                    .flatMap(m =>
                      m.version_group_details
                        .filter(d => d.move_learn_method.name === 'level-up' && d.version_group.name.includes('scarlet'))
                    ).length === 0 && (
                    <div className="text-text-muted text-sm text-center py-8">No hay datos de movimientos para S/V</div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'meta' && (
              <div className="max-w-2xl space-y-5">
                {builds.length === 0 ? (
                  <div className="text-center py-12">
                    <p className="text-text-muted text-sm">Sin datos en PokeDB para {formatPokemonName(pokemon.name)}</p>
                    <p className="text-text-muted text-xs mt-1">Regulación: {selectedRegulationId}</p>
                  </div>
                ) : (
                  <>
                    {usage && (
                      <div className="flex items-center gap-3 p-3 bg-bg-card rounded-xl border border-surface-border">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted">Uso en {selectedRegulationId}</p>
                          <p className="text-2xl font-bold text-accent">{usage.usage_pct.toFixed(1)}%</p>
                        </div>
                        {usage.usage_count > 0 && (
                          <p className="text-xs text-text-muted ml-2">{usage.usage_count} equipos · {usage.period}</p>
                        )}
                      </div>
                    )}

                    {/* Moves */}
                    {buildsByType(builds, 'move').length > 0 && (
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">Movimientos más usados</p>
                        <div className="space-y-1.5">
                          {buildsByType(builds, 'move').slice(0, 8).map(b => (
                            <div key={b.value} className="flex items-center gap-3">
                              <span className="flex-1 text-sm text-text-primary">{formatPokemonName(b.value)}</span>
                              <div className="w-32 h-1.5 rounded-full bg-white/10 overflow-hidden">
                                <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(b.pct, 100)}%` }} />
                              </div>
                              <span className="text-xs font-mono text-text-muted w-10 text-right">{b.pct.toFixed(0)}%</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Items */}
                    {buildsByType(builds, 'item').length > 0 && (
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">Objetos más usados</p>
                        <div className="space-y-1.5">
                          {buildsByType(builds, 'item').slice(0, 6).map(b => (
                            <div key={b.value} className="flex items-center gap-3">
                              <span className="flex-1 text-sm text-text-primary">{formatPokemonName(b.value)}</span>
                              <div className="w-32 h-1.5 rounded-full bg-white/10 overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${Math.min(b.pct, 100)}%`, backgroundColor: '#f59e0b' }} />
                              </div>
                              <span className="text-xs font-mono text-text-muted w-10 text-right">{b.pct.toFixed(0)}%</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Abilities + Nature + Tera in a row */}
                    <div className="grid grid-cols-3 gap-3">
                      {buildsByType(builds, 'ability').length > 0 && (
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">Habilidad</p>
                          <div className="space-y-1">
                            {buildsByType(builds, 'ability').slice(0, 3).map(b => (
                              <div key={b.value} className="flex items-center justify-between bg-bg-card rounded-lg px-2 py-1.5">
                                <span className="text-xs text-text-primary">{formatPokemonName(b.value)}</span>
                                <span className="text-[10px] text-text-muted">{b.pct.toFixed(0)}%</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {buildsByType(builds, 'nature').length > 0 && (
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">Naturaleza</p>
                          <div className="space-y-1">
                            {buildsByType(builds, 'nature').slice(0, 3).map(b => (
                              <div key={b.value} className="flex items-center justify-between bg-bg-card rounded-lg px-2 py-1.5">
                                <span className="text-xs text-text-primary capitalize">{b.value}</span>
                                <span className="text-[10px] text-text-muted">{b.pct.toFixed(0)}%</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {buildsByType(builds, 'tera').length > 0 && (
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">Tera Tipo</p>
                          <div className="space-y-1">
                            {buildsByType(builds, 'tera').slice(0, 3).map(b => {
                              const color = TYPE_COLORS[b.value] ?? '#888'
                              return (
                                <div key={b.value} className="flex items-center justify-between bg-bg-card rounded-lg px-2 py-1.5">
                                  <span className="text-xs font-semibold capitalize" style={{ color }}>{b.value}</span>
                                  <span className="text-[10px] text-text-muted">{b.pct.toFixed(0)}%</span>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* EV Spread */}
                    {buildsByType(builds, 'ev_spread').length > 0 && (
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">EV Spread más usado</p>
                        <div className="space-y-1">
                          {buildsByType(builds, 'ev_spread').slice(0, 3).map(b => (
                            <div key={b.value} className="flex items-center justify-between bg-bg-card rounded-xl px-3 py-2">
                              <span className="text-xs font-mono text-text-primary">{b.value}</span>
                              <span className="text-[10px] text-text-muted">{b.pct.toFixed(0)}%</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Teammates */}
                    {buildsByType(builds, 'teammate').length > 0 && (
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted mb-2">Compañeros frecuentes</p>
                        <div className="flex flex-wrap gap-1.5">
                          {buildsByType(builds, 'teammate').slice(0, 8).map(b => (
                            <span key={b.value}
                              className="text-xs bg-bg-card border border-surface-border rounded-lg px-2 py-1 text-text-secondary">
                              {formatPokemonName(b.value)} <span className="text-text-muted">{b.pct.toFixed(0)}%</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {activeTab === 'info' && (
              <div className="max-w-lg space-y-4">
                {flavorText && (
                  <div className="bg-bg-card rounded-xl p-4">
                    <p className="text-text-secondary text-sm leading-relaxed italic">"{flavorText}"</p>
                  </div>
                )}
                {species && (
                  <div className="space-y-2">
                    {[
                      { label: 'Es bebé', value: species.is_baby ? 'Sí' : 'No' },
                      { label: 'Es legendario', value: species.is_legendary ? 'Sí' : 'No' },
                      { label: 'Es mítico', value: species.is_mythical ? 'Sí' : 'No' },
                      { label: 'Experiencia base', value: pokemon.base_experience ?? '—' },
                    ].map(({ label, value }) => (
                      <div key={label} className="flex justify-between items-center px-3 py-2 bg-bg-card rounded-xl">
                        <span className="text-xs text-text-muted">{label}</span>
                        <span className="text-sm font-medium text-text-primary">{value}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function getTypeGradient(type: string): string {
  const colors: Record<string, string> = {
    fire: 'rgba(240,128,48,0.3)', water: 'rgba(104,144,240,0.3)',
    grass: 'rgba(120,200,80,0.3)', electric: 'rgba(248,208,48,0.3)',
    psychic: 'rgba(248,88,136,0.3)', ghost: 'rgba(112,88,152,0.3)',
    dragon: 'rgba(112,56,248,0.3)', dark: 'rgba(112,88,72,0.3)',
    fairy: 'rgba(238,153,172,0.3)', ice: 'rgba(152,216,216,0.3)',
    fighting: 'rgba(192,48,40,0.3)', poison: 'rgba(160,64,160,0.3)',
    ground: 'rgba(224,192,104,0.3)', flying: 'rgba(168,144,240,0.3)',
    bug: 'rgba(168,184,32,0.3)', rock: 'rgba(184,160,56,0.3)',
    steel: 'rgba(184,184,208,0.3)', normal: 'rgba(168,168,120,0.3)',
  }
  return colors[type] ?? 'rgba(124,106,255,0.2)'
}
