import { ACTIONS, cloneBindings, type Bindings } from './bindings.ts'
import type { EventId } from './events.ts'
import type { Hair } from './looks.ts'

/** Bumping this drops every stored personal best and leaves the other settings. */
const SAVE_VERSION = 2

export type Save = {
  version: number
  marks: Partial<Record<EventId, number>>
  seenHowTo: boolean
  muted: boolean
  look: number
  hair: Hair | null
  cameraScale: number
  bindings: Bindings
  seenCoach: boolean
}

const KEY = 'simple-track-game'
const HAIR: readonly Hair[] = ['crop', 'buzz', 'ponytail', 'braids', 'shaved', 'curls']

function empty(): Save {
  return {
    version: SAVE_VERSION,
    marks: {},
    seenHowTo: false,
    muted: false,
    look: 0,
    hair: null,
    cameraScale: 1,
    bindings: cloneBindings(),
    seenCoach: false,
  }
}

export function normalizeSave(parsed: Partial<Save> | null | undefined): Save {
  const base = empty()
  if (!parsed) return base
  const marks: Partial<Record<EventId, number>> = { ...base.marks }
  const current = parsed.version === SAVE_VERSION
  if (current && parsed.marks && typeof parsed.marks === 'object') {
    for (const [id, value] of Object.entries(parsed.marks)) {
      const number = numberOrNull(value)
      if (number != null) marks[id as EventId] = number
    }
  }
  const hair = HAIR.find((style) => style === parsed.hair) ?? null
  const camera = typeof parsed.cameraScale === 'number' && parsed.cameraScale >= 0.62 && parsed.cameraScale <= 1.85
    ? parsed.cameraScale
    : 1
  return {
    version: SAVE_VERSION,
    marks,
    seenHowTo: parsed.seenHowTo === true,
    muted: parsed.muted === true,
    look: typeof parsed.look === 'number' && Number.isFinite(parsed.look) ? parsed.look : 0,
    hair,
    cameraScale: camera,
    bindings: mergeBindings(parsed.bindings),
    seenCoach: parsed.seenCoach === true,
  }
}

function mergeBindings(value: Bindings | undefined): Bindings {
  const bindings = cloneBindings()
  if (!value) return bindings
  for (const action of ACTIONS) {
    const key = value.keys?.[action]
    if (typeof key === 'string' && key.length > 0) bindings.keys[action] = key
    const pad = value.pad?.[action]
    if (pad && (pad.kind === 'button' || pad.kind === 'axis')) bindings.pad[action] = pad
  }
  return bindings
}

export function loadSave(): Save {
  try {
    if (typeof localStorage === 'undefined') return empty()
    const raw = localStorage.getItem(KEY)
    if (!raw) return empty()
    const parsed = JSON.parse(raw) as Partial<Save>
    const save = normalizeSave(parsed)
    if (parsed.version !== SAVE_VERSION) writeSave(save)
    return save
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
