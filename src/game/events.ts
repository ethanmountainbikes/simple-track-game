export type EventId =
  | 'sprint60'
  | 'sprint100'
  | 'sprint200'
  | 'sprint400'
  | 'hurdles110'
  | 'hurdles400'
  | 'longJump'

export type MenuId = EventId | 'raceDay'

export type HurdlePlan = {
  count: number
  first: number
  gap: number
  height: number
}

export type EventInfo = {
  id: EventId
  name: string
  blurb: string
  /** Finish line, or the runway length for the long jump. */
  distance: number
  falseStart: boolean
  kind: 'time' | 'distance'
  needsJump: boolean
  /** Seconds, or meters for the long jump. A clean run should beat this. */
  target: number
  rivals: boolean
  hurdles: HurdlePlan | null
}

export const EVENTS: readonly EventInfo[] = [
  {
    id: 'sprint60',
    name: '60m',
    blurb: 'A short straight. Wait for the gun.',
    distance: 60,
    falseStart: true,
    kind: 'time',
    needsJump: false,
    target: 10.6,
    rivals: true,
    hurdles: null,
  },
  {
    id: 'sprint100',
    name: '100m',
    blurb: 'The full straight. Alternate every step.',
    distance: 100,
    falseStart: true,
    kind: 'time',
    needsJump: false,
    target: 14.2,
    rivals: true,
    hurdles: null,
  },
  {
    id: 'sprint200',
    name: '200m',
    blurb: 'Hold the rhythm for two straights.',
    distance: 200,
    falseStart: true,
    kind: 'time',
    needsJump: false,
    target: 29.5,
    rivals: true,
    hurdles: null,
  },
  {
    id: 'sprint400',
    name: '400m',
    blurb: 'A long run. Smooth steps keep you upright.',
    distance: 400,
    falseStart: true,
    kind: 'time',
    needsJump: false,
    target: 62,
    rivals: true,
    hurdles: null,
  },
  {
    id: 'hurdles110',
    name: '110mH',
    blurb: 'Ten barriers. Jump a stride before each one.',
    distance: 110,
    falseStart: true,
    kind: 'time',
    needsJump: true,
    target: 20.5,
    rivals: true,
    hurdles: { count: 10, first: 13.72, gap: 9.14, height: 0.82 },
  },
  {
    id: 'hurdles400',
    name: '400mH',
    blurb: 'Longer gaps, same idea. Do not clip the bar.',
    distance: 400,
    falseStart: true,
    kind: 'time',
    needsJump: true,
    target: 74,
    rivals: true,
    hurdles: { count: 10, first: 45, gap: 35, height: 0.76 },
  },
  {
    id: 'longJump',
    name: 'Long Jump',
    blurb: 'Build speed, then take off at the board.',
    distance: 34,
    falseStart: false,
    kind: 'distance',
    needsJump: true,
    target: 5.5,
    rivals: false,
    hurdles: null,
  },
]

export const RACE_DAY: readonly EventId[] = ['sprint60', 'hurdles110', 'longJump']

export function getEvent(id: EventId): EventInfo {
  const event = EVENTS.find((item) => item.id === id)
  if (!event) throw new Error(`Unknown event ${id}`)
  return event
}
