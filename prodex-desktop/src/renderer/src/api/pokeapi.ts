import type { Pokemon, PokemonSpecies, EvolutionChain, NationalDexEntry, MoveData } from '@/types/pokemon'

const BASE = 'https://pokeapi.co/api/v2'

async function fetchJSON<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`PokéAPI error ${res.status}: ${url}`)
  return res.json()
}

function extractIdFromUrl(url: string): number {
  const parts = url.replace(/\/$/, '').split('/')
  return parseInt(parts[parts.length - 1], 10)
}

export async function fetchPokedex(slug: string): Promise<NationalDexEntry[]> {
  const data = await fetchJSON<{ pokemon_entries: { entry_number: number; pokemon_species: { name: string; url: string } }[] }>(
    `${BASE}/pokedex/${slug}/`
  )
  return data.pokemon_entries.map(entry => ({
    name: entry.pokemon_species.name,
    nationalId: extractIdFromUrl(entry.pokemon_species.url),
  }))
}

export async function fetchPokedexByIds(ids: number[]): Promise<NationalDexEntry[]> {
  const idSet = new Set(ids)
  const data = await fetchJSON<{ pokemon_entries: { entry_number: number; pokemon_species: { name: string } }[] }>(
    `${BASE}/pokedex/1/`
  )
  return data.pokemon_entries
    .filter(e => idSet.has(e.entry_number))
    .map(e => ({ name: e.pokemon_species.name, nationalId: e.entry_number }))
}

export async function fetchPokemon(idOrName: number | string): Promise<Pokemon> {
  return fetchJSON<Pokemon>(`${BASE}/pokemon/${idOrName}/`)
}

export async function fetchPokemonSpecies(idOrName: number | string): Promise<PokemonSpecies> {
  return fetchJSON<PokemonSpecies>(`${BASE}/pokemon-species/${idOrName}/`)
}

export async function fetchEvolutionChain(idOrUrl: number | string): Promise<EvolutionChain> {
  const url = typeof idOrUrl === 'string' && idOrUrl.startsWith('http')
    ? idOrUrl
    : `${BASE}/evolution-chain/${idOrUrl}/`
  return fetchJSON<EvolutionChain>(url)
}

export function getSpriteUrl(nationalId: number, shiny = false): string {
  if (shiny) {
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/shiny/${nationalId}.png`
  }
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${nationalId}.png`
}

export function getArtworkUrl(nationalId: number, shiny = false): string {
  if (shiny) {
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${nationalId}.png`
  }
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${nationalId}.png`
}

export async function fetchMove(nameOrId: string | number): Promise<MoveData> {
  return fetchJSON<MoveData>(`${BASE}/move/${nameOrId}/`)
}

export function formatPokemonName(name: string): string {
  return name
    .split('-')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export function padId(id: number): string {
  return String(id).padStart(4, '0')
}
