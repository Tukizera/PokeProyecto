/**
 * Asesor de turno vía Groq cuando Trainer Academy no devuelve escenarios ni ML útil.
 * El prompt fija el mismo *criterio* que Turn Assistant de TA: maximizar P(victoria)
 * con pares de acciones en dobles, ordenados por delta estimado.
 */
import type { TeamSlot } from '@/types/pokemon'
import type { TaAnalyzeResponse, TaBattleConditions } from '@/api/turnAssistant'
import { slugToShowdownName } from '@/api/turnAssistant'
import { formatPokemonName } from '@/api/pokeapi'
import { VGC_ITEMS } from '@/data/vgcItems'

declare module './pokedb' {
  interface ProDexApi {
    groq: {
      /** chat/completions en api.groq.com (Bearer apiKey en main). */
      chat: (apiKey: string, body: GroqChatRequest) => Promise<GroqChatResponse>
    }
  }
}

export interface GroqChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface GroqChatRequest {
  model?: string
  messages: GroqChatMessage[]
  temperature?: number
  max_tokens?: number
}

export interface GroqChatResponse {
  content: string
  model: string
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
}

export interface SlotStateLite {
  hpPercent: number
  stages: { atk: number; def: number; spa: number; spd: number; spe: number; acc: number; eva: number }
  volatileStatuses: string[]
}

export interface GroqComboRaw {
  pokemon1: string
  pokemon2: string
  move1: string
  move2: string
  target1?: string
  target2?: string
  delta: number
  reasons: string[]
  teraRecommended1?: boolean
  teraRecommended2?: boolean
}

export interface GroqAdviceRaw {
  evaluation: number
  confidence: number
  combinations: GroqComboRaw[]
  keyThreat?: string
}

const GROQ_DEFAULT_MODEL = 'llama-3.3-70b-versatile'

export const GROQ_API_KEY_STORAGE = 'groq-api-key'

export const TA_STYLE_SYSTEM_PROMPT = `Sos un asesor de Pokémon VGC en dobles. Tu tarea es la MISMA que la de "Turn Assistant" de Trainer Academy: recomendá el MEJOR PAR ORDENADO de acciones (una por cada Pokémon aliado activo) SOLO para ESTE turno.

Criterio de ranking (misma lógica que TA): estimá qué par de jugadas maximiza la probabilidad de victoria del jugador en este estado, frente a un baseline neutral. Ordená candidatos por "delta" (cuánto sube esa probabilidad vs no hacer nada notable); valores típicos 0.02–0.12 salvo swings enormes.

Tené en cuenta: matchup de tipos, orden de velocidad implícito, posición en dobles (moves spread, Protect para scout, presión Fake Out / Intimidate), clima/terreno/sala, Reflect/Light Screen/Tailwind/Aurora Veil, trampas, % HP, stages de stats, volátiles, ítems, habilidades y Tera.

Respondé con UN SOLO objeto JSON válido (sin markdown, sin texto fuera del JSON):
{
  "evaluation": <number entre 0 y 1, probabilidad aproximada de ganar desde esta posición>,
  "confidence": <number entre 0 y 1, tu confianza en el análisis>,
  "combinations": [
    {
      "pokemon1": "<nombre Showdown del aliado activo 1>",
      "pokemon2": "<nombre Showdown del aliado activo 2>",
      "move1": "<movimiento estilo Showdown o \"Switch to Nombre\">",
      "move2": "<movimiento o \"Pass\">",
      "target1": "<nombre del rival (o del aliado para soporte) o \"Rival A & Rival B\" si es spread>",
      "target2": "<igual>",
      "delta": <number 0–0.25, mejora estimada de win-rate>,
      "reasons": ["motivo breve en español", "..."],
      "teraRecommended1": false,
      "teraRecommended2": false
    }
  ],
  "keyThreat": "<una frase en español: la mayor amenaza este turno>"
}

Entre 3 y 5 combinaciones, ordenadas por delta descendente. Usá nombres de especies exactamente como en el input (Showdown).`

function itemLabel(slug: string): string {
  if (!slug) return '—'
  return VGC_ITEMS.find(i => i.slug === slug)?.name ?? formatPokemonName(slug)
}

function describeSlot(slot: TeamSlot | null, state: SlotStateLite | null, slotLabel: string): Record<string, unknown> | null {
  if (!slot?.pokemonName) return null
  const moves = slot.moves.filter(Boolean).map(m => formatPokemonName(m))
  return {
    slot: slotLabel,
    species_showdown: slugToShowdownName(slot.pokemonName),
    ability: slot.ability ? formatPokemonName(slot.ability) : null,
    item: itemLabel(slot.item),
    tera_type: slot.teraType || null,
    nature: slot.nature,
    evs: slot.evs,
    moves,
    in_battle: state
      ? {
          hp_percent: state.hpPercent,
          stat_stages: { atk: state.stages.atk, def: state.stages.def, spa: state.stages.spa, spd: state.stages.spd, spe: state.stages.spe, acc: state.stages.acc, eva: state.stages.eva },
          volatile_statuses: state.volatileStatuses,
        }
      : null,
  }
}

export function buildGroqBattleUserJson(input: {
  regulationLabel: string
  battleConditions: TaBattleConditions
  yourTeam: TeamSlot[]
  rivalTeam: TeamSlot[]
  yourActiveIndices: [number | null, number | null]
  rivalActiveIndices: [number | null, number | null]
  yourSlotStates: [SlotStateLite, SlotStateLite]
  rivalSlotStates: [SlotStateLite, SlotStateLite]
}): string {
  const { yourTeam, rivalTeam, yourActiveIndices, rivalActiveIndices, yourSlotStates, rivalSlotStates } = input

  const activeY = new Set([yourActiveIndices[0], yourActiveIndices[1]].filter((x): x is number => x !== null))
  const activeR = new Set([rivalActiveIndices[0], rivalActiveIndices[1]].filter((x): x is number => x !== null))

  const yourBench = yourTeam
    .map((s, i) => ({ s, i }))
    .filter(({ s, i }) => s.pokemonName && !activeY.has(i))
    .map(({ s }) => slugToShowdownName(s.pokemonName!))

  const rivalBench = rivalTeam
    .map((s, i) => ({ s, i }))
    .filter(({ s, i }) => s.pokemonName && !activeR.has(i))
    .map(({ s }) => slugToShowdownName(s.pokemonName!))

  const y1 = yourActiveIndices[0] !== null ? yourTeam[yourActiveIndices[0]!] : null
  const y2 = yourActiveIndices[1] !== null ? yourTeam[yourActiveIndices[1]!] : null
  const r1 = rivalActiveIndices[0] !== null ? rivalTeam[rivalActiveIndices[0]!] : null
  const r2 = rivalActiveIndices[1] !== null ? rivalTeam[rivalActiveIndices[1]!] : null

  const payload = {
    format: 'Pokémon VGC Doubles',
    regulation: input.regulationLabel,
    battle_conditions: input.battleConditions,
    player_side: {
      active: [
        describeSlot(y1, yourSlotStates[0], 'A'),
        describeSlot(y2, yourSlotStates[1], 'B'),
      ].filter(Boolean),
      bench_names_showdown: yourBench,
    },
    opponent_side: {
      active: [
        describeSlot(r1, rivalSlotStates[0], 'A'),
        describeSlot(r2, rivalSlotStates[1], 'B'),
      ].filter(Boolean),
      bench_names_showdown: rivalBench,
    },
    instruction:
      'Sos el jugador (player_side). Devolvé el JSON del system prompt con el mejor par de acciones para este turno.',
  }
  return JSON.stringify(payload, null, 2)
}

export function extractJsonObject(text: string): unknown {
  const t = text.trim()
  const fenced = /^```(?:json)?\s*([\s\S]*?)```/m.exec(t)
  const body = fenced ? fenced[1].trim() : t
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('La respuesta de Groq no contiene JSON.')
  return JSON.parse(body.slice(start, end + 1))
}

function clamp01(n: number): number {
  if (Number.isNaN(n) || !Number.isFinite(n)) return 0.5
  return Math.max(0, Math.min(1, n))
}

export function normalizeGroqAdvice(raw: unknown): GroqAdviceRaw {
  const o = raw as Record<string, unknown>
  const evaluation = clamp01(Number(o.evaluation ?? 0.5))
  const confidence = clamp01(Number(o.confidence ?? 0.4))
  const combosIn = Array.isArray(o.combinations) ? o.combinations : []
  const combinations: GroqComboRaw[] = combosIn.map((c: unknown) => {
    const r = c as Record<string, unknown>
    const delta = Math.max(-0.5, Math.min(0.5, Number(r.delta ?? 0)))
    const reasons = Array.isArray(r.reasons) ? (r.reasons as string[]).filter(Boolean) : []
    return {
      pokemon1: String(r.pokemon1 ?? ''),
      pokemon2: String(r.pokemon2 ?? ''),
      move1: String(r.move1 ?? ''),
      move2: String(r.move2 ?? 'Pass'),
      target1: r.target1 != null ? String(r.target1) : undefined,
      target2: r.target2 != null ? String(r.target2) : undefined,
      delta,
      reasons,
      teraRecommended1: Boolean(r.teraRecommended1),
      teraRecommended2: Boolean(r.teraRecommended2),
    }
  })
  return {
    evaluation,
    confidence,
    combinations,
    keyThreat: o.keyThreat != null ? String(o.keyThreat) : undefined,
  }
}

/** Convierte el análisis Groq en el mismo shape que devuelve TA para reutilizar UI + rankCombinations. */
export function groqAdviceToTaResponse(
  advice: GroqAdviceRaw,
  meta: { model: string; ms: number },
): TaAnalyzeResponse {
  const baseline = advice.evaluation * 100
  const combos = [...advice.combinations]
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 8)
    .map(c => {
      const winRate = Math.max(0, Math.min(100, baseline + c.delta * 100))
      return {
        pokemon1: c.pokemon1,
        pokemon2: c.pokemon2,
        move1: c.move1,
        move2: c.move2,
        target1: c.target1,
        target2: c.target2,
        games: 0,
        wins: 0,
        winRate,
        delta: c.delta,
        score: winRate / 100,
        reasons: c.reasons,
        teraRecommended1: c.teraRecommended1,
        teraRecommended2: c.teraRecommended2,
      }
    })

  return {
    matchingScenarios: 0,
    message: advice.keyThreat,
    data: {
      winRate: baseline,
      mlPowered: true,
      evaluation: advice.evaluation,
      confidence: advice.confidence,
      modelType: `Groq · ${meta.model}`,
      inferenceTimeMs: Math.round(meta.ms),
      combinations: combos,
      topCombinations: [],
      allMoveOptions: {},
    },
  }
}

export async function runGroqTurnAdvisor(apiKey: string, userJson: string): Promise<{ response: TaAnalyzeResponse; raw: GroqAdviceRaw }> {
  if (!apiKey.trim()) throw new Error('Falta la API key de Groq.')
  if (typeof window === 'undefined' || !window.api?.groq?.chat) {
    throw new Error('Groq no disponible (¿Electron + preload actualizado?)')
  }
  const t0 = performance.now()
  const groqRes = await window.api.groq.chat(apiKey, {
    model: GROQ_DEFAULT_MODEL,
    messages: [
      { role: 'system', content: TA_STYLE_SYSTEM_PROMPT },
      { role: 'user', content: userJson },
    ],
    temperature: 0.35,
    max_tokens: 2048,
  })
  const ms = performance.now() - t0
  const raw = normalizeGroqAdvice(extractJsonObject(groqRes.content))
  if (!raw.combinations.length) {
    throw new Error('Groq no devolvió combinaciones de jugadas.')
  }
  const response = groqAdviceToTaResponse(raw, { model: groqRes.model || GROQ_DEFAULT_MODEL, ms })
  return { response, raw }
}
