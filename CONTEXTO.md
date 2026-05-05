# ProDex Desktop — Contexto del Proyecto

## ¿Qué es?
Replica desktop de [ProDex](https://www.wido.io) (app iOS de Wido) para Windows, enfocada en VGC competitivo de Pokémon Champions. Portable `.exe`, sin instalador.

## Ubicación
```
C:\ProyectoA\
├── prodex-desktop/                    ← proyecto principal
├── Iniciar ProDex.bat                 ← doble clic para abrir en modo dev
├── Compilar ProDex Portable.bat       ← genera el .exe
└── CONTEXTO.md                        ← este archivo
```

## Comandos
```bash
cd C:\ProyectoA\prodex-desktop

npm run dev            # Abre Electron en modo desarrollo (hot reload)
npm run build          # Build de producción → out/
npm run dist:portable  # Genera release\ProDex-portable.exe
```

---

## Stack técnico
| Tecnología | Uso |
|---|---|
| Electron + electron-vite | App desktop, empaquetado portable |
| React 18 + TypeScript | UI |
| TailwindCSS | Estilos (tema oscuro) |
| TanStack Query | Caché de PokéAPI (`staleTime: Infinity`) |
| Zustand + persist | Estado global persistido en localStorage |
| React Router DOM (HashRouter) | Navegación entre páginas |
| PokéAPI | Fuente de datos online |
| traineracademy.xyz API | Turn Assistant — análisis estadístico + ML VGC (proxy IPC desde `main`) |
| Groq Cloud (OpenAI-compatible) | Fallback de turno cuando TA no devuelve escenarios; la clave va en UI → `localStorage` |
| better-sqlite3 | Acceso nativo a PokeDB SQLite desde el proceso main |
| PokeDB (SQLite local) | Estadísticas de uso, builds, torneos — ver abajo |

---

## Estructura de archivos clave
```
prodex-desktop/
├── src/
│   ├── main/index.ts                  # Electron + IPC: PokeDB, turn-assistant, groq:chat
│   ├── preload/index.ts               # contextBridge: window.api.db / turnAssistant / groq
│   └── renderer/src/
│       ├── App.tsx                    # Router + QueryClient + rutas
│       ├── main.tsx
│       ├── index.css                  # Tailwind base + scrollbar + dark select fix
│       ├── types/pokemon.ts           # Pokemon, TeamSlot, EVSpread, StatKey, STAT_KEYS
│       ├── api/
│       │   ├── pokeapi.ts             # fetchPokemon, fetchPokemonWithFallbacks, fetchPokedex, fetchMove, FORM_ALIASES
│       │   ├── turnAssistant.ts       # tipos TA + slug→Showdown + buildTa* + analyzeTurn + rankCombinations + generateReasons
│       │   ├── groqAdvisor.ts         # prompt criterio TA + JSON usuario + runGroqTurnAdvisor + groqAdviceToTaResponse
│       │   └── pokedb.ts              # hooks React Query para PokeDB + tipos + ProDexApi
│       ├── store/appStore.ts          # Zustand store (versión 4)
│       ├── data/
│       │   ├── regulations.ts         # Regulaciones VGC + CHAMPIONS_MA_IDS (186 IDs)
│       │   ├── typeColors.ts          # TYPE_COLORS, TYPE_CHART, STAT_COLORS, STAT_NAMES
│       │   └── vgcItems.ts            # ~80 objetos VGC + ALL_TYPES_FOR_TERA
│       ├── utils/
│       │   └── showdownParser.ts      # parseShowdownTeam, scaleEvsToChampions, ParsedPokemon
│       ├── components/
│       │   ├── layout/
│       │   │   ├── Layout.tsx
│       │   │   ├── Sidebar.tsx        # Nav + filtros tipo (6 rutas)
│       │   │   └── TitleBar.tsx
│       │   └── ui/
│       │       ├── TypeBadge.tsx
│       │       ├── StatBar.tsx
│       │       └── PokemonSprite.tsx
│       └── pages/
│           ├── Pokedex.tsx            # Grid + regulación + búsqueda + filtro tipo + badges de uso%
│           ├── PokemonDetail.tsx      # Detalle completo + tab Meta (builds de DB)
│           ├── TeamBuilder.tsx        # Constructor equipo propio y rival (mode prop) + Meta DB tab
│           ├── BattleAdvisor.tsx      # Turn Assistant: TA → retry ML → fallback Groq; UI campo API key
│           ├── Checklists.tsx         # Tabla de seguimiento
│           └── TypeChart.tsx          # Tabla 18×18
```

---

---

## Integración PokeDB

### ¿Qué es PokeDB?
Proyecto separado en `C:\PokeDB\` — base de datos SQLite local (`C:\PokeDB\db\pokedb.sqlite`) poblada por scrapers Python desde Pikalytics, Limitless TCG y RK9.gg. Contiene datos competitivos reales: estadísticas de uso, builds más usadas, equipos de torneo.

### Tablas relevantes en SQLite
| Tabla | Contenido |
|---|---|
| `usage_stats` | `pokemon_name`, `usage_pct`, `usage_count`, `period`, `regulation` |
| `pokemon_builds` | `pokemon_name`, `regulation`, `slot_type` (move/item/ability/nature/tera/teammate/**ev_spread**/**ev_hp/atk/def/spa/spd/spe**), `value`, `pct` |
| `team_slots` | `team_id`, `slot`, `pokemon_name`, `ability`, `item`, `tera_type`, `nature`, `move1..4`, `ev_hp/atk/def/spa/spd/spe` |
| `teams` | `id`, `placement_id`, `source_paste` |
| `placements` | `id`, `player_id`, `tournament_id`, `placement`, `record` |
| `players` | `id`, `name`, `country` |
| `tournaments` | `id`, `name`, `date`, `regulation` |
| `team_compositions` | `p1..p6`, `count`, `source`, `regulation` |
| `pokemon_champions_stats` | `pokemon_name`, `regulation`, `display_name`, `hp/atk/def/spa/spd/spe`, `total`, `type1`, `type2`, `ability1`, `ability2`, `hidden_ability`, `is_mega`, `is_form` |

**Nota importante**: Los valores en `pokemon_builds` vienen con formato markdown de Pikalytics (ej: `**close-combat**`, `**unburden**`). Siempre hacer strip en SQL:
```sql
REPLACE(REPLACE(value, '**', ''), '*', '') AS value
```
Y filtrar: `value NOT IN ('**other**', '*other*', 'other')`

**Cobertura de `pokemon_builds` por `slot_type`** (Pikalytics, regulación `champions-ma`):
- Movimientos / objetos / habilidades / compañeros: ✅ presentes con %
- **Naturalezas**: ✅ presentes con %
- **Tera tipo**: ✅ presente con % (también se cruza con `team_slots` para validar)
- **EV spreads**: ✅ presentes — `slot_type = 'ev_spread'` es el string completo (`"28 Atk / 4 Def / 30 Spe"`) y los seis `slot_type = 'ev_hp/atk/def/spa/spd/spe'` son los valores numéricos individuales (0–32 en Champions). Cuando Pikalytics no tiene EVs para un Pokémon (ej. fuera del top 50) se hace fallback a la spread más común en `team_slots` (OP.GG + Limitless).

**Tabla `pokemon_champions_stats`** — Pokédex maestro de Champions. Aporta los stats base **reescalados** de Champions M-A (≈ +75 HP / +20 al resto respecto al juego clásico, con excepciones individuales como Eternal Floette), tipos primario/secundario, y las habilidades **posibles** (no la más usada — eso sigue en `pokemon_builds`). Cobertura: 266 entradas (179 base + 32 formas + 55 megas), 245 con tipos/habilidades. Las 21 sin tipos son megas exclusivas de Champions (Mega Chandelure, Mega Dragonite, Mega Excadrill, Mega Greninja, Mega Skarmory, …) que no existen en juegos clásicos. El `pokemon_name` es el mismo slug que `team_slots.pokemon_name`, con normalización de género y overrides Champions hechos en `main/index.ts → normalizePokemonName()` (`-male/-female` strip + `floette → floette-eternal`).

### Arquitectura IPC (Electron)

```
SQLite (C:\PokeDB\db\pokedb.sqlite)
  └── main/index.ts          [ipcMain.handle('db:*')] — better-sqlite3
        └── preload/index.ts  [contextBridge → window.api.db.*]
              └── renderer   [api/pokedb.ts → useQuery hooks]
```

**Instalación de better-sqlite3** (módulo nativo):
```bash
cd C:\ProyectoA\prodex-desktop
npm install better-sqlite3
npx electron-rebuild -f -w better-sqlite3
```
⚠️ Requiere `electron-rebuild` porque es un módulo nativo compilado. Cambios en main/preload requieren reiniciar la app completa (no hot-reload).

### IPC Handlers — `main/index.ts`

```typescript
const DB_PATH = 'C:/PokeDB/db/pokedb.sqlite'

function openDb(): Database.Database | null {
  try { return new Database(DB_PATH, { readonly: true }) } catch { return null }
}

// Todos los handlers abren/cierran la DB en cada llamada (patrón try/finally)
```

| Handler | Parámetros | Retorna |
|---|---|---|
| `db:usageStats` | `regulation` | `UsageStat[]` ordenado por uso desc |
| `db:pokemonBuilds` | `pokemonName, regulation` | `PokemonBuild[]` (strip markdown, sin 'other'; con fallback a `team_slots`) |
| `db:pokemonDefaultSet` | `pokemonName, regulation` | `DbDefaultSet \| null` — top moves/item/ability/nature/tera + EVs reales |
| `db:tournamentTeams` | `regulation, limit` | `TournamentTeam[]` con `slots[]` embebidos |
| `db:teamCompositions` | `regulation, limit` | `TeamComposition[]` por frecuencia |
| `db:pokemonUsage` | `pokemonName, regulation` | `SingleUsage \| null` |
| `db:championsStats` | `pokemonName, regulation` | `ChampionsStats \| null` — `{hp,atk,def,spa,spd,spe}` reescalados de `pokemon_champions_stats` |

**`db:pokemonDefaultSet`** — lógica de compilación (actualizada):
```typescript
// Top 4 moves, top 1 item, top 1 ability, top 1 nature → de pokemon_builds
// Si pokemon_builds está vacío → fallback a buildsFromTeamSlots() (CTE que
//   agrega moves/items/abilities/natures/tera desde team_slots reales)
// Most common tera_type → JOIN team_slots + placements + tournaments

// EVs (orden de prioridad):
//   1. Stat-by-stat de pokemon_builds donde slot_type IN ('ev_hp','ev_atk',...)
//      — viene de Pikalytics, top % por stat (266 entradas con datos)
//   2. Fallback: spread más común en team_slots (OP.GG + Limitless) que sume > 0
//   3. Si nada coincide → todos a 0
```

### API del renderer — `api/pokedb.ts`

```typescript
// Tipos exportados
export interface UsageStat { pokemon_name, usage_pct, usage_count, period }
export interface PokemonBuild { slot_type: 'move'|'item'|'ability'|'nature'|'tera'|'ev_spread'|'teammate'|'ev_hp'|'ev_atk'|'ev_def'|'ev_spa'|'ev_spd'|'ev_spe', value, pct }
export interface TournamentSlot { team_id, slot, pokemon_name, ability, item, tera_type, nature, move1..4, ev_hp/atk/def/spa/spd/spe }
export interface TournamentTeam { tournament_id, tournament_name, date, player_name, country, placement, record, team_id, source_paste, slots: TournamentSlot[] }
export interface DbDefaultSet { moves: [string,string,string,string], item, ability, teraType, nature, evs }
export interface ChampionsStats { hp, atk, def, spa, spd, spe }

// Hooks React Query (staleTime: Infinity)
export function useUsageStats(regulation: string)
export function usePokemonBuilds(pokemonName: string | null | undefined, regulation: string)
export function useTournamentTeams(regulation: string, limit = 60)
export function useTeamCompositions(regulation: string, limit = 30)
export function usePokemonUsage(pokemonName: string | null | undefined, regulation: string)
export function useChampionsStats(pokemonName: string | null | undefined, regulation: string)

// Helpers
export function buildsByType(builds: PokemonBuild[], type: PokemonBuild['slot_type']): PokemonBuild[]
export function usageMap(stats: UsageStat[]): Map<string, number>

// Helper centralizado — devuelve el stat base correcto: Champions si la DB
// tiene el Pokémon, fallback a PokéAPI clásico si no. Lo usan los 3 sitios
// que dibujan stats (PokemonDetail, TeamBuilder/EVEditor; el Turn Assistant ya no arma prompt Claude).
export const CHAMPS_STAT_MAP: Record<string, keyof ChampionsStats>
export function getBaseStat(stat, champStats, pokeData): number
export function getBaseTotal(champStats, pokeData): number
```

### Integración en cada página

#### Pokédex (`Pokedex.tsx`)
- Carga `useUsageStats(selectedRegulationId)` una vez por regulación
- Crea `usageByName = usageMap(usageStats)` (Map de nombre → %)
- Cada `PokemonCard` recibe `usagePct={usageByName.get(entry.name)}`
- Badge morado en top-right de la carta cuando `usagePct > 0`: `42%`

#### PokemonDetail (`PokemonDetail.tsx`)
- Nueva tab **"Meta"** (además de Stats, Movimientos, Habilidades, Evoluciones, Checklist)
- Carga `usePokemonBuilds(pokemon.name, selectedRegulationId)`, `usePokemonUsage` y **`useChampionsStats`**
- Tab Meta muestra: badge de uso%, top moves con barras de progreso, top items, grid de habilidad/naturaleza/tera, EV spreads, compañeros de equipo
- Tab **Stats** sustituye los stats clásicos de PokéAPI por los **stats Champions reescalados** (`pokemon_champions_stats`) cuando la DB los tiene. Si los hay, muestra un banner morado *"Champions M-A — Stats reescalados"*; si no, fallback transparente al stat clásico de PokéAPI. La fila Total también suma usando los Champions stats.

#### TeamBuilder (`TeamBuilder.tsx`)
- **SlotEditor** tiene 4 tabs: `Movimientos | Meta DB | EVs/Nat. | Objeto/Hab.`
- Tab **EVs / Nat.** → `EVEditor`:
  - Carga `useChampionsStats(slot.pokemonName, regulation)` y usa `getBaseStat()` para todas las filas de stats. Cuando la DB tiene el Pokémon, los stats base mostrados (columna "Base") son los Champions reescalados; el cálculo de stat final con EV + naturaleza usa esos valores. Fallback automático a stats clásicos de PokéAPI si la DB no tiene la entrada.
  - El botón `⚡ Aplicar set más usado` (en MetaPanel) llama a `db:pokemonDefaultSet` que ahora rellena los **EVs reales** de la DB (Pikalytics stat-by-stat → fallback a top spread de torneo) en lugar de dejarlos en cero.
- Tab **Meta DB** → `MetaPanel`:
  - Carga `usePokemonBuilds(slot.pokemonName, regulation)`
  - Botón `⚡ Aplicar set más usado` → llama `window.api.db.pokemonDefaultSet` y aplica al slot
  - **Barra "Movimientos actuales · N/4"** con los 4 slots actuales y botón × en cada uno para limpiarlo individualmente. Si está lleno muestra hint inline `Lleno → reemplaza el slot 4`.
  - Lista de moves más usados (clic para añadir al slot, muestra % en badge morado). Si hay slot vacío lo llena; si todos están llenos reemplaza el slot 4 (con tooltip y badge `↻ 4`). Solo se deshabilitan los moves que ya están en el slot (✓ accent).
  - Lista de items más usados (clic para seleccionar)
  - Lista de abilities más usadas (clic para seleccionar)
- **MovePicker** (tab Movimientos): muestra sección "Top Meta" primero con %, luego "Otros movimientos"
- **ItemAbilityEditor** (tab Objeto/Hab.): meta items en sección "Top Meta" al inicio con %
- **PokemonPicker** (botón ⚡): async, consulta DB primero → fallback a `defaultSets.ts` hardcodeado
- **Botón ⚡ Sets por defecto** (sidebar): async, consulta DB por cada slot con Pokémon
- **FeaturedTeamsPanel** (🏆 Top Equipos):
  - Carga `useTournamentTeams(regulation, 80)` desde DB
  - Si hay datos de DB: muestra equipos reales con player, torneo, placement, record, país
  - Botón "Cargar" carga el equipo completo con moves/item/ability/nature/tera/EVs
  - Toggle "Ver clásicos" / "Ver torneos DB" para alternar entre DB y `FEATURED_TEAMS` hardcodeados
  - Si no hay datos de DB: fallback automático a los equipos hardcodeados

### window.api.db (preload/index.ts)

```typescript
window.api = {
  window: { minimize, maximize, close, isMaximized },
  db: {
    usageStats: (regulation) => ipcRenderer.invoke('db:usageStats', regulation),
    pokemonBuilds: (pokemonName, regulation) => ipcRenderer.invoke('db:pokemonBuilds', pokemonName, regulation),
    tournamentTeams: (regulation, limit) => ipcRenderer.invoke('db:tournamentTeams', regulation, limit),
    teamCompositions: (regulation, limit) => ipcRenderer.invoke('db:teamCompositions', regulation, limit),
    pokemonUsage: (pokemonName, regulation) => ipcRenderer.invoke('db:pokemonUsage', pokemonName, regulation),
    pokemonDefaultSet: (pokemonName, regulation) => ipcRenderer.invoke('db:pokemonDefaultSet', pokemonName, regulation),
    championsStats: (pokemonName, regulation) => ipcRenderer.invoke('db:championsStats', pokemonName, regulation),
  }
}
```

### ID de regulación en la DB

Los `regulation` strings que usa la DB coinciden con los `id` de `REGULATIONS` en `data/regulations.ts`. Por ejemplo: `'champions-ma'`.

---

## Rutas de la app (`App.tsx`)

| Ruta | Componente | Descripción |
|---|---|---|
| `/` | `<Pokedex />` | Pokédex con filtros |
| `/pokemon/:id` | `<PokemonDetail />` | Detalle de Pokémon |
| `/team` | `<TeamBuilder />` | Equipo propio (mode="own") |
| `/rival` | `<TeamBuilder mode="rival" />` | Equipo rival |
| `/battle` | `<BattleAdvisor />` | Asistente de turno |
| `/checklists` | `<Checklists />` | Listas de seguimiento |
| `/typechart` | `<TypeChart />` | Tabla de tipos |

---

## Estado persistido — Zustand versión 4

```typescript
// localStorage key: 'prodex-storage'

export interface SavedTeam {
  id: string
  name: string
  slots: TeamSlot[]
  createdAt: number
}

// State shape:
{
  selectedRegulationId: string,
  checklists: Record<string, Record<ChecklistKey, boolean>>,

  // Equipo propio
  team: TeamSlot[6],
  activeTeamSlot: number,
  setTeamSlot, clearTeam, setActiveTeamSlot,

  // Equipo rival
  rivalTeam: TeamSlot[6],
  activeRivalTeamSlot: number,
  setRivalTeamSlot, clearRivalTeam, setActiveRivalTeamSlot,

  // Equipos guardados
  savedTeams: SavedTeam[],
  saveTeam(name, slots), deleteSavedTeam(id), loadTeam(slots), loadRivalTeam(slots),

  // Pokédex
  selectedTypes: string[],
  toggleTypeFilter, clearTypeFilters,
}
```

### Historial de migraciones Zustand
| Versión | Cambio |
|---|---|
| 0 | Formato inicial (`move1/2/3/4`) |
| 1 | `moves[]`, agrega `teraType`, `evs` |
| 2 | Agrega `ivs` (IVs individuales) |
| 3 | Agrega `rivalTeam` + acciones rival |
| 4 | Agrega `savedTeams[]` + `saveTeam/deleteSavedTeam/loadTeam/loadRivalTeam` |

### TeamSlot (estructura actual)
```typescript
{
  pokemonId: number | null
  pokemonName: string | null
  moves: [string, string, string, string]  // slugs
  ability: string
  item: string       // slug de objeto VGC
  nature: string     // 'hardy', 'timid', etc.
  teraType: string
  evs: {
    hp: number             // 0–32
    attack: number         // 0–32
    defense: number        // 0–32
    'special-attack': number   // 0–32
    'special-defense': number  // 0–32
    speed: number          // 0–32
  }
  // NOTA: No existen IVs en Pokémon Champions
}
```

---

## Formato de EVs / Stats — Pokémon Champions

Champions usa un sistema diferente al VGC estándar:

| Parámetro | Estándar VGC | Pokémon Champions |
|---|---|---|
| IVs | 0–31 por stat | **No existen** |
| EVs por stat | 0–252 | **0–32** |
| Total EVs | 510 | **66** |
| Fórmula HP | `floor((2*base + iv + floor(ev/4) + 100) * 50/100 + 60)` | **`base + ev`** |
| Fórmula otros | `floor((floor((2*base + iv + floor(ev/4)) * 50/100 + 5) * natureMod))` | **`floor((base + ev) * natureMod)`** |
| Naturaleza | ×1.1 / ×0.9 | **igual** |

```typescript
// calcFinalStat en TeamBuilder.tsx y BattleAdvisor.tsx
function calcFinalStat(base: number, ev: number, natureMod: number, isHp: boolean): number {
  if (isHp) return base + ev
  return Math.floor((base + ev) * natureMod)
}
```

---

## Regulaciones VGC (`data/regulations.ts`)

### Interfaz
```typescript
interface Regulation {
  id: string
  name: string
  description: string
  allowedNationalIds?: number[]   // lista explícita de IDs nacionales (Champions M-A)
  pokedexSlugs?: string[]         // Pokédex de PokéAPI a combinar (M-B y anteriores)
  bannedSpecies?: string[]        // slugs excluidos (opcional)
}
```

### Implementadas
| ID | Nombre | Período | Método |
|---|---|---|---|
| `champions-ma` | Reg M-A | 8 abr – 17 jun 2026 | `allowedNationalIds` (186 IDs) |
| `champions-mb` | Reg M-B | Próximamente | `pokedexSlugs` (placeholder) |

### Champions M-A — Los 186 Pokémon
Se usa una lista explícita de IDs nacionales (`CHAMPIONS_MA_IDS`) obtenida de Bulbapedia.
No hay lista de baneados: se filtra directamente por pertenencia a los 186 IDs.
Ejemplos: Venusaur (3), Charizard (6), Pikachu (25), Raichu (26), Gardevoir (282), Garchomp (445), Mewtwo no está incluido, Koraidon/Miraidon tampoco.

---

## Pokédex — `fetchPokedexByIds`

Para regulaciones con `allowedNationalIds`, se usa esta función en lugar de combinar múltiples Pokédex:

```typescript
// api/pokeapi.ts
export async function fetchPokedexByIds(ids: number[]): Promise<NationalDexEntry[]> {
  const idSet = new Set(ids)
  const data = await fetchJSON(`${BASE}/pokedex/1/`)  // Pokédex nacional completo
  return data.pokemon_entries
    .filter(e => idSet.has(e.entry_number))
    .map(e => ({ name: e.pokemon_species.name, nationalId: e.entry_number }))
}
```

---

## Páginas implementadas

### `/` — Pokédex
- Grid con artwork oficial, selector de regulación, búsqueda por nombre/número
- Filtros por tipo en sidebar (toggle, multi-select)
- Lazy loading por tarjeta

### `/pokemon/:id` — Detalle
- Sprite + toggle shiny, tipos, estadísticas, habilidades
- Cadena de evoluciones clickeable
- Movimientos por nivel en S/V
- Checklist personal (Visto / Capturado / Shiny / Favorito / Listo VGC)

### `/team` y `/rival` — Constructor de Equipo

`TeamBuilder` acepta `mode?: 'own' | 'rival'`. Las selecciones de store se bifurcan según el modo:

```typescript
const team        = mode === 'own' ? store.team        : store.rivalTeam
const setTeamSlot = mode === 'own' ? store.setTeamSlot : store.setRivalTeamSlot
// etc.
```

**SlotEditor** recibe `setTeamSlot` como prop (no lo llama directo del store, para soportar ambos modos).

**Tabs del panel derecho** (`rightTab`):
- `'edit'` → SlotEditor (movimientos, Meta DB, EVs/Naturaleza, Objeto/Habilidad)
- `'coverage'` → TypeCoverage (cobertura ofensiva + debilidades del equipo)
- `'saved'` → SavedTeamsPanel (guardar/cargar/eliminar equipos)
- `'import'` → ImportPanel (importar desde Pokémon Showdown paste)
- `'featured'` → FeaturedTeamsPanel (equipos de torneo desde PokeDB)

**Botones en el header**:
- `🏆 Top Equipos` — equipos reales de torneo desde PokeDB
- `📋 Importar` — panel de importación Showdown
- `💾 Mis Equipos` — equipos guardados
- `📊 Cobertura` — análisis de tipos
- `Limpiar` — vacía el equipo

**SlotEditor — 4 tabs**:
- `Movimientos` — 4 MoveSlotButtons + MovePicker (con Top Meta de DB)
- `Meta DB` — MetaPanel: set más usado de DB, moves/items/abilities clicables
- `EVs / Nat.` — EVEditor con naturaleza + tera tipo + sliders
- `Objeto / Hab.` — ItemAbilityEditor con meta items y abilities de DB arriba

#### EVs / Naturaleza (tab `evs`)
- Sin IVs (no existen en Champions)
- Total EVs: 0–66 (barra con colores verde/accent/rojo)
- Por stat: slider 0–32 + input numérico + stat final calculada con naturaleza
- Naturaleza: ×1.1/×0.9 mostrado con ▲/▼ en verde/rojo
- Tera Tipo: selector de todos los tipos

#### Guardar/Cargar equipos (`SavedTeamsPanel`)
- Input de nombre + botón Guardar → crea entrada en `savedTeams[]`
- Lista de equipos guardados con sprites, nombre, fecha, conteo
- Botones Cargar (carga en propio o rival según mode) y × (eliminar)
- Los equipos guardados son compartidos entre propio y rival (se puede cargar en cualquiera)

#### Importar desde Showdown (`ImportPanel`)
- Textarea para pegar texto en formato Pokémon Showdown
- Preview del conteo de Pokémon detectados
- Importación async en paralelo: para cada Pokémon parsea slug → intenta fetch → fallbacks de forma regional → escala EVs → busca objeto → carga en slot
- Indicadores por Pokémon: cargando / ✓ ok / ✗ error con mensaje
- Auto-cierra el panel tras importación exitosa

### `/battle` — Turn Assistant (Trainer Academy + Groq)

Herramienta **doubles 2v2** alineada con el criterio de [Trainer Academy Turn Assistant](https://traineracademy.xyz/turn-assistant): primero datos reales (réplicas / ML de TA); si no hay escenarios útiles (típico en **Reg. Champions M-A**), **fallback automático con Groq** si el usuario configuró API key.

**Layout** (max-w-3xl, scroll vertical):
1. **Cabecera**: título, checkbox **Motor ML TA** (por defecto activo), campo **Groq API key** + enlace a consola Groq.
2. **Tu equipo** — fila de sprites (activos opacos, banca atenuada) + 2 `ActivePokemonCard`.
3. Divisor ⚔
4. **Equipo rival** — igual.
5. Resumen de campo (`FieldSummary`) + botones **Condiciones de batalla** · **Analizar turno** · **Reset**.

**Tarjeta de Pokémon activo** (`ActivePokemonCard`):
- Selector desde `team` / `rivalTeam` del store.
- Sprite + tipos (PokéAPI) + Tera + habilidad + objeto (`VGC_ITEMS`).
- HP % con slider; **stages** −6…+6 (Atq, Def, AtE, DeE, Vel, Pre, Eva).
- Checkbox **“Usar stages como filtro estricto”** → flag `filterStats` en el payload TA (más preciso, menos matches en TA).
- **Volátiles**: lista extensa (valores alineados con TA / Showdown); toggle “más” para opciones raras.
- Movimientos del slot (solo lectura).

**Modal `BattleConditionsModal`**: clima / terreno / sala + turnos; por bando Tailwind, Reflect, Light Screen, Aurora Veil + turnos; púas / púas tóxicas (nivel) / Stealth Rock / Sticky Web. Misma estructura que envía TA (`TaBattleConditions`).

---

#### Flujo de análisis (`BattleAdvisor.tsx`)

1. **POST vía IPC** `turn-assistant:analyze` con `{ pokemonData, battleConditions, yourTeam, opponentTeam }` (nombres normalizados a **Showdown** con `slugToShowdownName` en `api/turnAssistant.ts`).
2. Checkbox **Motor ML TA**: primer request usa `/api/turn-assistant-ml/analyze` o `/api/turn-assistant/analyze` según flag.
3. Si la respuesta es **vacía en práctica** (`isEmptyStatisticalResponse`: no `mlPowered`, `matchingScenarios === 0`, sin `topCombinations` ni `combinations`), se **reintenta una vez** forzando el endpoint ML de TA.
4. Si **aun así** está vacío y hay **Groq API key** (campo en UI o `localStorage` clave `groq-api-key`):
   - Se arma un JSON de batalla con `buildGroqBattleUserJson` (`api/groqAdvisor.ts`): regulación activa, condiciones, activos + banca, HP/stages/volátiles, movimientos/ítems/habilidades/Tera/EVs.
   - **System prompt** (`TA_STYLE_SYSTEM_PROMPT`): mismo *espíritu* que TA — **par de acciones** por turno, **ranking por delta** (mejora estimada de probabilidad de victoria), considerando dobles, velocidad, Protect, spread, campo, pantallas, etc.
   - IPC `groq:chat` → `https://api.groq.com/openai/v1/chat/completions` (modelo por defecto `llama-3.3-70b-versatile`, timeout ~90s).
   - La respuesta JSON se normaliza y se convierte en un **`TaAnalyzeResponse` sintético** (`groqAdviceToTaResponse`) para **reutilizar** barra de evaluación, chip de confianza, `rankCombinations` y tarjetas tipo TA. `adviceSource === 'groq'`: banner violeta y texto aclaratorio.
5. **Amenaza clave** (`keyThreat` del JSON Groq) se muestra en `result.message` bajo las combinaciones.

**Persistencia de clave Groq**: `localStorage` clave `groq-api-key`; guardado al **blur** del input. Un archivo **`prodex-desktop/.env`** con `GROQ_API_KEY` puede existir en desarrollo pero **no está cableado** al handler IPC en la versión actual (la clave efectiva es la del campo / `localStorage`).

---

#### Proceso principal — `src/main/index.ts`

| Handler | Rol |
|---|---|
| `turn-assistant:analyze` | `fetch` POST a `https://traineracademy.xyz/api/turn-assistant(-ml)/analyze` con headers `Origin`/`Referer` del sitio (evita CORS). Si `useMl` y respuesta de error **500, 502, 503 o 504** (o `fallback` en body), **reintenta** al endpoint **estadístico** (ML caído o `ML evaluation failed`). |
| `groq:chat` | POST Bearer a Groq; el renderer envía la key en cada llamada (no se lee `process.env` en el flujo actual). |

**Preload** (`src/preload/index.ts`): expone `window.api.turnAssistant.analyze` y `window.api.groq.chat`.

---

#### Criterio de ranking en cliente (`api/turnAssistant.ts` — `rankCombinations`)

Réplica del frontend de Trainer Academy:
- **Estadístico**: ordenar `topCombinations` por `winRate` descendente; `delta = (winRate - baseline) / 100`.
- **ML o Groq sintético**: ordenar `combinations` por `delta` descendente; preferir entradas con `delta ≥ 0` hasta 5, si no al menos top 5.

**Razones en tarjetas** (`generateReasons`): si el servidor no manda `reasons[]`, heurística como TA (target con `&` = spread, `protect`, `switch`, Tera flags, etc.).

**Equipo revelado** (`buildTaTeam`): `revealed: true` solo para nombres en la lista de activos (comportamiento tipo TA), no “todos revelados” por defecto.

---

#### Limitaciones conocidas (TA)

- La base de réplicas de TA está orientada a **VGC mainline** (Reg G/H/I, Worlds 2025). **Champions M-A** suele dar **0 escenarios** en el motor estadístico.
- El ML de TA puede responder **500**; el proxy hace fallback estadístico y/o el usuario cae en **Groq**.

---

#### Obsoleto respecto a versiones anteriores de este documento

- El asistente de batalla **ya no usa Claude/Anthropic** ni `anthropic-api-key` en esta pantalla.
- No se construye un único “prompt plano” con stats Champions para un solo modelo: el flujo es **payload estructurado a TA** y **JSON + system prompt a Groq**.

### `/checklists` — Mis Listas
- Tabla con todos los Pokémon de la regulación activa
- Checkboxes: Visto / Capturado / Shiny / Favorito / Listo VGC
- Barras de progreso + filtros + búsqueda

### `/typechart` — Tabla de Tipos
- Matriz 18×18 completa con highlight interactivo

---

## Showdown Parser (`utils/showdownParser.ts`)

```typescript
export interface ParsedPokemon {
  species: string         // nombre original ("Gardevoir-Mega")
  slug: string            // slug primario ("gardevoir-mega")
  slugFallbacks: string[] // alternativas ("gardevoir-megaevolución", "gardevoir")
  item: string            // slug del objeto
  ability: string         // slug de la habilidad
  nature: string          // nombre en minúsculas
  teraType: string        // tipo en minúsculas
  moves: [string, string, string, string]  // slugs de movimientos
  evs: EVSpread           // en escala Showdown (0-252)
}

export function parseShowdownTeam(text: string): ParsedPokemon[]
export function scaleEvsToChampions(evs: EVSpread): EVSpread
// Si total ≤ 66 y max/stat ≤ 32: sin cambios
// Si no: escalado proporcional a 66 total, cap 32 por stat
```

**Normalizaciones de slug para formas regionales:**
- `-alola` ↔ `-alolan`
- `-galar` ↔ `-galarian`
- `-hisui` ↔ `-hisuian`
- Fallback siempre incluye el nombre base (primer componente antes de `-`)

**Flujo de importación:**
1. Parse del texto Showdown → `ParsedPokemon[]` (máx 6)
2. Para cada uno: `fetchPokemon(slug)` → si falla, intenta `slugFallbacks` uno a uno
3. `scaleEvsToChampions(evs)` → EVs en formato Champions
4. Busca ítem en `VGC_ITEMS` por slug (si no encuentra, queda vacío)
5. Valida habilidad contra las del Pokémon (si no coincide, usa la primera)
6. `setTeamSlot(i, slot)` para cada Pokémon encontrado

---

## CSS — Fixes globales (`index.css`)

```css
html, body, #root {
  color-scheme: dark;   /* ← forza dark mode en elementos nativos */
}

select {
  background-color: #1a1a2a;
  color: #f0f0f8;
  color-scheme: dark;
}

select option {
  background-color: #1a1a2a;
  color: #f0f0f8;
}
```

**Problema resuelto:** `bg-surface-DEFAULT` en Tailwind es `rgba(255,255,255,0.05)` — prácticamente transparente. En Windows, los `<select>` nativos mostraban el fondo del sistema (blanco) con texto blanco del tema → invisible. Fix: fondo sólido `#1a1a2a` + `color-scheme: dark`.

---

## Objetos VGC (`data/vgcItems.ts`)

~80 objetos en categorías:
- Choice (Band, Scarf, Specs)
- Power (Life Orb, Assault Vest, Expert Belt, Loaded Dice)
- Defensive (Leftovers, Rocky Helmet, Focus Sash, Air Balloon)
- Utility (Mental Herb, Safety Goggles, Clear Amulet, Covert Cloak, Weakness Policy, Booster Energy, etc.)
- Type Boost (Charcoal, Mystic Water, Dragon Fang, etc.)
- Resist Berries (Occa, Passho, Wacan, Yache, Chople, etc.)
- Healing Berries (Sitrus, Lum, Iapapa, etc.)
- Stat Berries (Salac, Liechi, Petaya, etc.)

---

## Sidebar — Navegación

```typescript
// Sidebar.tsx — 6 items
'/'           → Pokédex   (con filtros de tipo, solo en esta ruta)
'/team'       → Equipo
'/rival'      → Rival
'/checklists' → Listas
'/battle'     → Batalla
'/typechart'  → Tipos
```

---

## Bugs conocidos / resueltos

| Bug | Causa | Fix |
|---|---|---|
| Pokémon DLC no aparecían | Solo se cargaba Pokédex `paldea` | Agregar `kitakami` + `blueberry` |
| Tab Equipo crasheaba | localStorage con `move1/2/3/4` viejo | Migración v0→v1 |
| Tab Stats crasheaba | `slot.ivs` undefined | Bump v2 + fallback |
| Hooks-in-loops en TypeCoverage | `useQuery` en `.map()` | Refactor a 6 hooks fijos |
| EVs/stats erróneos | Fórmula VGC estándar con IVs | Fórmula Champions sin IVs |
| EV bar siempre verde | `remaining = 510 - used` | Cambiar a `66 - used` |
| EV slider demasiado lleno | `ev / 252` | Cambiar a `ev / 32` |
| SlotEditor ignoraba modo rival | `useAppStore()` interno fijo a equipo propio | Pasar `setTeamSlot` como prop |
| `select` blanco sobre blanco | `bg-surface-DEFAULT` transparente en Windows | CSS global + `bg-bg-card` sólido |
| Pokédex incompleto/incorrecto | Lista de slugs + ban list inexacta | 186 IDs explícitos en `CHAMPIONS_MA_IDS` |
| DB no respondía (PokeDB) | `better-sqlite3` compilado para Node.js del sistema, no Electron | `npx electron-rebuild -f -w better-sqlite3` |
| Valores DB con `**markdown**` | Pikalytics almacena `**close-combat**` etc. | Strip en SQL: `REPLACE(REPLACE(value,'**',''),'*','')` |
| Moves no asignables desde MetaPanel | `slotsFull` deshabilitaba todos los botones cuando los 4 slots ya estaban llenos (típico tras `⚡` o cargar equipo de torneo) | MetaPanel ahora muestra una barra "Movimientos actuales" con × para limpiar slots; clic en meta con slots llenos reemplaza el slot 4 |
| Torneos muestran 3-4 Pokémon en vez de 6 | `FeaturedSprite` usa `animate-pulse` permanente si `fetchPokemon` falla. Causa real: especies cuyo slug base NO tiene endpoint en PokéAPI (`aegislash` requiere `aegislash-shield`, `basculegion` → `basculegion-male`, `maushold` → `maushold-family-of-four`, `mimikyu` → `mimikyu-disguised`, etc.). Los Megas exclusivos de Champions sí resuelven contra PokéAPI directamente, así que ese no era el problema. | `fetchPokemonWithFallbacks` en `api/pokeapi.ts` con tabla `FORM_ALIASES` para especies que requieren forma específica + fallback genérico `-f` → `-female` + alias regionales + strip Mega + nombre base. Cubre Aegislash, Basculegion, Maushold, Mimikyu, Urshifu, Toxtricity, Oricorio, Lycanroc, Wishiwashi, Minior, Eiscue, Morpeko, Zacian/Zamazenta, los 4 genios (Tornadus/Thundurus/Landorus/Enamorus), Keldeo, Meloetta, Shaymin, Giratina, Tauros Paldea (3 razas). `FeaturedSprite` muestra `?` con tooltip del slug solo si TODO el chain falla; `handleLoadDb` también usa la función para cargar los 6 slots. |

---

## Decisiones de diseño importantes

- **Sin importar desde Champions directamente**: Los share codes de Pokémon Champions son tokens opacos cerrados sin API pública. Se optó por importar desde **Pokémon Showdown paste** (estándar universal competitivo).

- **IVs eliminados completamente**: Pokémon Champions no tiene sistema de IVs. Se eliminó toda la UI y lógica relacionada.

- **API key de Groq (Turn Assistant)**: se guarda en `localStorage` bajo la clave `groq-api-key`, mediante el campo en la pantalla `/battle` (blur). No va en Zustand. **No commitear** claves; el archivo `.env` con `GROQ_API_KEY` no está conectado al IPC en el código actual.

- **`allowedNationalIds` vs `pokedexSlugs`**: Para Champions M-A se usa una lista explícita de 186 IDs nacionales (más precisa que combinar Pokédex + lista de baneados, que tenía errores). Para regulaciones futuras se puede usar cualquiera de los dos sistemas.

- **Equipos guardados compartidos**: `savedTeams[]` es una sola lista. Se puede cargar cualquier equipo guardado tanto en el equipo propio como en el rival.

- **PokeDB read-only**: La DB se abre siempre con `{ readonly: true }`. ProDex nunca escribe en PokeDB; los scrapers en `C:\PokeDB\` son los únicos que la populan.

- **DB-first, hardcoded-fallback**: Para sets por defecto y equipos, la app consulta primero la DB y usa los datos hardcodeados de `defaultSets.ts` / `featuredTeams.ts` solo si la DB no tiene datos. Esto permite que la app funcione sin conexión a PokeDB (aunque con datos desactualizados).

- **`slot.pokemonName` es el slug de PokéAPI**: Cuando se carga un Pokémon, `pokemonName` se guarda como `pokemon.name` (slug, ej: `gardevoir`). Este mismo valor se usa para consultar la DB en `db:pokemonBuilds` y `db:pokemonDefaultSet`. Los slugs de la DB (`pokemon_name` en `team_slots`) deben coincidir con los de PokéAPI para que los sprites carguen correctamente.

- **Torneo sprites**: `FeaturedSprite` usa `fetchPokemonWithFallbacks(slug)`. PokéAPI exige slugs de forma específica para varias especies (Aegislash, Basculegion, Maushold, Mimikyu, Urshifu, Toxtricity, los genios incarnate, etc.) — el slug "base" devuelve 404. La función mantiene una tabla `FORM_ALIASES` con esos casos y además acepta sufijos cortos (`-f` → `-female`), alias regionales (`-alola`/`-alolan`), Megas Champions y nombre base como último recurso. Solo muestra placeholder `?` (con tooltip del slug original) si TODA la cadena falla.

---

## Cambios recientes

### 5 may 2026 — Turn Assistant: Trainer Academy + fallback Groq

**Problema**: La API de Trainer Academy no tiene réplicas suficientes para **Reg. Champions M-A**; el motor estadístico devuelve 0 escenarios; el ML de TA a veces falla (p. ej. HTTP 500 `ML evaluation failed`).

**Cambios implementados**:

1. **`api/turnAssistant.ts`**: ranking y razones alineados al frontend de TA; `buildTaTeam` con `revealed` solo para activos; helpers `rankCombinations`, `generateReasons` (spread `&` en target, etc.).
2. **`main/index.ts`**: proxy `turn-assistant:analyze` con **fallback al estadístico** no solo en 503 sino también en **500, 502, 504** cuando el intento era ML.
3. **`api/groqAdvisor.ts`**: system prompt con **mismo criterio objetivo** que Turn Assistant (pares de jugadas, delta de win-rate); `buildGroqBattleUserJson`; `runGroqTurnAdvisor`; `groqAdviceToTaResponse` para reutilizar la UI de TA.
4. **`preload/index.ts`**: `window.api.groq.chat`.
5. **`pages/BattleAdvisor.tsx`**: flujo TA → retry ML → **Groq si sigue vacío** y hay key; estado `adviceSource` (`ta` | `groq`); campo API key + copy; panel vacío explicando Champions vs mainline.
6. **`CONTEXTO.md`**: esta sección y reescritura completa de `/battle` (se elimina documentación obsoleta de Claude en esa pantalla).

**Seguridad**: rotar cualquier API key expuesta en chats o commits; preferir solo `localStorage` en la máquina del usuario.

### Mar 5 may 2026 (noche) — Fix: aliases de slug entre fuentes (Floette, Aegislash, …)

**Síntoma**: Eternal Floette no tomaba EVs cuando se aplicaba el botón *⚡ Aplicar set más usado*. Los moves/item/ability sí venían pero los 6 EVs se quedaban en cero.

**Causa raíz**: las cuatro fuentes de PokeDB usan **slugs distintos** para el mismo Pokémon en Champions:

| Pokémon | The Game Haus | Pikalytics | OP.GG | Limitless |
|---|---|---|---|---|
| Eternal Floette | `floette-eternal` | `floette-mega` | `floette-eternal-flower` | mezclado |
| Basculegion | `basculegion-male/female` | `basculegion` | — | `basculegion`, `-f` |
| Aegislash | `-blade/-shield` | `aegislash` | — | `aegislash`, `-blade` |
| Palafin | `-hero/-zero` | `palafin` | — | `palafin` |
| Meowstic | `-male/-female` | — | — | `meowstic`, `-f` |
| Gourgeist | `-average/-small/-large/-super` | — | — | `gourgeist` |
| Ninetales-alolan | `ninetales-alola` | `ninetales-alola` | — | `ninetales-alola`, `ninetales-alolan` |

ProDex llamaba `db:pokemonDefaultSet('floette-eternal', 'champions-ma')` y la query usaba `WHERE pokemon_name = 'floette-eternal'`. Como `pokemon_builds` solo tiene `floette-mega` (Pikalytics) y los EVs reales están en `team_slots.pokemon_name = 'floette-eternal-flower'` (OP.GG), todo el flujo devolvía vacío.

**Solución** (`prodex-desktop/src/main/index.ts`):

1. Reemplazado `normalizePokemonName(s) → string` por `pokemonAliases(s) → string[]`. Ahora se mantiene una lista de **grupos bidireccionales** (`POKEMON_ALIAS_GROUPS`): cualquier slug del grupo resuelve al grupo entero. Los grupos solo agrupan slugs que comparten el mismo set en Champions VGC; formas con stats/sets distintos (Lycanroc Dusk vs Midday, los 3 Tauros Paldea) NO se agrupan.

2. Añadido `placeholders(n)` y refactorizadas las **5 queries** (`db:pokemonBuilds`, `db:pokemonDefaultSet` ×4 sub-queries, `db:pokemonUsage`, `db:championsStats` y la función `buildsFromTeamSlots`) para usar `WHERE pokemon_name IN (?, ?, ...)` con la lista expandida.

3. `db:pokemonUsage` ahora **agrega** (`MAX(usage_pct)`, `SUM(usage_count)`) en vez de devolver una sola fila — Pikalytics tiene `floette-mega` en `champions-ma` (21.4%) y `floette-eternal` en `champions-tournaments` (16.9%); pedir cualquier alias devuelve el más alto.

4. `db:championsStats` añade `ORDER BY total DESC LIMIT 1`: cuando un alias mapea a varias entradas en `pokemon_champions_stats` (ej. Floette base con BST 686 y Eternal Floette con BST 826), gana el más fuerte — que es el que el usuario realmente está editando en el Team Builder cuando carga "Floette Eternal".

**Verificado** ejecutando las queries refactorizadas contra la DB real:

```
floette-eternal → set por defecto:
  Moves: protect, dazzling-gleam, moonblast, calm-mind
  Item: floettite
  Ability: fairy-aura
  EVs: 0/0/2/32/0/32  (= 66 EVs Champions, viene de OP.GG)
```

Grupos cubiertos por `POKEMON_ALIAS_GROUPS`: Floette/Eternal, Basculegion (M/F), Aegislash (Blade/Shield), Palafin (Zero/Hero), Meowstic (M/F), Gourgeist (4 tallas), `*-alola` ↔ `*-alolan`, `*-hisui` ↔ `*-hisuian` (×14 especies de Hisui), `*-galar` ↔ `*-galarian`. Para añadir más grupos en el futuro, basta con extender la lista.

### Mar 5 may 2026 (tarde) — Fix: Top Equipos + Meta DB vacíos tras `--reset`

**Síntoma reportado por el usuario**: la pestaña *Meta DB* del SlotEditor estaba vacía y los Pokémon cargados desde *Top Equipos* (FeaturedTeamsPanel) no traían builds ni EVs automáticamente.

**Causa raíz** — la base de datos PokeDB se había reseteado en algún momento y solo se había vuelto a poblar con `python init_db.py --only champions-stats`. Inspección directa con `sqlite3`:

| Tabla | Filas antes | Filas después |
|---|---|---|
| `pokemon_builds` | **0** | 4,488 |
| `team_slots` | **0** | 91,080 |
| `usage_stats` | **0** | 200 |
| `tournaments` | **0** | 205 |
| `pokemon_champions_stats` | 266 | 266 (intacto) |

Sin `pokemon_builds` los hooks `usePokemonBuilds`, `useUsageStats` y `useTournamentTeams` devolvían arrays vacíos, por lo que `MetaPanel` renderizaba el estado *"Sin datos de meta en PokeDB para este Pokémon"* y el panel de Top Equipos caía al fallback hardcoded `FEATURED_TEAMS` (sin moves/EVs).

**Solución parte 1** — repoblado de la DB ejecutando los 4 scrapers que se habían perdido:
```bash
python init_db.py --only pikalytics limitless rk9 opgg
```
Tiempo total ≈ 21 min (Pikalytics 7m, Limitless 10m, RK9 30s, OP.GG 2m24s).

**Solución parte 2** — fix de `handleLoadDb` en `TeamBuilder.tsx > FeaturedTeamsPanel`. El bug era estructural y se camuflaba con la DB vacía: las dos fuentes de *Top Equipos* son **complementarias** y ninguna trae el set entero:

| Fuente | n_slots (champions-ma) | sin moves | sin EVs |
|---|---|---|---|
| `limitless` | 84,504 | 0 | **84,504 (todos)** |
| `opgg`      | 300    | **300 (todos)** | 0 |

El código original solo hacía fallback a `pokemonDefaultSet` cuando los EVs eran todos 0 (caso Limitless), pero **no** cuando los moves estaban vacíos (caso OP.GG). Resultado: los equipos OP.GG cargaban con item + ability + EVs correctos pero **sin movimientos**.

Cambios concretos:
1. Detección por campo de qué falta en cada `dbSlot` (`allEvsZero`, `allMovesEmpty`, `noItem`, `noAbility`, `noNature`, `noTera`).
2. Una sola llamada a `pokemonDefaultSet` por slot incompleto que rellena solo los huecos (no pisa lo que ya vino del DB).
3. Fallback robusto para items/abilities Champions-exclusivas: si la habilidad del DB no está en `pk.abilities` de PokéAPI, se preserva el slug crudo en vez de caer a `pk.abilities[0]` (antes se perdía la habilidad real). Igual para items: si el slug no está en `VGC_ITEMS`, se devuelve crudo (preserva megastones de Champions como `glimmoranite`, `kangaskhanite`, etc.).
4. `nature` deja de defaultear a `'hardy'` durante la construcción del slot — se queda en `''` para que `noNature` lo detecte y el fallback pueda mejorarla. Solo si después de todo sigue vacía, se asigna `'hardy'`.

Resultado: cualquier equipo cargado desde *Top Equipos* (sea OP.GG, Limitless o RK9) llega con los 6 campos completos. Si la DB no tiene un Pokémon concreto en `pokemon_builds`, el slot queda con lo que vino del torneo y nada más (igual que antes), pero ese caso es ahora muy minoritario.

### Mar 5 may 2026 — Stats Champions reescalados en toda ProDex

**Contexto**: PokeDB añadió la tabla `pokemon_champions_stats` (266 entradas, 245 con tipos/habilidades), que contiene los stats base **reescalados** del juego *Pokémon Champions M-A*. Los stats clásicos de PokéAPI/Showdown son distintos (Champions suma ≈ +75 HP / +20 al resto, con excepciones individuales) y por eso TeamBuilder mostraba números incorrectos.

**Cambios**:

1. **Backend (`main/index.ts`)**:
   - Nuevo handler IPC `db:championsStats(pokemonName, regulation)` → `{hp,atk,def,spa,spd,spe} | null`. Aplica `normalizePokemonName()` (strip `-male/-female`, override `floette → floette-eternal`).
   - `db:pokemonDefaultSet` ahora rellena `evs` con valores **reales**: prioridad 1 = Pikalytics stat-by-stat (`pokemon_builds.slot_type IN ('ev_hp','ev_atk',…)`), prioridad 2 = spread más común en `team_slots` (OP.GG + Limitless) que sume > 0, fallback = ceros. Antes siempre devolvía 0s.

2. **Preload + `api/pokedb.ts`**:
   - Expuesto `championsStats` en el bridge.
   - Tipo `ChampionsStats` y hook `useChampionsStats(pokemonName, regulation)` (staleTime: Infinity).
   - Helpers centralizados `CHAMPS_STAT_MAP`, `getBaseStat(stat, champStats, pokeData)` y `getBaseTotal(champStats, pokeData)` con la regla "Champions si la DB lo tiene, fallback PokéAPI si no".

3. **PokemonDetail.tsx** (tab Stats):
   - Carga `useChampionsStats` con `pokemon.name` + `selectedRegulationId`.
   - Cuando hay stats Champions, sustituye los valores en cada `<StatBar>` y muestra un banner morado *"Champions M-A — Stats reescalados"*. El total también se calcula con `getBaseTotal()`.

4. **TeamBuilder.tsx** (`EVEditor`):
   - Ya tenía `useChampionsStats`; refactorizado para usar el helper compartido `getBaseStat()` (eliminado `CHAMPS_STAT_MAP` duplicado local).
   - Ahora la columna "Base" y el cálculo de stat final con EVs + naturaleza usan los stats Champions cuando existen.

5. **BattleAdvisor.tsx** (nota histórica — **ya no aplica al código actual**):
   - En el momento de ese cambio, esta pantalla usaba `buildPokemonBlock` + `buildPrompt` y `useChampionsStats` para un LLM.
   - **Estado actual (may 2026)**: Turn Assistant → **Trainer Academy** + **Groq** (`groqAdvisor.ts`); no hay `buildPrompt` ni stats Champions embebidos en un prompt Anthropic en `BattleAdvisor.tsx`.

**Resultado**: Pokédex Detail y Team Builder consumen `pokemon_champions_stats` con fallback transparente. El listado “tres superficies” ya no incluye al Battle Advisor para stats Champions (sigue mostrando tipos vía PokéAPI en las tarjetas activas).

### Lun 4 may 2026 — Fix del Meta DB y sprites de Top Equipos

Sesión enfocada en dos bugs reportados sobre el Team Builder.

#### 1) `MetaPanel` — no se podían asignar movimientos desde "Meta DB"

**Síntoma**: en la pestaña Meta DB del SlotEditor, los botones de los movimientos meta no respondían al clic cuando el Pokémon ya tenía 4 movimientos asignados (escenario muy frecuente: tras usar `⚡` o cargar un equipo de torneo).

**Diagnóstico**: la condición `disabled = inSlot || slotsFull` deshabilitaba TODOS los botones cuando los 4 slots estaban llenos, sin ofrecer al usuario forma de liberar un slot desde esa misma pestaña.

**Solución** (`prodex-desktop/src/renderer/src/pages/TeamBuilder.tsx`):
- Nueva sub-sección **"Movimientos actuales · N/4"** al inicio del `MetaPanel`, con grid 2×2 mostrando los 4 movimientos del slot. Cada uno tiene botón × para limpiarlo individualmente. Slots vacíos se muestran como pills con borde dashed e italic "vacío".
- `addMove(moveName)` ya no es un no-op cuando los slots están llenos: reemplaza el slot 4 (último).
- Quitado `slotsFull` del `disabled`. Solo se deshabilitan los movimientos ya presentes en el slot (estado `inSlot` con ✓ accent).
- Cuando los 4 slots están llenos, los botones meta clicables muestran un sutil `↻ 4` y un `title="Reemplazará el slot 4"` para dejar claro qué va a pasar antes del clic.
- Hint inline al lado del header "Lleno → reemplaza el slot 4" cuando aplica.
- Nueva función helper interna `clearMoveAt(idx)` invocada por los × de los slots.

#### 2) `FeaturedSprite` / Top Equipos — algunos slots mostraban `?` pulsante / sprites faltantes

**Síntoma 1 (sesión anterior)**: equipos de torneo de PokeDB renderizaban solo 3-4 sprites en vez de los 6 reales.

**Síntoma 2 (esta sesión)**: tras el primer fix los 6 slots se renderizaban, pero algunos quedaban como placeholder `?`. El usuario lo atribuyó a los Megas exclusivos de Champions.

**Diagnóstico**: hipótesis inicial errónea — los Megas exclusivos de Champions (`chandelure-mega`, `golurk-mega`, `floette-mega`, `meganium-mega`, etc.) **sí** existen en PokéAPI con ese mismo slug y devuelven 200. El primer fix no era estrictamente necesario para ellos.

La causa real, verificada queryeando los 68 slugs distintos de los top 80 equipos de `champions-ma` contra PokéAPI, eran 4 slugs base que PokéAPI no expone directamente:

| Slug en PokeDB | Slug real en PokéAPI |
|---|---|
| `aegislash` | `aegislash-shield` |
| `basculegion` | `basculegion-male` |
| `maushold` | `maushold-family-of-four` |
| `mimikyu` | `mimikyu-disguised` |

(El usuario probablemente vio `?` sobre Aegislash, que cambia entre forma escudo y forma espada en batalla — visualmente parece una transformación tipo Mega.)

Adicionalmente quedaba el caso `tauros-paldea-blaze` cayendo al Tauros base; PokéAPI lo expone como `tauros-paldea-blaze-breed` (idem aqua y combat).

**Solución** (`prodex-desktop/src/renderer/src/api/pokeapi.ts`):
- Nuevo helper público `buildPokemonSlugFallbacks(slug)` que produce una lista ordenada de slugs alternativos a probar.
- Nueva función `fetchPokemonWithFallbacks(slug)` que itera la lista hasta obtener un 200, y solo lanza si toda la cadena falla.
- Tabla `FORM_ALIASES` con ~25 entradas para especies que requieren forma específica: Aegislash, Basculegion, Maushold, Mimikyu, Urshifu, Toxtricity, Oricorio, Lycanroc, Wishiwashi, Minior, Eiscue, Morpeko, Zacian, Zamazenta, los 4 genios incarnate (Tornadus/Thundurus/Landorus/Enamorus), Keldeo, Meloetta, Shaymin, Giratina, las 3 razas de Tauros Paldea, y los sufijos `-f` → `-female` para Basculegion / Meowstic / Indeedee.
- Las reglas de fallback se aplican en orden: alias explícito → strip Mega + alias del base → `-f` → `-female` → alias regionales (`-alola`/`-alolan`, `-galar`/`-galarian`, `-hisui`/`-hisuian`) → nombre base como último recurso.
- `FeaturedSprite` pasó a usar `fetchPokemonWithFallbacks` con queryKey separada `['pokemon-fb', slug]` y `retry: false`. Si toda la cadena falla, ahora renderiza un placeholder `?` con `title={slug}` (tooltip con el slug original) en vez del `animate-pulse` infinito anterior.
- `handleLoadDb` (acción "Cargar" del FeaturedTeamsPanel) también usa `fetchPokemonWithFallbacks` para que los 6 slots se rellenen siempre — antes los Pokémon con slug Champions-only se saltaban silenciosamente.

**Verificación**: contra los 68 slugs distintos del top 80 de equipos `champions-ma`, antes del fix había 4 sin resolver y 1 cayendo al base genérico; después del fix son 0 sin resolver y todos resuelven al sprite correcto (con 5 cambios de redirección: aegislash→shield, basculegion→male, maushold→family-of-four, mimikyu→disguised, tauros-paldea-blaze→blaze-breed).

#### Archivos tocados
- `prodex-desktop/src/renderer/src/api/pokeapi.ts` — añadidos `FORM_ALIASES`, `buildPokemonSlugFallbacks`, `fetchPokemonWithFallbacks`.
- `prodex-desktop/src/renderer/src/pages/TeamBuilder.tsx` — `MetaPanel` rediseñado con barra de movimientos actuales + lógica de reemplazo; `FeaturedSprite` y `handleLoadDb` migrados a `fetchPokemonWithFallbacks`.
- `CONTEXTO.md` — actualizada tabla de bugs, secciones de MetaPanel/torneo sprites y estructura de archivos.
