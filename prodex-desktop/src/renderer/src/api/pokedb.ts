import { useQuery } from '@tanstack/react-query'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface UsageStat {
  pokemon_name: string
  usage_pct: number
  usage_count: number
  period: string
}

export interface PokemonBuild {
  slot_type: 'move' | 'item' | 'ability' | 'nature' | 'tera' | 'ev_spread' | 'teammate' | 'ev_hp' | 'ev_atk' | 'ev_def' | 'ev_spa' | 'ev_spd' | 'ev_spe'
  value: string
  pct: number
}

export interface TournamentSlot {
  team_id: number
  slot: number
  pokemon_name: string
  ability: string
  item: string
  tera_type: string
  nature: string
  move1: string
  move2: string
  move3: string
  move4: string
  ev_hp: number
  ev_atk: number
  ev_def: number
  ev_spa: number
  ev_spd: number
  ev_spe: number
}

export interface TournamentTeam {
  tournament_id: number
  tournament_name: string
  date: string
  player_name: string
  country: string
  placement: number
  record: string
  team_id: number
  source_paste: string | null
  slots: TournamentSlot[]
}

export interface TeamComposition {
  p1: string; p2: string; p3: string; p4: string; p5: string; p6: string
  appearances: number
  source: string
}

export interface SingleUsage {
  usage_pct: number
  usage_count: number
  period: string
}

export interface ChampionsStats {
  hp: number; atk: number; def: number; spa: number; spd: number; spe: number
}

export interface DbDefaultSet {
  moves: [string, string, string, string]
  item: string
  ability: string
  teraType: string
  nature: string
  evs: {
    hp: number; attack: number; defense: number
    'special-attack': number; 'special-defense': number; speed: number
  }
}

// ─── Raw IPC bridge ───────────────────────────────────────────────────────────

/**
 * Shape del bridge `window.api` expuesto por preload/index.ts.
 *
 * Los m\u00f3dulos que viven en distintos archivos (db, turnAssistant, …) van
 * declarando sus interfaces parciales y se fusionan por declaration merging.
 * Para agregar un nuevo namespace, basta con declarar otra `interface ProDexApi`
 * con la propiedad nueva en el m\u00f3dulo correspondiente.
 */
export interface ProDexApi {
  window: {
    minimize: () => Promise<void>
    maximize: () => Promise<void>
    close: () => Promise<void>
    isMaximized: () => Promise<boolean>
  }
  db: {
    usageStats: (regulation: string) => Promise<UsageStat[]>
    pokemonBuilds: (pokemonName: string, regulation: string) => Promise<PokemonBuild[]>
    tournamentTeams: (regulation: string, limit: number) => Promise<TournamentTeam[]>
    teamCompositions: (regulation: string, limit: number) => Promise<TeamComposition[]>
    pokemonUsage: (pokemonName: string, regulation: string) => Promise<SingleUsage | null>
    pokemonDefaultSet: (pokemonName: string, regulation: string) => Promise<DbDefaultSet | null>
    championsStats: (pokemonName: string, regulation: string) => Promise<ChampionsStats | null>
  }
}

declare global {
  interface Window {
    api: ProDexApi
  }
}

function isDbAvailable(): boolean {
  return typeof window !== 'undefined' && !!window.api?.db
}

// ─── React Query hooks ────────────────────────────────────────────────────────

export function useUsageStats(regulation: string) {
  return useQuery<UsageStat[]>({
    queryKey: ['db:usageStats', regulation],
    queryFn: () => window.api.db.usageStats(regulation),
    staleTime: Infinity,
    enabled: isDbAvailable() && !!regulation,
  })
}

export function usePokemonBuilds(pokemonName: string | null | undefined, regulation: string) {
  return useQuery<PokemonBuild[]>({
    queryKey: ['db:pokemonBuilds', pokemonName, regulation],
    queryFn: () => window.api.db.pokemonBuilds(pokemonName!, regulation),
    staleTime: Infinity,
    enabled: isDbAvailable() && !!pokemonName && !!regulation,
  })
}

export function useTournamentTeams(regulation: string, limit = 60) {
  return useQuery<TournamentTeam[]>({
    queryKey: ['db:tournamentTeams', regulation, limit],
    queryFn: () => window.api.db.tournamentTeams(regulation, limit),
    staleTime: Infinity,
    enabled: isDbAvailable() && !!regulation,
  })
}

export function useTeamCompositions(regulation: string, limit = 30) {
  return useQuery<TeamComposition[]>({
    queryKey: ['db:teamCompositions', regulation, limit],
    queryFn: () => window.api.db.teamCompositions(regulation, limit),
    staleTime: Infinity,
    enabled: isDbAvailable() && !!regulation,
  })
}

export function usePokemonUsage(pokemonName: string | null | undefined, regulation: string) {
  return useQuery<SingleUsage | null>({
    queryKey: ['db:pokemonUsage', pokemonName, regulation],
    queryFn: () => window.api.db.pokemonUsage(pokemonName!, regulation),
    staleTime: Infinity,
    enabled: isDbAvailable() && !!pokemonName && !!regulation,
  })
}

export function useChampionsStats(pokemonName: string | null | undefined, regulation: string) {
  return useQuery<ChampionsStats | null>({
    queryKey: ['db:championsStats', pokemonName, regulation],
    queryFn: () => window.api.db.championsStats(pokemonName!, regulation),
    staleTime: Infinity,
    enabled: isDbAvailable() && !!pokemonName && !!regulation,
  })
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function buildsByType(builds: PokemonBuild[], type: PokemonBuild['slot_type']) {
  return builds.filter(b => b.slot_type === type).sort((a, b) => b.pct - a.pct)
}

export function usageMap(stats: UsageStat[]): Map<string, number> {
  return new Map(stats.map(s => [s.pokemon_name, s.usage_pct]))
}

/**
 * Mapeo entre el nombre de stat de PokéAPI y la clave usada en
 * `pokemon_champions_stats`. Lo importan TeamBuilder, PokemonDetail y
 * BattleAdvisor para sustituir stats clásicos por los reescalados de Champions.
 */
export const CHAMPS_STAT_MAP: Record<string, keyof ChampionsStats> = {
  hp: 'hp',
  attack: 'atk',
  defense: 'def',
  'special-attack': 'spa',
  'special-defense': 'spd',
  speed: 'spe',
}

/**
 * Devuelve el stat base correcto para mostrar al usuario.
 *
 * - Si la regulación es Champions y `champStats` viene relleno desde
 *   `pokemon_champions_stats`, devuelve el stat reescalado Champions.
 * - En cualquier otro caso, hace fallback al stat clásico de PokéAPI.
 *
 * Aceptamos `pokeData` como `any` porque cada llamador lo tipa distinto
 * (Pokemon de PokéAPI, slot interno…); todos exponen el mismo shape de
 * `stats[].stat.name + base_stat`.
 */
export function getBaseStat(
  stat: string,
  champStats: ChampionsStats | null | undefined,
  pokeData: { stats?: { stat: { name: string }; base_stat: number }[] } | null | undefined,
): number {
  if (champStats) {
    const key = CHAMPS_STAT_MAP[stat]
    if (key) return champStats[key]
  }
  return pokeData?.stats?.find(s => s.stat.name === stat)?.base_stat ?? 0
}

/** Suma de los 6 stats Champions o los 6 stats clásicos (fallback). */
export function getBaseTotal(
  champStats: ChampionsStats | null | undefined,
  pokeData: { stats?: { base_stat: number }[] } | null | undefined,
): number {
  if (champStats) {
    return champStats.hp + champStats.atk + champStats.def
         + champStats.spa + champStats.spd + champStats.spe
  }
  return pokeData?.stats?.reduce((acc, s) => acc + s.base_stat, 0) ?? 0
}
