import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ChecklistKey, TeamSlot } from '@/types/pokemon'
import { DEFAULT_REGULATION_ID } from '@/data/regulations'

export interface SavedTeam {
  id: string
  name: string
  slots: TeamSlot[]
  createdAt: number
}

interface AppState {
  selectedRegulationId: string
  setRegulation: (id: string) => void

  searchQuery: string
  setSearchQuery: (q: string) => void
  selectedTypes: string[]
  toggleTypeFilter: (type: string) => void
  clearTypeFilters: () => void

  checklists: Record<string, Record<ChecklistKey, boolean>>
  toggleChecklist: (name: string, key: ChecklistKey) => void
  clearChecklists: () => void

  team: TeamSlot[]
  setTeamSlot: (index: number, slot: TeamSlot) => void
  clearTeam: () => void
  activeTeamSlot: number
  setActiveTeamSlot: (index: number) => void

  rivalTeam: TeamSlot[]
  setRivalTeamSlot: (index: number, slot: TeamSlot) => void
  clearRivalTeam: () => void
  activeRivalTeamSlot: number
  setActiveRivalTeamSlot: (index: number) => void

  savedTeams: SavedTeam[]
  saveTeam: (name: string, slots: TeamSlot[]) => void
  deleteSavedTeam: (id: string) => void
  loadTeam: (slots: TeamSlot[]) => void
  loadRivalTeam: (slots: TeamSlot[]) => void
}

const PERFECT_IVS = { hp: 31, attack: 31, defense: 31, 'special-attack': 31, 'special-defense': 31, speed: 31 }
const ZERO_EVS    = { hp: 0,  attack: 0,  defense: 0,  'special-attack': 0,  'special-defense': 0,  speed: 0  }

export const emptySlot = (): TeamSlot => ({
  pokemonId: null,
  pokemonName: null,
  moves: ['', '', '', ''],
  ability: '',
  item: '',
  nature: 'hardy',
  teraType: '',
  evs: { ...ZERO_EVS },
  ivs: { ...PERFECT_IVS },
})

// Ensures any persisted slot (old or new format) is safe to use
function migrateSlot(slot: any): TeamSlot {
  return {
    pokemonId:   slot?.pokemonId   ?? null,
    pokemonName: slot?.pokemonName ?? null,
    moves: Array.isArray(slot?.moves)
      ? ([...slot.moves, '', '', '', ''].slice(0, 4) as [string, string, string, string])
      : [slot?.move1 ?? '', slot?.move2 ?? '', slot?.move3 ?? '', slot?.move4 ?? ''],
    ability:   slot?.ability   ?? '',
    item:      slot?.item      ?? '',
    nature:    slot?.nature    || 'hardy',
    teraType:  slot?.teraType  ?? '',
    evs: slot?.evs ?? { hp: 0, attack: 0, defense: 0, 'special-attack': 0, 'special-defense': 0, speed: 0 },
    ivs: slot?.ivs ?? { hp: 31, attack: 31, defense: 31, 'special-attack': 31, 'special-defense': 31, speed: 31 },
  }
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      selectedRegulationId: DEFAULT_REGULATION_ID,
      setRegulation: (id) => set({ selectedRegulationId: id, searchQuery: '', selectedTypes: [] }),

      searchQuery: '',
      setSearchQuery: (q) => set({ searchQuery: q }),
      selectedTypes: [],
      toggleTypeFilter: (type) =>
        set((s) => ({
          selectedTypes: s.selectedTypes.includes(type)
            ? s.selectedTypes.filter(t => t !== type)
            : [...s.selectedTypes, type],
        })),
      clearTypeFilters: () => set({ selectedTypes: [] }),

      checklists: {},
      toggleChecklist: (name, key) =>
        set((s) => ({
          checklists: {
            ...s.checklists,
            [name]: {
              seen: false, caught: false, shiny: false, favorite: false, battleReady: false,
              ...s.checklists[name],
              [key]: !(s.checklists[name]?.[key] ?? false),
            },
          },
        })),
      clearChecklists: () => set({ checklists: {} }),

      team: Array(6).fill(null).map(emptySlot),
      setTeamSlot: (index, slot) =>
        set((s) => {
          const team = [...s.team]
          team[index] = slot
          return { team }
        }),
      clearTeam: () => set({ team: Array(6).fill(null).map(emptySlot) }),
      activeTeamSlot: 0,
      setActiveTeamSlot: (i) => set({ activeTeamSlot: i }),

      rivalTeam: Array(6).fill(null).map(emptySlot),
      setRivalTeamSlot: (index, slot) =>
        set((s) => {
          const rivalTeam = [...s.rivalTeam]
          rivalTeam[index] = slot
          return { rivalTeam }
        }),
      clearRivalTeam: () => set({ rivalTeam: Array(6).fill(null).map(emptySlot) }),
      activeRivalTeamSlot: 0,
      setActiveRivalTeamSlot: (i) => set({ activeRivalTeamSlot: i }),

      savedTeams: [],
      saveTeam: (name, slots) =>
        set((s) => ({
          savedTeams: [
            ...s.savedTeams,
            { id: Date.now().toString(), name, slots: slots.map(migrateSlot), createdAt: Date.now() },
          ],
        })),
      deleteSavedTeam: (id) =>
        set((s) => ({ savedTeams: s.savedTeams.filter(t => t.id !== id) })),
      loadTeam: (slots) => set({ team: slots.map(migrateSlot) }),
      loadRivalTeam: (slots) => set({ rivalTeam: slots.map(migrateSlot) }),
    }),
    {
      name: 'prodex-storage',
      version: 4,
      migrate: (persisted: any) => ({
        ...persisted,
        team: Array.isArray(persisted?.team)
          ? persisted.team.map(migrateSlot)
          : Array(6).fill(null).map(emptySlot),
        rivalTeam: Array.isArray(persisted?.rivalTeam)
          ? persisted.rivalTeam.map(migrateSlot)
          : Array(6).fill(null).map(emptySlot),
        savedTeams: Array.isArray(persisted?.savedTeams) ? persisted.savedTeams : [],
      }),
      partialize: (s) => ({
        selectedRegulationId: s.selectedRegulationId,
        checklists: s.checklists,
        team: s.team,
        rivalTeam: s.rivalTeam,
        savedTeams: s.savedTeams,
      }),
    }
  )
)
