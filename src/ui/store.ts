'use client'

/**
 * Isolated plugin UI state for `krusch:furnishings`.
 * Never extends Pascal's `useScene`, `useEditor`, or `useViewer` stores.
 */

import { create } from 'zustand'
import type {
  BudgetTier,
  FurnishingDomain,
  PlantSeason,
  StylePreset,
} from '../furnishings/types'

export type FurnishingsScheduleTab = 'rooms' | 'electronics' | 'botanicals' | 'audit' | 'bom'

interface FurnishingsUiState {
  stylePreset: StylePreset
  budgetTier: BudgetTier
  season: PlantSeason
  includeInteriorFurniture: boolean
  includeElectronics: boolean
  includeHouseplants: boolean
  includeRugsAndDecor: boolean
  includeExteriorLandscaping: boolean
  searchQuery: string
  activeDomain: FurnishingDomain | ''
  defaultRoomName: string
  placeX: string
  placeZ: string
  placeRotDeg: number
  scheduleTab: FurnishingsScheduleTab
  markupPct: number
  salesTaxPct: number
  lockedRooms: string[]
  setStylePreset: (v: StylePreset) => void
  setBudgetTier: (v: BudgetTier) => void
  setSeason: (v: PlantSeason) => void
  setIncludeInteriorFurniture: (v: boolean) => void
  setIncludeElectronics: (v: boolean) => void
  setIncludeHouseplants: (v: boolean) => void
  setIncludeRugsAndDecor: (v: boolean) => void
  setIncludeExteriorLandscaping: (v: boolean) => void
  setSearchQuery: (q: string) => void
  setActiveDomain: (d: FurnishingDomain | '') => void
  setDefaultRoomName: (r: string) => void
  setPlaceX: (x: string) => void
  setPlaceZ: (z: string) => void
  setPlaceRotDeg: (deg: number) => void
  setScheduleTab: (t: FurnishingsScheduleTab) => void
  setMarkupPct: (v: number) => void
  setSalesTaxPct: (v: number) => void
  toggleLockedRoom: (roomId: string) => void
  clearLockedRooms: () => void
}

function clampPct(v: number, max = 200): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0
}

export const useFurnishingsUi = create<FurnishingsUiState>((set) => ({
  stylePreset: 'mid-century',
  budgetTier: 'mid-tier',
  season: 'summer',
  includeInteriorFurniture: true,
  includeElectronics: true,
  includeHouseplants: true,
  includeRugsAndDecor: true,
  includeExteriorLandscaping: true,
  searchQuery: '',
  activeDomain: '',
  defaultRoomName: 'Living Room',
  placeX: '',
  placeZ: '',
  placeRotDeg: 0,
  scheduleTab: 'rooms',
  markupPct: 0,
  salesTaxPct: 0,
  lockedRooms: [],
  setStylePreset: (stylePreset) => set({ stylePreset }),
  setBudgetTier: (budgetTier) => set({ budgetTier }),
  setSeason: (season) => set({ season }),
  setIncludeInteriorFurniture: (includeInteriorFurniture) => set({ includeInteriorFurniture }),
  setIncludeElectronics: (includeElectronics) => set({ includeElectronics }),
  setIncludeHouseplants: (includeHouseplants) => set({ includeHouseplants }),
  setIncludeRugsAndDecor: (includeRugsAndDecor) => set({ includeRugsAndDecor }),
  setIncludeExteriorLandscaping: (includeExteriorLandscaping) => set({ includeExteriorLandscaping }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setActiveDomain: (activeDomain) => set({ activeDomain }),
  setDefaultRoomName: (defaultRoomName) => set({ defaultRoomName }),
  setPlaceX: (placeX) => set({ placeX }),
  setPlaceZ: (placeZ) => set({ placeZ }),
  setPlaceRotDeg: (placeRotDeg) => set({ placeRotDeg: Number.isFinite(placeRotDeg) ? placeRotDeg : 0 }),
  setScheduleTab: (scheduleTab) => set({ scheduleTab }),
  setMarkupPct: (markupPct) => set({ markupPct: clampPct(markupPct, 200) }),
  setSalesTaxPct: (salesTaxPct) => set({ salesTaxPct: clampPct(salesTaxPct, 25) }),
  toggleLockedRoom: (roomId) =>
    set((state) => ({
      lockedRooms: state.lockedRooms.includes(roomId)
        ? state.lockedRooms.filter((id) => id !== roomId)
        : [...state.lockedRooms, roomId],
    })),
  clearLockedRooms: () => set({ lockedRooms: [] }),
}))
