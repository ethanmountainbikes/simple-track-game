import type { EventId } from './events.ts'
import type { Hair } from './looks.ts'

export type Save = {
  marks: Partial<Record<EventId, number>>
  seenHowTo: boolean
  muted: boolean
  look: number
  hair: Hair | null
}

const KEY = 'simple-track-game'
const HAIR: readonly Hair[] = ['crop', 'buzz', 'ponytail', 'braids', 'shaved', 'curls']

function empty(): Save {
  return { marks: {}, seenHowTo: false, muted: false, look: 0, hair: null }
}

export function loadSave(): Save {
  try {
    if (typeof localStorage === 'undefined') return empty()
    const raw = localStorage.getItem(KEY)
    if (!raw) return empty()
    const parsed = JSON.parse(raw) as Partial<Save> & {
      sprint100?: unknown
      hurdles110?: unknown
      longJump?: unknown
    }
    const marks: Partial<Record<EventId, number>> = {}
    if (parsed.marks && typeof parsed.marks === 'object') {
      for (const [id, value] of Object.entries(parsed.marks)) {
        const number = numberOrNull(value)
        if (number != null) marks[id as EventId] = number
      }
    }
    const legacy: Array<[EventId, unknown]> = [
      ['sprint100', parsed.sprint100],
      ['hurdles110', parsed.hurdles110],
      ['longJump', parsed.longJump],
    ]
    for (const [id, value] of legacy) {
      const number = numberOrNull(value)
      if (number != null && marks[id] == null) marks[id] = number
    }
    const hair = HAIR.find((style) => style === parsed.hair) ?? null
    return {
      marks,
      seenHowTo: parsed.seenHowTo === true,
      muted: parsed.muted === true,
      look: typeof parsed.look === 'number' && Number.isFinite(parsed.look) ? parsed.look : 0,
      hair,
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
  const value = save.marks[id]
  return typeof value === 'number' ? value : null
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
