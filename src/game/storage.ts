import { ACTIONS, cloneBindings, type Bindings } from './bindings.ts'
import type { EventId } from './events.ts'
import type { Hair } from './looks.ts'

/** Bumping this drops every stored personal best and leaves the other settings. */
const SAVE_VERSION = 2

export type BoardEntry = {
  id: string
  name: string
  mark: number
  at: string
}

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
  playerName: string
  /** Every valid finish on this device, best first. Missing on older saves. */
  board: Partial<Record<EventId, BoardEntry[]>>
  /** Splits from the personal-best race. Missing on older saves, which keep their marks. */
  splits: Partial<Record<EventId, number[]>>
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
    playerName: 'Runner',
    board: {},
    splits: {},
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
    playerName: cleanName(parsed.playerName),
    board: current ? readBoard(parsed.board) : {},
    splits: current ? readSplits(parsed.splits) : {},
  }
}

export function cleanName(value: unknown) {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 18) : ''
  return text || 'Runner'
}

/** Keep every valid finish. Times sort fastest first. Distances sort longest first. */
export function pushBoard(
  save: Save,
  id: EventId,
  kind: 'time' | 'distance',
  mark: number,
  name: string,
): { id: string; rank: number } | null {
  if (!Number.isFinite(mark) || mark <= 0) return null
  const entry: BoardEntry = {
    id: `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    name: cleanName(name),
    mark,
    at: new Date().toISOString(),
  }
  const list = [...(save.board[id] ?? []), entry]
  list.sort((a, b) => (kind === 'time' ? a.mark - b.mark : b.mark - a.mark) || a.at.localeCompare(b.at))
  save.board[id] = list
  save.playerName = entry.name
  return { id: entry.id, rank: list.findIndex((row) => row.id === entry.id) + 1 }
}

function readBoard(value: unknown): Save['board'] {
  const board: Save['board'] = {}
  if (!value || typeof value !== 'object') return board
  for (const [id, list] of Object.entries(value)) {
    if (!Array.isArray(list)) continue
    const entries: BoardEntry[] = []
    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const row = item as Partial<BoardEntry>
      const mark = numberOrNull(row.mark)
      if (mark == null || mark <= 0) continue
      const at = typeof row.at === 'string' ? row.at : ''
      const entryId = typeof row.id === 'string' && row.id ? row.id : `${id}-${entries.length}-${mark}`
      entries.push({ id: entryId, name: cleanName(row.name), mark, at })
    }
    if (entries.length) board[id as EventId] = entries
  }
  return board
}

function readSplits(value: unknown): Save['splits'] {
  const splits: Save['splits'] = {}
  if (!value || typeof value !== 'object') return splits
  for (const [id, list] of Object.entries(value)) {
    if (!Array.isArray(list)) continue
    const nums = list.filter((item): item is number => typeof item === 'number' && Number.isFinite(item))
    if (nums.length) splits[id as EventId] = nums
  }
  return splits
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
