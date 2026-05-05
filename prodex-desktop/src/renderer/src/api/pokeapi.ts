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

// Known mappings from base/short slug → specific PokéAPI form slug.
// Some species don't have a default endpoint (the bare slug returns 404)
// and PokéAPI requires picking a specific form. PokeDB sometimes stores
// the bare slug or short suffix (`-f`), so we map them to PokéAPI forms.
const FORM_ALIASES: Record<string, string[]> = {
  aegislash:        ['aegislash-shield'],
  basculegion:      ['basculegion-male'],
  'basculegion-f':  ['basculegion-female'],
  maushold:         ['maushold-family-of-four'],
  mimikyu:          ['mimikyu-disguised'],
  'meowstic-f':     ['meowstic-female'],
  'indeedee-f':     ['indeedee-female'],
  urshifu:          ['urshifu-single-strike'],
  toxtricity:       ['toxtricity-amped'],
  oricorio:         ['oricorio-baile'],
  lycanroc:         ['lycanroc-midday'],
  wishiwashi:       ['wishiwashi-solo'],
  minior:           ['minior-red-meteor'],
  eiscue:           ['eiscue-ice'],
  morpeko:          ['morpeko-full-belly'],
  zacian:           ['zacian-hero'],
  zamazenta:        ['zamazenta-hero'],
  enamorus:         ['enamorus-incarnate'],
  tornadus:         ['tornadus-incarnate'],
  thundurus:        ['thundurus-incarnate'],
  landorus:         ['landorus-incarnate'],
  keldeo:           ['keldeo-ordinary'],
  meloetta:         ['meloetta-aria'],
  shaymin:          ['shaymin-land'],
  giratina:         ['giratina-altered'],
  'tauros-paldea-blaze':   ['tauros-paldea-blaze-breed'],
  'tauros-paldea-aqua':    ['tauros-paldea-aqua-breed'],
  'tauros-paldea-combat':  ['tauros-paldea-combat-breed'],
}

// Builds a list of alternative slugs to try when the original doesn't exist in PokéAPI.
// Handles:
//  - Champions-exclusive Megas (`chandelure-mega` → `chandelure`)
//  - Regional aliases (`-alola` ↔ `-alolan`, etc.)
//  - Species with required form suffixes (`aegislash` → `aegislash-shield`, etc.)
//  - Female form short suffix (`-f` → `-female`)
export function buildPokemonSlugFallbacks(slug: string): string[] {
  const fallbacks: string[] = []
  const push = (s: string) => { if (s && s !== slug && !fallbacks.includes(s)) fallbacks.push(s) }

  // Known form aliases (base name needs a specific PokéAPI form)
  for (const alias of FORM_ALIASES[slug] ?? []) push(alias)

  // Strip Mega suffix → base, and chain to base's form alias if any
  if (/-mega(-[xy])?$/.test(slug)) {
    const base = slug.replace(/-mega(-[xy])?$/, '')
    push(base)
    for (const alias of FORM_ALIASES[base] ?? []) push(alias)
  }

  // Generic short female suffix `-f` → `-female`
  if (/-f$/.test(slug) && !/-mega/.test(slug)) {
    push(slug.replace(/-f$/, '-female'))
  }

  // Regional aliases
  if (slug.endsWith('-alola'))    push(slug.replace(/-alola$/, '-alolan'))
  if (slug.endsWith('-alolan'))   push(slug.replace(/-alolan$/, '-alola'))
  if (slug.endsWith('-galar'))    push(slug.replace(/-galar$/, '-galarian'))
  if (slug.endsWith('-galarian')) push(slug.replace(/-galarian$/, '-galar'))
  if (slug.endsWith('-hisui'))    push(slug.replace(/-hisui$/, '-hisuian'))
  if (slug.endsWith('-hisuian'))  push(slug.replace(/-hisuian$/, '-hisui'))

  // Last resort: base name (everything before first '-')
  const base = slug.split('-')[0]
  if (base !== slug) {
    push(base)
    for (const alias of FORM_ALIASES[base] ?? []) push(alias)
  }

  return fallbacks
}

export async function fetchPokemonWithFallbacks(slug: string): Promise<Pokemon> {
  const tryList = [slug, ...buildPokemonSlugFallbacks(slug)]
  let lastErr: unknown
  for (const s of tryList) {
    try {
      return await fetchPokemon(s)
    } catch (e) {
      lastErr = e
    }
  }
  throw lastErr ?? new Error(`No Pokémon found for ${slug}`)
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

const GENDER_SUFFIXES = ['-male', '-female', '-m', '-f']

function stripGenderSuffix(name: string): string {
  for (const suffix of GENDER_SUFFIXES) {
    if (name.endsWith(suffix)) return name.slice(0, -suffix.length)
  }
  return name
}

// Display overrides: maps canonical slug → human-readable name for Champions forms
const DISPLAY_OVERRIDES: Record<string, string> = {
  'floette-eternal': 'Floette Eternal',
  'floette': 'Floette Eternal',
}

export function normalizePokemonSlug(name: string): string {
  return stripGenderSuffix(name)
}

export function formatPokemonName(name: string): string {
  const base = stripGenderSuffix(name)
  if (DISPLAY_OVERRIDES[base]) return DISPLAY_OVERRIDES[base]
  return base
    .split('-')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export function padId(id: number): string {
  return String(id).padStart(4, '0')
}
