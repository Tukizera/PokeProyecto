import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import Database from 'better-sqlite3'
import { config } from 'dotenv'

config({ path: join(__dirname, '../../.env') })

// ─── PokeDB ───────────────────────────────────────────────────────────────────

const DB_PATH = 'C:/PokeDB/db/pokedb.sqlite'

function openDb(): Database.Database | null {
  try {
    return new Database(DB_PATH, { readonly: true })
  } catch {
    return null
  }
}

// ─── Window ───────────────────────────────────────────────────────────────────

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0d0d16',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  ipcMain.handle('window:minimize', () => mainWindow.minimize())
  ipcMain.handle('window:maximize', () => {
    if (mainWindow.isMaximized()) mainWindow.unmaximize()
    else mainWindow.maximize()
  })
  ipcMain.handle('window:close', () => mainWindow.close())
  ipcMain.handle('window:isMaximized', () => mainWindow.isMaximized())
}

// ─── IPC: PokeDB queries ──────────────────────────────────────────────────────

// ─── Slug aliases ─────────────────────────────────────────────────────────────
//
// Las distintas fuentes de PokeDB (The Game Haus, Pikalytics, OP.GG, Limitless)
// usan slugs INCONSISTENTES para el mismo Pokémon en Champions. Ejemplo:
//
//   Eternal Floette →
//     · The Game Haus  → "floette-eternal"   (pokemon_champions_stats)
//     · Pikalytics     → "floette-mega"      (pokemon_builds, usage_stats)
//     · OP.GG          → "floette-eternal-flower"  (team_slots con EVs reales)
//     · Limitless      → "floette" / "floette-eternal" / "floette-mega" (mezclado)
//
// Cuando ProDex pide "floette-eternal" hay que buscar en CUALQUIERA de esos
// slugs. Solución: lista de grupos bidireccionales — cualquier slug del grupo
// resuelve al grupo entero, y las queries SQL hacen `WHERE pokemon_name IN (...)`.
//
// Sólo agrupamos slugs que comparten el MISMO set en Champions VGC. Formas con
// stats/sets distintos (Lycanroc Dusk vs Midday vs Midnight, los 3 Tauros
// Paldea, etc.) NO se agrupan.
const POKEMON_ALIAS_GROUPS: string[][] = [
  // Eternal Floette / Mega Floette: las tres fuentes usan slugs distintos.
  ['floette', 'floette-eternal', 'floette-mega', 'floette-eternal-flower'],
  // Basculegion (M/F): Pikalytics colapsa, TGH/Limitless separan.
  ['basculegion', 'basculegion-male', 'basculegion-female', 'basculegion-m', 'basculegion-f'],
  // Aegislash: cambia Shield ↔ Blade in-game; los sets son los mismos.
  ['aegislash', 'aegislash-blade', 'aegislash-shield'],
  // Palafin: Zero ↔ Hero (Zero to Hero); set único.
  ['palafin', 'palafin-zero', 'palafin-hero'],
  // Meowstic (M/F): Pikalytics colapsa; ambas formas comparten set en VGC.
  ['meowstic', 'meowstic-male', 'meowstic-female', 'meowstic-m', 'meowstic-f'],
  // Gourgeist (cuatro tallas): Pikalytics colapsa; en VGC suelen compartir set.
  ['gourgeist', 'gourgeist-average', 'gourgeist-small', 'gourgeist-large', 'gourgeist-super'],
  // Aliases puros de naming entre fuentes:
  ['ninetales-alola', 'ninetales-alolan'],
  ['sneasel-hisui', 'sneasel-hisuian'],
  ['arcanine-hisui', 'arcanine-hisuian'],
  ['avalugg-hisui', 'avalugg-hisuian'],
  ['typhlosion-hisui', 'typhlosion-hisuian'],
  ['decidueye-hisui', 'decidueye-hisuian'],
  ['samurott-hisui', 'samurott-hisuian'],
  ['lilligant-hisui', 'lilligant-hisuian'],
  ['braviary-hisui', 'braviary-hisuian'],
  ['zoroark-hisui', 'zoroark-hisuian'],
  ['voltorb-hisui', 'voltorb-hisuian'],
  ['electrode-hisui', 'electrode-hisuian'],
  ['growlithe-hisui', 'growlithe-hisuian'],
  ['goodra-hisui', 'goodra-hisuian'],
  ['sliggoo-hisui', 'sliggoo-hisuian'],
  ['weezing-galar', 'weezing-galarian'],
  ['slowbro-galar', 'slowbro-galarian'],
  ['slowking-galar', 'slowking-galarian'],
]

const ALIAS_INDEX: Map<string, string[]> = (() => {
  const m = new Map<string, string[]>()
  for (const group of POKEMON_ALIAS_GROUPS) {
    for (const slug of group) m.set(slug, group)
  }
  return m
})()

// Devuelve TODOS los slugs equivalentes a `name`. Si `name` no está en ningún
// grupo de aliases, devuelve solo `[name]`. La lista siempre va dedupada.
function pokemonAliases(name: string): string[] {
  return ALIAS_INDEX.get(name) ?? [name]
}

// Helper: genera "?,?,?,?" para el operador SQL `IN` con placeholders.
function placeholders(n: number): string {
  return Array(n).fill('?').join(',')
}

// When pokemon_builds has no data (e.g. Froslass in champions-ma), aggregate
// moves/items/abilities/natures/tera from real team_slots data
function buildsFromTeamSlots(
  db: Database.Database,
  pokemonNames: string[],
  regulation: string
): { slot_type: string; value: string; pct: number }[] {
  const ph = placeholders(pokemonNames.length)
  return db.prepare(`
    WITH base AS (
      SELECT ts.move1, ts.move2, ts.move3, ts.move4,
             ts.item, ts.ability, ts.nature, ts.tera_type
      FROM team_slots ts
      JOIN teams t  ON t.id  = ts.team_id
      JOIN placements p ON p.id  = t.placement_id
      JOIN tournaments tr ON tr.id = p.tournament_id
      WHERE ts.pokemon_name IN (${ph}) AND tr.regulation = ?
    ),
    total AS (SELECT COUNT(*) AS n FROM base),
    parts AS (
      SELECT 'move' AS slot_type, move1 AS value FROM base WHERE move1 != '' AND move1 IS NOT NULL
      UNION ALL SELECT 'move', move2 FROM base WHERE move2 != '' AND move2 IS NOT NULL
      UNION ALL SELECT 'move', move3 FROM base WHERE move3 != '' AND move3 IS NOT NULL
      UNION ALL SELECT 'move', move4 FROM base WHERE move4 != '' AND move4 IS NOT NULL
      UNION ALL SELECT 'item',    item       FROM base WHERE item    != '' AND item    IS NOT NULL
      UNION ALL SELECT 'ability', ability    FROM base WHERE ability != '' AND ability IS NOT NULL
      UNION ALL SELECT 'nature',  nature     FROM base WHERE nature  != '' AND nature  IS NOT NULL
      UNION ALL SELECT 'tera',    tera_type  FROM base WHERE tera_type != '' AND tera_type IS NOT NULL
    )
    SELECT slot_type, value, ROUND(COUNT(*) * 100.0 / (SELECT n FROM total), 1) AS pct
    FROM parts
    GROUP BY slot_type, value
    HAVING pct > 0
    ORDER BY slot_type, pct DESC
  `).all(...pokemonNames, regulation) as { slot_type: string; value: string; pct: number }[]
}

// Returns usage stats for all pokemon in a regulation, sorted by usage desc
ipcMain.handle('db:usageStats', (_e, regulation: string) => {
  const db = openDb()
  if (!db) return []
  try {
    return db.prepare(`
      SELECT pokemon_name, usage_pct, usage_count, period
      FROM usage_stats
      WHERE regulation = ?
      ORDER BY usage_pct DESC
    `).all(regulation)
  } finally {
    db.close()
  }
})

// Returns builds (moves, items, abilities) for a pokemon — strips **markdown** from values.
// Falls back to aggregating from team_slots if pokemon_builds has no data for this regulation.
ipcMain.handle('db:pokemonBuilds', (_e, rawName: string, regulation: string) => {
  const db = openDb()
  if (!db) return []
  try {
    const aliases = pokemonAliases(rawName)
    const ph = placeholders(aliases.length)
    const rows = db.prepare(`
      SELECT slot_type, REPLACE(REPLACE(value, '**', ''), '*', '') AS value, pct
      FROM pokemon_builds
      WHERE pokemon_name IN (${ph}) AND regulation = ?
        AND value != '**other**' AND value != '*other*' AND value != 'other'
      ORDER BY slot_type, pct DESC
    `).all(...aliases, regulation) as any[]
    if (rows.length > 0) return rows
    return buildsFromTeamSlots(db, aliases, regulation)
  } finally {
    db.close()
  }
})

// Returns the most-used complete build for a pokemon (for default set button)
ipcMain.handle('db:pokemonDefaultSet', (_e, rawName: string, regulation: string) => {
  const db = openDb()
  if (!db) return null
  try {
    const aliases = pokemonAliases(rawName)
    const ph = placeholders(aliases.length)

    const getTopValues = (slotType: string, limit: number): string[] =>
      (db.prepare(`
        SELECT REPLACE(REPLACE(value, '**', ''), '*', '') AS val
        FROM pokemon_builds
        WHERE pokemon_name IN (${ph}) AND regulation = ? AND slot_type = ?
          AND value NOT IN ('**other**', '*other*', 'other')
        ORDER BY pct DESC LIMIT ?
      `).all(...aliases, regulation, slotType, limit) as any[]).map((r: any) => r.val)

    let moves = getTopValues('move', 4)
    let item  = getTopValues('item', 1)[0] ?? ''
    let ability = getTopValues('ability', 1)[0] ?? ''
    let nature = getTopValues('nature', 1)[0] ?? 'hardy'

    // If pokemon_builds has no data (e.g. Froslass in champions-ma), derive from team_slots
    if (!moves.length && !item && !ability) {
      const tsBuilds = buildsFromTeamSlots(db, aliases, regulation)
      if (!tsBuilds.length) return null
      const byType = (t: string) => tsBuilds.filter(r => r.slot_type === t).map(r => r.value)
      moves   = byType('move').slice(0, 4)
      item    = byType('item')[0] ?? ''
      ability = byType('ability')[0] ?? ''
      nature  = byType('nature')[0] ?? 'hardy'
    }

    // Most common tera_type from actual tournament team_slots
    const teraRow = db.prepare(`
      SELECT ts.tera_type, COUNT(*) AS cnt
      FROM team_slots ts
      JOIN teams t      ON ts.team_id      = t.id
      JOIN placements p ON t.placement_id  = p.id
      JOIN tournaments tr ON p.tournament_id = tr.id
      WHERE ts.pokemon_name IN (${ph}) AND tr.regulation = ? AND ts.tera_type != '' AND ts.tera_type IS NOT NULL
      GROUP BY ts.tera_type
      ORDER BY cnt DESC LIMIT 1
    `).get(...aliases, regulation) as any

    const teraType = teraRow?.tera_type ?? ''

    if (!moves.length && !item && !ability) return null

    // Try stat-by-stat EVs from Pikalytics first
    const evRows = db.prepare(`
      SELECT slot_type, CAST(REPLACE(REPLACE(value, '**', ''), '*', '') AS INTEGER) AS ev_val
      FROM pokemon_builds
      WHERE pokemon_name IN (${ph}) AND regulation = ?
        AND slot_type IN ('ev_hp','ev_atk','ev_def','ev_spa','ev_spd','ev_spe')
      ORDER BY slot_type, pct DESC
    `).all(...aliases, regulation) as { slot_type: string; ev_val: number }[]

    const EV_MAP: Record<string, string> = {
      ev_hp: 'hp', ev_atk: 'attack', ev_def: 'defense',
      ev_spa: 'special-attack', ev_spd: 'special-defense', ev_spe: 'speed',
    }

    const evs: Record<string, number> = { hp: 0, attack: 0, defense: 0, 'special-attack': 0, 'special-defense': 0, speed: 0 }

    if (evRows.length > 0) {
      const seen = new Set<string>()
      for (const row of evRows) {
        if (!seen.has(row.slot_type)) {
          seen.add(row.slot_type)
          const key = EV_MAP[row.slot_type]
          if (key) evs[key] = row.ev_val ?? 0
        }
      }
    } else {
      // Fallback: most common spread from tournament team_slots (OP.GG + Limitless)
      const spreadRow = db.prepare(`
        SELECT ev_hp, ev_atk, ev_def, ev_spa, ev_spd, ev_spe
        FROM team_slots ts
        JOIN teams t ON t.id = ts.team_id
        JOIN placements p ON p.id = t.placement_id
        JOIN tournaments tr ON tr.id = p.tournament_id
        WHERE ts.pokemon_name IN (${ph})
          AND tr.regulation = ?
          AND (ts.ev_hp + ts.ev_atk + ts.ev_def + ts.ev_spa + ts.ev_spd + ts.ev_spe) > 0
        GROUP BY ev_hp, ev_atk, ev_def, ev_spa, ev_spd, ev_spe
        ORDER BY COUNT(*) DESC
        LIMIT 1
      `).get(...aliases, regulation) as any
      if (spreadRow) {
        evs.hp = spreadRow.ev_hp ?? 0
        evs.attack = spreadRow.ev_atk ?? 0
        evs.defense = spreadRow.ev_def ?? 0
        evs['special-attack'] = spreadRow.ev_spa ?? 0
        evs['special-defense'] = spreadRow.ev_spd ?? 0
        evs.speed = spreadRow.ev_spe ?? 0
      }
    }

    return {
      moves: [moves[0] ?? '', moves[1] ?? '', moves[2] ?? '', moves[3] ?? ''],
      item,
      ability,
      teraType,
      nature,
      evs,
    }
  } finally {
    db.close()
  }
})

// Returns tournament team sheets: list of teams with their 6 slots
// Each row is a team_slot joined with placement/player/tournament info
ipcMain.handle('db:tournamentTeams', (_e, regulation: string, limit: number) => {
  const db = openDb()
  if (!db) return []
  try {
    // Get top placements with team slots
    const placements = db.prepare(`
      SELECT
        t.id AS tournament_id, t.name AS tournament_name, t.date,
        pl.name AS player_name, pl.country,
        p.placement, p.record,
        tm.id AS team_id, tm.source_paste
      FROM placements p
      JOIN players pl ON p.player_id = pl.id
      JOIN tournaments t ON p.tournament_id = t.id
      JOIN teams tm ON tm.placement_id = p.id
      WHERE t.regulation = ?
      ORDER BY p.placement ASC, t.date DESC
      LIMIT ?
    `).all(regulation, limit) as any[]

    if (placements.length === 0) return []

    const teamIds = placements.map((r: any) => r.team_id)
    const slots = db.prepare(`
      SELECT team_id, slot, pokemon_name, ability, item, tera_type, nature,
             move1, move2, move3, move4,
             ev_hp, ev_atk, ev_def, ev_spa, ev_spd, ev_spe
      FROM team_slots
      WHERE team_id IN (${teamIds.map(() => '?').join(',')})
      ORDER BY team_id, slot ASC
    `).all(...teamIds) as any[]

    return placements.map((p: any) => ({
      ...p,
      slots: slots.filter((s: any) => s.team_id === p.team_id),
    }))
  } finally {
    db.close()
  }
})

// Returns unique team compositions (6-pokemon cores) sorted by frequency
ipcMain.handle('db:teamCompositions', (_e, regulation: string, limit: number) => {
  const db = openDb()
  if (!db) return []
  try {
    return db.prepare(`
      SELECT p1, p2, p3, p4, p5, p6, SUM(count) AS appearances, source
      FROM team_compositions
      WHERE regulation = ?
      GROUP BY p1, p2, p3, p4, p5, p6
      ORDER BY appearances DESC
      LIMIT ?
    `).all(regulation, limit)
  } finally {
    db.close()
  }
})

// Returns single pokemon usage % in a regulation. Si el slug es un alias de
// Champions (Floette, Aegislash, …), agrega el uso de TODOS los aliases —
// porque Pikalytics colapsa varios slugs en uno solo (ej. floette-mega).
ipcMain.handle('db:pokemonUsage', (_e, rawName: string, regulation: string) => {
  const db = openDb()
  if (!db) return null
  const aliases = pokemonAliases(rawName)
  const ph = placeholders(aliases.length)
  try {
    return db.prepare(`
      SELECT MAX(usage_pct) AS usage_pct,
             SUM(usage_count) AS usage_count,
             MAX(period) AS period
      FROM usage_stats
      WHERE pokemon_name IN (${ph}) AND regulation = ?
    `).get(...aliases, regulation) as { usage_pct: number | null; usage_count: number | null; period: string | null }
      ?? null
  } finally {
    db.close()
  }
})

// Returns Champions-rescaled base stats for a pokemon (from The Game Haus data)
ipcMain.handle('db:championsStats', (_e, rawName: string, regulation: string) => {
  const db = openDb()
  if (!db) return null
  const aliases = pokemonAliases(rawName)
  const ph = placeholders(aliases.length)
  try {
    // Cuando hay varios aliases (Floette, Aegislash…) preferimos la entrada
    // con BST mayor — así floette-eternal (más fuerte) gana sobre floette,
    // y aegislash-blade (offensive) gana sobre aegislash-shield.
    return db.prepare(`
      SELECT hp, atk, def, spa, spd, spe
      FROM pokemon_champions_stats
      WHERE pokemon_name IN (${ph}) AND regulation = ?
      ORDER BY total DESC
      LIMIT 1
    `).get(...aliases, regulation) ?? null
  } finally {
    db.close()
  }
})

// ─── IPC: Turn Assistant proxy (traineracademy.xyz) ──────────────────────────
//
// Proxea POSTs al backend de Trainer Academy, que es donde vive la lógica
// estadística (lookup de escenarios similares en su base de réplicas VGC).
// Lo hacemos desde el proceso main para evitar CORS (el endpoint solo acepta
// el Origin de su propio dominio).
//
// Endpoints:
//   /api/turn-assistant/analyze     → motor estadístico (siempre disponible)
//   /api/turn-assistant-ml/analyze  → motor ML (503/500/502/504 posibles; auto-fallback)
//
// IMPORTANT: la base de datos de TA está entrenada con replays de VGC mainline
// (Reg G/H/I/Worlds 2025), NO Champions. Para combates Champions M-A es muy
// frecuente recibir matchingScenarios = 0. La UI debe manejar ese caso.

const TA_BASE = 'https://traineracademy.xyz'
const TA_TIMEOUT_MS = 20_000

ipcMain.handle('turn-assistant:analyze', async (_e, payload: unknown, useMl = false) => {
  const path = useMl ? '/api/turn-assistant-ml/analyze' : '/api/turn-assistant/analyze'
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TA_TIMEOUT_MS)
  try {
    const res = await fetch(`${TA_BASE}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'accept': 'application/json, text/plain, */*',
        'origin': TA_BASE,
        'referer': `${TA_BASE}/turn-assistant`,
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ProDex/1.0',
      },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    })
    const text = await res.text()
    let data: any = null
    try { data = JSON.parse(text) } catch { /* server returned non-JSON */ }

    if (!res.ok) {
      // Auto-fallback: ML no disponible o error interno del modelo → mismo criterio
      // que 503 (servicio en mantenimiento), pero TA también puede devolver 500
      // p.ej. "ML evaluation failed" si el payload rompe al inferidor.
      const mlDown =
        res.status === 503 ||
        res.status === 502 ||
        res.status === 504 ||
        res.status === 500 ||
        data?.fallback === true
      if (useMl && mlDown) {
        return analyzeStatistical(payload)
      }
      const msg = data?.error || data?.message || text.slice(0, 200) || `HTTP ${res.status}`
      throw new Error(`Turn Assistant API ${res.status}: ${msg}`)
    }
    return data ?? {}
  } catch (err: any) {
    if (err.name === 'AbortError') throw new Error('Turn Assistant API timeout')
    throw err
  } finally {
    clearTimeout(timer)
  }

  async function analyzeStatistical(p: unknown): Promise<any> {
    const r = await fetch(`${TA_BASE}/api/turn-assistant/analyze`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'accept': 'application/json, text/plain, */*',
        'origin': TA_BASE,
        'referer': `${TA_BASE}/turn-assistant`,
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ProDex/1.0',
      },
      body: JSON.stringify(p),
    })
    const t = await r.text()
    let d: any = null
    try { d = JSON.parse(t) } catch { /* ignore */ }
    if (!r.ok) {
      const msg = d?.error || d?.message || t.slice(0, 200) || `HTTP ${r.status}`
      throw new Error(`Turn Assistant API ${r.status}: ${msg}`)
    }
    return d ?? {}
  }
})

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions'
const GROQ_TIMEOUT_MS = 90_000

ipcMain.handle(
  'groq:chat',
  async (
    _e,
    apiKey: string,
    body: {
      model?: string
      messages: { role: string; content: string }[]
      temperature?: number
      max_tokens?: number
    },
  ) => {
    const key = (apiKey ?? '').trim()
    if (!key) throw new Error('Groq API key vacía')
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), GROQ_TIMEOUT_MS)
    try {
      const res = await fetch(GROQ_CHAT_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: body.model ?? 'llama-3.3-70b-versatile',
          messages: body.messages,
          temperature: body.temperature ?? 0.35,
          max_tokens: body.max_tokens ?? 2048,
        }),
        signal: ctrl.signal,
      })
      const text = await res.text()
      let data: any = null
      try {
        data = JSON.parse(text)
      } catch {
        /* plain-text error */
      }
      if (!res.ok) {
        const msg =
          (data?.error?.message ?? data?.message ?? text.slice(0, 400)) || `HTTP ${res.status}`
        throw new Error(`Groq API ${res.status}: ${msg}`)
      }
      const choice = data?.choices?.[0]?.message?.content
      if (typeof choice !== 'string') {
        throw new Error('Groq: respuesta sin texto en choices[0].message.content')
      }
      return {
        content: choice,
        model: String(data?.model ?? body.model ?? 'unknown'),
        usage: data?.usage,
      }
    } catch (err: any) {
      if (err.name === 'AbortError') throw new Error('Groq API timeout')
      throw err
    } finally {
      clearTimeout(timer)
    }
  },
)

// ─── App lifecycle ────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  electronApp.setAppUserModelId('io.wido.prodex')
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
