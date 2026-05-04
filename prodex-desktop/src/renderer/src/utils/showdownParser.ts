import type { EVSpread } from '@/types/pokemon'

export interface ParsedPokemon {
  species: string
  slug: string
  slugFallbacks: string[]
  item: string
  ability: string
  nature: string
  teraType: string
  moves: [string, string, string, string]
  evs: EVSpread
}

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/['.:()\[\]]/g, '')
    .replace(/--+/g, '-')
    .replace(/^-|-$/g, '')
}

function speciesSlugs(name: string): { primary: string; fallbacks: string[] } {
  const base = toSlug(name)
  const fallbacks: string[] = []

  // Showdown uses short form, PokéAPI uses full form for some regional variants
  if (base.endsWith('-alola'))    fallbacks.push(base.replace(/-alola$/, '-alolan'))
  if (base.endsWith('-alolan'))   fallbacks.push(base.replace(/-alolan$/, '-alola'))
  if (base.endsWith('-galar'))    fallbacks.push(base.replace(/-galar$/, '-galarian'))
  if (base.endsWith('-galarian')) fallbacks.push(base.replace(/-galarian$/, '-galar'))
  if (base.endsWith('-hisui'))    fallbacks.push(base.replace(/-hisui$/, '-hisuian'))
  if (base.endsWith('-hisuian'))  fallbacks.push(base.replace(/-hisuian$/, '-hisui'))

  // Always try base species name as last fallback
  const baseName = base.split('-')[0]
  if (baseName !== base) fallbacks.push(baseName)

  return { primary: base, fallbacks }
}

const EV_STAT_MAP: Record<string, keyof EVSpread> = {
  HP: 'hp', Atk: 'attack', Def: 'defense',
  SpA: 'special-attack', SpD: 'special-defense', Spe: 'speed',
}

const ZERO_EVS: EVSpread = { hp: 0, attack: 0, defense: 0, 'special-attack': 0, 'special-defense': 0, speed: 0 }

function parseBlock(block: string): ParsedPokemon | null {
  const lines = block.split('\n').map(l => l.trim()).filter(Boolean)
  if (!lines.length) return null

  const result: ParsedPokemon = {
    species: '', slug: '', slugFallbacks: [],
    item: '', ability: '', nature: 'hardy', teraType: '',
    moves: ['', '', '', ''],
    evs: { ...ZERO_EVS },
  }

  let moveCount = 0

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    // ── First line: "Name @ Item" or "Nickname (Species) @ Item" ──
    if (i === 0) {
      let namePart = line
      let itemPart = ''

      if (line.includes(' @ ')) {
        const atIdx = line.lastIndexOf(' @ ')
        namePart = line.slice(0, atIdx)
        itemPart = line.slice(atIdx + 3).trim()
      }

      // Strip nickname: "Nick (Species)" → "Species"
      const speciesMatch = namePart.match(/\(([^)]+)\)\s*$/)
      if (speciesMatch) namePart = speciesMatch[1]

      // Strip gender marker
      namePart = namePart.replace(/\s*\([MF]\)\s*$/, '').trim()

      if (!namePart) return null
      result.species = namePart
      const { primary, fallbacks } = speciesSlugs(namePart)
      result.slug = primary
      result.slugFallbacks = fallbacks
      result.item = itemPart ? toSlug(itemPart) : ''
      continue
    }

    if (line.startsWith('Ability: ')) {
      result.ability = toSlug(line.slice(9).trim())
    } else if (line.startsWith('Tera Type: ')) {
      result.teraType = line.slice(11).trim().toLowerCase()
    } else if (line.startsWith('EVs: ')) {
      for (const part of line.slice(5).split('/')) {
        const m = part.trim().match(/^(\d+)\s+(\w+)$/)
        if (m) {
          const key = EV_STAT_MAP[m[2]]
          if (key) result.evs[key] = parseInt(m[1])
        }
      }
    } else if (line.endsWith(' Nature')) {
      result.nature = line.slice(0, -7).trim().toLowerCase()
    } else if (line.startsWith('- ') && moveCount < 4) {
      let moveName = line.slice(2).trim()
      // Strip move modifiers like "[Z]"
      moveName = moveName.replace(/\s*\[.*?\]\s*/g, '').trim()
      // Normalize Hidden Power (ignore type suffix)
      if (moveName.toLowerCase().startsWith('hidden power')) moveName = 'hidden-power'
      else moveName = toSlug(moveName)
      result.moves[moveCount++] = moveName
    }
  }

  if (!result.species) return null
  return result
}

export function parseShowdownTeam(text: string): ParsedPokemon[] {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map(b => parseBlock(b.trim()))
    .filter((p): p is ParsedPokemon => p !== null)
    .slice(0, 6)
}

const EV_KEYS: (keyof EVSpread)[] = [
  'hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed',
]

export function scaleEvsToChampions(evs: EVSpread): EVSpread {
  const total = EV_KEYS.reduce((s, k) => s + evs[k], 0)
  const maxSingle = Math.max(...EV_KEYS.map(k => evs[k]))

  // Already in Champions format — keep as-is
  if (total <= 66 && maxSingle <= 32) return { ...evs }

  // Proportional scaling to fit 66 total
  const factor = total > 0 ? 66 / total : 1
  const scaled: EVSpread = { ...ZERO_EVS }
  for (const key of EV_KEYS) {
    scaled[key] = Math.min(32, Math.floor(evs[key] * factor))
  }

  // Trim any rounding excess
  let newTotal = EV_KEYS.reduce((s, k) => s + scaled[k], 0)
  const sortedKeys = [...EV_KEYS].sort((a, b) => scaled[b] - scaled[a])
  for (const key of sortedKeys) {
    if (newTotal <= 66) break
    const cut = Math.min(scaled[key], newTotal - 66)
    scaled[key] -= cut
    newTotal -= cut
  }

  return scaled
}
