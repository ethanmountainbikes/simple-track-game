export type EventId = 'sprint100' | 'hurdles110' | 'longJump'

export type EventInfo = {
  id: EventId
  name: string
  blurb: string
  /** Finish line distance for timed races. Long jump uses the runway instead. */
  distance: number
  falseStart: boolean
  kind: 'time' | 'distance'
  needsJump: boolean
}

export const EVENTS: readonly EventInfo[] = [
  {
    id: 'sprint100',
    name: '100m',
    blurb: 'A straight sprint. Wait for the gun.',
    distance: 100,
    falseStart: true,
    kind: 'time',
    needsJump: false,
  },
  {
    id: 'hurdles110',
    name: '110m Hurdles',
    blurb: 'Ten barriers. Jump a stride before each one.',
    distance: 110,
    falseStart: true,
    kind: 'time',
    needsJump: true,
  },
  {
    id: 'longJump',
    name: 'Long Jump',
    blurb: 'Build speed, then take off at the board.',
    distance: 34,
    falseStart: false,
    kind: 'distance',
    needsJump: true,
  },
]

export function getEvent(id: EventId): EventInfo {
  const event = EVENTS.find((item) => item.id === id)
  if (!event) throw new Error(`Unknown event ${id}`)
  return event
}
