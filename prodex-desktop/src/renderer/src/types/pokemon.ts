export interface PokemonType {
  slot: number
  type: { name: string; url: string }
}

export interface PokemonStat {
  base_stat: number
  effort: number
  stat: { name: string; url: string }
}

export interface PokemonAbility {
  ability: { name: string; url: string }
  is_hidden: boolean
  slot: number
}

export interface PokemonMove {
  move: { name: string; url: string }
  version_group_details: {
    level_learned_at: number
    move_learn_method: { name: string }
    version_group: { name: string }
  }[]
}

export interface PokemonSprites {
  front_default: string | null
  front_shiny: string | null
  other: {
    'official-artwork': {
      front_default: string | null
      front_shiny: string | null
    }
    home: {
      front_default: string | null
      front_shiny: string | null
    }
  }
}

export interface Pokemon {
  id: number
  name: string
  base_experience: number
  height: number
  weight: number
  types: PokemonType[]
  stats: PokemonStat[]
  abilities: PokemonAbility[]
  moves: PokemonMove[]
  sprites: PokemonSprites
  species: { name: string; url: string }
}

export interface PokemonSpecies {
  id: number
  name: string
  names: { name: string; language: { name: string } }[]
  flavor_text_entries: { flavor_text: string; language: { name: string }; version: { name: string } }[]
  gender_rate: number
  capture_rate: number
  base_happiness: number
  is_baby: boolean
  is_legendary: boolean
  is_mythical: boolean
  evolution_chain: { url: string }
  genera: { genus: string; language: { name: string } }[]
}

export interface EvolutionChain {
  id: number
  chain: EvolutionNode
}

export interface EvolutionNode {
  species: { name: string; url: string }
  evolution_details: EvolutionDetail[]
  evolves_to: EvolutionNode[]
}

export interface EvolutionDetail {
  item: { name: string } | null
  trigger: { name: string }
  min_level: number | null
  min_happiness: number | null
  time_of_day: string
  held_item: { name: string } | null
  known_move: { name: string } | null
}

export interface PokedexEntry {
  entry_number: number
  pokemon_species: { name: string; url: string }
}

export interface NationalDexEntry {
  name: string
  nationalId: number
}

export type ChecklistKey = 'seen' | 'caught' | 'shiny' | 'favorite' | 'battleReady'

export type StatKey = 'hp' | 'attack' | 'defense' | 'special-attack' | 'special-defense' | 'speed'

export const STAT_KEYS: StatKey[] = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed']

export interface EVSpread {
  hp: number
  attack: number
  defense: number
  'special-attack': number
  'special-defense': number
  speed: number
}

export interface IVSpread {
  hp: number
  attack: number
  defense: number
  'special-attack': number
  'special-defense': number
  speed: number
}

export interface MoveData {
  id: number
  name: string
  type: { name: string }
  damage_class: { name: string }
  power: number | null
  accuracy: number | null
  pp: number
}

export interface TeamSlot {
  pokemonId: number | null
  pokemonName: string | null
  moves: [string, string, string, string]
  ability: string
  item: string
  nature: string
  evs: EVSpread
  ivs: IVSpread
  teraType: string
}
