export type EventId =
  | 'sprint60'
  | 'sprint100'
  | 'sprint200'
  | 'sprint400'
  | 'hurdles110'
  | 'hurdles400'
  | 'longJump'
  | 'relay4x100'
  | 'relay4x400'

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
  /** straight stays on the home straight. half and lap use the oval. */
  shape: 'straight' | 'half' | 'lap'
  /** Four runners in one lane. The baton must change hands inside the zone. */
  relay: { legs: number; leg: number; zone: number } | null
}

export const EVENTS: readonly EventInfo[] = [
  {
    id: 'sprint60',
    name: '60m',
    blurb: 'A short straight from the blocks.',
    distance: 60,
    falseStart: true,
    kind: 'time',
    needsJump: false,
    target: 10.6,
    rivals: true,
    hurdles: null,
    shape: 'straight',
    relay: null,
  },
  {
    id: 'sprint100',
    name: '100m',
    blurb: 'Alternate faster to build speed.',
    distance: 100,
    falseStart: true,
    kind: 'time',
    needsJump: false,
    target: 14.2,
    rivals: true,
    hurdles: null,
    shape: 'straight',
    relay: null,
  },
  {
    id: 'sprint200',
    name: '200m',
    blurb: 'One bend, then the straight. Save energy.',
    distance: 200,
    falseStart: true,
    kind: 'time',
    needsJump: false,
    target: 29.5,
    rivals: true,
    hurdles: null,
    shape: 'half',
    relay: null,
  },
  {
    id: 'sprint400',
    name: '400m',
    blurb: 'A full lap. A calm middle keeps the finish.',
    distance: 400,
    falseStart: true,
    kind: 'time',
    needsJump: false,
    target: 70,
    rivals: true,
    hurdles: null,
    shape: 'lap',
    relay: null,
  },
  {
    id: 'hurdles110',
    name: '110mH',
    blurb: 'Jump each hurdle, then get back in the gold band.',
    distance: 110,
    falseStart: true,
    kind: 'time',
    needsJump: true,
    target: 20.5,
    rivals: true,
    hurdles: { count: 6, first: 15, gap: 16, height: 0.82 },
    shape: 'straight',
    relay: null,
  },
  {
    id: 'hurdles400',
    name: '400mH',
    blurb: 'Hurdles around the lap. Jump, then hold the gold band.',
    distance: 400,
    falseStart: true,
    kind: 'time',
    needsJump: true,
    target: 78,
    rivals: true,
    hurdles: { count: 10, first: 45, gap: 35, height: 0.76 },
    shape: 'lap',
    relay: null,
  },
  {
    id: 'longJump',
    name: 'Long Jump',
    blurb: 'Build speed on the runway, then jump at the board.',
    distance: 34,
    falseStart: false,
    kind: 'distance',
    needsJump: true,
    target: 5.5,
    rivals: false,
    hurdles: null,
    shape: 'straight',
    relay: null,
  },
  {
    id: 'relay4x100',
    name: '4x100m',
    blurb: 'Four legs in your lane. Pass the baton in the zone.',
    distance: 400,
    falseStart: true,
    kind: 'time',
    needsJump: false,
    target: 70,
    rivals: true,
    hurdles: null,
    shape: 'lap',
    relay: { legs: 4, leg: 100, zone: 30 },
  },
  {
    id: 'relay4x400',
    name: '4x400m',
    blurb: 'Four laps in your lane. Pass in the zone, then hold the gold band.',
    distance: 1600,
    falseStart: true,
    kind: 'time',
    needsJump: false,
    target: 280,
    rivals: true,
    hurdles: null,
    shape: 'lap',
    relay: { legs: 4, leg: 400, zone: 20 },
  },
]

export const RACE_DAY: readonly EventId[] = ['sprint60', 'hurdles110', 'longJump']

export function getEvent(id: EventId): EventInfo {
  const event = EVENTS.find((item) => item.id === id)
  if (!event) throw new Error(`Unknown event ${id}`)
  return event
}
