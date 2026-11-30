import type { EventId } from './events.ts'

/**
 * A stadium oval with a 400m lane-1 lap.
 * Each straight and each bend is 100m in lane 1, so the four pieces match.
 * Bends are semicircles. Outer lanes are longer, so 200m and 400m starts stagger.
 * Straight races run along the home straight. The 110m hurdles finish on a short run-out past it.
 */

export const STRAIGHT = 100
export const LAP = 400
export const BEND = (LAP - 2 * STRAIGHT) / 2
export const RADIUS = BEND / Math.PI
export const LANE_WIDTH = 1.22
export const LANE_COUNT = 8

export type TrackShape = 'straight' | 'half' | 'lap'

export type TrackPose = {
  x: number
  y: number
  heading: number
}

export function shapeFor(id: EventId): TrackShape {
  if (id === 'sprint200') return 'half'
  if (id === 'sprint400' || id === 'hurdles400') return 'lap'
  return 'straight'
}

export function laneRadius(lane: number) {
  return RADIUS + Math.max(0, lane) * LANE_WIDTH
}

export function lapLength(lane: number) {
  const radius = laneRadius(lane)
  return 2 * STRAIGHT + 2 * Math.PI * radius
}

/** Extra curve distance the outer lane runs. That is the start stagger. */
export function stagger(shape: TrackShape, lane: number) {
  const extra = laneRadius(lane) - RADIUS
  if (shape === 'half') return Math.PI * extra
  if (shape === 'lap') return 2 * Math.PI * extra
  return 0
}

const FINISH = STRAIGHT

/**
 * Where a runner is after `traveled` meters of their own lane.
 * Straight races share a start line. Bend races stagger so the finish is one line.
 */
export function pose(shape: TrackShape, lane: number, traveled: number): TrackPose {
  if (shape === 'straight') {
    return { x: traveled, y: lane * LANE_WIDTH, heading: 0 }
  }
  const distance = shape === 'half' ? 200 : 400
  const lap = lapLength(lane)
  const metersBeforeFinish = distance - traveled
  if (metersBeforeFinish < 0) {
    const finish = pointBeforeFinish(lane, 0)
    const ahead = -metersBeforeFinish
    return {
      x: finish.x + Math.cos(finish.heading) * ahead,
      y: finish.y + Math.sin(finish.heading) * ahead,
      heading: finish.heading,
    }
  }
  if (metersBeforeFinish > lap) {
    const start = pointBeforeFinish(lane, lap)
    const behind = metersBeforeFinish - lap
    return {
      x: start.x - Math.cos(start.heading) * behind,
      y: start.y - Math.sin(start.heading) * behind,
      heading: start.heading,
    }
  }
  return pointBeforeFinish(lane, metersBeforeFinish)
}

export function pointBeforeFinish(lane: number, metersBeforeFinish: number): TrackPose {
  const radius = laneRadius(lane)
  const bend = Math.PI * radius
  const lap = 2 * STRAIGHT + 2 * bend
  let back = metersBeforeFinish
  while (back < 0) back += lap
  back = back % lap

  // Walk backward from the end of the home straight.
  if (back <= STRAIGHT) {
    const along = FINISH - back
    return { x: along, y: lane * LANE_WIDTH, heading: 0 }
  }
  back -= STRAIGHT
  if (back <= bend) {
    const angle = back / radius
    return {
      x: -Math.sin(angle) * radius,
      y: lane * LANE_WIDTH + radius - Math.cos(angle) * radius,
      heading: -angle,
    }
  }
  back -= bend
  if (back <= STRAIGHT) {
    // Parallel to the home straight, from the near bend (x = 0) to the far bend (x = STRAIGHT).
    return {
      x: back,
      y: lane * LANE_WIDTH + 2 * radius,
      heading: Math.PI,
    }
  }
  back -= STRAIGHT
  const angle = back / radius
  return {
    x: STRAIGHT + Math.sin(angle) * radius,
    y: lane * LANE_WIDTH + radius + Math.cos(angle) * radius,
    heading: Math.PI - angle,
  }
}

export function toLocal(origin: TrackPose, point: TrackPose) {
  const dx = point.x - origin.x
  const dy = point.y - origin.y
  const cos = Math.cos(origin.heading)
  const sin = Math.sin(origin.heading)
  return {
    forward: dx * cos + dy * sin,
    lateral: -dx * sin + dy * cos,
  }
}
