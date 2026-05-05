// Turn Assistant API — proxy a https://traineracademy.xyz/api/turn-assistant/analyze
// vía IPC `turn-assistant:analyze` (main process).
//
// El endpoint estadístico devuelve combinaciones de turno rankeadas por
// win-rate empírico calculado sobre miles de réplicas VGC. La lógica de
// elección del "mejor movimiento" la maneja el backend de TA; nuestro
// cliente solo construye el payload y rankea localmente para mostrar los
// top 5 (igual que su propio frontend).
//
// IMPORTANT: la base de datos de TA está poblada con replays de Pokémon
// Showdown VGC mainline (Reg G/H/I, Worlds 2025…). NO contiene Champions.
// Para combates Champions M-A es muy frecuente recibir matchingScenarios=0;
// la UI debe ser amable con ese caso.
//
// Patrón de uso típico:
//
//   const payload = buildAnalyzePayload({ topLeft, topRight, bottomLeft, bottomRight,
//                                         conditions, yourTeam, rivalTeam })
//   const result = await analyzeTurn(payload)
//   const combos = rankCombinations(result)

// ─── Types — payload (request) ────────────────────────────────────────────────

export interface TaPokemonStats {
  /** Porcentaje de HP restante (0–100). */
  hp: number
  /** Stat stages (–6 a +6). `acc`/`eva` son Precisión/Evasión. */
  atk: number
  def: number
  spa: number
  spd: number
  spe: number
  acc: number
  eva: number
}

export interface TaPokemonInput {
  /** Nombre estilo Showdown: "Flutter Mane", "Calyrex-Shadow", "Tornadus-Therian". */
  name: string
  volatileStatuses: string[]
  stats: TaPokemonStats
  /** Si true, TA aplica los stats stages como filtro adicional al matching de
   * escenarios. Por defecto false (más matching, menos preciso). */
  filterStats: boolean
}

export type TaWeather = 'none' | 'sun' | 'rain' | 'sand' | 'snow' | 'hail'
export type TaField = 'none' | 'electric' | 'grassy' | 'misty' | 'psychic'
export type TaRoom = 'none' | 'trick' | 'magic' | 'wonder'

export interface TaSideEffectsFlags {
  tailwind: boolean
  reflect: boolean
  lightscreen: boolean
  auroraveil: boolean
}

export interface TaSideEffectsDuration {
  tailwind: number
  reflect: number
  lightscreen: number
  auroraveil: number
}

export type TaHazardKey = 'spikes' | 'toxicspikes' | 'stealthrock' | 'stickyweb'

export interface TaBattleConditions {
  weather: TaWeather
  weatherDuration: number
  field: TaField
  fieldDuration: number
  room: TaRoom
  roomDuration: number
  sideEffects: { yourSide: TaSideEffectsFlags; opponentSide: TaSideEffectsFlags }
  sideEffectsDuration: { yourSide: TaSideEffectsDuration; opponentSide: TaSideEffectsDuration }
  /** Booleano por hazard activo. Spikes/ToxicSpikes usan `entryHazardsLevel`. */
  entryHazards:         { yourSide: Partial<Record<TaHazardKey, boolean>>; opponentSide: Partial<Record<TaHazardKey, boolean>> }
  entryHazardsLevel:    { yourSide: Partial<Record<TaHazardKey, number>>;  opponentSide: Partial<Record<TaHazardKey, number>> }
  entryHazardsDuration: { yourSide: Partial<Record<TaHazardKey, number>>;  opponentSide: Partial<Record<TaHazardKey, number>> }
}

export interface TaTeamMember {
  name: string
  /** Si true, TA marca al Pokémon como ya revelado en la batalla. */
  revealed?: boolean
  fainted?: boolean
}

export interface TaAnalyzePayload {
  pokemonData: {
    topLeft:     TaPokemonInput | null
    topRight:    TaPokemonInput | null
    bottomLeft:  TaPokemonInput | null
    bottomRight: TaPokemonInput | null
  }
  battleConditions: TaBattleConditions
  yourTeam:     TaTeamMember[]
  opponentTeam: TaTeamMember[]
}

// ─── Types — response ─────────────────────────────────────────────────────────

export interface TaMoveOption {
  /** Texto denormalizado: "shadow ball on Calyrex-Shadow (Tera Fairy active)". */
  move: string
  total: number
  wins: number
  winRate: number
}

export interface TaCombination {
  pokemon1: string
  pokemon2: string
  move1: string
  move2: string
  games: number
  wins: number
  winRate: number
  // ML-only fields:
  score?: number
  delta?: number
  reasons?: string[]
  target1?: string
  target2?: string
  teraRecommended1?: boolean
  teraRecommended2?: boolean
}

export interface TaAnalyzeResponse {
  matchingScenarios?: number
  message?: string
  data?: {
    totalGames?: number
    winRate?: number
    /** Por Pokémon → lista de movimientos con win-rate empírico. */
    allMoveOptions?: Record<string, TaMoveOption[]>
    topCombinations?: TaCombination[]
    // ML-only:
    combinations?: TaCombination[]
    mlPowered?: boolean
    evaluation?: number
    confidence?: number
    modelType?: string
    inferenceTimeMs?: number
  }
}

// ─── window.api type augmentation ─────────────────────────────────────────────

import type { ProDexApi } from './pokedb'

declare module './pokedb' {
  interface ProDexApi {
    turnAssistant: {
      analyze: (payload: TaAnalyzePayload, useMl?: boolean) => Promise<TaAnalyzeResponse>
    }
  }
}

// Re-exportamos el tipo para que el tooling no se queje del import side-effect.
export type { ProDexApi }

// ─── Slug → Showdown name conversion ──────────────────────────────────────────
//
// La API de TA indexa nombres EXACTAMENTE como aparecen en réplicas de
// Pokémon Showdown. "Calyrex-Shadow" funciona, "calyrex-shadow" devuelve 0
// scenarios. Hay que normalizar.
//
// Reglas (en orden):
//   1. Si el slug tiene un sufijo de "default form" (Showdown muestra solo
//      el base), strip → base.
//   2. Si está en SPECIAL_DISPLAY (Mr. Mime, Ho-Oh, Type: Null…), usar
//      directamente la cadena.
//   3. Si la PRIMERA palabra del slug está en SPACE_NAMES (Paradox, Tapu),
//      title-case con espacios.
//   4. Por defecto: Title-Case con guiones (forma específica como
//      "Calyrex-Shadow", "Urshifu-Rapid-Strike", "Tornadus-Therian").

/** Sufijos de forma "default" — Showdown los omite del nombre. */
const DEFAULT_FORM_SUFFIXES: { suffix: string; base: string }[] = [
  // Forms cuyo default es el sufijo
  { suffix: '-incarnate',     base: '' }, // tornadus, thundurus, landorus, enamorus
  { suffix: '-single-strike', base: '' }, // urshifu (default)
  { suffix: '-shield',        base: 'aegislash' },         // Aegislash → Aegislash (default)
  { suffix: '-disguised',     base: 'mimikyu' },           // Mimikyu → Mimikyu (default)
  { suffix: '-baile',         base: 'oricorio' },          // Oricorio → Oricorio
  { suffix: '-midday',        base: 'lycanroc' },          // Lycanroc → Lycanroc
  { suffix: '-solo',          base: 'wishiwashi' },        // Wishiwashi → Wishiwashi
  { suffix: '-red-meteor',    base: 'minior' },            // Minior → Minior
  { suffix: '-ice',           base: 'eiscue' },            // Eiscue → Eiscue
  { suffix: '-full-belly',    base: 'morpeko' },           // Morpeko → Morpeko
  { suffix: '-hero',          base: 'zacian' },            // Zacian (Crowned se llama -crowned)
  { suffix: '-amped',         base: 'toxtricity' },        // Toxtricity → Toxtricity
  { suffix: '-aria',          base: 'meloetta' },          // Meloetta → Meloetta
  { suffix: '-land',          base: 'shaymin' },           // Shaymin → Shaymin
  { suffix: '-altered',       base: 'giratina' },          // Giratina → Giratina
  { suffix: '-ordinary',      base: 'keldeo' },            // Keldeo → Keldeo
  { suffix: '-50',            base: 'zygarde' },           // Zygarde 50% → Zygarde
  { suffix: '-male',          base: '' },                  // basculegion-male → Basculegion
  { suffix: '-family-of-four',base: 'maushold' },          // Maushold → Maushold
  { suffix: '-average',       base: 'pumpkaboo' },         // Pumpkaboo → Pumpkaboo
  { suffix: '-natural',       base: 'palafin' },           // Palafin natural form
  { suffix: '-zero',          base: 'palafin' },           // Palafin Zero → Palafin (default in tournaments)
  { suffix: '-standard',      base: 'darmanitan' },        // Darmanitan → Darmanitan
  { suffix: '-red-striped',   base: 'basculin' },          // Basculin → Basculin
  { suffix: '-plant',         base: 'wormadam' },          // Wormadam → Wormadam
  { suffix: '-normal',        base: 'deoxys' },            // Deoxys → Deoxys
  { suffix: '-disco',         base: 'maushold' },
]

/** Para los sufijos sin `base` definido, aplican a CUALQUIER especie. */
const GENERIC_DEFAULT_SUFFIXES = ['-incarnate', '-single-strike', '-male']

function stripDefaultFormSuffix(slug: string): string {
  for (const { suffix, base } of DEFAULT_FORM_SUFFIXES) {
    if (slug.endsWith(suffix)) {
      const stripped = slug.slice(0, -suffix.length)
      if (!base) {
        // Sufijo aplica a cualquier especie (ej. -incarnate)
        if (GENERIC_DEFAULT_SUFFIXES.includes(suffix)) return stripped
      } else if (stripped === base) {
        return base
      }
    }
  }
  return slug
}

/** Especies cuyo nombre Showdown lleva caracteres especiales (espacios, puntos, dos puntos…). */
const SPECIAL_DISPLAY: Record<string, string> = {
  'mr-mime':         'Mr. Mime',
  'mr-rime':         'Mr. Rime',
  'mime-jr':         'Mime Jr.',
  'type-null':       'Type: Null',
  'jangmo-o':        'Jangmo-o',
  'hakamo-o':        'Hakamo-o',
  'kommo-o':         'Kommo-o',
  'ho-oh':           'Ho-Oh',
  'porygon-z':       'Porygon-Z',
  'porygon2':        'Porygon2',
  'farfetchd':       "Farfetch'd",
  'sirfetchd':       "Sirfetch'd",
  'nidoran-f':       'Nidoran-F',
  'nidoran-m':       'Nidoran-M',
  'flabebe':         'Flabébé',
  'tauros-paldea-combat-breed': 'Tauros-Paldea-Combat',
  'tauros-paldea-blaze-breed':  'Tauros-Paldea-Blaze',
  'tauros-paldea-aqua-breed':   'Tauros-Paldea-Aqua',
  'tauros-paldea-combat':       'Tauros-Paldea-Combat',
  'tauros-paldea-blaze':        'Tauros-Paldea-Blaze',
  'tauros-paldea-aqua':         'Tauros-Paldea-Aqua',
  'maushold-family-of-four':    'Maushold',
  'maushold-family-of-three':   'Maushold-Four',
  'urshifu-rapid-strike':       'Urshifu-Rapid-Strike',
  'indeedee-female':            'Indeedee-F',
  'meowstic-female':            'Meowstic-F',
  'basculegion-female':         'Basculegion-F',
  'oinkologne-female':          'Oinkologne-F',
  'frillish-female':            'Frillish-F',
  'jellicent-female':           'Jellicent-F',
  'pyroar-female':              'Pyroar-F',
  // Showdown usa "Floette-Eternal" para Floette Eternal Flower
  'floette-eternal':         'Floette-Eternal',
  'floette-eternal-flower':  'Floette-Eternal',
}

/** Especies cuyo nombre Showdown usa **espacios** en lugar de guiones. */
const SPACE_NAMES = new Set([
  // Paradox
  'flutter-mane', 'iron-bundle', 'iron-hands', 'iron-jugulis', 'iron-leaves',
  'iron-moth', 'iron-thorns', 'iron-treads', 'iron-valiant', 'iron-boulder',
  'iron-crown', 'roaring-moon', 'walking-wake', 'gouging-fire', 'raging-bolt',
  'slither-wing', 'scream-tail', 'brute-bonnet', 'sandy-shocks', 'great-tusk',
  // Tapu
  'tapu-koko', 'tapu-lele', 'tapu-bulu', 'tapu-fini',
])

/** Aplica title-case por palabra. "shadow" → "Shadow", "mega" → "Mega". */
function titleCasePart(p: string): string {
  if (!p) return p
  // Mantener letras solas mayúsculas (X, Y, Z, F, M)
  if (p.length === 1) return p.toUpperCase()
  return p[0].toUpperCase() + p.slice(1)
}

/**
 * Convierte un slug PokéAPI/PokeDB en un nombre Showdown que TA indexa.
 *
 * Ejemplos verificados contra `/api/turn-assistant/analyze`:
 *   flutter-mane          → "Flutter Mane"
 *   urshifu               → "Urshifu"
 *   urshifu-single-strike → "Urshifu"           (default form)
 *   urshifu-rapid-strike  → "Urshifu-Rapid-Strike"
 *   calyrex-shadow        → "Calyrex-Shadow"
 *   calyrex-ice           → "Calyrex-Ice"
 *   tornadus-incarnate    → "Tornadus"          (default form)
 *   tornadus-therian      → "Tornadus-Therian"
 *   ninetales-alola       → "Ninetales-Alola"
 *   tauros-paldea-combat  → "Tauros-Paldea-Combat"
 *   charizard-mega-y      → "Charizard-Mega-Y"
 *   ho-oh                 → "Ho-Oh"
 *   mr-mime               → "Mr. Mime"
 *   tapu-koko             → "Tapu Koko"
 *   iron-bundle           → "Iron Bundle"
 */
export function slugToShowdownName(slug: string): string {
  if (!slug) return ''
  const lc = slug.toLowerCase().trim()

  // 1) Special display (chars puntuales: puntos, espacios, dos puntos)
  if (SPECIAL_DISPLAY[lc]) return SPECIAL_DISPLAY[lc]

  // 2) Strip default form suffixes
  const stripped = stripDefaultFormSuffix(lc)
  if (SPECIAL_DISPLAY[stripped]) return SPECIAL_DISPLAY[stripped]

  // 3) Aliases Hisuian/Alolan/Galarian: Showdown usa el sufijo corto
  let canonical = stripped
    .replace(/-alolan$/, '-alola')
    .replace(/-galarian$/, '-galar')
    .replace(/-hisuian$/, '-hisui')

  // 4) Convertir slug → forma final
  const parts = canonical.split('-')
  if (parts.length === 1) return titleCasePart(parts[0])

  // Paradox/Tapu: espacio
  if (SPACE_NAMES.has(canonical) || SPACE_NAMES.has(stripped)) {
    return parts.map(titleCasePart).join(' ')
  }

  // Default: Title-Case con guiones (formas específicas)
  return parts.map(titleCasePart).join('-')
}

// ─── Builders ─────────────────────────────────────────────────────────────────

export const EMPTY_STATS: TaPokemonStats = { hp: 100, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 }

export const EMPTY_SIDE_FLAGS: TaSideEffectsFlags = {
  tailwind: false, reflect: false, lightscreen: false, auroraveil: false,
}
export const EMPTY_SIDE_DURATION: TaSideEffectsDuration = {
  tailwind: 0, reflect: 0, lightscreen: 0, auroraveil: 0,
}

export const DEFAULT_BATTLE_CONDITIONS: TaBattleConditions = {
  weather: 'none', weatherDuration: 0,
  field:   'none', fieldDuration:   0,
  room:    'none', roomDuration:    0,
  sideEffects:         { yourSide: { ...EMPTY_SIDE_FLAGS },    opponentSide: { ...EMPTY_SIDE_FLAGS } },
  sideEffectsDuration: { yourSide: { ...EMPTY_SIDE_DURATION }, opponentSide: { ...EMPTY_SIDE_DURATION } },
  entryHazards:         { yourSide: {}, opponentSide: {} },
  entryHazardsLevel:    { yourSide: {}, opponentSide: {} },
  entryHazardsDuration: { yourSide: {}, opponentSide: {} },
}

export function buildTaPokemonInput(
  pokemonName: string | null | undefined,
  partial?: Partial<Pick<TaPokemonInput, 'volatileStatuses' | 'stats' | 'filterStats'>>,
): TaPokemonInput | null {
  if (!pokemonName) return null
  const name = slugToShowdownName(pokemonName)
  if (!name) return null
  return {
    name,
    volatileStatuses: partial?.volatileStatuses ?? [],
    stats:            partial?.stats ?? { ...EMPTY_STATS },
    filterStats:      partial?.filterStats ?? false,
  }
}

export function buildTaTeam(
  team: { pokemonName: string | null }[],
  options?: { revealedNames?: string[] },
): TaTeamMember[] {
  const revealed = new Set((options?.revealedNames ?? []).map(n => n.toLowerCase()))
  return team
    .filter(s => s.pokemonName)
    .map(s => {
      const name = slugToShowdownName(s.pokemonName!)
      /** Igual que TA: revelado sólo si el nombre está entre los Pokémon ya vistos en campo. */
      return { name, revealed: revealed.has(name.toLowerCase()) }
    })
}

// ─── Analyze ──────────────────────────────────────────────────────────────────

export async function analyzeTurn(
  payload: TaAnalyzePayload,
  useMl = false,
): Promise<TaAnalyzeResponse> {
  if (typeof window === 'undefined' || !window.api?.turnAssistant) {
    throw new Error('Turn Assistant bridge no disponible (¿estamos en Electron?)')
  }
  return window.api.turnAssistant.analyze(payload, useMl)
}

// ─── Ranking de combinaciones (mismo criterio que el frontend de TA) ──────────

export interface RankedCombination extends TaCombination {
  /** Δ respecto al win-rate baseline, en escala 0..1. */
  delta: number
  /** Razones generadas heurísticamente si el server no las trae. */
  generatedReasons: string[]
}

/**
 * Replica la lógica de ranking del frontend de TA.
 *
 * Modo estadístico:
 *   delta = (winRate - baseline) / 100
 *   ordena por winRate desc
 *
 * Modo ML:
 *   ordena por delta desc, filtra los con delta>=0; si hay <5, devuelve top 5
 *   (sin filtro positivo).
 */
export function rankCombinations(
  resp: TaAnalyzeResponse,
  topN = 5,
): RankedCombination[] {
  const data = resp.data ?? {}
  const baseline = data.winRate ?? 50
  const isMl = data.mlPowered === true

  const source = isMl
    ? (data.combinations ?? [])
    : (data.topCombinations ?? [])

  if (!source.length) return []

  const enriched: RankedCombination[] = source.map(c => ({
    ...c,
    delta: c.delta ?? (typeof c.winRate === 'number' ? (c.winRate - baseline) / 100 : 0),
    generatedReasons: generateReasons(c),
  }))

  if (isMl) {
    const sorted = [...enriched].sort((a, b) => b.delta - a.delta)
    const positive = sorted.filter(c => c.delta >= 0)
    return positive.length >= topN ? positive : sorted.slice(0, topN)
  }

  return enriched.sort((a, b) => b.winRate - a.winRate).slice(0, topN)
}

/**
 * Genera razones legibles a partir del texto del combo, replicando la
 * heurística que TA usa cuando el server no devuelve `reasons[]`.
 *
 * El move text de TA es denormalizado: "shadow ball on Calyrex-Shadow",
 * "switch to Groudon", "icy wind (spread) (Tera Normal active)", etc.
 */
/**
 * Misma heurística que el frontend de Trainer Academy cuando el server no
 * envía `reasons[]`: spread si el target lleva "&", Protect exacto, switch
 * con prefijo, línea move/target, flags teraRecommended*.
 */
function generateReasons(c: TaCombination): string[] {
  if (c.reasons && c.reasons.length > 0) return c.reasons

  const r: string[] = []
  const move1 = c.move1
  const move2 = c.move2
  if (!move1 && !move2) return r

  const spread1 = !!(c.target1 && c.target1.includes('&'))
  const spread2 = !!(c.target2 && c.target2.includes('&'))
  const lc1 = (move1 ?? '').toLowerCase()
  const lc2 = (move2 ?? '').toLowerCase()
  const sw1 = lc1.startsWith('switch')
  const sw2 = lc2.startsWith('switch')
  const prot1 = lc1 === 'protect'
  const prot2 = lc2 === 'protect'

  if (move1 && move1 !== 'Pass' && !sw1 && !prot1 && spread1) {
    r.push(`${move1} golpea a ambos rivales`)
  }
  if (move2 && move2 !== 'Pass' && !sw2 && !prot2 && spread2) {
    r.push(`${move2} golpea a ambos rivales`)
  }
  if (prot1 && c.pokemon1) r.push(`${c.pokemon1} usa Protect — scouting seguro`)
  if (prot2 && c.pokemon2) r.push(`${c.pokemon2} usa Protect — scouting seguro`)
  if (move1 && c.pokemon1 && !sw1 && !prot1 && !spread1 && c.target1) {
    r.push(`${c.pokemon1} usa ${move1} contra ${c.target1}`)
  }
  if (move2 && c.pokemon2 && !sw2 && !prot2 && !spread2 && c.target2) {
    r.push(`${c.pokemon2} usa ${move2} contra ${c.target2}`)
  }
  if (sw1 && c.pokemon1) {
    const t = move1!.replace(/^switch(\s+to)?\s+/i, '').trim()
    r.push(t ? `Cambio ${c.pokemon1} → ${t} (matchup desfavorable)` : `Cambio ${c.pokemon1} (matchup desfavorable)`)
  }
  if (sw2 && c.pokemon2) {
    const t = move2!.replace(/^switch(\s+to)?\s+/i, '').trim()
    r.push(t ? `Cambio ${c.pokemon2} → ${t} (matchup desfavorable)` : `Cambio ${c.pokemon2} (matchup desfavorable)`)
  }
  if (c.teraRecommended1 && c.pokemon1) r.push(`Tera recomendado en ${c.pokemon1}`)
  if (c.teraRecommended2 && c.pokemon2) r.push(`Tera recomendado en ${c.pokemon2}`)

  if (r.length > 0) return r

  // Fallback: move denormalizado sin targets rellenados
  for (const idx of [1, 2] as const) {
    const move = idx === 1 ? c.move1 : c.move2
    const pokemon = idx === 1 ? c.pokemon1 : c.pokemon2
    if (!move || move === 'Pass' || !pokemon) continue
    const lc = move.toLowerCase()
    const isProtect = /\bprotect\b/.test(lc)
    const isSpread = /\bspread\b/.test(lc) || /\(spread\)/.test(lc)
    const isSwitch = lc.startsWith('switch') || /switch to /.test(lc)
    const isFainted = /fainted/.test(lc)
    const isTera = /\(tera\s+\w+\s+active\)/i.test(move)

    if (isProtect) r.push(`${pokemon} usa Protect — scouting seguro`)
    if (isSpread) r.push(`${pokemon} hace daño en spread (golpea a ambos rivales)`)
    if (isSwitch && !isFainted) {
      const target = move.replace(/^.*switch to /i, '').trim() || 'banca'
      r.push(`Cambio de ${pokemon} → ${target} (matchup desfavorable)`)
    }
    if (isFainted) r.push(`${pokemon} cae y entra un cambio forzado`)
    if (isTera) r.push(`Teralización recomendada en ${pokemon}`)
    if (!isProtect && !isSpread && !isSwitch && !isFainted) {
      const m = /^(.+?)\s+on\s+(.+?)(?:\s+\(.*\))?$/i.exec(move)
      if (m) r.push(`${pokemon} usa ${m[1]} contra ${m[2]}`)
      else r.push(`${pokemon}: ${move}`)
    }
  }

  return r
}
