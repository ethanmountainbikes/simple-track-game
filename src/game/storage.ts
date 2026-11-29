import type { EventId } from './events.ts'

export type Save = {
  sprint100: number | null
  hurdles110: number | null
  longJump: number | null
  seenHowTo: boolean
  muted: boolean
}

const KEY = 'simple-track-game'

const EMPTY: Save = {
  sprint100: null,
  hurdles110: null,
  longJump: null,
  seenHowTo: false,
  muted: false,
}

function empty(): Save {
  return { ...EMPTY }
}

export function loadSave(): Save {
  try {
    if (typeof localStorage === 'undefined') return empty()
    const raw = localStorage.getItem(KEY)
    if (!raw) return empty()
    const parsed = JSON.parse(raw) as Partial<Save>
    return {
      sprint100: numberOrNull(parsed.sprint100),
      hurdles110: numberOrNull(parsed.hurdles110),
      longJump: numberOrNull(parsed.longJump),
      seenHowTo: parsed.seenHowTo === true,
      muted: parsed.muted === true,
    }
  } catch {
    return empty()
  }
}

export function writeSave(save: Save) {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(KEY, JSON.stringify(save))
  } catch {
    // Private mode and full storage can reject writes. The meet still runs.
  }
}

export function bestFor(save: Save, id: EventId): number | null {
  return save[id]
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
