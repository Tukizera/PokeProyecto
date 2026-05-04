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
| Anthropic API (claude-sonnet-4-6) | Battle Advisor IA |

---

## Estructura de archivos clave
```
prodex-desktop/
├── src/
│   ├── main/index.ts
│   ├── preload/index.ts
│   └── renderer/src/
│       ├── App.tsx                    # Router + QueryClient + rutas
│       ├── main.tsx
│       ├── index.css                  # Tailwind base + scrollbar + dark select fix
│       ├── types/pokemon.ts           # Pokemon, TeamSlot, EVSpread, StatKey, STAT_KEYS
│       ├── api/pokeapi.ts             # fetchPokemon, fetchPokedex, fetchPokedexByIds, fetchMove...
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
│           ├── Pokedex.tsx            # Grid + regulación + búsqueda + filtro tipo
│           ├── PokemonDetail.tsx      # Detalle completo
│           ├── TeamBuilder.tsx        # Constructor equipo propio y rival (mode prop)
│           ├── BattleAdvisor.tsx      # Asistente de turno 2v2 con IA
│           ├── Checklists.tsx         # Tabla de seguimiento
│           └── TypeChart.tsx          # Tabla 18×18
```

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
- `'edit'` → SlotEditor (movimientos, EVs/Naturaleza, Objeto/Habilidad)
- `'coverage'` → TypeCoverage (cobertura ofensiva + debilidades del equipo)
- `'saved'` → SavedTeamsPanel (guardar/cargar/eliminar equipos)
- `'import'` → ImportPanel (importar desde Pokémon Showdown paste)

**Botones en el header**:
- `📋 Importar` — panel de importación Showdown
- `💾 Mis Equipos` — equipos guardados
- `📊 Cobertura` — análisis de tipos
- `Limpiar` — vacía el equipo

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

### `/battle` — Asistente de Turno

Advisor para batallas 2v2 Doubles usando Claude API.

**Layout vertical centrado** (max-w-3xl):
1. Sección "Tu equipo" — fila de sprites + 2 tarjetas activas
2. Divisor ⚔
3. Sección "Equipo rival" — fila de sprites + 2 tarjetas activas
4. Botones: "⚙️ Condiciones de batalla" · "▶ Analizar turno" · "🗑 Reset"
5. Salida del análisis (cards estructuradas)

**Tarjeta de Pokémon activo** (`ActivePokemonCard`):
- Selector dropdown desde el equipo (own/rival team del store)
- Sprite + tipos + Tera + habilidad + objeto
- Barra de HP (slider + color dinámico: verde/amarillo/rojo)
- Estado persistente: Normal / Quemado / Paralizado / Envenenado / Muy env. / Dormido
- Stages de stats: Atq / Def / AtE / DeE / Vel / Precisión / Evasión (−6 a +6)
- **Estados volátiles** (18 opciones toggle): Confusión, Mofa, Otra vez, Inhabilitar, Tormento, Enamorado, Drenadoras, Atrapado, Canto Fúnebre, Maldición, Pesadilla, Sal, Embargo, Bloqueo Cura, Telequinesis, Arraigado, Levitación, Identificado
- Movimientos del slot (display, no editables aquí)

**Fila de sprites del equipo**:
- Pokémon activos al 100% de opacidad, banca al 35%
- Visualización rápida de quién está en campo

**Modal de Condiciones de Batalla** (`BattleConditionsModal`):

*Condiciones globales:*
- Clima: Despejado / Lluvia / Sol intenso / Arena / Nieve + Turnos restantes
- Terreno: Ninguno / Eléctrico / Herboso / Brumoso / Psíquico + Turnos
- Sala: Ninguna / Sala Trucos / Sala Mágica / Sala Extraña + Turnos

*Por lado (Mi lado / Lado rival):*
- Tailwind + turnos
- Reflect + turnos
- Light Screen + turnos
- Aurora Veil + turnos
- Trampas de entrada:
  - Púas (nivel 0–3)
  - Púas Tóxicas (nivel 0–2)
  - Roca Afilada (sí/no)
  - Red Viscosa (sí/no)

Botones: Limpiar todo / Cancelar / Aplicar

**Badge resumen de campo**: muestra iconos de los efectos activos bajo los botones de acción.

**API Claude (`analyze`):**
- URL: `https://api.anthropic.com/v1/messages`
- Headers: `anthropic-dangerous-direct-browser-access: true`
- Model: `claude-sonnet-4-6`, `max_tokens: 1024`
- API key en `localStorage.getItem('anthropic-api-key')` (no en Zustand)
- Botón "🔑 API Key" toggle para mostrar/ocultar el campo

**Formato del prompt:**
Incluye por Pokémon: nombre, tipos, HP%, estado, volátiles, habilidad, objeto, Tera, stats calculados con stages, stages de precisión/evasión, movimientos. Incluye banca de ambos lados. Incluye estado completo del campo con turnos restantes.

Pide respuesta estructurada:
```
PROBABILIDAD DE GANAR: X% — [razón]
POKÉMON 1 — [nombre]: acción + razón
POKÉMON 2 — [nombre]: acción + razón
AMENAZA CLAVE: [amenaza + cómo mitigarla]
```

**Salida estructurada** (`AdvicePanel`): parsea la respuesta en cards con colores:
- Verde → Probabilidad de ganar
- Morado → Recomendación por Pokémon
- Rojo → Amenaza clave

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

---

## Decisiones de diseño importantes

- **Sin importar desde Champions directamente**: Los share codes de Pokémon Champions son tokens opacos cerrados sin API pública. Se optó por importar desde **Pokémon Showdown paste** (estándar universal competitivo).

- **IVs eliminados completamente**: Pokémon Champions no tiene sistema de IVs. Se eliminó toda la UI y lógica relacionada.

- **API key de Anthropic en localStorage**: No en Zustand (no se quiere persistir con el resto del estado ni migrar). Se guarda directamente en `localStorage.getItem('anthropic-api-key')`.

- **`allowedNationalIds` vs `pokedexSlugs`**: Para Champions M-A se usa una lista explícita de 186 IDs nacionales (más precisa que combinar Pokédex + lista de baneados, que tenía errores). Para regulaciones futuras se puede usar cualquiera de los dos sistemas.

- **Equipos guardados compartidos**: `savedTeams[]` es una sola lista. Se puede cargar cualquier equipo guardado tanto en el equipo propio como en el rival.
